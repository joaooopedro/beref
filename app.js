import { PLANO, LIQUIDA, EXTRAS, AJUSTES, TEMAS, CONTA, DIC } from './dados.js';
import * as L from './logica.js';

const CHAVE = 'beref', MARCOS = [3, 7, 14, 21, 30], MIN = 4, KCAL_KG = 7700;
const novo = () => ({ v: 1, lang: null, tema: 'salvia', modo: 'auto', pronto: false, inicio: null, semInstalar: false, perfil: null, dias: {}, marcos: [] });
let S = novo(); // o estado guardado entra no fim do arquivo, depois de limpar()
let livre = false; try { livre = sessionStorage.getItem(CHAVE + '-livre') === '1'; } catch { /* sem sessão: pede a senha a cada abertura */ }
const U = { livre, perfil: null, passo: 1, manha: null, montando: false, marco: null, aberto: null, extra: null, tela: '' };

// ---------- base ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const loc = () => ({ pt: 'pt-BR', en: 'en-US', es: 'es-ES' }[S.lang] || 'pt-BR');
const t = (s, ...a) => (DIC[S.lang]?.[s] ?? s).replace(/\{(\d)\}/g, (_, i) => a[i]);
const n = (v, d = 0) => v.toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false });
const sinal = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '-' : '') + n(Math.abs(v), d);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const hoje = () => L.iso(new Date());
const agora = () => { const d = new Date(); return L.emHora(d.getHours() * 60 + d.getMinutes()); };
const fmt = (o, d) => new Intl.DateTimeFormat(loc(), o).format(typeof d === 'string' ? L.deIso(d) : d);
const dataLonga = d => cap(fmt({ weekday: 'long', day: 'numeric', month: 'long' }, d).replace('-feira', ''));
const dataCurta = d => fmt({ day: 'numeric', month: 'long' }, d);
const sem = i => fmt({ weekday: 'short' }, new Date(2024, 0, 1 + i)).replace('.', '');
const faixa = (a, b) => new Intl.DateTimeFormat(loc(), { day: 'numeric', month: a.slice(0, 7) === b.slice(0, 7) ? 'long' : 'short' }).formatRange(L.deIso(a), L.deIso(b)).replace(/\./g, '').replace(/\s*[\u2013\u2014-]\s*/, ` ${t('a')} `);
const nDias = v => v === 1 ? t('1 dia') : t('{0} dias', v);

function salvar() {
  try { localStorage.setItem(CHAVE, JSON.stringify(S)); }
  catch { alert(t('Não deu para guardar. O armazenamento do aparelho está cheio.')); }
}

// fotos ficam no IndexedDB, que aguenta arquivo grande
const banco = new Promise((ok, no) => { const r = indexedDB.open(CHAVE, 1); r.onupgradeneeded = () => r.result.createObjectStore('fotos'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idb = (modo, fn) => banco.then(b => new Promise((ok, no) => { const q = fn(b.transaction('fotos', modo).objectStore('fotos')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }));

// ---------- dados do dia ----------
const vazio = () => ({ ref: {}, ext: [], nota: '' });
const ver = d => S.dias[d] || vazio();
const dia = d => (S.dias[d] ||= vazio());
const reg = (d, id) => (dia(d).ref[id] ||= {});
const fase2 = d => !!S.inicio && L.entre(S.inicio, d) >= PLANO.fase2;
const horasDia = d => ver(d).h || L.horarios(420, null);
const ultimo = k => Object.keys(S.dias).sort().reverse().map(d => S.dias[d][k]).find(v => v != null);
const contagens = () => Object.fromEntries(Object.entries(S.dias).map(([d, x]) => [d, Object.values(x.ref).filter(g => g.ok).length]));
const pesos = () => Object.entries(S.dias).filter(([, x]) => x.peso).map(([d, x]) => [d, x.peso]).sort();
const valeDia = d => d <= hoje() && d >= (S.inicio || hoje());
const lerIdade = v => { const i = parseInt(v, 10); return i >= 10 && i <= 100 ? i : null; };
// gasto do dia pela fórmula de Mifflin-St Jeor com o peso mais recente; sem perfil, vale o número do plano
const gasto = () => { const p = S.perfil, kg = ultimo('peso') || p?.peso; return p && kg ? Math.round((10 * kg + 6.25 * CONTA.altura - 5 * p.idade - 161) * PLANO.fator / 10) * 10 : PLANO.gasto; };
const lerPeso = v => { const kg = parseFloat(String(v).replace(',', '.')); return kg > 20 && kg < 300 ? Math.round(kg * 10) / 10 : null; };

function refDia(d, r) {
  const g = ver(d).ref[r.id] || {};
  if (g.liq) return { ...r, ...LIQUIDA, g };
  const f2 = fase2(d), itens = r.itens.filter(i => !i.f2 || f2), ad = itens.filter(i => i.f2);
  return { ...r, itens, res: (f2 && r.res2) || r.res, kcal: r.kcal + ad.reduce((s, i) => s + i.kcal, 0), prot: r.prot + ad.reduce((s, i) => s + i.prot, 0), g };
}
function totais(d) {
  const x = ver(d), refs = PLANO.refeicoes.map(r => refDia(d, r));
  let feito = 0, pend = 0, prot = 0, nf = 0;
  for (const r of refs) { if (r.g.ok) { feito += r.kcal; prot += r.prot; nf++; } else pend += r.kcal; }
  if (d < hoje()) pend = 0;
  const extra = x.ext.reduce((s, e) => s + e.kcal * e.qtd, 0);
  return { refs, feito, pend, extra, prot, nf, protMeta: refs.reduce((s, r) => s + r.prot, 0), plano: refs.reduce((s, r) => s + r.kcal, 0), comido: feito + extra, total: feito + extra + pend };
}
const estado = tt => {
  if (!tt.total) return t('Dia sem registro');
  const s = tt.total - gasto();
  return s >= 150 ? t('No ritmo para ganhar peso') : s <= -150 ? t('Abaixo do que você gasta') : t('No empate com o que você gasta');
};
const nomeExtra = e => (e.qtd > 1 ? e.qtd + ' ' : '') + esc(t(e.nome));

// ---------- ícones ----------
const ic = (p, s = 20, w = 1.5) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const I = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', esq: '<path d="M15 5l-7 7 7 7"/>', dir: '<path d="M9 5l7 7-7 7"/>',
  troca: '<path d="M6 8h12m0 0l-3-3m3 3l-3 3M18 16H6m0 0l3-3m-3 3l3 3"/>', mais: '<path d="M12 5v14M5 12h14"/>', menos: '<path d="M5 12h14"/>',
  hoje: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>', sem: '<path d="M6 20V10M12 20V4M18 20v-7"/>',
  mes: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>', treino: '<path d="M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12"/>',
  hora: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  kcal: '<path d="M12 3c.6 3.6 5 5.4 5 10a5 5 0 0 1-10 0c0-1.7.7-3 1.7-4 .3 1.6 1.1 2.4 2 2.6C10.3 9 10.6 6 12 3z"/>',
  prot: '<path d="M12 3.5c3 0 6 4.6 6 9a6 6 0 0 1-12 0c0-4.4 3-9 6-9z"/>',
  sol: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  foto: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.2"/>', colher: '<ellipse cx="12" cy="7.8" rx="3.2" ry="4.6"/><path d="M12 12.4V21"/>',
  mao: '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5v-1a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 6.5-6 6.5-3 0-4.4-1.6-5.6-4L4 13.6c-.5-1 .8-2.1 1.8-1.2L8 14.5"/>',
  busca: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>', lapis: '<path d="M5 19l1-4L16.5 4.5a1.8 1.8 0 0 1 2.5 0l.5.5a1.8 1.8 0 0 1 0 2.5L9 18z"/>',
  subida: '<path d="M4 17l5.5-5.5 3.5 3.5L20 8m0 0h-4.5M20 8v4.5"/>',
  ramo: '<path d="M12 21V9"/><path d="M12 13c-3.6 0-5.6-2-6-5.2 3.2 0 5.6 1.6 6 5.2z"/><path d="M12 9.5c0-3.2 1.6-5.4 5.2-6.3.5 3.3-1.2 5.8-5.2 6.3z"/>',
  ajuste: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="8.5" cy="17" r="2.3"/>',
  lock: '<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/>', ok: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.3l2.4 2.4 4.6-5"/>',
  enviar: '<path d="M12 15V4m0 0L8.5 7.5M12 4l3.5 3.5"/><path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v7A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16"/>',
  quadro: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>', celular: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
  bussola: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>', pasta: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6H10l2 2h6.5A1.5 1.5 0 0 1 20 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/>',
  globo: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
  lixo: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>', tema: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const BANDEIRA = {
  pt: '<rect width="20" height="14" fill="#229E45"/><path d="M10 2l7 5-7 5-7-5z" fill="#F8E509"/><circle cx="10" cy="7" r="2.6" fill="#2B49A3"/>',
  en: '<rect width="20" height="14" fill="#fff"/><path d="M0 1h20M0 3h20M0 5h20M0 7h20M0 9h20M0 11h20M0 13h20" stroke="#B22234" stroke-width="1.08"/><rect width="9" height="7.5" fill="#3C3B6E"/>',
  es: '<rect width="20" height="14" fill="#C60B1E"/><rect y="3.5" width="20" height="7" fill="#FFC400"/>',
};
const LINGUAS = [['pt', 'Português'], ['en', 'English'], ['es', 'Español']];
const bandeira = (k, w = 28) => `<svg class="bd" aria-hidden="true" width="${w}" height="${w * .7}" viewBox="0 0 20 14">${BANDEIRA[k]}</svg>`;
const RAMO = ['M44 76C30 76 22 68 20 56c12 0 22 6 24 20z', 'M44 64c14 0 22-8 24-20-12 0-22 6-24 20z', 'M44 52C30 52 22 44 20 32c12 0 22 6 24 20z', 'M44 40c14 0 22-8 24-20-12 0-22 6-24 20z', 'M44 30c-7-8-7-18 0-26 7 8 7 18 0 26z'];

// ---------- peças ----------
const fato = (i, x) => `<span class="fato">${ic(i, 16)}${x}</span>`;
const volta = () => `<button class="rd vidro alto" data-a="voltar" aria-label="${t('Voltar')}">${ic(I.esq)}</button>`;
const aviso = (x, elo, href) => `<div class="av vidro">${ic(I.info, 18)}<span class="gr">${x}</span>${elo ? `<a href="${href}">${elo}</a>` : ''}</div>`;
const par = (rot, val, sub = '') => `<div class="ln par"><span class="gr">${rot}</span><span class="vl"><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>`;
const abas = (on, extra) => `<nav class="barra"><div class="abas vidro alto">${[['hoje', '#/', I.hoje, 'Hoje'], ['semana', '#/semana', I.sem, 'Semana'], ['mes', '#/mes', I.mes, 'Mês']]
  .map(([k, h, i, l]) => `<a href="${h}"${k === on ? ' class="on" aria-current="page"' : ''}>${ic(i, 22)}<span>${t(l)}</span></a>`).join('')}</div>${extra ? `<a class="rd g vidro alto" href="${extra}" aria-label="${t('Adicionar extra')}">${ic(I.mais, 24)}</a>` : ''}</nav>`;
const segm = (ac, atual, ops) => `<div class="seg" role="radiogroup">${ops.map(([k, l]) => `<button role="radio" aria-checked="${k === atual}" data-a="${ac}" data-k="${k}">${t(l)}</button>`).join('')}</div>`;
const arco = (r, de, ate, cor, w) => { const c = 2 * Math.PI * r, a = Math.max(0, (ate - de) * c - 3); return a <= 0 ? '' : `<circle r="${r}" fill="none" stroke="${cor}" stroke-width="${w}" stroke-dasharray="${a} ${c}" stroke-dashoffset="${-de * c - 1.5}"/>`; };
const temas = () => `<div class="temas" role="radiogroup" aria-label="${t('Tema')}">${TEMAS.map(([k, nome, c1, c2]) => `<button role="radio" aria-checked="${k === S.tema}" aria-label="${t(nome)}" data-a="tema" data-k="${k}" style="--a:${c1};--b:${c2}"></button>`).join('')}</div>`;
const MODOS = [['claro', 'Claro'], ['escuro', 'Escuro'], ['auto', 'Automático']];

// ---------- entrada ----------
function vEntrar() {
  return `<main class="tela cheia entrar"><form data-f="entrar"><p class="marca">${ic(I.ramo, 18)}beREF</p><img class="avatar" src="${CONTA.foto}" alt="" width="120" height="120"><h1>${esc(CONTA.nome)}</h1>
<label class="campo vidro">${ic(I.lock, 18)}<input id="senha" type="password" inputmode="numeric" autocomplete="current-password" placeholder="${t('Senha')}" aria-label="${t('Senha')}" aria-describedby="erro"></label>
<p class="erro" id="erro" role="alert"></p><button class="bt prim" id="eb">${t('Entrar')}</button></form></main>`;
}
async function confere(senha) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(senha), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(CONTA.sal), iterations: CONTA.voltas }, k, 256);
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') === CONTA.hash;
}

// ---------- primeira abertura ----------
const prog = k => `<div class="prog">${[1, 2, 3].map(i => `<i${i <= k ? ' class="on"' : ''}></i>`).join('')}<span>${t('{0} de {1}', k, 3)}</span></div>`;
const perfilOk = () => !!(U.perfil && lerIdade(U.perfil.idade) && lerPeso(U.perfil.peso));
function vPerfil() {
  const P = U.perfil ||= { idade: S.perfil?.idade ? String(S.perfil.idade) : '', peso: S.perfil?.peso ? n(S.perfil.peso, 1) : '' };
  return `<main class="tela cheia">${prog(3)}<img class="avatar m" src="${CONTA.foto}" alt="" width="72" height="72"><h1>${t('Bem-vinda, {0}', esc(CONTA.nome))}</h1><p class="sub">${t('Idade e peso ajustam a conta do que você gasta por dia')}</p>
<div class="vidro painel"><label class="ln">${ic(I.mes)}<span class="gr">${t('Idade')}</span><input class="ti" inputmode="numeric" data-c="idade" data-vivo placeholder="0" value="${esc(P.idade)}" aria-label="${t('Idade')}"><span class="un">${t('anos')}</span></label>
<label class="ln">${ic(I.subida)}<span class="gr">${t('Peso')}</span><input class="ti" inputmode="decimal" data-c="pesoPerfil" data-vivo placeholder="0,0" value="${esc(P.peso)}" aria-label="${t('Peso')}"><span class="un">kg</span></label></div>
<div class="pe dupla"><button class="bt sec vidro alto" data-a="passo" data-k="2">${t('Voltar')}</button><button class="bt prim" id="pb" data-a="comecar"${perfilOk() ? '' : ' disabled'}>${t('Começar')}</button></div></main>`;
}
function vIdioma() {
  const at = S.lang || (navigator.language || 'pt').slice(0, 2);
  const sel = LINGUAS.some(l => l[0] === at) ? at : 'pt';
  S.lang = sel;
  return `<main class="tela cheia">${prog(1)}
<h1>${t('Escolha o idioma')}</h1><p class="sub">${sel === 'en' ? 'Escolha o idioma' : 'Choose your language'}</p>
<div class="linguas" role="radiogroup">${LINGUAS.map(([k, l]) => `<button role="radio" aria-checked="${k === sel}" data-a="lang" data-k="${k}">${bandeira(k)}<span>${l}</span></button>`).join('')}</div>
<div class="pe"><button class="bt prim" data-a="passo" data-k="2">${t('Continuar')}</button></div></main>`;
}
function vAparencia() {
  const nome = TEMAS.find(x => x[0] === S.tema)[1];
  return `<main class="tela cheia">${prog(2)}
<h1>${t('Escolha a aparência')}</h1><p class="sub">${t('Dá para trocar depois em Ajustes')}</p>
<h2>${t('Tema')}<span class="h2v">${t(nome)}</span></h2>${temas()}
<h2>${t('Modo')}</h2>${segm('modo', S.modo, MODOS)}
<div class="vidro painel amostra" aria-hidden="true"><div class="ln ref feita"><a><span class="hr">07:30</span><span class="gr"><b>${t('Vitamina')}</b><small>${t('Banana, morango e aveia')}</small></span></a><span class="ck" aria-pressed="true">${ic(I.check, 16, 2.2)}</span></div>
<div class="ln ref prox"><a><span class="hr">10:00</span><span class="gr"><b>${t('Lanche da manhã')}</b><small>${t('Pão francês com ovos mexidos')}</small></span></a><span class="ck"></span></div></div>
<div class="pe dupla"><button class="bt sec vidro alto" data-a="passo" data-k="1">${t('Voltar')}</button><button class="bt prim" data-a="passo" data-k="3">${t('Continuar')}</button></div></main>`;
}

// ---------- instalar no iPhone ----------
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
function vInstalar(porta) {
  const passos = [
    [I.bussola, 'Abra este endereço no Safari', 'Se abriu pelo WhatsApp ou pelo Instagram, copie o endereço e cole no Safari'],
    [I.enviar, 'Toque em Compartilhar', 'Fica na barra do Safari. Se não aparecer, toque nos três pontos primeiro'],
    [I.quadro, 'Escolha Adicionar à Tela de Início', 'Role a lista para baixo se precisar'],
    [I.celular, 'Deixe ligado Abrir como App Web e toque em Adicionar', 'É essa chave que faz abrir em tela cheia, como um app'],
    [I.ramo, 'Abra o beREF pelo ícone novo', 'O que for marcado no Safari não passa para o app. Comece por lá'],
  ];
  return `<main class="tela${porta ? ' cheia' : ''}">${porta ? '' : `<header class="topo">${volta()}</header>`}
<h1>${t('Instalar no iPhone')}</h1><p class="sub">${instalado() ? t('Já está instalado neste aparelho. O passo a passo fica aqui para outro iPhone') : t('Cinco toques e o beREF vira um app na tela de início, com tudo guardado no aparelho')}</p>
<ol class="vidro painel guia">${passos.map(([i, a, b], k) => `<li class="ln"><span class="num">${k + 1}</span><span class="gr"><b>${t(a)}</b><small>${t(b)}</small></span>${ic(i, 22)}</li>`).join('')}</ol>
<div class="pe">${porta ? `<button class="bt prim" data-a="copiar">${t('Copiar endereço')}</button><button class="elo2" data-a="semInstalar">${t('Agora não, usar no Safari')}</button>` : `<button class="bt sec vidro alto" data-a="copiar">${t('Copiar endereço')}</button>`}</div></main>`;
}

// ---------- manhã ----------
function vManha() {
  const h = hoje(), x = ver(h), am = L.emMin(agora());
  const M = U.manha ||= {
    ac: x.acordou ? L.emMin(x.acordou) : am >= 240 && am <= 840 ? Math.floor(am / 15) * 15 : L.emMin(ultimo('acordou') || '07:00'),
    tr: x.treino ?? [1, 2, 4, 5].includes(new Date().getDay()), ta: x.treinoAt || null, peso: x.peso ? n(x.peso, 1) : '',
  };
  const up = ultimo('peso');
  let roda = ''; for (let m = 240; m <= 840; m += 15) roda += `<span>${L.emHora(m)}</span>`;
  return `<main class="tela cheia"><p class="sub topo-s">${dataLonga(h)}</p><h1>${t('Que horas você acordou?')}</h1>
<div class="rodaw"><div class="roda" id="roda" tabindex="0" aria-label="${t('Hora em que acordou')}">${roda}</div></div>
<div class="vidro painel">
<div class="ln">${ic(I.treino)}<span class="gr">${t('Treino')}</span>${segm('treino', M.tr ? '1' : '0', [['0', 'Sem treino'], ['1', 'Com treino']])}</div>
${M.tr ? `<label class="ln">${ic(I.hora)}<span class="gr">${t('Horário do treino')}</span><input class="hi" type="time" id="ta" data-c="treinoAt" value="${M.ta || L.emHora(M.ac + 630)}"></label>` : ''}
<label class="ln">${ic(I.subida)}<span class="gr">${t('Peso em jejum')}</span><input class="ti" inputmode="decimal" data-c="peso" data-vivo placeholder="${up || S.perfil?.peso ? n(up || S.perfil.peso, 1) : '0,0'}" value="${esc(M.peso)}" aria-label="${t('Peso em jejum')}"><span class="un">kg</span></label>
</div>
<div class="pe"><button class="bt prim" data-a="montar">${t('Montar meu dia')}</button><button class="elo2" data-a="pular">${t('Agora não, só quero olhar')}</button></div></main>`;
}
function vMontando() {
  const h = hoje(), x = ver(h), hs = horasDia(h);
  const fr = [t('Batendo a vitamina…'), t('Pesando o arroz…'), x.treinoAt ? t('Encaixando o lanche antes do treino…') : t('Espaçando as refeições…')];
  return `<main class="tela cheia mont"><div class="riscos" aria-hidden="true"><i style="width:40px"></i><i style="width:26px;animation-delay:.15s"></i><i style="width:34px;animation-delay:.3s"></i></div>
<div class="frases" aria-live="polite">${fr.map((f, i) => `<span class="fr" style="animation-delay:${i * 1.5}s">${f}</span>`).join('')}<span class="fim">${t('Seu dia está montado')}</span></div>
<p class="sub fim">${x.treinoAt ? t('Seis refeições a partir das {0}, com o treino às {1}', L.emHora(hs[0]), x.treinoAt) : t('Seis refeições a partir das {0}', L.emHora(hs[0]))}</p>
<div class="lista">${PLANO.refeicoes.map((r, i) => `<div class="li" style="animation-delay:${(.5 + i * .7).toFixed(1)}s"><span class="hr">${L.emHora(hs[i])}</span><b>${t(r.nome)}</b></div>`).join('')}</div>
<div class="pe fim"><button class="bt prim" data-a="verDia">${t('Ver meu dia')}</button></div></main>`;
}

// ---------- dia ----------
function vDia(d) {
  const eh = d === hoje(), x = ver(d), tt = totais(d), hs = horasDia(d);
  const prox = eh ? tt.refs.findIndex(r => !r.g.ok) : -1, corte = Math.max(0, hs[0] % 1440 - 120), noite = m => m < corte ? m + 1440 : m;
  const linhas = tt.refs.map((r, i) => {
    const hr = r.g.ok && r.g.at ? r.g.at : L.emHora(hs[i]);
    return { m: noite(L.emMin(hr)), h: `<div class="ln ref${r.g.ok ? ' feita' : ''}${i === prox ? ' prox' : ''}"><a href="#/refeicao/${d}/${r.id}"><span class="hr">${hr}</span><span class="gr"><b>${t(r.nome)}</b><small>${t(r.res)}</small></span></a><button class="ck" data-a="marcar" data-d="${d}" data-id="${r.id}" aria-pressed="${!!r.g.ok}" aria-label="${t(r.g.ok ? 'Desmarcar {0}' : 'Marcar {0} como feita', t(r.nome))}">${ic(I.check, 16, 2.2)}</button></div>` };
  }).concat(x.ext.map((e, i) => ({ m: noite(L.emMin(e.at)), h: `<div class="ln ref ext"><span class="hr">${e.at}</span><span class="gr">${t('Extra, {0}', nomeExtra(e))}</span><span class="kc">${n(e.kcal * e.qtd)} kcal</span><button class="tx" data-a="tirarExtra" data-d="${d}" data-i="${i}" aria-label="${t('Remover {0}', esc(t(e.nome)))}">${ic(I.x, 16)}</button></div>` })))
    .sort((a, b) => a.m - b.m).map(l => l.h).join('');
  const s = L.sequencia(contagens(), hoje(), MIN), p = tt.total ? Math.min(1, tt.comido / tt.total) : 0;
  return `<main class="tela"><header class="topo">${eh ? `<a class="pil vidro alto" href="#/marcos">${ic(I.ramo, 18)}<b>${nDias(s.atual)}</b></a>` : volta()}<a class="rd vidro alto" href="#/config" aria-label="${t('Ajustes')}">${ic(I.ajuste)}</a></header>
<div class="cab"><div class="gr"><h1>${dataLonga(d)}</h1><a class="elo" href="#/resumo/${d}">${estado(tt)}${ic(I.dir, 14, 2)}</a></div>
<svg class="anel" viewBox="-24 -24 48 48" width="48" height="48" role="img" aria-label="${t('{0} de {1} kcal', n(tt.comido), n(tt.total))}"><g transform="rotate(-90)"><circle r="19" fill="none" stroke="var(--tint)" stroke-width="5"/><circle r="19" fill="none" stroke="var(--acc)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${p * 119.4} 119.4"/></g></svg></div>
<div class="fatos">${x.acordou ? fato(I.sol, x.acordou) : ''}${x.treinoAt ? fato(I.treino, x.treinoAt) : ''}${fato(I.kcal, t('{0} de {1} kcal', n(tt.comido), n(tt.total)))}</div>
${!eh ? '' : x.h ? aviso(t('Horários sugeridos pela hora em que você acordou'), t('Trocar'), '#/manha') : aviso(t('Horários no padrão do plano. Diga quando acordou para ajustar o dia'), t('Informar'), '#/manha')}
<div class="vidro painel">${linhas}</div>
<h2>${t('Anotações')}</h2><textarea class="nota" rows="2" data-c="notaDia" data-vivo data-d="${d}" placeholder="${t('Como foi o dia')}" aria-label="${t('Anotações')}">${esc(x.nota)}</textarea>
</main>${eh ? abas('hoje', `#/extras/${d}`) : `<nav class="barra fim-d"><a class="rd g vidro alto" href="#/extras/${d}" aria-label="${t('Adicionar extra')}">${ic(I.mais, 24)}</a></nav>`}`;
}

// ---------- refeição ----------
function vRefeicao(d, id) {
  const base = PLANO.refeicoes.find(r => r.id === id);
  if (!base || !/^\d{4}-\d\d-\d\d$/.test(d)) return vDia(hoje());
  const r = refDia(d, base), g = r.g, plano = L.emHora(horasDia(d)[PLANO.refeicoes.indexOf(base)]);
  const itens = r.itens.map((it, i) => {
    const k = g.liq ? null : g.troca?.[i], [nm, qt] = k != null && it.alt?.[k] ? it.alt[k] : [it.n, it.q], ab = U.aberto === i && it.alt && !g.liq;
    return `<div class="ln it"><span class="gr"><b>${t(nm)}</b>${it.m && k == null ? `<small>${ic(I.colher, 14)}${t(it.m)}</small>` : ''}</span><span class="qt">${t(qt)}</span>${it.alt && !g.liq ? `<button class="tx" data-a="abrir" data-i="${i}" aria-expanded="${!!ab}" aria-label="${t('Trocar {0}', t(it.n))}">${ic(I.troca)}</button>` : '<span class="tx"></span>'}</div>`
      + (ab ? `<div class="troca" role="radiogroup"><span class="tt">${t('Trocar por')}</span>${[[it.n, it.q], ...it.alt].map(([a, q], j) => `<button class="op" role="radio" aria-checked="${(k ?? -1) === j - 1}" data-a="trocar" data-d="${d}" data-id="${id}" data-i="${i}" data-k="${j - 1}"><i class="rb"></i><span class="gr">${t(a)}</span><span>${t(q)}</span></button>`).join('')}</div>` : '');
  }).join('');
  return `<main class="tela"><header class="topo">${volta()}<label class="pil vidro alto">${ic(I.foto)}<b>${t('Foto do prato')}</b><input type="file" accept="image/*" hidden data-c="foto" data-k="${d}:${id}"></label></header>
<figure id="foto" class="foto" hidden><img alt="${t('Foto do prato')}"><button class="rd vidro alto" data-a="tirarFoto" data-k="${d}:${id}" aria-label="${t('Apagar foto')}">${ic(I.lixo, 18)}</button></figure>
<h1>${t(r.nome)}</h1><div class="fatos">${fato(I.hora, plano)}${fato(I.kcal, `${n(r.kcal)} kcal`)}${fato(I.prot, t('{0} g de proteína', n(r.prot)))}</div>
${g.liq ? aviso(t('Trocada por vitamina, mais fácil de tomar sem fome')) : ''}
<div class="vidro painel">${itens}</div>
${r.dicas ? `<h2>${t('Sem balança')}</h2><ul class="dicas">${r.dicas.map(([i, x]) => `<li>${ic(I[i])}<span>${t(x)}</span></li>`).join('')}</ul>` : ''}
<h2>${t('Preparo')}<span class="h2v">${ic(I.hora, 16)}${r.min} min</span></h2><ol class="passos">${r.preparo.map((x, i) => `<li><span class="num">${i + 1}</span><span>${t(x)}</span></li>`).join('')}</ol>${r.obs ? `<p class="obs">${t(r.obs)}</p>` : ''}
<h2>${t('Anotação')}</h2><label class="campo vidro">${ic(I.lapis, 18)}<input data-c="notaRef" data-vivo data-d="${d}" data-id="${id}" placeholder="${t('Como foi esta refeição')}" value="${esc(g.nota)}" aria-label="${t('Anotação')}"></label>
<label class="ln solta">${ic(I.hora)}<span class="gr">${t('Horário em que comeu')}</span><input class="hi vidro" type="time" data-c="horaRef" data-d="${d}" data-id="${id}" value="${g.at || plano}"></label>
<div class="dupla"><button class="bt sec vidro alto" data-a="liq" data-d="${d}" data-id="${id}">${t(g.liq ? 'Voltar ao prato' : 'Sem fome agora')}</button><button class="bt prim" data-a="feita" data-d="${d}" data-id="${id}">${t(g.ok ? 'Desmarcar' : 'Marcar como feita')}</button></div></main>`;
}

// ---------- extras ----------
function listaExtra() {
  const X = U.extra, l = EXTRAS.map(([nome, , kcal], i) => ({ nome, kcal, qtd: X.q[i] || 0 })).filter(e => e.qtd);
  const kc = Math.round(parseFloat(X.outro?.kcal));
  if (X.outro?.nome?.trim() && kc > 0 && kc < 5000) l.push({ nome: X.outro.nome.trim().slice(0, 40), kcal: kc, qtd: 1 });
  return l;
}
function resumoExtra() {
  const l = listaExtra(), soma = l.reduce((s, e) => s + e.kcal * e.qtd, 0), nu = l.reduce((s, e) => s + e.qtd, 0);
  return !l.length ? t('Escolha um item da lista') : l.length === 1 ? `${nomeExtra(l[0])}, ${n(soma)} kcal` : t('{0} itens, {1} kcal', nu, n(soma));
}
function vExtras(d) {
  const X = U.extra ||= { q: {}, hora: d === hoje() ? agora() : '15:00', busca: '', outro: null };
  return `<main class="tela comp"><header class="topo">${volta()}</header><h1>${t('Adicionar extra')}</h1>
<label class="campo vidro">${ic(I.busca, 18)}<input type="search" data-c="busca" data-vivo placeholder="${t('Buscar doce ou lanche')}" value="${esc(X.busca)}" aria-label="${t('Buscar doce ou lanche')}"></label>
<div class="vidro painel" id="xl">${EXTRAS.map(([nome, por, kcal], i) => `<div class="ln it" data-nome="${esc(t(nome).toLowerCase())}"><span class="gr"><b>${t(nome)}</b><small>${t(por)}</small></span><span class="kc">${n(kcal)} kcal</span>${X.q[i] ? `<span class="passo"><button data-a="mn" data-i="${i}" aria-label="${t('Tirar um')}">${ic(I.menos, 18)}</button><b>${X.q[i]}</b><button data-a="mx" data-i="${i}" aria-label="${t('Pôr mais um')}">${ic(I.mais, 18)}</button></span>` : `<button class="tx" data-a="mx" data-i="${i}" aria-label="${t('Adicionar {0}', t(nome))}">${ic(I.mais)}</button>`}</div>`).join('')}</div>
${X.outro ? `<div class="vidro painel"><label class="ln"><span class="gr"><input class="ti esq" data-c="outroNome" data-vivo placeholder="${t('Nome do item')}" value="${esc(X.outro.nome)}" aria-label="${t('Nome do item')}"></span><input class="ti" inputmode="numeric" data-c="outroKcal" data-vivo placeholder="0" value="${esc(X.outro.kcal)}" aria-label="kcal"><span class="un">kcal</span></label></div>` : `<button class="elo3" data-a="outro">${ic(I.lapis, 18)}${t('Anotar outro item')}</button>`}
</main><nav class="barra"><div class="folha vidro alto"><div class="ln solta"><b class="gr" id="xr">${resumoExtra()}</b><input class="hi vidro" type="time" data-c="horaExtra" value="${X.hora}" aria-label="${t('Horário em que comeu')}"></div>
<div class="ln solta"><small class="gr">${t('Soma no dia. As refeições continuam iguais')}</small><button class="bt prim curto" id="xb" data-a="addExtra" data-d="${d}"${listaExtra().length ? '' : ' disabled'}>${t('Adicionar')}</button></div></div></nav>`;
}

// ---------- resumo do dia ----------
function vResumo(d) {
  if (!/^\d{4}-\d\d-\d\d$/.test(d || '')) d = hoje();
  const tt = totais(d), x = ver(d), saldo = tt.total - gasto(), pend = tt.refs.filter(r => !r.g.ok);
  const frase = !tt.total ? t('Nada marcado neste dia')
    : t(tt.pend ? (saldo >= 0 ? 'Com o que falta do plano, o dia fecha em {0} kcal, {1} acima do que você gasta' : 'Com o que falta do plano, o dia fecha em {0} kcal, {1} abaixo do que você gasta')
      : (saldo >= 0 ? 'O dia fechou em {0} kcal, {1} acima do que você gasta' : 'O dia fechou em {0} kcal, {1} abaixo do que você gasta'), n(tt.total), n(Math.abs(saldo)));
  const esc_ = Math.max(tt.total, gasto(), 1); let a = 0, arcos = '';
  for (const r of tt.refs.filter(r => r.g.ok)) { arcos += arco(88, a, a + r.kcal / esc_, 'var(--acc)', 18); a += r.kcal / esc_; }
  if (tt.extra) { arcos += arco(88, a, a + tt.extra / esc_, 'var(--ink)', 18); a += tt.extra / esc_; }
  if (d >= hoje()) for (const r of pend) { arcos += arco(88, a, a + r.kcal / esc_, 'var(--tint)', 18); a += r.kcal / esc_; }
  const m7 = L.media7(pesos(), d);
  return `<main class="tela"><header class="topo">${volta()}</header><h1>${estado(tt)}</h1><p class="sub">${frase}</p>
<div class="vidro painel pad"><div class="anelg"><svg viewBox="-110 -110 220 220" width="220" height="220" role="img" aria-label="${t('{0} de {1} kcal', n(tt.comido), n(tt.total))}"><g transform="rotate(-90)"><circle r="88" fill="none" stroke="var(--tom)" stroke-width="18"/>${arcos}<path d="M96 0h18" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round" transform="rotate(${gasto() / esc_ * 360})"/></g></svg>
<div class="meio"><b>${n(tt.comido)}</b><span>${t('de {0} kcal', n(tt.total))}</span></div></div>
<div class="leg">${par(`<i class="mk" style="background:var(--acc)"></i>${t('Refeições feitas, {0} de {1}', tt.nf, 6)}`, `${n(tt.feito)} kcal`)}
${tt.extra ? par(`<i class="mk" style="background:var(--ink)"></i>${x.ext.length === 1 ? t('Extra, {0}', nomeExtra(x.ext[0])) : t('Extras, {0} itens', x.ext.length)}`, `${n(tt.extra)} kcal`) : ''}
${tt.pend ? par(`<i class="mk" style="background:var(--tint)"></i>${t('Falta no plano')}`, `${n(tt.pend)} kcal`) : ''}
${par(`<i class="mk tr"></i>${t('Gasto do dia')}`, `${n(gasto())} kcal`)}</div></div>
<div class="ln solta alta">${ic(I.prot)}<span class="gr">${t('Proteína')}</span><b>${t('{0} de {1} g', n(tt.prot), n(tt.protMeta))}</b></div><div class="trilho"><i style="width:${Math.min(100, tt.prot / tt.protMeta * 100)}%"></i></div>
<a class="ln solta alta" href="#/peso">${ic(I.subida)}<span class="gr">${t('Peso, média de 7 dias')}</span><b>${m7 ? `${n(m7, 1)} kg` : t('sem pesagem')}</b>${ic(I.dir, 16)}</a></main>`;
}

// ---------- semana ----------
function vSemana(arg) {
  const h = hoje(), s0 = L.segunda(/^\d{4}-\d\d-\d\d$/.test(arg || '') ? arg : h), ds = [...Array(7)].map((_, i) => L.mais(s0, i)), pas = ds.filter(valeDia);
  const g = PLANO.refeicoes.map(r => ds.map(d => ver(d).ref[r.id]?.ok ? 1 : !valeDia(d) || d === h ? 2 : 0));
  const feitas = g.flat().filter(v => v === 1).length, pul = g.flat().filter(v => v === 0).length, total = pas.length * 6;
  const com = pas.map(d => totais(d).comido).filter(Boolean), media = com.length ? com.reduce((a, b) => a + b, 0) / com.length : 0;
  const ps = pesos(), m = L.media7(ps, ds[6] > h ? h : ds[6]), ant = L.media7(ps, L.mais(s0, -1));
  const pior = g.map((l, i) => [l.filter(v => v === 0).length, i]).sort((a, b) => b[0] - a[0])[0];
  const ajuste = pior[0] >= 2 ? AJUSTES[PLANO.refeicoes[pior[1]].id] : total && !pul && feitas ? 'Semana cheia. Repetir o que deu certo' : null;
  const nav = `<span class="nav"><a class="rd vidro alto" href="#/semana/${L.mais(s0, -7)}" aria-label="${t('Semana anterior')}">${ic(I.esq)}</a>${L.mais(s0, 7) <= h ? `<a class="rd vidro alto" href="#/semana/${L.mais(s0, 7)}" aria-label="${t('Semana seguinte')}">${ic(I.dir)}</a>` : `<span class="rd vidro alto off">${ic(I.dir)}</span>`}</span>`;
  return `<main class="tela"><div class="cab"><div class="gr"><h1>${t('Semana')}</h1><div class="fatos">${fato(I.mes, faixa(ds[0], ds[6]))}</div></div>${nav}</div>
${!total ? `<p class="vaz">${t('Esta semana é de antes de você começar. Nada para mostrar aqui')}</p>` : `<p class="num-g"><b>${t('{0} de {1} refeições', feitas, total)}</b><span>${t('{0}% do plano', Math.round(feitas / total * 100))}</span></p>
<div class="vidro painel grade" role="table"><span></span>${ds.map((d, i) => valeDia(d) ? `<a href="#/dia/${d}">${sem(i)}</a>` : `<span>${sem(i)}</span>`).join('')}
${PLANO.refeicoes.map((r, i) => `<span class="rt">${t(r.nome)}</span>${g[i].map(v => `<i class="p${v}"></i>`).join('')}`).join('')}
<b class="rt">${t('Feitas')}</b>${ds.map((d, i) => `<b>${valeDia(d) ? g.filter(l => l[i] === 1).length : ''}</b>`).join('')}</div>
<div class="fatos leg-s"><span class="fato"><i class="p1"></i>${t('Feita, {0}', feitas)}</span><span class="fato"><i class="p0"></i>${t('Pulada, {0}', pul)}</span></div>
${media ? par(t('Média por dia'), `${n(media)} kcal`, t('meta de {0}', n(totais(h).plano))) : ''}
${m ? par(t('Peso médio'), `${n(m, 1)} kg`, ant ? t('{0} kg contra a semana anterior', sinal(m - ant)) : '') : ''}
${ajuste ? `<h2>${t('Um ajuste para a próxima')}</h2><p class="serifa">${t(ajuste)}</p>` : ''}`}</main>${abas('semana')}`;
}

// ---------- mês ----------
const linha = (pts, x, y) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('');
function vMes(arg) {
  const h = hoje(), [Y, M] = (/^\d{4}-\d\d$/.test(arg || '') ? arg : h.slice(0, 7)).split('-').map(Number);
  const nd = new Date(Y, M, 0).getDate(), ds = [...Array(nd)].map((_, i) => L.iso(new Date(Y, M - 1, i + 1))), vaz = (new Date(Y, M - 1, 1).getDay() + 6) % 7;
  const c = contagens(), pas = ds.filter(valeDia), feitas = pas.reduce((s, d) => s + (c[d] || 0), 0), comp = pas.filter(d => c[d] === 6).length;
  const mes = k => L.iso(new Date(Y, M - 1 + k, 1)).slice(0, 7), ps = pesos();
  const fim = ds.at(-1) < h ? ds.at(-1) : h, jan = [...Array(28)].map((_, i) => L.mais(fim, i - 27)).filter(valeDia);
  const cur = jan.map((d, i) => [i, L.media7(ps, d)]).filter(p => p[1] != null);
  let graf = `<p class="vaz">${t('Sem pesagem neste mês. O peso entra junto com a hora de acordar')}</p>`;
  if (cur.length > 1) {
    const lo = Math.min(...cur.map(p => p[1])) - .2, hi = Math.max(...cur.map(p => p[1])) + .2, x = i => 6 + i / Math.max(1, jan.length - 1) * 290, y = v => 84 - (v - lo) / (hi - lo) * 76, u = cur.at(-1);
    graf = `<div class="vidro painel pad"><svg class="graf" viewBox="0 0 342 92" role="img" aria-label="${t('Peso, média de 7 dias')}"><path d="M6 8h296M6 84h296" stroke="var(--hair)"/><path d="${linha(cur, x, y)}" fill="none" stroke="var(--acc)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(u[0])}" cy="${y(u[1])}" r="3.5" fill="var(--acc)"/><text x="338" y="12" text-anchor="end">${n(hi, 1)}</text><text x="338" y="88" text-anchor="end">${n(lo, 1)}</text></svg></div>`;
  }
  const r = L.ritmo(ps, h), cls = v => v === 6 ? 'c3' : v >= 4 ? 'c2' : v ? 'c1' : '';
  return `<main class="tela"><div class="cab"><div class="gr"><h1>${cap(fmt({ month: 'long', ...(Y !== new Date().getFullYear() && { year: 'numeric' }) }, new Date(Y, M - 1, 1)))}</h1>
<div class="fatos col">${pas.length ? fato(I.ok, t('{0}% do plano', Math.round(feitas / (pas.length * 6) * 100))) + fato(I.mes, t('{0} de {1} dias completos', comp, pas.length)) : ''}</div></div>
<span class="nav"><a class="rd vidro alto" href="#/mes/${mes(-1)}" aria-label="${t('Mês anterior')}">${ic(I.esq)}</a>${mes(1) <= h.slice(0, 7) ? `<a class="rd vidro alto" href="#/mes/${mes(1)}" aria-label="${t('Mês seguinte')}">${ic(I.dir)}</a>` : `<span class="rd vidro alto off">${ic(I.dir)}</span>`}</span></div>
<div class="vidro painel cal">${[...Array(7)].map((_, i) => `<span class="cs">${sem(i)}</span>`).join('')}${'<span></span>'.repeat(vaz)}${ds.map((d, i) => valeDia(d) ? `<a href="#/dia/${d}" class="${cls(c[d] || 0)}${d === h ? ' hj' : ''}" aria-label="${dataCurta(d)}, ${t('{0} de {1} refeições', c[d] || 0, 6)}">${i + 1}</a>` : `<span class="fut">${i + 1}</span>`).join('')}</div>
<div class="fatos leg-s"><span class="fato"><i class="c3"></i>${t('Completo')}</span><span class="fato"><i class="c2"></i>${t('4 ou 5')}</span><span class="fato"><i class="c1"></i>${t('Até 3')}</span></div>
<h2>${t('Peso, média de 7 dias')}<span class="h2v">${cur.length ? `${n(cur.at(-1)[1], 1)} kg` : ''}</span></h2>${graf}
${r ? `<a class="ln solta alta" href="#/peso"><span class="gr serifa">${t('No ritmo atual, {0} kg em {1}', n(r.agora + r.semana * 4, 1), dataCurta(L.mais(h, 28)))}</span>${ic(I.dir, 16)}</a>` : `<a class="ln solta alta" href="#/peso"><span class="gr">${t('Estimativa de peso')}</span>${ic(I.dir, 16)}</a>`}</main>${abas('mes')}`;
}

// ---------- estimativa de peso ----------
function vPeso() {
  const h = hoje(), ps = pesos(), r = L.ritmo(ps, h), x0 = ver(h);
  const plano = (PLANO.refeicoes.reduce((s, x) => s + x.kcal + x.itens.reduce((a, i) => a + (i.f2 ? i.kcal : 0), 0), 0) - gasto()) * 7 / KCAL_KG;
  const campo = `<label class="ln solta">${ic(I.subida)}<span class="gr">${t('Peso de hoje')}</span><input class="ti" inputmode="decimal" data-c="pesoHoje" placeholder="0,0" value="${x0.peso ? n(x0.peso, 1) : ''}" aria-label="${t('Peso de hoje')}"><span class="un">kg</span></label>`;
  if (!r) {
    const com = Object.keys(S.dias).filter(d => d < h).map(d => totais(d).comido).filter(Boolean), kc = com.length >= 3 ? (com.reduce((a, b) => a + b, 0) / com.length - gasto()) * 7 / KCAL_KG : null;
    return `<main class="tela"><header class="topo">${volta()}</header><h1>${t('Estimativa de peso')}</h1><p class="sub">${t('Faltam pesagens. Anote o peso ao acordar em 4 dias ao longo de uma semana e a estimativa aparece aqui')}</p>
<div class="vidro painel">${campo}</div>${par(t('Pesagens até aqui'), String(ps.length))}
${kc != null ? par(t('Pela comida anotada'), `${sinal(kc, 2)} kg`, t('por semana')) : ''}${par(t('Com o plano completo todo dia'), `${sinal(plano, 2)} kg`, t('por semana'))}</main>`;
  }
  const pts = ps.map(([d, kg]) => [-L.entre(d, h), kg]).filter(p => p[0] > -28), med = [...Array(28)].map((_, i) => [i - 27, L.media7(ps, L.mais(h, i - 27))]).filter(p => p[1] != null);
  const proj = k => r.agora + r.semana * k, inc = .075, vals = [...pts.map(p => p[1]), proj(4) + inc * 4, proj(4) - inc * 4, r.agora], lo = Math.min(...vals) - .2, hi = Math.max(...vals) + .2;
  const x = dd => 6 + (dd + 28) / 56 * 290, y = v => 152 - (v - lo) / (hi - lo) * 140;
  const sit = r.semana < .13 ? t('abaixo do plano, que é de 0,13 a 0,27') : r.semana > .27 ? t('acima do plano, que é de 0,13 a 0,27') : t('dentro do plano, 0,13 a 0,27');
  const marca = k => par(t('Em {0} semanas', k), `${n(proj(k), 1)} kg`, `${dataCurta(L.mais(h, k * 7))}, ${t('{0} a {1}', n(proj(k) - inc * k, 1), n(proj(k) + inc * k, 1))}`);
  return `<main class="tela"><header class="topo">${volta()}</header><h1>${t('Estimativa de peso')}</h1>
<p class="num-g"><b>${n(proj(4), 1)} kg</b><span>${t('em {0}', dataCurta(L.mais(h, 28)))}</span></p>
<div class="fatos col">${fato(I.subida, t('{0} kg por semana', sinal(r.semana)))}${fato(I.ok, sit)}</div>
<div class="vidro painel pad"><svg class="graf" viewBox="0 0 342 172" role="img" aria-label="${t('Peso até hoje e estimativa para 4 semanas')}">
<path d="M6 12h296M6 152h296" stroke="var(--hair)"/><path d="M${x(0)} 6V158" stroke="var(--hair)" stroke-dasharray="2 3"/>
<path d="M${x(0)} ${y(r.agora)}L${x(28)} ${y(proj(4) + inc * 4)}L${x(28)} ${y(proj(4) - inc * 4)}Z" fill="var(--tint)" opacity=".7"/>
${pts.map(p => `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="2" fill="var(--mid)"/>`).join('')}
${med.length > 1 ? `<path d="${linha(med, x, y)}" fill="none" stroke="var(--acc)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
<path d="M${x(0)} ${y(r.agora)}L${x(28)} ${y(proj(4))}" stroke="var(--acc)" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/><circle cx="${x(28)}" cy="${y(proj(4))}" r="4" fill="var(--bg)" stroke="var(--acc)" stroke-width="2"/>
<text x="338" y="16" text-anchor="end">${n(hi, 1)}</text><text x="338" y="156" text-anchor="end">${n(lo, 1)}</text><text x="${x(0)}" y="170" text-anchor="middle">${t('hoje')}</text></svg>
<div class="fatos leg-s"><span class="fato"><i class="c2"></i>${t('Peso do dia')}</span><span class="fato"><i class="c3"></i>${t('Média de 7 dias')}</span><span class="fato"><i class="c1"></i>${t('Faixa da estimativa')}</span></div></div>
${marca(4)}${marca(8)}${marca(12)}${par(t('Com o plano completo todo dia'), `${sinal(plano, 2)} kg`, t('por semana'))}
<div class="vidro painel sep">${campo}</div><p class="obs">${t('Calculado pelas pesagens das últimas 3 semanas. Um dia fora não muda a linha')}</p></main>`;
}

// ---------- marcos ----------
const ROTULO = { 3: '3 dias', 7: '1 semana', 14: '2 semanas', 21: '3 semanas', 30: '30 dias' };
function vMarcos() {
  const h = hoje(), c = contagens(), s = L.sequencia(c, h, MIN), s0 = L.segunda(h), prox = MARCOS.find(m => m > s.atual), ps = pesos();
  const falta = Math.max(0, MIN - (c[h] || 0)), ant = [...MARCOS].reverse().find(m => m <= s.atual) || 0;
  const semana = [...Array(7)].map((_, i) => { const d = L.mais(s0, i), ok = (c[d] || 0) >= MIN; return `<span class="${ok ? 'ok' : d === h ? 'hj' : d > h ? 'fu' : 'no'}">${ok ? ic(I.check, 18, 2.2) : L.deIso(d).getDate()}</span>`; }).join('');
  const m7 = L.media7(ps, h), ini = ps.length ? L.media7(ps, L.mais(ps[0][0], 6)) : null, ganho = m7 && ini ? m7 - ini : 0;
  const nRef = Object.values(c).reduce((a, b) => a + b, 0), sems = {}; for (const [d, v] of Object.entries(c)) sems[L.segunda(d)] = (sems[L.segunda(d)] || 0) + v;
  const melhorSem = Math.max(0, ...Object.values(sems));
  const outro = (i, nome, sub, ok) => `<div class="ln it">${ic(i)}<span class="gr"><b>${t(nome)}</b><small>${sub}</small></span><span class="ck" aria-pressed="${ok}">${ic(I.check, 16, 2.2)}</span></div>`;
  return `<main class="tela"><header class="topo">${volta()}</header><h1 class="ci">${ic(I.ramo, 28)}${s.atual === 1 ? t('1 dia seguido') : t('{0} dias seguidos', s.atual)}</h1>
<div class="fatos col">${s.melhor ? fato(I.ok, s.atual && s.atual >= s.melhor ? t('melhor sequência até aqui') : t('melhor sequência, {0}', nDias(s.melhor))) : ''}${s.desde ? fato(I.mes, t('desde {0}', dataCurta(s.desde))) : ''}</div>
<div class="vidro painel pad"><div class="sem7 rot">${[...Array(7)].map((_, i) => `<span>${sem(i)}</span>`).join('')}</div><div class="sem7">${semana}</div></div>
${aviso(falta === 1 ? t('O dia conta com {0} refeições ou mais. Hoje falta 1', MIN) : falta ? t('O dia conta com {0} refeições ou mais. Hoje faltam {1}', MIN, falta) : t('O dia conta com {0} refeições ou mais. Hoje já contou', MIN))}
${prox ? `<h2>${t('Próximo marco, {0}', t(ROTULO[prox]))}<span class="h2v">${t('faltam {0}', nDias(prox - s.atual))}</span></h2><div class="trilho"><i style="width:${(s.atual - ant) / (prox - ant) * 100}%"></i></div>` : `<h2>${t('Todos os marcos de sequência alcançados')}</h2>`}
<div class="tiles">${MARCOS.map(m => { const ok = S.marcos.includes(m) || s.melhor >= m; return ok ? `<button class="ok" data-a="verMarco" data-k="${m}" aria-label="${t('Rever o marco de {0}', t(ROTULO[m]))}"><b>${m}</b><small>${t(ROTULO[m])}</small></button>` : `<span class="${m === prox ? 'px' : 'tr'}"><b>${m === prox ? m : ic(I.lock, 18)}</b><small>${t(ROTULO[m])}</small></span>`; }).join('')}</div>
<h2>${t('Outros marcos')}</h2><div class="vidro painel">
${outro(I.subida, 'Primeiro meio quilo', ini ? t('{0} kg desde a primeira semana', sinal(ganho)) : t('conta pela média de 7 dias'), ganho >= .5)}
${outro(I.subida, 'Primeiro quilo', t('conta pela média de 7 dias'), ganho >= 1)}
${outro(I.hoje, '100 refeições feitas', t('{0} até aqui', nRef), nRef >= 100)}
${outro(I.ok, 'Semana completa, 42 de 42', t('a melhor até aqui foi {0}', melhorSem), melhorSem >= 42)}</div></main>`;
}
function vMarco(m) {
  const h = hoje(), c = contagens(), rnd = i => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  let raios = ''; for (let i = 0; i < 16; i += 2) { const a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8; raios += `<polygon points="0,0 ${(1100 * Math.cos(a)).toFixed(0)},${(1100 * Math.sin(a)).toFixed(0)} ${(1100 * Math.cos(b)).toFixed(0)},${(1100 * Math.sin(b)).toFixed(0)}" fill="#fff" opacity="${i % 4 ? .04 : .07}"/>`; }
  let parts = ''; for (let i = 1; i <= 20; i++) { const a = rnd(i) * 6.283, ds = 110 + rnd(i + 40) * 170, px = Math.cos(a) * ds, py = Math.sin(a) * ds * .9, tm = [4, 6, 8, 10][Math.floor(rnd(i + 80) * 4)]; parts += `<span class="m-est" style="left:calc(50% + ${px.toFixed(0)}px);top:calc(36% + ${py.toFixed(0)}px);--x0:${(-px).toFixed(0)}px;--y0:${(-py).toFixed(0)}px;animation-delay:${(1.35 + rnd(i + 9) * .25).toFixed(2)}s"><i style="width:${tm}px;height:${tm}px;opacity:${(.35 + rnd(i + 3) * .55).toFixed(2)};animation-delay:${(rnd(i + 5) * 2).toFixed(1)}s"></i></span>`; }
  const ds = [...Array(7)].map((_, i) => L.mais(h, i - 6));
  return `<main class="marco" role="dialog" aria-label="${t('Marco de {0}', t(ROTULO[m]))}"><div class="m-raios" aria-hidden="true"><svg viewBox="-1100 -1100 2200 2200">${raios}</svg></div><div aria-hidden="true">${parts}</div>
<svg class="m-ramo" aria-hidden="true" width="88" height="96" viewBox="0 0 88 96"><path class="m-haste" d="M44 92V30" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/>${RAMO.map((p, i) => `<path class="m-folha" d="${p}" fill="#fff" style="transform-origin:44px ${[76, 64, 52, 40, 30][i]}px;animation-delay:${.45 + i * .1}s"/>`).join('')}</svg>
<div class="m-num"><span class="m-sai" aria-hidden="true">${m - 1}</span><span class="m-vem">${m}</span></div>
<h1 class="m-sobe" style="animation-delay:1.9s">${t('dias seguidos')}</h1><p class="m-sobe" style="animation-delay:2.05s">${t('Marco de {0}', t(ROTULO[m]))}</p>
<div class="m-pe"><div class="sem7 rot m-sobe" style="animation-delay:2.2s">${ds.map(d => `<span>${sem((L.deIso(d).getDay() + 6) % 7)}</span>`).join('')}</div>
<div class="m-faixa m-sobe" style="animation-delay:2.2s">${ds.map((d, i) => `<span>${(c[d] || 0) >= MIN ? `<i class="m-pop${i === 6 ? ' ult' : ''}" style="animation-delay:${(2.4 + i * .12).toFixed(2)}s">${ic(I.check, 20, 2.2)}</i>` : ''}</span>`).join('')}</div>
<button class="bt m-sobe" style="animation-delay:2.6s" data-a="fecharMarco">${t('Continuar')}</button></div></main>`;
}

// ---------- ajustes ----------
function vConfig() {
  const row = (i, rot, dir) => `<div class="ln">${ic(i)}<span class="gr">${t(rot)}</span>${dir}</div>`, val = x => `<span class="vl2">${x}</span>`;
  const tm = TEMAS.find(x => x[0] === S.tema);
  return `<main class="tela"><header class="topo">${volta()}</header><h1>${t('Ajustes')}</h1>
<h2>${t('Conta')}</h2><div class="vidro painel"><div class="ln"><img class="avatar p" src="${CONTA.foto}" alt="" width="36" height="36"><b class="gr">${esc(CONTA.nome)}</b></div>
<label class="ln">${ic(I.mes)}<span class="gr">${t('Idade')}</span><input class="ti" inputmode="numeric" data-c="idadeConta" placeholder="0" value="${S.perfil?.idade || ''}" aria-label="${t('Idade')}"><span class="un">${t('anos')}</span></label>
<button class="ln" data-a="bloquear">${ic(I.lock)}<span class="gr">${t('Bloquear agora')}</span></button></div>
<h2>${t('Aparência')}</h2><div class="vidro painel"><div class="ln col2">${ic(I.tema)}<span class="gr">${t('Tema')}</span>${val(t(tm[1]))}</div><div class="ln sem-l">${temas()}</div>
${row(I.sol, 'Modo', segm('modo', S.modo, [['claro', 'Claro'], ['escuro', 'Escuro'], ['auto', 'Auto']]))}
<label class="ln">${ic(I.globo)}<span class="gr">${t('Idioma')}</span>${bandeira(S.lang, 22)}<select class="sl" data-c="idioma" aria-label="${t('Idioma')}">${LINGUAS.map(([k, l]) => `<option value="${k}"${k === S.lang ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
<h2>${t('Plano')}</h2><div class="vidro painel">${row(I.hoje, 'Dieta', val(t('Versão {0}, {1}', PLANO.versao, dataCurta(PLANO.data))))}${row(I.kcal, 'Meta do dia', val(`${n(totais(hoje()).plano)} kcal`))}${row(I.treino, 'Gasto estimado', val(`${n(gasto())} kcal`))}${row(I.ramo, 'Sequência conta com', val(t('{0} refeições', MIN)))}</div>
<h2>${t('Aparelho')}</h2><div class="vidro painel"><a class="ln" href="#/instalar">${ic(I.celular)}<span class="gr">${t('Instalar no iPhone')}</span>${val(instalado() ? t('Instalado') : t('Ver como'))}${ic(I.dir, 16)}</a></div>
<h2>${t('Dados')}</h2><div class="vidro painel"><button class="ln" data-a="exportar">${ic(I.enviar)}<span class="gr">${t('Guardar uma cópia')}</span>${ic(I.dir, 16)}</button>
<label class="ln">${ic(I.pasta)}<span class="gr">${t('Restaurar de uma cópia')}</span>${ic(I.dir, 16)}<input type="file" accept="application/json,.json" hidden data-c="importar"></label>
<button class="ln perigo" data-a="apagar">${ic(I.lixo)}<span class="gr">${t('Apagar tudo')}</span></button></div>
<p class="obs">${t('Versão {0}. Tudo fica guardado só neste aparelho. A cópia não leva as fotos', '1.0')}</p></main>`;
}

// ---------- entrada de dados de fora ----------
// Tudo que vem do armazenamento ou de uma cópia restaurada passa por aqui: só fica o que tem o formato esperado.
// Campo novo no estado precisa entrar nesta função, senão some ao reabrir.
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/, DATA = /^\d{4}-\d\d-\d\d$/;
function limpar(o) {
  const s = novo(), tx = (v, m) => typeof v === 'string' ? v.slice(0, m) : '', obj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(o)) return s;
  s.lang = LINGUAS.some(l => l[0] === o.lang) ? o.lang : null;
  s.tema = TEMAS.some(x => x[0] === o.tema) ? o.tema : 'salvia';
  s.modo = MODOS.some(m => m[0] === o.modo) ? o.modo : 'auto';
  s.pronto = o.pronto === true && !!s.lang; s.semInstalar = o.semInstalar === true;
  s.marcos = Array.isArray(o.marcos) ? MARCOS.filter(m => o.marcos.includes(m)) : [];
  for (const [d, x] of Object.entries(obj(o.dias) ? o.dias : {})) {
    if (!DATA.test(d) || !obj(x)) continue;
    const y = s.dias[d] = vazio(); y.nota = tx(x.nota, 2000);
    for (const r of PLANO.refeicoes) {
      const g = obj(x.ref) && x.ref[r.id]; if (!obj(g)) continue;
      const z = y.ref[r.id] = {};
      if (g.ok === true) z.ok = true; if (g.liq === true) z.liq = true; if (HORA.test(g.at)) z.at = g.at; if (tx(g.nota, 500)) z.nota = tx(g.nota, 500);
      if (obj(g.troca)) z.troca = Object.fromEntries(Object.entries(g.troca).filter(([k, v]) => /^\d$/.test(k) && Number.isInteger(v) && v >= 0 && v < 9));
    }
    y.ext = (Array.isArray(x.ext) ? x.ext : []).filter(e => obj(e) && tx(e.nome, 40).trim() && +e.kcal > 0 && +e.kcal < 5000 && HORA.test(e.at)).slice(0, 50)
      .map(e => ({ nome: tx(e.nome, 40), kcal: Math.round(+e.kcal), qtd: Math.min(20, Math.max(1, Math.round(+e.qtd) || 1)), at: e.at }));
    if (HORA.test(x.acordou)) y.acordou = x.acordou; if (HORA.test(x.treinoAt)) y.treinoAt = x.treinoAt; if (typeof x.treino === 'boolean') y.treino = x.treino;
    if (Array.isArray(x.h) && x.h.length === 6 && x.h.every(Number.isFinite)) y.h = x.h.map(Math.round);
    if (x.perguntado === true) y.perguntado = true;
    const kg = lerPeso(x.peso); if (kg) y.peso = kg;
  }
  if (obj(o.perfil) && lerIdade(o.perfil.idade)) s.perfil = { idade: lerIdade(o.perfil.idade), peso: lerPeso(o.perfil.peso) };
  s.inicio = DATA.test(o.inicio) ? o.inicio : s.pronto ? Object.keys(s.dias).sort()[0] || hoje() : null;
  return s;
}

// ---------- rotas e desenho ----------
const rota = () => { const [, v = '', a, b] = location.hash.split('/'); return { v, a, b }; };
const ir = h => { if (location.hash === h) render(); else location.hash = h; };
const mq = matchMedia('(prefers-color-scheme: dark)');
function tema() {
  const e = document.documentElement, tm = TEMAS.find(x => x[0] === S.tema) || TEMAS[0];
  e.style.setProperty('--c1', tm[2]); e.style.setProperty('--c2', tm[3]);
  e.classList.toggle('escuro', S.modo === 'escuro' || (S.modo === 'auto' && mq.matches));
  e.lang = loc();
}
function render() {
  tema();
  const r = rota(), h = hoje();
  let html, tela = r.v + (r.a || '') + (r.b || ''), pos;
  if (iphone() && !instalado() && !S.semInstalar) html = vInstalar(true), tela = 'porta';
  else if (!U.livre) html = vEntrar(), tela = 'entrar';
  else if (!S.pronto) html = U.passo === 3 ? vPerfil() : U.passo === 2 ? vAparencia() : vIdioma(), tela = 'ini' + U.passo;
  else if (U.marco) html = vMarco(U.marco), tela = 'marco';
  else if (U.montando) html = vMontando(), tela = 'montando';
  else if (r.v === 'manha' || (!r.v && !ver(h).perguntado)) html = vManha(), tela = 'manha', pos = posManha;
  else if (r.v === 'refeicao') html = vRefeicao(r.a, r.b), pos = () => mostrarFoto(`${r.a}:${r.b}`);
  else if (r.v === 'extras') html = vExtras(valeDia(r.a || '') ? r.a : h), pos = filtrar;
  else if (r.v === 'dia' && /^\d{4}-\d\d-\d\d$/.test(r.a || '') && valeDia(r.a)) html = vDia(r.a);
  else html = ({ semana: () => vSemana(r.a), mes: () => vMes(r.a), resumo: () => vResumo(r.a), peso: vPeso, marcos: vMarcos, config: vConfig, instalar: () => vInstalar(false) }[r.v] || (() => vDia(h)))();
  if (r.v !== 'manha' && tela !== 'manha') U.manha = null;
  if (r.v !== 'extras') U.extra = null;
  if (tela !== U.tela) { U.aberto = r.v === 'refeicao' ? U.aberto : null; }
  $('#app').innerHTML = html;
  if (tela !== U.tela) { scrollTo(0, 0); U.tela = tela; }
  $('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
  pos?.();
}
function posManha() {
  const el = $('#roda'), M = U.manha; if (!el) return;
  const marca = () => { const i = Math.round(el.scrollTop / 56); [...el.children].forEach((c, k) => c.classList.toggle('s', k === i)); return i; };
  el.scrollTop = (M.ac - 240) / 15 * 56; marca();
  el.addEventListener('scroll', () => { M.ac = 240 + marca() * 15; const ta = $('#ta'); if (ta && !M.ta) ta.value = L.emHora(M.ac + 630); }, { passive: true });
}
function filtrar() {
  const q = (U.extra?.busca || '').trim().toLowerCase();
  document.querySelectorAll('#xl [data-nome]').forEach(el => { el.hidden = !!q && !el.dataset.nome.includes(q); });
}
function mostrarFoto(k) {
  idb('readonly', s => s.get(k)).then(b => { const f = $('#foto'); if (b && f) { f.querySelector('img').src = URL.createObjectURL(b); f.hidden = false; } }).catch(() => {});
}
async function guardarFoto(arq, k) {
  try {
    const bmp = await createImageBitmap(arq), e = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * e), height: Math.round(bmp.height * e) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .82));
    await idb('readwrite', s => s.put(blob, k)); mostrarFoto(k);
  } catch { alert(t('Não deu para ler a foto. Tente outra.')); }
}
function checarMarco() {
  const s = L.sequencia(contagens(), hoje(), MIN);
  if (s.hojeConta && MARCOS.includes(s.atual) && !S.marcos.includes(s.atual)) { S.marcos.push(s.atual); U.marco = s.atual; }
}
function marcar(d, id, vai) {
  const g = reg(d, id); g.ok = vai ?? !g.ok;
  if (g.ok && !g.at) { const pl = horasDia(d)[PLANO.refeicoes.findIndex(r => r.id === id)]; g.at = d === hoje() && Math.abs(L.emMin(agora()) - pl % 1440) <= 120 ? agora() : L.emHora(pl); }
  if (g.ok) checarMarco();
  salvar();
}

// ---------- ações ----------
const A = {
  voltar() { history.length > 1 ? history.back() : ir('#/'); },
  lang(el) { S.lang = el.dataset.k; salvar(); render(); },
  passo(el) { U.passo = +el.dataset.k; render(); },
  tema(el) { S.tema = el.dataset.k; salvar(); render(); },
  modo(el) { S.modo = el.dataset.k; salvar(); render(); },
  comecar() {
    if (!perfilOk()) return;
    S.perfil = { idade: lerIdade(U.perfil.idade), peso: lerPeso(U.perfil.peso) }; U.perfil = null;
    S.pronto = true; S.inicio ||= hoje(); salvar(); navigator.storage?.persist?.(); ir('#/');
  },
  bloquear() { U.livre = false; try { sessionStorage.removeItem(CHAVE + '-livre'); } catch { /* sem sessão */ } render(); },
  semInstalar() { S.semInstalar = true; salvar(); render(); },
  async copiar(el) { try { await navigator.clipboard.writeText(location.origin + location.pathname); el.textContent = t('Endereço copiado'); } catch { prompt(t('Copie o endereço'), location.origin + location.pathname); } },
  treino(el) { U.manha.tr = el.dataset.k === '1'; render(); },
  montar() {
    const M = U.manha, d = dia(hoje()), ta = M.tr ? (M.ta || L.emHora(M.ac + 630)) : null;
    // treino depois da meia-noite conta no mesmo dia; treino antes de acordar não mexe nos horários
    let tm = ta ? L.emMin(ta) : null; if (tm != null && tm < M.ac) tm = tm + 1440 <= M.ac + 900 ? tm + 1440 : null;
    Object.assign(d, { acordou: L.emHora(M.ac), treino: M.tr, treinoAt: ta, h: L.horarios(M.ac, tm), perguntado: true });
    const kg = lerPeso(M.peso); if (kg) d.peso = kg;
    salvar(); U.montando = true; U.manha = null; render();
  },
  pular() { dia(hoje()).perguntado = true; salvar(); U.manha = null; ir('#/'); },
  verDia() { U.montando = false; ir('#/'); },
  marcar(el) { marcar(el.dataset.d, el.dataset.id); render(); },
  feita(el) { const { d, id } = el.dataset, era = ver(d).ref[id]?.ok; marcar(d, id, !era); if (era || U.marco) render(); else A.voltar(); },
  liq(el) { const g = reg(el.dataset.d, el.dataset.id); g.liq = !g.liq; U.aberto = null; salvar(); render(); },
  abrir(el) { U.aberto = U.aberto === +el.dataset.i ? null : +el.dataset.i; render(); },
  trocar(el) { const g = reg(el.dataset.d, el.dataset.id), k = +el.dataset.k; g.troca ||= {}; if (k < 0) delete g.troca[el.dataset.i]; else g.troca[el.dataset.i] = k; U.aberto = null; salvar(); render(); },
  tirarFoto(el) { if (confirm(t('Apagar a foto deste prato?'))) idb('readwrite', s => s.delete(el.dataset.k)).then(render); },
  tirarExtra(el) { dia(el.dataset.d).ext.splice(+el.dataset.i, 1); salvar(); render(); },
  mx(el) { const q = U.extra.q; q[el.dataset.i] = Math.min(20, (q[el.dataset.i] || 0) + 1); render(); },
  mn(el) { const q = U.extra.q; q[el.dataset.i] = Math.max(0, (q[el.dataset.i] || 0) - 1); render(); },
  outro() { U.extra.outro = { nome: '', kcal: '' }; render(); $('[data-c=outroNome]')?.focus(); },
  addExtra(el) { const l = listaExtra(); if (!l.length) return; dia(el.dataset.d).ext.push(...l.map(e => ({ ...e, at: U.extra.hora }))); U.extra = null; salvar(); A.voltar(); },
  fecharMarco() { U.marco = null; ir('#/marcos'); },
  verMarco(el) { U.marco = +el.dataset.k; render(); },
  async exportar() {
    const arq = new File([JSON.stringify(S)], `beref-${hoje()}.json`, { type: 'application/json' });
    try { if (navigator.canShare?.({ files: [arq] })) return await navigator.share({ files: [arq] }); } catch (e) { if (e.name === 'AbortError') return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(arq), download: arq.name }); a.click(); URL.revokeObjectURL(a.href);
  },
  apagar() {
    if (!confirm(t('Apagar todas as refeições, pesagens, anotações e fotos deste aparelho? Não dá para desfazer.'))) return;
    const semInstalar = S.semInstalar; S = { ...novo(), semInstalar }; U.passo = 1; salvar(); idb('readwrite', s => s.clear()).catch(() => {}); ir('#/');
  },
};
// campos: salvam sem redesenhar a tela, para não perder o foco
const C = {
  notaDia(el) { dia(el.dataset.d).nota = el.value; salvar(); },
  notaRef(el) { reg(el.dataset.d, el.dataset.id).nota = el.value; salvar(); },
  horaRef(el) { if (el.value) { reg(el.dataset.d, el.dataset.id).at = el.value; salvar(); } },
  foto(el) { if (el.files[0]) guardarFoto(el.files[0], el.dataset.k); el.value = ''; },
  peso(el) { U.manha.peso = el.value; },
  treinoAt(el) { U.manha.ta = el.value || null; },
  pesoHoje(el) { const kg = lerPeso(el.value), d = dia(hoje()); if (kg) d.peso = kg; else if (!el.value.trim()) delete d.peso; else return; salvar(); render(); },
  horaExtra(el) { if (el.value) U.extra.hora = el.value; },
  busca(el) { U.extra.busca = el.value; filtrar(); },
  outroNome(el) { U.extra.outro.nome = el.value; atualizaExtra(); },
  outroKcal(el) { U.extra.outro.kcal = el.value; atualizaExtra(); },
  idioma(el) { S.lang = el.value; salvar(); render(); },
  idade(el) { U.perfil.idade = el.value; $('#pb').disabled = !perfilOk(); },
  pesoPerfil(el) { U.perfil.peso = el.value; $('#pb').disabled = !perfilOk(); },
  idadeConta(el) { const i = lerIdade(el.value); if (i) { S.perfil = { peso: null, ...S.perfil, idade: i }; salvar(); } render(); },
  async importar(el) {
    const arq = el.files[0]; el.value = ''; if (!arq) return;
    try {
      const o = JSON.parse(await arq.text());
      if (!o || typeof o.dias !== 'object' || Array.isArray(o.dias)) throw 0;
      if (!confirm(t('Trocar o que está neste aparelho pelo que está na cópia?'))) return;
      S = { ...limpar(o), semInstalar: S.semInstalar }; salvar(); ir('#/');
    } catch { alert(t('Este arquivo não é uma cópia do beREF.')); }
  },
};
function atualizaExtra() { const a = $('#xr'), b = $('#xb'); if (a) a.innerHTML = resumoExtra(); if (b) b.disabled = !listaExtra().length; }

document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (el && !el.disabled) A[el.dataset.a]?.(el, e); });
document.addEventListener('change', e => { const el = e.target.closest('[data-c]'); if (el && !('vivo' in el.dataset)) C[el.dataset.c]?.(el); });
document.addEventListener('input', e => { const el = e.target.closest('[data-vivo]'); if (el) C[el.dataset.c]?.(el); });
addEventListener('hashchange', render);
mq.addEventListener('change', render);
document.addEventListener('submit', async e => {
  e.preventDefault(); if (e.target.dataset.f !== 'entrar') return;
  const i = $('#senha'), b = $('#eb'); if (!i.value) return i.focus();
  b.disabled = true; let ok = false;
  try { ok = await confere(i.value); } catch { /* sem crypto: fica trancado */ }
  if (ok) { try { sessionStorage.setItem(CHAVE + '-livre', '1'); } catch { /* sem sessão */ } U.livre = true; return render(); }
  b.disabled = false; i.value = ''; $('#erro').textContent = t('Senha incorreta. Tente de novo'); i.focus();
});
// volta a pedir a senha depois de 10 minutos fora do app
let saiu = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { saiu = Date.now(); return; }
  if (U.livre && saiu && Date.now() - saiu > 6e5) return A.bloquear();
  if (!document.activeElement?.matches('input,textarea,select')) render();
});
try { S = limpar(JSON.parse(localStorage.getItem(CHAVE))); } catch { /* estado ilegível: começa do zero */ }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
render();

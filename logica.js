// Contas puras do beREF: datas, horários das refeições, sequência e ritmo de peso. Testadas em teste.mjs.
const p2 = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const deIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const mais = (s, n) => { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const entre = (a, b) => Math.round((deIso(b) - deIso(a)) / 864e5);
export const segunda = s => mais(s, -((deIso(s).getDay() + 6) % 7));
export const emMin = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
export const emHora = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${p2(Math.floor(m / 60))}:${p2(m % 60)}`; };

// Seis refeições a partir da hora de acordar (minutos). Com treino: a refeição anterior vai para 90 min antes
// e a seguinte fica entre 1h45 e 3h depois do início, mantendo 2h30 entre as demais.
export function horarios(acordou, treino) {
  const base = [30, 180, 360, 540, 735, 900].map(o => acordou + o);
  if (treino == null) return base;
  const t = [...base];
  let pre = t.findLastIndex(x => x <= treino - 60);
  if (pre > 0) t[pre] = Math.max(t[pre - 1] + 120, treino - 90);
  if (pre < 0) pre = 0;
  const pos = pre + 1;
  if (pos < 6) t[pos] = Math.min(Math.max(base[pos], treino + 105), treino + 180);
  for (let j = pos + 1; j < 6; j++) t[j] = Math.max(base[j], t[j - 1] + 150);
  return t;
}

// conta: { 'aaaa-mm-dd': refeições feitas }. Hoje só entra na sequência depois de bater o mínimo.
export function sequencia(conta, hoje, minimo = 4) {
  const ok = d => (conta[d] || 0) >= minimo;
  const hojeConta = ok(hoje);
  let atual = 0, d = hojeConta ? hoje : mais(hoje, -1);
  while (ok(d)) { atual++; d = mais(d, -1); }
  let melhor = 0, run = 0;
  const datas = Object.keys(conta).sort();
  if (datas.length) for (let x = datas[0]; x <= hoje; x = mais(x, 1)) { run = ok(x) ? run + 1 : 0; melhor = Math.max(melhor, run); }
  return { atual, melhor, hojeConta, desde: atual ? mais(d, 1) : null };
}

// pesos: [['aaaa-mm-dd', kg]]. Média dos 7 dias que terminam em `ate`.
export function media7(pesos, ate) {
  const v = pesos.filter(([d]) => { const n = entre(d, ate); return n >= 0 && n < 7; }).map(p => p[1]);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// Reta de mínimos quadrados das últimas 3 semanas. Pede 4 pesagens espalhadas por 6 dias ou mais.
export function ritmo(pesos, hoje, janela = 21) {
  const p = pesos.map(([d, kg]) => [-entre(d, hoje), kg]).filter(([x]) => x <= 0 && x > -janela);
  const xs = p.map(a => a[0]);
  if (p.length < 4 || Math.max(...xs) - Math.min(...xs) < 6) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / p.length, my = p.reduce((a, b) => a + b[1], 0) / p.length;
  const inc = p.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / p.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  return { semana: inc * 7, agora: my - inc * mx };
}

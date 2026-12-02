// node teste.mjs
import assert from 'node:assert/strict';
import * as L from './logica.js';
import { PLANO, LIQUIDA, EXTRAS, AJUSTES, DIC } from './dados.js';
import { readFileSync } from 'node:fs';

const h = a => a.map(L.emHora).join(' ');
assert.equal(h(L.horarios(420, null)), '07:30 10:00 13:00 16:00 19:15 22:00');
assert.equal(h(L.horarios(420, 1050)), '07:30 10:00 13:00 16:00 19:15 22:00', 'treino 17:30 mantém o desenho');
assert.equal(h(L.horarios(420, 570)), '07:30 11:15 13:45 16:15 19:15 22:00', 'treino cedo empurra o lanche');
assert.equal(h(L.horarios(420, 1260)), '07:30 10:00 13:00 16:00 19:30 22:45', 'treino à noite');
for (const t of [null, 400, 570, 900, 1050, 1260, 1400]) { const x = L.horarios(420, t); assert.ok(x.every((v, i) => !i || v - x[i - 1] >= 120), `intervalo curto com treino ${t}`); }

{ const x = L.horarios(840, 1470); assert.ok(x.every((v, i) => !i || v - x[i - 1] >= 120), 'acordar às 14:00 com treino depois da meia-noite'); assert.equal(h(x), '14:30 17:00 20:00 23:00 02:15 05:00'); }

const c = { '2026-11-28': 6, '2026-11-29': 4, '2026-11-30': 5, '2026-12-01': 3, '2026-12-02': 4 };
assert.deepEqual(L.sequencia(c, '2026-12-02'), { atual: 1, melhor: 3, hojeConta: true, desde: '2026-12-02' });
assert.deepEqual(L.sequencia(c, '2026-11-30'), { atual: 3, melhor: 3, hojeConta: true, desde: '2026-11-28' });
assert.equal(L.sequencia({ ...c, '2026-12-02': 2, '2026-12-01': 4 }, '2026-12-02').atual, 4, 'hoje incompleto não quebra a sequência');
assert.equal(L.sequencia({}, '2026-12-02').atual, 0);
assert.equal(L.segunda('2026-12-02'), '2026-11-30');
assert.equal(L.mais('2026-02-28', 1), '2026-03-01');

const ps = [...Array(15)].map((_, i) => [L.mais('2026-12-02', -i), 53.4 - i * 0.03]);
const r = L.ritmo(ps, '2026-12-02');
assert.ok(Math.abs(r.semana - 0.21) < 1e-9 && Math.abs(r.agora - 53.4) < 1e-9);
assert.equal(L.ritmo(ps.slice(0, 3), '2026-12-02'), null);
assert.ok(Math.abs(L.media7(ps, '2026-12-02') - 53.31) < 1e-9);

const tot = f2 => PLANO.refeicoes.reduce((s, x) => s + x.kcal + (f2 ? x.itens.reduce((a, i) => a + (i.f2 ? i.kcal : 0), 0) : 0), 0);
assert.equal(tot(false), 2085); assert.equal(tot(true), 2280);

// toda frase de tela e do plano precisa existir em inglês e espanhol
const fonte = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const frases = new Set([...fonte.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)+)'/g)].map(m => m[1].replace(/\\'/g, "'")));
const junta = v => { if (typeof v === 'string') { if (/[A-Za-zÀ-ú]{3}/.test(v) && !/^[a-z-]+$/.test(v)) frases.add(v); } else if (v && typeof v === 'object') Object.values(v).forEach(junta); };
[PLANO.refeicoes, LIQUIDA, EXTRAS, AJUSTES].forEach(junta);
const mesmas = new Set(['Ouro Branco', 'Sonho de Valsa', 'Bis', 'Pizza', 'beREF', '{0} kcal', '{0} kg', '250 ml', '200 ml', '10 ml']);
for (const l of ['en', 'es']) { const falta = [...frases].filter(f => !(f in DIC[l]) && !mesmas.has(f) && !/^[\d ,./]+(g|ml|kcal)?$/.test(f)); assert.deepEqual(falta, [], `sem tradução em ${l}`); }
console.log('ok', frases.size, 'frases');

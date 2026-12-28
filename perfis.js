// Perfis de desempenho: o ajuste automatico que cada celular aprendeu num jogo, para os outros do mesmo modelo comecarem certo.
// Nada identifica a pessoa: "quem" e um numero sorteado pelo app, que so serve para cada celular contar uma vez.
'use strict';
const fs = require('fs'), path = require('path');
const MAX_CHAVES = 20000, MAX_QUEM = 30, DIA = 86400e3;
const VALE = { modelo: /^[\w .()+\-]{2,80}$/, jogo: /^[A-Z]{4}\d{5}$/, modo: /^(leve|original|nitido|moderno|ultra),[a-z0-9,]{1,16}$/, quem: /^[0-9a-f]{16}$/ };
const inteiro = (x, max) => /^\d{1,3}$/.test(x || '') && +x <= max ? +x : null;
const meio = l => { l.sort((a, b) => a - b); return l[l.length >> 1]; }; // com dois, o mais cauteloso

function criar(arquivo) {
  const perfis = new Map(); // "modelo|jogo" -> Map(modo -> Map(quem -> [cpu, gpu, vel, dia]))
  let sujo = false;
  if (arquivo) try {
    for (const [k, ms] of JSON.parse(fs.readFileSync(arquivo, 'utf8'))) perfis.set(k, new Map(ms.map(([m, qs]) => [m, new Map(qs)])));
  } catch (e) { if (e.code !== 'ENOENT') { console.error('perfis ilegiveis, guardados ao lado:', e.message); try { fs.renameSync(arquivo, arquivo + '.ruim'); } catch (x) { /* fica onde esta */ } } }
  function gravar() {
    if (!arquivo || !sujo) return;
    sujo = false;
    try {
      fs.mkdirSync(path.dirname(arquivo), { recursive: true });
      fs.writeFileSync(arquivo + '.novo', JSON.stringify([...perfis].map(([k, ms]) => [k, [...ms].map(([m, qs]) => [m, [...qs]])])));
      fs.renameSync(arquivo + '.novo', arquivo);
    } catch (e) { sujo = true; console.error('perfis nao gravados:', e.message); }
  }
  const chave = f => VALE.modelo.test(f.get('modelo') || '') && VALE.jogo.test(f.get('jogo') || '') ? f.get('modelo') + '|' + f.get('jogo') : null;
  return {
    gravar,
    /** [codigo, texto] */
    guardar(f) {
      const k = chave(f), modo = f.get('modo') || '', quem = f.get('quem') || '', v = [inteiro(f.get('cpu'), 14), inteiro(f.get('gpu'), 14), inteiro(f.get('vel'), 100)];
      if (!k || !VALE.modo.test(modo) || !VALE.quem.test(quem) || v.includes(null)) return [400, 'Perfil errado'];
      const ms = perfis.get(k) || new Map(), qs = ms.get(modo) || new Map();
      if (!ms.has(modo) && ms.size >= 40) return [503, 'Cheio'];
      perfis.delete(k); perfis.set(k, ms); ms.set(modo, qs); // o usado ha mais tempo fica no comeco, e sai primeiro
      qs.delete(quem); qs.set(quem, [...v, Math.floor(Date.now() / DIA)]);
      if (qs.size > MAX_QUEM) qs.delete(qs.keys().next().value);
      if (perfis.size > MAX_CHAVES) perfis.delete(perfis.keys().next().value);
      sujo = true;
      return [200, 'ok'];
    },
    /** Uma linha por modo: modo, cortes do processador, cortes da placa, velocidade, quantos celulares. */
    ver(f) {
      const k = chave(f);
      if (!k) return [400, 'Pedido errado'];
      return [200, [...(perfis.get(k) || [])].map(([m, qs]) => { const l = [...qs.values()]; return [m, meio(l.map(x => x[0])), meio(l.map(x => x[1])), l.length === 1 ? l[0][2] : meio(l.map(x => 100 - x[2])) * -1 + 100, l.length].join('\t') + '\n'; }).join('')];
    }
  };
}
module.exports = { criar };

// Chat das salas. As mensagens ficam so na memoria e somem com a sala. So fala e le quem tem um codigo da sala, o mesmo que o jogo usa.
'use strict';
const crypto = require('crypto'), { olhar } = require('./filtro.js');
const GUARDA = 50, LETRAS = 60, NOME = 14, RITMO = 1200, CASTIGO = 5 * 60e3, DENUNCIADO = 15 * 60e3;
const limpo = (s, n) => [...String(s || '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, n).join('').trim();

exports.criar = (codigos, demais) => {
  const calados = new Map(), faltas = new Map(); // por codigo e por endereco: sair e entrar de novo nao limpa
  const calado = (...q) => { const t = Date.now(); return Math.max(0, ...q.map(k => (calados.get(k) || 0) - t)); };
  const calar = (ms, ...q) => q.forEach(k => calados.set(k, Math.max(calados.get(k) || 0, Date.now() + ms)));
  setInterval(() => { const t = Date.now(); for (const [k, x] of calados) if (t > x) calados.delete(k); for (const [k, x] of faltas) if (t > x.ate) faltas.delete(k); }, 60e3).unref();
  const espere = ms => 'Voc\u00ea est\u00e1 sem chat por ' + Math.ceil(ms / 60e3) + ' min';

  const pedido = (url, f, ip) => {
    const codigo = String(f.get('codigo') || ''), c = codigos.get(codigo);
    if (!c) return [404, 'Essa sala fechou'];
    const papo = c.sala.papo || (c.sala.papo = { n: 0, msgs: [], tiradas: [] }), eu = c.autor || (c.autor = crypto.randomBytes(4).toString('hex'));
    if (url === '/chat/ver') {
      const desde = Number(f.get('desde')) || 0;
      return [200, papo.n + '\t' + eu + '\t' + papo.tiradas.join(',') + '\n' + papo.msgs.filter(m => m.id > desde).map(m => [m.id, m.autor, m.nome, m.texto].join('\t') + '\n').join('')];
    }
    if (url === '/chat/mandar') {
      const preso = calado(codigo, 'ip' + ip); if (preso) return [403, espere(preso)];
      const t = Date.now(); if (t - (c.falou || 0) < RITMO) return [429, 'Calma, uma mensagem de cada vez'];
      c.falou = t; // vale tambem para o que o filtro recusa: nao da para ficar testando palavras depressa
      if (demais('f' + codigo, 120) || demais('fi' + ip, 400)) return [429, 'Muitas mensagens, espere um pouco'];
      const nome = olhar(limpo(f.get('nome'), NOME)), bruto = limpo(f.get('texto'), LETRAS), x = olhar(bruto);
      if (!nome.ok || nome.texto.includes('***')) return [400, 'Escolha outro apelido'];
      // o que foi barrado aos pedacos: as ultimas falas da mesma pessoa, juntas
      const emenda = x.ok && c.antes && t - c.antes.t < 20e3 ? olhar(c.antes.texto + (bruto.length <= 3 ? '' : ' ') + bruto) : x;
      if (!x.ok || !emenda.ok) {
        const ruim = x.ok ? emenda : x;
        if (ruim.grave) { const k = 'ip' + ip, y = faltas.get(k) || { n: 0 }; y.ate = t + 10 * 60e3; faltas.set(k, y); if (++y.n >= 3) { faltas.delete(k); calar(CASTIGO, codigo, k); return [403, espere(CASTIGO)]; } }
        return [400, ruim.motivo];
      }
      c.antes = { t, texto: (bruto.length <= 3 && c.antes && t - c.antes.t < 20e3 ? c.antes.texto : '') + bruto };
      papo.msgs.push({ id: ++papo.n, autor: eu, nome: nome.texto, texto: x.texto, ip, codigo, denuncias: new Set() });
      if (papo.msgs.length > GUARDA) papo.msgs.shift();
      return [200, String(papo.n)];
    }
    if (url === '/chat/denunciar' && f.get('voz')) { // quem falou, e nao uma mensagem
      const alvo = [...(c.sala.voz || [])].find(x => x.c.autor === f.get('voz'));
      if (!alvo || alvo.c === c) return [404, 'Essa pessoa j\u00e1 saiu'];
      if (demais('d' + ip, 20)) return [429, 'Muitas den\u00fancias, espere 10 minutos'];
      const quem = alvo.c.denuncias || (alvo.c.denuncias = new Set()); quem.add(ip);
      if (quem.size >= 2) { quem.clear(); for (const x of codigos) if (x[1] === alvo.c) calar(DENUNCIADO, x[0]); calar(DENUNCIADO, 'ip' + alvo.c.ip); }
      return [200, 'ok'];
    }
    if (url === '/chat/denunciar') {
      const m = papo.msgs.find(m => m.id === Number(f.get('id')));
      if (!m || m.autor === eu) return [404, 'Essa mensagem j\u00e1 saiu'];
      if (demais('d' + ip, 20)) return [429, 'Muitas den\u00fancias, espere 10 minutos'];
      m.denuncias.add(ip); // duas pessoas, e nao uma com dois codigos: ninguem cala outro sozinho
      if (m.denuncias.size >= 2) { papo.msgs = papo.msgs.filter(x => x !== m); papo.tiradas.push(m.id); if (papo.tiradas.length > GUARDA) papo.tiradas.shift(); calar(DENUNCIADO, m.codigo, 'ip' + m.ip); }
      return [200, 'ok'];
    }
    return [404, 'Nada aqui'];
  };
  pedido.calado = calado;
  return pedido;
};

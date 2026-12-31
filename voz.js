// Voz das salas, pela mesma porta do jogo (canal "v"). So em sala com senha: palavra falada nao passa por filtro, entao ela fica entre quem se conhece.
// Do app:    tipo u8, tamanho u16, dados.      0 apelido   1 voz (40 ms em ADPCM)   3 sinal de vida
// Para o app: tipo u8, autor 4, tamanho u16, dados.  0 apelido   1 voz   2 saiu   4 pronto (o autor e voce)
// Nada e gravado: cada pedaco vai para os outros e some.
'use strict';
const { olhar } = require('./filtro.js');
const APELIDO = 0, VOZ = 1, SAIU = 2, VIVO = 3, PRONTO = 4, MAX = 400, FILA = 32 * 1024, POR_SEGUNDO = 30, FOLGA = 40;

exports.criar = calado => (s, c, codigo) => {
  const sala = c.sala;
  if (!sala.senha) { s.destroy(); return () => 0; }
  const roda = sala.voz || (sala.voz = new Set()), autor = Buffer.from(c.autor, 'hex');
  const quadro = (tipo, quem, d) => { const b = Buffer.alloc(7 + d.length); b[0] = tipo; quem.copy(b, 1); b.writeUInt16LE(d.length, 5); d.copy(b, 7); return b; };
  const mandar = (x, b) => { if (!x.s.destroyed && x.s.writableLength < FILA) x.s.write(b); }; // internet ruim perde pedaco, nao acumula atraso
  for (const x of roda) if (x.c === c) x.s.destroy(), roda.delete(x); // o mesmo celular voltando
  const eu = { s, c, autor, nome: null }; let credito = FOLGA, em = Date.now();
  roda.add(eu); s.setTimeout(60e3, () => s.destroy());
  s.on('close', () => { if (roda.delete(eu) && eu.nome) for (const x of roda) mandar(x, quadro(SAIU, autor, Buffer.alloc(0))); });
  mandar(eu, quadro(PRONTO, autor, Buffer.alloc(0)));
  for (const x of roda) if (x !== eu && x.nome) mandar(eu, quadro(APELIDO, x.autor, x.nome));
  return b => {
    if (b.length < 3) return 0;
    const tipo = b[0], n = b.readUInt16LE(1);
    if (n > MAX || (tipo !== APELIDO && tipo !== VOZ && tipo !== VIVO)) { s.destroy(); return 0; }
    if (b.length < 3 + n) return 0;
    if (tipo === APELIDO && !eu.nome) {
      const r = olhar([...b.toString('utf8', 3, 3 + n)].slice(0, 14).join(''));
      eu.nome = Buffer.from(r.ok && !r.texto.includes('***') ? r.texto : 'Ca\u00e7ador');
      for (const x of roda) if (x !== eu) mandar(x, quadro(APELIDO, autor, eu.nome));
    } else if (tipo === VOZ && eu.nome) {
      const t = Date.now(); credito = Math.min(FOLGA, credito + (t - em) * POR_SEGUNDO / 1000); em = t;
      if (credito >= 1 && !calado(codigo, 'ip' + c.ip)) { credito--; const q = quadro(VOZ, autor, b.subarray(3, 3 + n)); for (const x of roda) if (x !== eu && x.nome) mandar(x, q); }
    }
    return 3 + n;
  };
};

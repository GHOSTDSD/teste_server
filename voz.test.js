'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert'), net = require('net'), { abrir, PUBLICO } = require('./server.js');
let sv, base, porta; const abertos = [];
before(async () => { sv = await abrir(0); porta = sv.js[0].address().port; base = 'http://127.0.0.1:' + porta; PUBLICO.host = '127.0.0.1'; PUBLICO.porta = porta; });
after(() => { abertos.forEach(s => s.destroy()); sv.h.closeAllConnections(); sv.js.forEach(j => j.close()); });
const post = async (u, d, ip) => { const r = await fetch(base + u, { method: 'POST', body: new URLSearchParams(d), headers: { 'x-real-ip': ip || '1.1.1.1' } }); return [r.status, await r.text()]; };
const sala = async (nome, senha, ...ips) => { const l = [(await post('/criar', { nome, senha }, ips[0]))[1].split('\t')[0]], id = (await (await fetch(base + '/salas')).text()).split('\n').find(x => x.endsWith('\t' + nome)).split('\t')[0]; for (const ip of ips.slice(1)) l.push((await post('/entrar', { id, senha }, ip))[1].split('\t')[0]); return l; };
const q = (tipo, d = '') => { d = Buffer.from(d); const b = Buffer.alloc(3 + d.length); b[0] = tipo; b.writeUInt16LE(d.length, 1); d.copy(b, 3); return b; };
const espera = ms => new Promise(r => setTimeout(r, ms));
function ligar(codigo, nome) { const s = net.connect(porta, '127.0.0.1'); abertos.push(s); let b = Buffer.alloc(0); s.veio = []; s.on('error', () => {}); s.on('close', () => { s.fim = true; });
  s.on('data', d => { b = Buffer.concat([b, d]); while (b.length >= 7 && b.length >= 7 + b.readUInt16LE(5)) { const n = b.readUInt16LE(5); s.veio.push({ tipo: b[0], autor: b.toString('hex', 1, 5), d: Buffer.from(b.subarray(7, 7 + n)) }); b = b.subarray(7 + n); } });
  s.write(`SB1 ${codigo} v\n`); if (nome) s.write(q(0, nome)); return s; }
test('voz: sala sem senha nao tem', async () => { const [c] = await sala('Aberta', '', '1.0.0.1'), s = ligar(c, 'A'); await espera(100); assert.ok(s.fim); });
test('voz: chega aos outros da sala, com apelido, e so a eles', async () => {
  const [a, b, c] = await sala('V1', 'x', '1.0.0.1', '1.0.0.2', '1.0.0.3'), [z] = await sala('V2', 'x', '1.0.0.4');
  const A = ligar(a, 'Ana'), Z = ligar(z, 'Zé'); await espera(80); const B = ligar(b, 'sexo'), C = ligar(c); await espera(80);
  assert.equal(A.veio[0].tipo, 4); const eu = A.veio[0].autor; assert.deepEqual(B.veio.filter(x => x.tipo === 0).map(x => x.d.toString()), ['Ana']); assert.equal(A.veio[1].d.toString(), 'Caçador'); // apelido ruim
  const m = q(1, 'som1'); A.write(m.subarray(0, 4)); await espera(20); A.write(Buffer.concat([m.subarray(4), q(1, 'som2')])); await espera(80);
  const v = B.veio.filter(x => x.tipo === 1); assert.deepEqual(v.map(x => x.d.toString()), ['som1', 'som2']); assert.equal(v[0].autor, eu); assert.equal(A.veio.filter(x => x.tipo === 1).length, 0); assert.equal(Z.veio.length, 1); assert.equal(C.veio.filter(x => x.tipo === 1).length, 0);
  A.destroy(); await espera(80); assert.ok(B.veio.some(x => x.tipo === 2 && x.autor === eu));
  B.write(Buffer.from([1, 255, 255])); await espera(60); assert.ok(B.fim); // tamanho absurdo
});
test('voz: rajada e cortada, e duas denuncias calam', async () => {
  const [a, b, c] = await sala('V3', 'x', '2.0.0.1', '2.0.0.2', '2.0.0.3'), A = ligar(a, 'Ana'), B = ligar(b, 'Bia'); await espera(80);
  A.write(Buffer.concat(Array(200).fill(q(1, 'x')))); await espera(100); const n = () => B.veio.filter(x => x.tipo === 1).length; assert.ok(n() >= 40 && n() <= 46, String(n()));
  const autor = A.veio[0].autor; assert.equal((await post('/chat/denunciar', { codigo: a, voz: autor }, '2.0.0.1'))[0], 404); await post('/chat/denunciar', { codigo: b, voz: autor }, '2.0.0.2'); await post('/chat/denunciar', { codigo: b, voz: autor }, '2.0.0.2');
  await espera(200); let antes = n(); A.write(q(1, 'y')); await espera(60); assert.equal(n(), antes + 1); await post('/chat/denunciar', { codigo: c, voz: autor }, '2.0.0.3'); antes = n(); A.write(q(1, 'z')); await espera(60); assert.equal(n(), antes);
  assert.equal((await post('/chat/mandar', { codigo: a, nome: 'Ana', texto: 'oi' }, '2.0.0.1'))[0], 403);
});

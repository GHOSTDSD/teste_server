'use strict';
const { test, before, after } = require('node:test'), assert = require('node:assert'), net = require('net');
const { abrir, PUBLICO } = require('./server.js');
let sv, base; const abertos = [];
before(async () => { sv = await abrir(0, 0); base = 'http://127.0.0.1:' + sv.js[0].address().port; PUBLICO.host = '127.0.0.1'; PUBLICO.porta = sv.js[0].address().port; });
after(() => { abertos.forEach(s => s.destroy()); sv.h.closeAllConnections(); sv.js.forEach(j => j.close()); });

const post = async (u, d, ip) => { const r = await fetch(base + u, { method: 'POST', body: new URLSearchParams(d), headers: ip ? { 'x-real-ip': ip } : {} }); return [r.status, await r.text()]; };
const criar = async (nome, senha = '') => (await post('/criar', { nome, senha }))[1].split('\t')[0];
const idDe = async nome => (await (await fetch(base + '/salas')).text()).split('\n').find(l => l.endsWith('\t' + nome)).split('\t')[0];
function ligar(codigo, canal) {
  const s = net.connect(sv.js[0].address().port, '127.0.0.1'); abertos.push(s); let b = Buffer.alloc(0), quer = null; s.fim = false;
  const ver = () => { if (quer && b.length >= quer.n) { const r = b.subarray(0, quer.n); b = b.subarray(quer.n); const q = quer; quer = null; clearTimeout(q.t); q.ok(r); } };
  s.on('data', d => { b = Buffer.concat([b, d]); ver(); }); s.on('error', () => {}); s.on('close', () => { s.fim = true; });
  s.ler = n => new Promise((ok, no) => { quer = { n, ok, t: setTimeout(() => no(Error('nao chegou ' + n + ', tem ' + b.length)), 2000) }; ver(); });
  s.sobra = () => b.length; s.write(`SB1 ${codigo} ${canal}\n`); return s;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const mac = n => Buffer.from([0, 1, 2, 3, 4, n]);
const login = (s, n) => { const b = Buffer.alloc(144); b[0] = 1; mac(n).copy(b, 1); b.write('J' + n, 7); b.write('ULES01213', 135); s.write(b); };
const grupo = g => { const b = Buffer.alloc(9); b[0] = 2; b.write(g, 1); return b; };
const init = (t, o, op, d, dp) => { const b = Buffer.alloc(24); b.writeInt32LE(t); mac(o).copy(b, 4); b.writeUInt16LE(op, 12); if (d) { mac(d).copy(b, 14); b.writeUInt16LE(dp, 22); } return b; };
const ptp = t => { const b = Buffer.alloc(4 + t.length); b.writeUInt32LE(t.length); b.write(t, 4); return b; };
const pdp = (d, p, t) => { const b = Buffer.alloc(14 + t.length); mac(d).copy(b); b.writeUInt16LE(p, 8); b.writeUInt32LE(t.length, 10); b.write(t, 14); return b; };

test('salas: criar, listar, senha, nome repetido', async () => {
  const c = await criar('  Caça\tdo Rathalos ', 'segredo'); assert.match(c, /^[0-9a-f]{32}$/);
  const id = await idDe('Caça do Rathalos');
  assert.match(await (await fetch(base + '/salas')).text(), new RegExp(id + '\t0\t1\tCaça do Rathalos\n'));
  assert.equal((await post('/criar', { nome: 'caça do rathalos' }))[0], 409);
  assert.equal((await post('/criar', { nome: ' ' }))[0], 400);
  assert.equal((await post('/entrar', { id, senha: 'x' }))[0], 403);
  const [n, t] = await post('/entrar', { id, senha: 'segredo' }); assert.equal(n, 200); assert.notEqual(t.split('\t')[0], c);
  assert.deepEqual(await post('/ver', { codigo: c }), [200, 'Caça do Rathalos']);
  assert.equal((await post('/ver', { codigo: 'nada' }))[0], 404);
  let r; for (let i = 0; i < 21; i++) r = await post('/entrar', { id, senha: 'x' }, '9.9.9.9'); assert.equal(r[0], 429);
});
test('sem TCP Proxy nao cria sala', async () => {
  const h = PUBLICO.host; PUBLICO.host = ''; const r = await post('/criar', { nome: 'Fantasma' }); PUBLICO.host = h;
  assert.equal(r[0], 503); assert.doesNotMatch(await (await fetch(base + '/salas')).text(), /Fantasma/);
});
test('codigo falso nao entra', async () => { const s = ligar('0'.repeat(32), 'c'); await espera(200); assert.ok(s.fim); });
test('lista de jogadores, isolada por sala', async () => {
  const x = await criar('A'), y = await criar('B'), a = ligar(x, 'c'), b = ligar(x, 'c'), fora = ligar(y, 'c');
  login(a, 1); login(b, 2); login(fora, 3);
  a.write(grupo('SALAO1')); const dono = await a.ler(7); assert.equal(dono[0], 6);
  fora.write(Buffer.from([4])); assert.equal((await fora.ler(1))[0], 5); // a outra sala nao ve nada
  b.write(Buffer.from([4])); const p = await b.ler(16); assert.equal(p[0], 4); assert.equal(p.toString('latin1', 1, 7), 'SALAO1'); assert.deepEqual(p.subarray(9, 15), dono.subarray(1)); assert.equal(p[15], 5);
  b.write(grupo('SALAO1')); const q = await b.ler(146), r = await a.ler(139);
  assert.equal(q[0], 2); assert.deepEqual(q.subarray(129, 135), mac(1)); assert.equal(q[139], 6);
  assert.deepEqual(r.subarray(129, 135), mac(2)); assert.notDeepEqual(q.subarray(135, 139), r.subarray(135, 139));
  const fala = Buffer.alloc(65); fala[0] = 7; fala.write('oi', 1); b.write(fala); const f = await a.ler(193); assert.equal(f.toString('latin1', 1, 3) + f.toString('latin1', 65, 67), 'oiJ2');
  b.destroy(); const d = await a.ler(5); assert.equal(d[0], 3); assert.deepEqual(d.subarray(1), r.subarray(135, 139));
});
test('repasse PDP, isolado por sala', async () => {
  const x = await criar('C'), y = await criar('D'), a = ligar(x, 'r'), b = ligar(x, 'r'), fora = ligar(y, 'r');
  a.write(init(0, 1, 100)); b.write(init(0, 2, 200)); fora.write(init(0, 2, 200)); await espera(100);
  const m = pdp(2, 200, 'dados'); a.write(m.subarray(0, 9)); await espera(30); a.write(Buffer.concat([m.subarray(9), pdp(2, 200, 'mais')]));
  const r = await b.ler(19 + 18); assert.deepEqual(r.subarray(0, 6), mac(1)); assert.equal(r.readUInt16LE(8), 100); assert.equal(r.toString('latin1', 14, 19), 'dados'); assert.equal(r.toString('latin1', 33), 'mais');
  assert.equal(fora.sobra(), 0);
});
test('repasse PTP: liga antes da escuta, aceita, dados nos dois sentidos, fecha', async () => {
  const x = await criar('E'), c = ligar(x, 'r'); c.write(Buffer.concat([init(2, 1, 100, 2, 200), ptp('cedo')])); await espera(80);
  const l = ligar(x, 'r'); l.write(init(1, 2, 200)); const f = await l.ler(10); assert.deepEqual(f.subarray(0, 6), mac(1)); assert.equal(f.readUInt16LE(8), 100);
  const a = ligar(x, 'r'); a.write(init(3, 2, 200, 1, 100));
  const v = await a.ler(18); assert.deepEqual(v.subarray(0, 6), mac(1)); assert.equal(v.toString('latin1', 14), 'cedo');
  assert.deepEqual((await c.ler(10)).subarray(0, 6), mac(2));
  a.write(ptp('volta')); assert.equal((await c.ler(9)).toString('latin1', 4), 'volta'); c.write(ptp('ida')); assert.equal((await a.ler(7)).toString('latin1', 4), 'ida');
  c.destroy(); await espera(100); assert.ok(a.fim); assert.ok(!l.fim);
});
test('perfis: valor do meio, um voto por celular, entrada errada', async () => {
  const m = { modelo: 'Xiaomi Redmi Note 9 mt6768', jogo: 'ULUS10391' }, q = n => String(n).repeat(16), ok = { ...m, modo: 'ultra,4,3,m1', cpu: 1, gpu: 6, vel: 99, quem: q(1) };
  assert.deepEqual(await post('/perfil/ver', m), [200, '']);
  assert.deepEqual(await post('/perfil', ok), [200, 'ok']);
  assert.deepEqual(await post('/perfil/ver', m), [200, 'ultra,4,3,m1\t1\t6\t99\t1\n']);
  await post('/perfil', { ...ok, gpu: 8 }); await post('/perfil', { ...ok, gpu: 9, vel: 97, quem: q(2) }); await post('/perfil', { ...ok, gpu: 0, vel: 40, quem: q(3) });
  assert.deepEqual(await post('/perfil/ver', m), [200, 'ultra,4,3,m1\t1\t8\t97\t3\n']); // o mentiroso nao manda
  await post('/perfil', { ...ok, modo: 'nitido,auto,0,m1', gpu: 2 }); assert.equal((await post('/perfil/ver', m))[1].split('\n').length, 3);
  assert.deepEqual(await post('/perfil/ver', { ...m, modelo: 'Outro celular' }), [200, '']);
  for (const x of [{ gpu: 15 }, { gpu: -1 }, { vel: 101 }, { cpu: '' }, { jogo: '../etc' }, { modo: 'meu,4,3' }, { modelo: 'a\tb' }, { quem: 'eu' }]) assert.equal((await post('/perfil', { ...ok, ...x }))[0], 400, JSON.stringify(x));
  let r; for (let i = 0; i < 61; i++) r = await post('/perfil', ok, '8.8.8.8'); assert.equal(r[0], 429);
});
test('perfis: gravam, voltam do disco, e arquivo estragado nao derruba', () => {
  const fs = require('fs'), d = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'perfis-')), arq = d + '/sub/p.json', { criar: novo } = require('./perfis.js');
  const f = new URLSearchParams({ modelo: 'M 1', jogo: 'ULUS10391', modo: 'leve,1,0', cpu: 0, gpu: 3, vel: 100, quem: 'a'.repeat(16) });
  const p = novo(arq); p.guardar(f); p.gravar(); assert.equal(novo(arq).ver(f)[1], 'leve,1,0\t0\t3\t100\t1\n');
  fs.writeFileSync(arq, '{'); assert.equal(novo(arq).ver(f)[1], ''); assert.ok(fs.existsSync(arq + '.ruim')); fs.rmSync(d, { recursive: true });
});

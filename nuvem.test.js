'use strict';
const { test } = require('node:test'), assert = require('node:assert'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { criar } = require('./nuvem.js');
const A = 'codigo-da-pessoa-a', B = 'codigo-da-pessoa-b';

test('nuvem: envia aos pedacos, continua, le por Range e separa as estantes', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvem-')); let erros = 0;
  const n = criar(dir, A + ',' + B, () => ++erros > 3);
  const h = http.createServer((q, r) => n(q, r, 'ip', (s, x) => { r.writeHead(s); r.end(x); }));
  await new Promise(k => h.listen(0, '127.0.0.1', k));
  t.after(() => { h.closeAllConnections(); h.close(); fs.rmSync(dir, { recursive: true }); });
  const p = async (u, c, o = {}) => { const r = await fetch('http://127.0.0.1:' + h.address().port + '/nuvem' + u, { ...o, headers: { ...o.headers, Authorization: 'Bearer ' + c } }); return [r.status, await r.text(), r]; };
  const j = '/jogo/' + encodeURIComponent('Meu jogo ç.iso'), put = (pos, b, total = 10) => p(j + `?pos=${pos}&total=${total}`, A, { method: 'PUT', body: b });
  assert.equal((await put(0, '01234'))[1], '5');
  assert.equal((await p('/lista', A))[1], ''); // pela metade nao aparece
  assert.deepEqual((await put(0, '01234')).slice(0, 2), [409, '5']);
  assert.equal((await put(5, '567890'))[0], 400);
  assert.equal((await put(5, '56789'))[1], '10');
  assert.equal((await put(0, 'x', 2 ** 40))[0], 400);
  assert.equal((await p('/lista', A))[1], '10\tMeu jogo ç.iso\n');
  const [s, x, r] = await p(j, A, { headers: { Range: 'bytes=3-6' } });
  assert.deepEqual([s, x, r.headers.get('content-range')], [206, '3456', 'bytes 3-6/10']);
  assert.equal((await p(j, A, { headers: { Range: 'bytes=8-99' } }))[1], '89');
  assert.equal((await p(j, A, { headers: { Range: 'bytes=10-' } }))[0], 416);
  assert.equal((await p('/lista', B))[1], ''); assert.equal((await p(j, B))[0], 404);
  for (const ruim of ['..%2Fx.iso', '..%5Cx.iso', '.10.x.iso', 'x.txt', '%00.iso']) assert.equal((await p('/jogo/' + ruim, A))[0], 404, ruim);
  assert.equal((await p('/jogo/a.iso?pos=0&total=1', A, { method: 'PUT', body: 'x' }))[1], '1'); await p('/jogo/a.iso', A, { method: 'DELETE' });
  assert.equal((await p('/jogo/%E0%A4.iso', A))[0], 400);
  assert.equal((await p('/lista', 'errado'))[0], 401); await p('/lista', ''); await p('/lista', 'x'); assert.equal((await p('/lista', 'x'))[0], 429);
  assert.equal((await p('', ''))[0], 200);
  await p(j, A, { method: 'DELETE' }); assert.equal((await p('/lista', A))[1], '');
});
test('nuvem: codigo curto nao liga, sem codigo fica desligada', async () => {
  assert.throws(() => criar('x', 'curto', () => false));
  let r; await criar(null, '', () => false)({ url: '/nuvem/lista', method: 'GET', headers: {} }, {}, 'ip', s => { r = s; }); assert.equal(r, 503);
});
test('nuvem: o administrador envia e todos recebem, sem poder mexer', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvem-')), ADM = 'codigo-do-administrador'; let erros = 0;
  const n = criar(dir, A, () => { erros++; return false; }, ADM);
  const h = http.createServer((q, r) => n(q, r, 'ip', (s, x) => { r.writeHead(s); r.end(x); }));
  await new Promise(k => h.listen(0, '127.0.0.1', k));
  t.after(() => { h.closeAllConnections(); h.close(); fs.rmSync(dir, { recursive: true }); });
  const p = async (u, c, o = {}) => { const r = await fetch('http://127.0.0.1:' + h.address().port + '/nuvem' + u, { ...o, headers: { ...o.headers, ...(c && { Authorization: 'Bearer ' + c }) } }); return [r.status, await r.text()]; };
  const por = (nome, texto, c) => p(`/jogo/${nome}?pos=0&total=${texto.length}`, c, { method: 'PUT', body: texto });
  assert.deepEqual(await p('/lista'), [200, '']); // ainda vazia
  assert.deepEqual([await p('/quem'), await p('/quem', A), await p('/quem', ADM)].map(x => x[1]), ['todos', 'particular', 'adm']);
  assert.equal((await por('livre.iso', 'todos', ADM))[0], 200);
  for (const c of [undefined, A, ADM]) { assert.equal((await p('/lista', c))[1], '5\tlivre.iso\n'); assert.deepEqual(await p('/jogo/livre.iso', c, { headers: { Range: 'bytes=1-2' } }), [206, 'od']); }
  // quem nao e administrador nao envia, nao troca e nao apaga
  assert.equal((await por('x.iso', 'x'))[0], 403); assert.equal((await p('/jogo/livre.iso', undefined, { method: 'DELETE' }))[0], 403);
  await p('/jogo/livre.iso', A, { method: 'DELETE' }); assert.equal((await p('/jogo/livre.iso'))[1], 'todos');
  // a estante particular continua particular, e ganha quando o nome e o mesmo
  await por('meu.iso', 'so eu', A); await por('livre.iso', 'o meu', A);
  assert.equal((await p('/lista'))[1], '5\tlivre.iso\n'); assert.equal((await p('/jogo/meu.iso'))[0], 404); assert.equal((await p('/jogo/meu.iso', ADM))[0], 404);
  assert.equal((await p('/lista', A))[1], '5\tlivre.iso\n5\tmeu.iso\n'); assert.equal((await p('/jogo/livre.iso', A))[1], 'o meu'); assert.equal((await p('/jogo/livre.iso'))[1], 'todos');
  await p('/jogo/livre.iso', A, { method: 'DELETE' }); assert.equal((await p('/lista?minha=1', A))[1], '5\tmeu.iso\n');
  assert.equal(erros, 0); assert.equal((await p('/lista', 'codigo-inventado-qualquer'))[0], 401); assert.equal(erros, 1);
  await p('/jogo/livre.iso', ADM, { method: 'DELETE' }); assert.equal((await p('/lista'))[1], '');
  assert.throws(() => criar(dir, '', () => false, 'curto')); assert.equal(criar(dir, A, () => false, A).quem({ headers: { authorization: 'Bearer ' + A } }).adm, true);
});

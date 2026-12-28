'use strict';
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'painel-')), ADM = 'codigo-do-administrador', PES = 'codigo-de-uma-pessoa';
Object.assign(process.env, { NUVEM_PASTA: dir + '/nuvem', PAINEL_PASTA: dir, ADMIN_CODIGOS: ADM, NUVEM_CODIGOS: PES });
const { abrir } = require('./server.js');

/** Um apk de mentira: so o manifesto binario e um classes.dex vazio, num zip. */
function apk(pacote, codigo, nome) {
  const t = ['manifest', 'package', 'versionCode', 'versionName', pacote, nome], u16 = (...x) => { const b = Buffer.alloc(x.length * 2); x.forEach((v, i) => b.writeUInt16LE(v, i * 2)); return b; }, u32 = (...x) => { const b = Buffer.alloc(x.length * 4); x.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4)); return b; };
  let dados = Buffer.alloc(0); const onde = t.map(s => { const o = dados.length; dados = Buffer.concat([dados, u16(s.length), Buffer.from(s, 'utf16le'), u16(0)]); return o; });
  if (dados.length % 4) dados = Buffer.concat([dados, u16(0)]);
  const lista = Buffer.concat([u16(1, 28), u32(28 + t.length * 4 + dados.length, t.length, 0, 0, 28 + t.length * 4, 0), u32(...onde), dados]);
  const at = (n, tipo, v) => Buffer.concat([u32(-1, n, tipo === 3 ? v : -1), u16(8, tipo << 8), u32(v)]);
  const marca = Buffer.concat([u16(0x102, 16), u32(36 + 60, 1, -1, -1, 0), u16(20, 20, 3, 0, 0, 0), at(2, 16, codigo), at(3, 3, 5), at(1, 3, 4)]);
  const xml = Buffer.concat([u16(3, 8), u32(8 + lista.length + marca.length), lista, marca]), partes = [], indice = []; let pos = 0;
  for (const [n, d] of [['AndroidManifest.xml', xml], ['classes.dex', Buffer.from('dex')]]) {
    const z = zlib.deflateRawSync(d), c = Buffer.concat([u16(20, 0, 8, 0, 0), u32(zlib.crc32 ? zlib.crc32(d) : 0, z.length, d.length), u16(n.length, 0)]);
    partes.push(u32(0x04034b50), c, Buffer.from(n), z); indice.push(u32(0x02014b50), u16(20), c, u16(0, 0, 0), u32(0, pos), Buffer.from(n)); pos += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(indice); return Buffer.concat([...partes, cd, u32(0x06054b50), u16(0, 0, 2, 2), u32(cd.length, pos), u16(0)]);
}

test('painel: so o administrador, novidade com imagem, apk, desativar, horas', async t => {
  const sv = await abrir(0), base = 'http://127.0.0.1:' + sv.js[0].address().port;
  t.after(() => { sv.h.closeAllConnections(); sv.js.forEach(j => j.close()); fs.rmSync(dir, { recursive: true }); });
  const p = async (m, u, c, corpo) => { const r = await fetch(base + u, { method: m, redirect: 'manual', body: corpo, headers: { ...(c && { Authorization: 'Bearer ' + c }), 'x-real-ip': '9.9.9.' + (c === ADM ? 1 : 2) } }), b = Buffer.from(await r.arrayBuffer()); return { s: r.status, t: b.toString('utf8'), b, h: r.headers }; };
  const nova = o => p('POST', '/painel/novidade', ADM, JSON.stringify(o)), manda = b => p('PUT', '/painel/apk?pos=0&total=' + b.length, ADM, b);
  assert.equal((await p('GET', '/app/estado')).t, 'ativo\t1\t\n');
  for (const c of [undefined, PES, 'codigo-inventado-qualquer']) for (const [m, u] of [['GET', '/painel/dados'], ['POST', '/painel/app'], ['POST', '/painel/novidade'], ['PUT', '/painel/apk?pos=0&total=1']])
    assert.equal((await p(m, u, c, m === 'GET' ? undefined : '{"ativo":false}')).s, 401, u + ' ' + c);
  // a pagina so roda o proprio codigo
  const pg = await p('GET', '/nuvem'); assert.match(pg.h.get('content-security-policy'), /default-src 'none'; script-src 'nonce-/); assert.ok(!pg.t.includes('VEZ_DA_PAGINA')); assert.equal(pg.h.get('x-content-type-options'), 'nosniff'); assert.equal((await p('GET', '/painel')).s, 302);
  // novidade com imagem
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
  assert.equal((await nova({ titulo: ' ' })).s, 400); assert.equal((await nova({ titulo: 'x', img: Buffer.alloc(300, 60).toString('base64') })).s, 400); assert.equal((await p('POST', '/painel/novidade', ADM, 'nao e json')).s, 400);
  assert.equal((await nova({ titulo: 'Oi\tgente', texto: 'linha 1\nlinha 2', img: jpg.toString('base64') })).s, 200);
  const l = (await p('GET', '/app/estado')).t.split('\n')[1].split('\t'); assert.deepEqual([l[0], l[3], l[4], l[5], l[6]], ['nov', '1', '0', 'Oi gente', 'linha 1\\nlinha 2']);
  const im = await p('GET', '/app/img/' + l[1]); assert.deepEqual([im.h.get('content-type'), im.b.equals(jpg)], ['image/jpeg', true]);
  // apk: o errado nao entra, e so vale um codigo maior
  assert.equal((await p('GET', '/app/baixar')).s, 404);
  await manda(Buffer.alloc(500, 1)); assert.match((await p('GET', '/painel/apk', ADM)).t, /não é um APK/);
  await manda(apk('com.outro.app', 11, '4')); assert.match((await p('GET', '/painel/apk', ADM)).t, /outro app/);
  const a = apk('com.emulador.psp', 11, '3.7'); await manda(a); assert.deepEqual(JSON.parse((await p('GET', '/painel/apk', ADM)).t), { pacote: 'com.emulador.psp', codigo: 11, nome: '3.7' });
  assert.equal((await nova({ titulo: 'Versao 3.7', apk: true })).s, 200); assert.match((await p('GET', '/app/estado')).t, new RegExp('versao\t11\t3.7\t' + a.length));
  const bx = await p('GET', '/app/baixar'); assert.ok(bx.b.equals(a)); assert.match(bx.h.get('content-disposition'), /Zerai-3\.7\.apk/);
  await manda(a); assert.match((await nova({ titulo: 'de novo', apk: true })).t, /maior que 11/);
  // horas: sem dizer quem
  const h = o => p('POST', '/horas', undefined, new URLSearchParams(o));
  assert.equal((await h({ jogo: 'LIVR00001', titulo: '<b>Jogo</b>', min: 90, vezes: 1 })).s, 200); await h({ jogo: 'LIVR00001', titulo: 'outro nome', min: 30, vezes: 1 });
  for (const r of [{ jogo: '../x', min: 1, vezes: 0 }, { jogo: 'LIVR00001', min: -5, vezes: 0 }, { jogo: 'LIVR00001', min: 1e9, vezes: 0 }]) assert.equal((await h({ titulo: 'x', ...r })).s, 400);
  // desativar e ligar
  await p('POST', '/painel/app', ADM, JSON.stringify({ ativo: false, recado: 'Volto às 20h' })); assert.match((await p('GET', '/app/estado')).t, /^ativo\t0\tVolto às 20h\n/);
  const d = JSON.parse((await p('GET', '/painel/dados', ADM)).t); assert.deepEqual(d.jogos, [['LIVR00001', '<b>Jogo</b>', 120, 2]]); assert.deepEqual([d.minutos, d.dias[13][1], d.ativo, d.registro.length], [120, 120, false, 3]);
  // apagar a novidade da versao tira o apk do ar
  await p('DELETE', '/painel/novidade/' + d.novidades[0].id, ADM); assert.equal((await p('GET', '/app/baixar')).s, 404); assert.equal((await p('GET', '/app/img/' + l[1])).s, 200);
  // volta do disco
  const outro = require('./painel.js').criar(dir, { nomes: async () => [], todos: dir, tamanho: async () => 0, quem: () => ({ id: 'abcd', adm: true }) }, () => false, () => ({}));
  let r; await outro.pedido({ url: '/app/estado', method: 'GET' }, {}, 'ip', (s, x) => { r = x; }); assert.match(r, /^ativo\t0\t/);
});

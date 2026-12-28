// Le o AndroidManifest.xml de dentro de um .apk: pacote, numero e nome da versao. Assim ninguem publica o arquivo errado.
'use strict';
const fsp = require('fs').promises, zlib = require('zlib');
const MAIOR = 5 << 20;

async function manifesto(arq) {
  const f = await fsp.open(arq, 'r');
  try {
    const ler = async (pos, n) => { const b = Buffer.alloc(n), r = await f.read(b, 0, n, pos); if (r.bytesRead !== n) throw new Error('cortado'); return b; };
    const tam = (await f.stat()).size, fim = Math.min(tam, 65557), b = await ler(tam - fim, fim), i = b.lastIndexOf('PK\x05\x06', 'latin1');
    if (i < 0) throw new Error('nao e um apk');
    const n = b.readUInt32LE(i + 12);
    if (n > 32 << 20) throw new Error('indice grande demais');
    const c = await ler(b.readUInt32LE(i + 16), n);
    let achou = null, dex = false;
    for (let p = 0; p + 46 <= n && c.readUInt32LE(p) === 0x02014b50;) {
      const nome = c.toString('utf8', p + 46, p + 46 + c.readUInt16LE(p + 28));
      if (nome === 'AndroidManifest.xml') achou = { modo: c.readUInt16LE(p + 10), tam: c.readUInt32LE(p + 20), pos: c.readUInt32LE(p + 42) };
      if (nome === 'classes.dex') dex = true;
      p += 46 + c.readUInt16LE(p + 28) + c.readUInt16LE(p + 30) + c.readUInt16LE(p + 32);
    }
    if (!achou || !dex || achou.tam > MAIOR) throw new Error('nao e um apk');
    const h = await ler(achou.pos, 30), d = await ler(achou.pos + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), achou.tam);
    return achou.modo ? zlib.inflateRawSync(d, { maxOutputLength: MAIOR }) : d;
  } finally { await f.close(); }
}

function textos(b, p) { // a lista de textos do XML binario
  const n = b.readUInt32LE(p + 8), utf8 = b.readUInt32LE(p + 16) & 256, base = p + b.readUInt32LE(p + 20), l = [];
  for (let i = 0; i < n; i++) {
    let q = base + b.readUInt32LE(p + 28 + i * 4);
    if (utf8) { q += b[q] & 128 ? 2 : 1; let t = b[q++]; if (t & 128) t = (t & 127) << 8 | b[q++]; l.push(b.toString('utf8', q, q + t)); }
    else { let t = b.readUInt16LE(q); q += 2; if (t & 0x8000) { t = (t & 0x7fff) << 16 | b.readUInt16LE(q); q += 2; } l.push(b.toString('utf16le', q, q + t * 2)); }
  }
  return l;
}

/** {pacote, codigo, nome}; erro se o arquivo nao for um apk inteiro. */
exports.ler = async arq => {
  const b = await manifesto(arq); let t = [];
  for (let p = b.readUInt16LE(2); p + 8 <= b.length;) {
    const tipo = b.readUInt16LE(p), tam = b.readUInt32LE(p + 4);
    if (tam < 8) break;
    if (tipo === 1) t = textos(b, p);
    if (tipo === 0x102) { // a primeira marca e <manifest>
      const r = { pacote: '', codigo: 0, nome: '' }, ini = p + 16 + b.readUInt16LE(p + 24), cada = b.readUInt16LE(p + 26);
      for (let i = 0; i < b.readUInt16LE(p + 28); i++) {
        const a = ini + i * cada, nome = t[b.readUInt32LE(a + 4)], v = b.readUInt32LE(a + 16), texto = b[a + 15] === 3 ? t[v] : String(v);
        if (nome === 'package') r.pacote = texto; else if (nome === 'versionCode') r.codigo = v; else if (nome === 'versionName') r.nome = texto;
      }
      if (!r.pacote || !r.codigo) break;
      return r;
    }
    p += tam;
  }
  throw new Error('nao e um apk');
};

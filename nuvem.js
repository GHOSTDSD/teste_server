// A estante de todos: so quem tem um codigo de ADMIN_CODIGOS envia e apaga, e o app de qualquer pessoa ve, sem codigo.
// Estantes particulares (opcional): cada codigo de NUVEM_CODIGOS ve a de todos e mais os jogos que ele mesmo enviou.
// O app le o jogo aos pedacos (Range).
'use strict';
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto'), { pipeline } = require('stream');
const PEDACO = 2 << 20, MAIOR = 4 * 2 ** 30, SOBRA = 64 << 20;
const NOME = /^(?!\.)[^\\/:*?"<>|\p{C}]{1,120}\.(iso|cso|pbp)$/iu;

exports.criar = (pasta, codigos, demais, admins) => {
  const estantes = new Map(), ocupados = new Set(), todos = path.join(String(pasta), 'todos');
  const resumo = c => crypto.createHash('sha256').update(c).digest('hex');
  const cada = (nome, lista, usar) => {
    for (const c of String(lista || '').split(',').map(x => x.trim()).filter(Boolean)) {
      if (c.length < 16) throw new Error(nome + ': cada codigo precisa de 16 letras ou mais');
      usar(resumo(c));
    }
  };
  cada('NUVEM_CODIGOS', codigos, r => estantes.set(r, path.join(String(pasta), r.slice(0, 32))));
  cada('ADMIN_CODIGOS', admins, r => { if (estantes.get(r) !== todos && estantes.has(r)) console.log('um codigo esta em ADMIN_CODIGOS e em NUVEM_CODIGOS: vale como administrador'); estantes.set(r, todos); });
  const corpo = req => new Promise((ok, erro) => {
    const l = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > PEDACO) { req.destroy(); erro(new Error('pedaco grande')); } else l.push(d); });
    req.on('end', () => ok(Buffer.concat(l))); req.on('error', erro); req.on('close', () => erro(new Error('caiu')));
  });
  const nomes = async d => (await fsp.readdir(d).catch(() => [])).filter(x => NOME.test(x));
  const tamanho = f => fsp.stat(f).then(s => s.size, () => -1);

  async function enviar(req, responder, dir, nome, q) {
    const pos = Number(q.get('pos')), total = Number(q.get('total'));
    if (!Number.isSafeInteger(pos) || !Number.isSafeInteger(total) || pos < 0 || total < 1 || total > MAIOR) return responder(400, 'Tamanho errado');
    const b = await corpo(req), parte = path.join(dir, '.' + total + '.' + nome + '.parte');
    if (ocupados.has(parte)) return responder(423, 'Este jogo ja esta sendo enviado');
    ocupados.add(parte);
    try {
      await fsp.mkdir(dir, { recursive: true });
      const tem = Math.max(0, await tamanho(parte));
      if (tem !== pos) return responder(409, String(tem)); // a pagina continua de onde parou
      if (!b.length || pos + b.length > total) return responder(400, 'Pedaco errado');
      const d = await fsp.statfs(dir);
      if (d.bavail * d.bsize < total - pos + SOBRA) return responder(507, 'Sem espaco no servidor');
      try { await fsp.appendFile(parte, b); } catch (e) { await fsp.truncate(parte, pos).catch(() => {}); throw e; }
      if (pos + b.length === total) await fsp.rename(parte, path.join(dir, nome));
      responder(200, String(pos + b.length));
    } finally { ocupados.delete(parte); }
  }
  async function ler(req, res, responder, arq, mais) {
    const n = await tamanho(arq);
    if (n < 0) return responder(404, 'Este jogo saiu da nuvem');
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), de = m ? Number(m[1]) : 0, ate = m && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
    if (de > ate) { res.writeHead(416, { 'Content-Range': 'bytes */' + n }); return res.end(); }
    res.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': ate - de + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', ...mais, ...(m && { 'Content-Range': `bytes ${de}-${ate}/${n}` }) });
    pipeline(fs.createReadStream(arq, { start: de, end: ate }), res, () => {});
  }

  const donoDe = req => { const v = req.headers.authorization; return v === undefined ? null : resumo(String(v).replace(/^Bearer /, '')); };
  const pedido = async (req, res, ip, responder) => {
    try {
      const u = new URL(req.url, 'http://x');
      if (req.method === 'GET' && u.pathname === '/nuvem') {
        const vez = crypto.randomBytes(16).toString('base64'); // so o codigo desta pagina roda: nada colado num nome de jogo vira programa
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY',
          'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${vez}'; style-src 'nonce-${vez}'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
        return res.end(PAGINA.replaceAll('VEZ_DA_PAGINA', vez));
      }
      if (!estantes.size || !pasta) return responder(503, 'A nuvem nao esta ligada no servidor');
      // Sem codigo nenhum e o app de qualquer pessoa: so le a estante de todos. Codigo errado continua sendo recusado.
      const dono = donoDe(req), minha = dono === null ? null : estantes.get(dono);
      if (minha === undefined) return demais('n' + ip, 20) ? responder(429, 'Muitas tentativas, espere 10 minutos') : responder(401, 'Codigo da nuvem errado');
      if (req.method === 'GET' && u.pathname === '/nuvem/quem') return responder(200, minha === null ? 'todos' : minha === todos ? 'adm' : 'particular');
      const vistas = minha && minha !== todos ? [minha, todos] : [todos]; // com o mesmo nome nas duas, vale a particular
      if (req.method === 'GET' && u.pathname === '/nuvem/lista') {
        const onde = new Map(), so = u.searchParams.has('minha') && minha ? [minha] : vistas; // a pagina so mostra o que da para apagar
        for (const d of so) for (const x of await nomes(d)) if (!onde.has(x)) onde.set(x, path.join(d, x));
        return responder(200, (await Promise.all([...onde.keys()].sort().map(async x => await tamanho(onde.get(x)) + '\t' + x + '\n'))).filter(x => x[0] !== '-').join(''));
      }
      const nome = u.pathname.startsWith('/nuvem/jogo/') ? decodeURIComponent(u.pathname.slice(12)) : '';
      if (!NOME.test(nome)) return responder(404, 'Use um arquivo .iso, .cso ou .pbp');
      if (req.method === 'GET') {
        let arq; for (const d of vistas) { arq = path.join(d, nome); if (await tamanho(arq) >= 0) break; }
        return await ler(req, res, responder, arq);
      }
      if (!minha) return responder(403, 'So o administrador envia e apaga');
      if (req.method === 'PUT') return await enviar(req, responder, minha, nome, u.searchParams);
      if (req.method === 'DELETE') { await fsp.rm(path.join(minha, nome), { force: true }); return responder(200, 'Apagado'); }
      responder(405, 'Nada aqui');
    } catch (e) {
      if (e instanceof URIError) return responder(400, 'Nome errado');
      if (!req.destroyed || !res.destroyed) console.error('nuvem:', e.message);
      if (res.headersSent || res.destroyed) res.destroy(); else responder(500, 'Erro no servidor');
    }
  };
  // O painel usa as mesmas pecas: o envio que continua de onde parou, a leitura aos pedacos e os codigos.
  return Object.assign(pedido, { enviar, ler, corpo, nomes, tamanho, todos, quem: req => { const r = donoDe(req); return r && estantes.has(r) ? { id: r, adm: estantes.get(r) === todos } : null; },
    /** Envios abandonados ha mais de 3 dias so ocupam espaco. */
    faxina: async () => { for (const d of new Set([...estantes.values(), path.join(String(pasta), '..', 'app')])) for (const x of await fsp.readdir(d).catch(() => [])) if (x.startsWith('.') && x.endsWith('.parte')) { const f = path.join(d, x), s = await fsp.stat(f).catch(() => null); if (s && Date.now() - s.mtimeMs > 3 * 86400e3) await fsp.rm(f, { force: true }); } } });
};


const PAGINA = fs.readFileSync(path.join(__dirname, 'painel.html'), 'utf8');

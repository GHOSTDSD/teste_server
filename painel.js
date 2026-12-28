// O painel do administrador, e o que o app pergunta ao abrir: novidades, atualizacao, se esta ligado. Conta tambem as horas jogadas.
// Das horas vao so o jogo e os minutos: nada diz quem jogou.
'use strict';
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto'), apk = require('./apk.js');
const PACOTE = process.env.PACOTE || 'com.emulador.psp', MAX_JOGOS = 3000, MAX_NOVIDADES = 30, DIAS = 60;
const limpo = (s, n) => String(s || '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, n);
const limpoLinhas = (s, n) => String(s || '').replace(/\r/g, '').split('\n').map(x => limpo(x, n)).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const hoje = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const formato = b => b.length < 100 ? null : b.readUIntBE(0, 3) === 0xffd8ff ? 'jpg' : b.toString('latin1', 1, 4) === 'PNG' ? 'png' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
const TIPO = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

exports.criar = (pasta, nuvem, demais, salasAgora) => {
  const arquivo = pasta && path.join(pasta, 'painel.json'), dir = pasta && path.join(pasta, 'app');
  let e = { ativo: true, recado: '', novidades: [], apk: null, jogos: {}, dias: {}, registro: [] }, sujo = false;
  if (arquivo) try { e = { ...e, ...JSON.parse(fs.readFileSync(arquivo, 'utf8')) }; } catch (x) {
    if (x.code !== 'ENOENT') { console.error('painel ilegivel, guardado ao lado:', x.message); try { fs.renameSync(arquivo, arquivo + '.ruim'); } catch (y) { /* fica onde esta */ } }
  }
  const jogos = new Map(Object.entries(e.jogos)); // id -> [titulo, minutos, partidas]
  function gravar(ja) {
    if (!arquivo || !(sujo || ja)) return;
    sujo = false;
    try {
      fs.mkdirSync(pasta, { recursive: true });
      fs.writeFileSync(arquivo + '.novo', JSON.stringify({ ...e, jogos: Object.fromEntries(jogos) }), { mode: 0o600 });
      fs.renameSync(arquivo + '.novo', arquivo);
    } catch (x) { sujo = true; console.error('painel nao gravado:', x.message); }
  }
  const anotar = (quem, o) => { e.registro.unshift([Date.now(), quem.slice(0, 4), o]); e.registro.length = Math.min(e.registro.length, 40); gravar(true); };

  /** Uma linha por coisa, com tabulacao: o app le sem biblioteca. */
  function estado() {
    const t = s => s.replace(/\n/g, '\\n');
    return ['ativo\t' + (e.ativo ? 1 : 0) + '\t' + t(e.recado), e.apk && ['versao', e.apk.codigo, e.apk.nome, e.apk.tam].join('\t'),
      ...e.novidades.map(n => ['nov', n.id, n.quando, n.img ? 1 : 0, n.codigo || 0, t(n.titulo), t(n.texto)].join('\t'))].filter(Boolean).join('\n') + '\n';
  }
  /** [codigo, texto] */
  function horas(f) {
    const id = f.get('jogo') || '', min = Number(f.get('min')), vezes = Number(f.get('vezes'));
    if (!/^[A-Z0-9]{6,12}$/.test(id) || !Number.isInteger(min) || !Number.isInteger(vezes) || min < 1 || min > 1440 || vezes < 0 || vezes > 100) return [400, 'Horas erradas'];
    if (!jogos.has(id) && jogos.size >= MAX_JOGOS) return [503, 'Cheio'];
    const j = jogos.get(id) || [limpo(f.get('titulo'), 60) || id, 0, 0], d = hoje();
    j[1] += min; j[2] += vezes; jogos.set(id, j);
    e.dias[d] = (e.dias[d] || 0) + min;
    const l = Object.keys(e.dias).sort(); while (l.length > DIAS) delete e.dias[l.shift()];
    sujo = true;
    return [200, 'ok'];
  }
  async function dados() {
    let livre = 0, ocupado = 0, quantos = 0;
    try { const d = await fsp.statfs(pasta); livre = d.bavail * d.bsize; } catch (x) { /* ainda sem pasta */ }
    for (const x of await nuvem.nomes(nuvem.todos)) { quantos++; ocupado += Math.max(0, await nuvem.tamanho(path.join(nuvem.todos, x))); }
    const dias = []; for (let i = 13; i >= 0; i--) { const d = hoje(Date.now() - i * 86400e3); dias.push([d, e.dias[d] || 0]); }
    const l = [...jogos].map(([id, j]) => [id, ...j]).sort((a, b) => b[2] - a[2]);
    return { ativo: e.ativo, recado: e.recado, apk: e.apk, novidades: e.novidades, registro: e.registro, dias, jogos: l.slice(0, 200), minutos: l.reduce((s, x) => s + x[2], 0), partidas: l.reduce((s, x) => s + x[3], 0), nuvem: { quantos, ocupado, livre }, salas: salasAgora() };
  }
  const novoApk = () => path.join(dir, 'novo.apk');
  async function conferirApk() {
    let a; try { a = await apk.ler(novoApk()); } catch (x) { await fsp.rm(novoApk(), { force: true }); throw Object.assign(new Error('Este arquivo não é um APK inteiro'), { n: 400 }); }
    const erro = a.pacote !== PACOTE ? 'Este APK é de outro app (' + limpo(a.pacote, 60) + ')' : e.apk && a.codigo <= e.apk.codigo ? 'O código da versão precisa ser maior que ' + e.apk.codigo + ', e este é ' + a.codigo + '. Aumente no projeto e gere de novo' : null;
    if (erro) { await fsp.rm(novoApk(), { force: true }); throw Object.assign(new Error(erro), { n: 400 }); }
    return a;
  }
  const resumo = arq => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(arq).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no); });
  const tirarApk = async () => { const a = e.apk; e.apk = null; if (a) await fsp.rm(path.join(dir, a.arq), { force: true }); };

  async function publicar(o) {
    const titulo = limpo(o.titulo, 60), texto = limpoLinhas(o.texto, 400);
    if (!titulo) throw Object.assign(new Error('Falta o título'), { n: 400 });
    const b = o.img ? Buffer.from(String(o.img), 'base64') : null, f = b && formato(b);
    if (b && !f) throw Object.assign(new Error('A imagem precisa ser JPG, PNG ou WebP'), { n: 400 });
    await fsp.mkdir(dir, { recursive: true });
    const a = o.apk ? await conferirApk() : null, id = crypto.randomBytes(8).toString('hex');
    if (f) await fsp.writeFile(path.join(dir, id + '.' + f), b);
    if (a) {
      const arq = 'zerai-' + a.codigo + '.apk', sha = await resumo(novoApk()), tam = await nuvem.tamanho(novoApk());
      await tirarApk(); await fsp.rename(novoApk(), path.join(dir, arq));
      e.apk = { arq, codigo: a.codigo, nome: limpo(a.nome, 20) || String(a.codigo), tam, sha };
    }
    e.novidades.unshift({ id, quando: Date.now(), titulo, texto, img: f || '', codigo: a ? a.codigo : 0 });
    for (const x of e.novidades.splice(MAX_NOVIDADES)) if (x.img) await fsp.rm(path.join(dir, x.id + '.' + x.img), { force: true });
    return titulo + (a ? ' (versão ' + e.apk.nome + ')' : '');
  }

  /** As paginas do app: abertas, so para ler. */
  async function doApp(req, res, responder, caminho) {
    if (req.method !== 'GET') return responder(405, 'Nada aqui');
    if (caminho === '/app/estado') return responder(200, estado());
    const m = /^\/app\/img\/([0-9a-f]{16})$/.exec(caminho), n = m && e.novidades.find(x => x.id === m[1] && x.img);
    if (n) return nuvem.ler(req, res, responder, path.join(dir, n.id + '.' + n.img), { 'Content-Type': TIPO[n.img], 'Cache-Control': 'public, max-age=31536000, immutable' });
    if (caminho === '/app/baixar' && e.apk) return nuvem.ler(req, res, responder, path.join(dir, e.apk.arq), { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': 'attachment; filename="Zerai-' + e.apk.nome.replace(/[^\w.-]/g, '_') + '.apk"', 'X-Resumo-SHA256': e.apk.sha });
    responder(404, 'Nada aqui');
  }
  async function doAdm(req, res, responder, u, ip) {
    const quem = nuvem.quem(req);
    if (!quem || !quem.adm) return demais('n' + ip, 20) ? responder(429, 'Muitas tentativas, espere 10 minutos') : responder(401, 'Só o administrador entra aqui');
    const json = o => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
    const corpo = async () => { try { const o = JSON.parse((await nuvem.corpo(req)).toString('utf8')); if (o && typeof o === 'object') return o; } catch (x) { /* cai abaixo */ } throw Object.assign(new Error('Pedido errado'), { n: 400 }); };
    const c = req.method + ' ' + u.pathname;
    if (c === 'GET /painel/dados') return json(await dados());
    if (c === 'PUT /painel/apk') return nuvem.enviar(req, responder, dir, 'novo.apk', u.searchParams);
    if (c === 'GET /painel/apk') return json(await conferirApk());
    if (c === 'POST /painel/novidade') { anotar(quem.id, 'Publicou: ' + await publicar(await corpo())); return json({}); }
    if (c === 'POST /painel/app') {
      const o = await corpo(); e.ativo = o.ativo !== false; e.recado = limpoLinhas(o.recado, 160);
      anotar(quem.id, e.ativo ? 'Ligou o app' : 'Desativou o app'); return json({});
    }
    const m = /^DELETE \/painel\/novidade\/([0-9a-f]{16})$/.exec(c), n = m && e.novidades.find(x => x.id === m[1]);
    if (n) {
      e.novidades = e.novidades.filter(x => x !== n);
      if (n.img) await fsp.rm(path.join(dir, n.id + '.' + n.img), { force: true });
      if (n.codigo && e.apk && e.apk.codigo === n.codigo) await tirarApk(); // publicou uma versao ruim: ela para de ser oferecida
      anotar(quem.id, 'Apagou: ' + n.titulo); return json({});
    }
    responder(404, 'Nada aqui');
  }
  return {
    gravar, horas,
    async pedido(req, res, ip, responder) {
      try {
        const u = new URL(req.url, 'http://x');
        if (u.pathname.startsWith('/painel') && !pasta) return responder(503, 'Falta o Volume no servidor');
        await (u.pathname.startsWith('/app/') ? doApp(req, res, responder, u.pathname) : doAdm(req, res, responder, u, ip));
      } catch (x) {
        if (!x.n && !req.destroyed) console.error('painel:', x.message);
        if (res.headersSent || res.destroyed) res.destroy(); else responder(x.n || 500, x.n ? x.message : 'Erro no servidor');
      }
    }
  };
};

// Estantes particulares: cada codigo de NUVEM_CODIGOS ve so os jogos que ele mesmo enviou. O app le o jogo aos pedacos (Range).
'use strict';
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto'), { pipeline } = require('stream');
const PEDACO = 2 << 20, MAIOR = 4 * 2 ** 30, SOBRA = 64 << 20;
const NOME = /^(?!\.)[^\\/:*?"<>|\p{C}]{1,120}\.(iso|cso|pbp)$/iu;

exports.criar = (pasta, codigos, demais) => {
  const estantes = new Map(), ocupados = new Set();
  const resumo = c => crypto.createHash('sha256').update(c).digest('hex');
  for (const c of String(codigos || '').split(',').map(x => x.trim()).filter(Boolean)) {
    if (c.length < 16) throw new Error('NUVEM_CODIGOS: cada codigo precisa de 16 letras ou mais');
    estantes.set(resumo(c), path.join(String(pasta), resumo(c).slice(0, 32)));
  }
  const corpo = req => new Promise((ok, erro) => {
    const l = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > PEDACO) { req.destroy(); erro(new Error('pedaco grande')); } else l.push(d); });
    req.on('end', () => ok(Buffer.concat(l))); req.on('error', erro); req.on('close', () => erro(new Error('caiu')));
  });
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
  async function ler(req, res, responder, arq) {
    const n = await tamanho(arq);
    if (n < 0) return responder(404, 'Este jogo saiu da nuvem');
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), de = m ? Number(m[1]) : 0, ate = m && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
    if (de > ate) { res.writeHead(416, { 'Content-Range': 'bytes */' + n }); return res.end(); }
    res.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': ate - de + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', ...(m && { 'Content-Range': `bytes ${de}-${ate}/${n}` }) });
    pipeline(fs.createReadStream(arq, { start: de, end: ate }), res, () => {});
  }

  return async (req, res, ip, responder) => {
    try {
      const u = new URL(req.url, 'http://x');
      if (req.method === 'GET' && u.pathname === '/nuvem') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' }); return res.end(PAGINA); }
      if (!estantes.size || !pasta) return responder(503, 'A nuvem nao esta ligada no servidor');
      const dir = estantes.get(resumo(String(req.headers.authorization || '').replace(/^Bearer /, '')));
      if (!dir) return demais('n' + ip, 20) ? responder(429, 'Muitas tentativas, espere 10 minutos') : responder(401, 'Codigo da nuvem errado');
      if (req.method === 'GET' && u.pathname === '/nuvem/lista') {
        const l = (await fsp.readdir(dir).catch(() => [])).filter(x => NOME.test(x)).sort();
        return responder(200, (await Promise.all(l.map(async x => await tamanho(path.join(dir, x)) + '\t' + x + '\n'))).join(''));
      }
      const nome = u.pathname.startsWith('/nuvem/jogo/') ? decodeURIComponent(u.pathname.slice(12)) : '';
      if (!NOME.test(nome)) return responder(404, 'Use um arquivo .iso, .cso ou .pbp');
      if (req.method === 'GET') return await ler(req, res, responder, path.join(dir, nome));
      if (req.method === 'PUT') return await enviar(req, responder, dir, nome, u.searchParams);
      if (req.method === 'DELETE') { await fsp.rm(path.join(dir, nome), { force: true }); return responder(200, 'Apagado'); }
      responder(405, 'Nada aqui');
    } catch (e) {
      if (e instanceof URIError) return responder(400, 'Nome errado');
      if (!req.destroyed || !res.destroyed) console.error('nuvem:', e.message);
      if (res.headersSent || res.destroyed) res.destroy(); else responder(500, 'Erro no servidor');
    }
  };
};

const PAGINA = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Meus jogos na nuvem</title>
<style>body{font:18px system-ui;max-width:560px;margin:40px auto;padding:0 16px;background:#141a30;color:#fff}input,button{font:inherit;padding:10px;margin:6px 0}#c{width:100%;box-sizing:border-box}progress{width:100%}li{margin:8px 0}li button{margin-left:10px;padding:4px 10px}</style>
<h1>Meus jogos na nuvem</h1><p>Envie as cópias dos jogos que são seus. Só quem tem o seu código vê esta estante.</p>
<label>Código<input id="c" type="password" autocomplete="off"></label><button id="v">Ver estante</button>
<p><label>Jogo (.iso, .cso ou .pbp)<br><input id="f" type="file" accept=".iso,.cso,.pbp"></label> <button id="e">Enviar</button></p>
<progress id="p" max="1" value="0" aria-label="Envio"></progress><p id="m" role="status"></p><ul id="l"></ul>
<script>
const $=i=>document.getElementById(i),diz=t=>$('m').textContent=t;
const pedir=(u,o={})=>fetch('/nuvem/'+u,{...o,headers:{Authorization:'Bearer '+$('c').value.trim()}});
async function ver(){const r=await pedir('lista'),t=await r.text();if(!r.ok)return diz(t);$('l').replaceChildren();
for(const x of t.split('\\n').filter(Boolean)){const [n,...q]=x.split('\\t'),nome=q.join(''),li=document.createElement('li'),b=document.createElement('button');li.textContent=nome+' ('+Math.round(n/1048576)+' MB)';b.textContent='Apagar';b.onclick=async()=>{if(confirm('Apagar '+nome+' da nuvem?')){diz(await(await pedir('jogo/'+encodeURIComponent(nome),{method:'DELETE'})).text());ver()}};li.append(b);$('l').append(li)}}
async function enviar(){const f=$('f').files[0];if(!f)return diz('Escolha o arquivo');let pos=0,falhas=0;$('e').disabled=true;
try{while(pos<f.size){let r;try{r=await pedir('jogo/'+encodeURIComponent(f.name)+'?pos='+pos+'&total='+f.size,{method:'PUT',body:f.slice(pos,pos+${PEDACO})})}catch(e){}
if(r&&(r.ok||r.status==409)){pos=Number(await r.text());falhas=0;$('p').value=pos/f.size;diz(Math.floor(pos/f.size*100)+'%');continue}
if(r&&r.status!=423&&r.status<500||r&&r.status==507)return diz(await r.text());if(++falhas>8)return diz('A internet caiu. Toque em Enviar para continuar de onde parou');await new Promise(k=>setTimeout(k,falhas*1000))}
diz('Pronto: o jogo aparece no app');ver()}finally{$('e').disabled=false}}
$('v').onclick=()=>ver().catch(()=>diz('Sem internet'));$('e').onclick=enviar;
</script></html>`;

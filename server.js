// Salas do Zeraí. A lista e a senha vao por HTTPS; o jogo vai por uma porta TCP so. Cada conexao do jogo comeca com
// "SB1 <codigo> c|r|v\n": o codigo so sai para quem acertou a senha, e prende a conexao na sala dele.
//   c: lista de jogadores do PSP (porta 27312 do motor)    v: voz (voz.js)    r: repasse dos dados (porta 27313, protocolo aemu_postoffice)
'use strict';
const http = require('http'), net = require('net'), crypto = require('crypto'), { olhar } = require('./filtro.js');
// Num volume do Railway os perfis sobrevivem a uma reinicializacao; sem volume, ficam so na memoria.
const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH, perfis = require('./perfis.js').criar(process.env.PERFIS || (volume ? volume + '/perfis.json' : null));

const MAX_SALAS = 200, MAX_JOGADORES = 16, MAX_CONEXOES = 80, VAZIA = 30 * 60e3, CODIGOS = 200;
const FILA = 1 << 20; // quem nao le o que recebe nao pode encher a memoria
// shortcut: salas so na memoria, reiniciar o servidor apaga todas; guardar em disco se isso incomodar
const salas = new Map(), codigos = new Map(), tentativas = new Map();
const novoId = n => crypto.randomBytes(n).toString('hex');
const resumo = s => crypto.createHash('sha256').update(s).digest();

function codigoNovo(sala, ip) {
  if (sala.codigos.size >= CODIGOS) { const velho = [...sala.codigos].find(c => !codigos.get(c).conexoes.size); if (!velho) return null; sala.codigos.delete(velho); codigos.delete(velho); }
  const c = novoId(16);
  sala.codigos.add(c); codigos.set(c, { sala, conexoes: new Set(), autor: novoId(4), ip });
  return c;
}
function fecharSala(s) {
  for (const c of s.codigos) { for (const x of codigos.get(c).conexoes) x.destroy(); codigos.delete(c); }
  salas.delete(s.id);
}
const faxina = setInterval(() => {
  const t = Date.now();
  for (const s of [...salas.values()]) { if (s.jogadores.size) s.visto = t; else if (t - s.visto > VAZIA) fecharSala(s); }
  for (const [ip, x] of tentativas) if (t > x.ate) tentativas.delete(ip);
  perfis.gravar(); painel.gravar();
}, 60e3);
faxina.unref();

/** Conta pedidos por endereco: sem isto a senha poderia ser adivinhada na forca bruta. */
function demais(chave, max) {
  const t = Date.now(); let x = tentativas.get(chave);
  if (!x || t > x.ate) tentativas.set(chave, x = { n: 0, ate: t + 10 * 60e3 });
  return ++x.n > max;
}

const chat = require('./chat.js').criar(codigos, demais), voz = require('./voz.js').criar(chat.calado);

// ------------------------------------------------------------ lista de salas (HTTPS)
const limpo = (s, n) => String(s || '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, n);
const PUBLICO = { host: process.env.RAILWAY_TCP_PROXY_DOMAIN || process.env.TCP_HOST, porta: process.env.RAILWAY_TCP_PROXY_PORT || process.env.TCP_PORTA };

const pastaNuvem = process.env.NUVEM_PASTA || (volume ? volume + '/nuvem' : null);
const nuvem = require('./nuvem.js').criar(pastaNuvem, process.env.NUVEM_CODIGOS, demais, process.env.ADMIN_CODIGOS);
const painel = require('./painel.js').criar(process.env.PAINEL_PASTA || volume || (pastaNuvem ? require('path').dirname(pastaNuvem) : null), nuvem, demais,
  () => ({ abertas: salas.size, jogadores: [...salas.values()].reduce((n, s) => n + s.jogadores.size, 0) }));
if (pastaNuvem) { nuvem.faxina().catch(() => {}); setInterval(() => nuvem.faxina().catch(() => {}), 6 * 3600e3).unref(); }

function pedido(req, res) {
  const responder = (n, t) => { res.writeHead(n, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(t); };
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
  const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress);
  if (req.method === 'GET' && req.url === '/') return responder(200, 'Zeraí salas: ' + salas.size);
  if (req.method === 'GET' && req.url === '/salas')
    return responder(200, [...salas.values()].map(s => [s.id, s.jogadores.size, s.senha ? 1 : 0, s.nome].join('\t') + '\n').join(''));
  if (req.method === 'GET' && /^\/painel\/?$/.test(req.url)) { res.writeHead(302, { Location: '/nuvem' }); return res.end(); }
  if (/^\/(?:painel|app)\//.test(req.url)) return painel.pedido(req, res, ip, responder);
  if (/^\/nuvem(?:[/?]|$)/.test(req.url)) return nuvem(req, res, ip, responder);
  if (req.method !== 'POST') return responder(404, 'Nada aqui');
  const partes = []; let tam = 0;
  req.on('data', d => { tam += d.length; if (tam > 2048) req.destroy(); else partes.push(d); });
  req.on('error', () => {});
  req.on('end', () => {
    const f = new URLSearchParams(Buffer.concat(partes).toString('utf8')), senha = String(f.get('senha') || '').slice(0, 64);
    const entrou = s => {
      const c = codigoNovo(s, ip);
      if (!c) return responder(503, 'Sala cheia');
      if (!PUBLICO.host || !PUBLICO.porta) return responder(503, 'Falta ligar o TCP Proxy no servidor');
      responder(200, [c, PUBLICO.host, PUBLICO.porta, s.nome].join('\t'));
    };
    if (req.url === '/criar') {
      if (!PUBLICO.host || !PUBLICO.porta) return responder(503, 'Falta ligar o TCP Proxy no servidor');
      const nome = limpo(f.get('nome'), 24);
      if (!nome) return responder(400, 'Falta o nome da sala');
      const visto = olhar(nome); if (!visto.ok || visto.texto !== nome) return responder(400, 'Escolha outro nome para a sala'); // todos leem na lista
      if ([...salas.values()].some(s => s.nome.toLowerCase() === nome.toLowerCase())) return responder(409, 'Ja existe uma sala com esse nome');
      if (salas.size >= MAX_SALAS) return responder(503, 'Servidor cheio');
      if (demais('c' + ip, 10)) return responder(429, 'Muitas salas criadas, espere 10 minutos');
      const s = { id: novoId(6), nome, senha: senha ? resumo(senha) : null, visto: Date.now(), codigos: new Set(), jogadores: new Set(), grupos: new Map(), sessoes: new Map(), esperando: new Set(), proximo: 1 };
      salas.set(s.id, s);
      return entrou(s);
    }
    if (req.url === '/entrar') {
      const s = salas.get(String(f.get('id')));
      if (!s) return responder(404, 'Essa sala fechou');
      if (s.senha) {
        if (demais('s' + ip, 20)) return responder(429, 'Muitas tentativas, espere 10 minutos');
        if (!crypto.timingSafeEqual(s.senha, resumo(senha))) return responder(403, 'Senha errada');
      }
      return entrou(s);
    }
    if (req.url === '/ver') { const c = codigos.get(String(f.get('codigo'))); return c ? responder(200, c.sala.nome) : responder(404, 'Essa sala fechou'); }
    if (req.url.startsWith('/chat/')) return responder(...chat(req.url, f, ip));
    if (req.url === '/perfil') return demais('p' + ip, 60) ? responder(429, 'Espere 10 minutos') : responder(...perfis.guardar(f));
    if (req.url === '/perfil/ver') return demais('v' + ip, 200) ? responder(429, 'Espere 10 minutos') : responder(...perfis.ver(f));
    if (req.url === '/horas') return demais('h' + ip, 60) ? responder(429, 'Espere 10 minutos') : responder(...painel.horas(f));
    responder(404, 'Nada aqui');
  });
}

// ------------------------------------------------------------ porta do jogo
function mandar(s, b) { if (s.destroyed) return; if (s.writableLength > FILA) s.destroy(); else s.write(b); }

function conexao(s) {
  s.setNoDelay(true); s.setKeepAlive(true, 30e3);
  s.on('error', () => {});
  let buf = Buffer.alloc(0), tratar = null;
  const prazo = setTimeout(() => { if (!tratar) s.destroy(); }, 10e3);
  s.on('close', () => clearTimeout(prazo));
  s.on('data', d => {
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    if (!tratar) {
      const i = buf.indexOf(10);
      if (i < 0) { if (buf.length > 64) s.destroy(); return; }
      const m = /^SB1 ([0-9a-f]{32}) ([crv])$/.exec(buf.toString('latin1', 0, i)), c = m && codigos.get(m[1]);
      if (!c || c.conexoes.size >= MAX_CONEXOES) return s.destroy();
      c.conexoes.add(s); s.on('close', () => c.conexoes.delete(s));
      buf = buf.subarray(i + 1);
      tratar = m[2] === 'c' ? jogador(s, c.sala) : m[2] === 'v' ? voz(s, c, m[1]) : repasse(s, c.sala);
    }
    while (buf.length && !s.destroyed) { const n = tratar(buf); if (!n) break; buf = buf.subarray(n); }
    if (buf.length > FILA) s.destroy();
  });
}

// Lista de jogadores: o mesmo que o proAdhocServer do PPSSPP faz, por sala.
const LOGIN = 1, CONECTAR = 2, SAIR = 3, PROCURAR = 4, FIM = 5, DONO = 6, CONVERSA = 7, NOME = 128, GRUPO = 8, TEXTO = 64;
const TAMANHO = { 0: 1, [LOGIN]: 1 + 6 + NOME + 9, [CONECTAR]: 1 + GRUPO, [SAIR]: 1, [PROCURAR]: 1, [CONVERSA]: 1 + TEXTO };

function jogador(s, sala) {
  const eu = { s, mac: null, nome: null, ip: null, grupo: null };
  const apresentar = x => Buffer.concat([Buffer.from([CONECTAR]), x.nome, x.mac, x.ip]);
  const sair = () => {
    const g = eu.grupo; if (!g) return;
    eu.grupo = null; g.membros.delete(eu);
    for (const x of g.membros) mandar(x.s, Buffer.concat([Buffer.from([SAIR]), eu.ip]));
    if (!g.membros.size) sala.grupos.delete(g.chave);
  };
  s.setTimeout(60e3, () => s.destroy()); // o motor da sinal de vida o tempo todo
  s.on('close', () => { sair(); if (sala.jogadores.delete(eu)) sala.visto = Date.now(); });
  return b => {
    const op = b[0], n = TAMANHO[op];
    if (!n || (op !== LOGIN) !== !!eu.mac) { s.destroy(); return 0; }
    if (b.length < n) return 0;
    if (op === LOGIN) {
      const mac = Buffer.from(b.subarray(1, 7));
      for (const x of sala.jogadores) if (x.mac.equals(mac)) x.s.destroy(), x.sair(); // voltou depois de cair
      if (sala.jogadores.size >= MAX_JOGADORES || mac.every(x => x === 0) || mac.every(x => x === 255)) { s.destroy(); return 0; }
      eu.mac = mac; eu.nome = Buffer.from(b.subarray(7, 7 + NOME)); eu.nome[NOME - 1] = 0;
      // Todos chegam pela mesma ponte: um endereco inventado para cada, porque o motor distingue os jogadores por ele.
      const k = sala.proximo++; eu.ip = Buffer.from([10, 77, (k >> 8) & 255, k & 255]);
      eu.sair = () => { sair(); sala.jogadores.delete(eu); };
      sala.jogadores.add(eu);
    } else if (op === CONECTAR) {
      const nome = Buffer.from(b.subarray(1, n)), chave = nome.toString('latin1').split('\0')[0];
      if (eu.grupo || !/^[A-Za-z0-9]*$/.test(chave)) { s.destroy(); return 0; }
      let g = sala.grupos.get(chave);
      if (!g) { const id = crypto.randomBytes(6); id[0] = id[0] & 0xfc | 2; sala.grupos.set(chave, g = { chave, nome, id, membros: new Set() }); }
      for (const x of g.membros) { mandar(x.s, apresentar(eu)); mandar(s, apresentar(x)); }
      g.membros.add(eu); eu.grupo = g;
      mandar(s, Buffer.concat([Buffer.from([DONO]), g.id]));
    } else if (op === SAIR) sair();
    else if (op === PROCURAR) {
      for (const g of sala.grupos.values()) mandar(s, Buffer.concat([Buffer.from([PROCURAR]), g.nome, g.id]));
      mandar(s, Buffer.from([FIM]));
    } else if (op === CONVERSA && eu.grupo) {
      const t = Buffer.from(b.subarray(0, n)); t[n - 1] = 0;
      if (!olhar(t.toString('utf8', 1).split('\0')[0]).ok) return n; // o chat do proprio motor passa pelo mesmo filtro
      for (const x of eu.grupo.membros) if (x !== eu) mandar(x.s, Buffer.concat([t, eu.nome]));
    }
    return n;
  };
}

// Repasse. init: tipo i32, origem 8, porta u16, destino 8, porta u16
const PDP = 0, ESCUTA = 1, LIGAR = 2, ACEITAR = 3, PDP_SOLTO = 4, INIT = 24, MAX_PDP = 20 * 1024, MAX_PTP = 100 * 1024;
const chave = (tipo, mac, porta) => tipo + mac.toString('hex', 0, 6) + ':' + porta;
const ficha = (mac, porta) => { const b = Buffer.alloc(10); mac.copy(b, 0, 0, 6); b.writeUInt16LE(porta, 8); return b; };

function repasse(s, sala) {
  let tipo = -1, mac, porta, par = null, nome = null;
  const registrar = (k, x) => { const velho = sala.sessoes.get(k); nome = k; sala.sessoes.set(k, x); if (velho) velho.s.destroy(); };
  const eu = { s, ligar: p => { par = p; }, tentar: null };
  s.on('close', () => { if (nome && sala.sessoes.get(nome) === eu) sala.sessoes.delete(nome); sala.esperando.delete(eu); if (par) par.s.destroy(); });
  return b => {
    if (tipo < 0) {
      if (b.length < INIT) return 0;
      tipo = b.readInt32LE(0); mac = Buffer.from(b.subarray(4, 10)); porta = b.readUInt16LE(12);
      const dMac = Buffer.from(b.subarray(14, 20)), dPorta = b.readUInt16LE(22);
      if (tipo === PDP || tipo === PDP_SOLTO) { tipo = PDP; registrar(chave('d', mac, porta), eu); }
      else if (tipo === ESCUTA) { registrar(chave('l', mac, porta), eu); for (const x of [...sala.esperando]) x.tentar(); }
      else if (tipo === LIGAR) {
        registrar(chave('c', mac, porta) + '>' + chave('', dMac, dPorta), eu);
        eu.mac = mac; eu.porta = porta;
        eu.tentar = () => { const l = sala.sessoes.get(chave('l', dMac, dPorta)); if (l) { sala.esperando.delete(eu); mandar(l.s, ficha(mac, porta)); } };
        sala.esperando.add(eu); eu.tentar(); // o outro lado pode ainda nao estar escutando
        const t = setTimeout(() => { if (!par) s.destroy(); }, 20e3); s.on('close', () => clearTimeout(t));
      } else if (tipo === ACEITAR) {
        const c = sala.sessoes.get(chave('c', dMac, dPorta) + '>' + chave('', mac, porta));
        if (!c || c.usado) { s.destroy(); return 0; }
        c.usado = true; par = c; c.ligar(eu);
        mandar(s, ficha(c.mac, c.porta)); mandar(c.s, ficha(mac, porta));
        c.s.emit('data', Buffer.alloc(0)); // o que ele ja mandou enquanto esperava
      } else { s.destroy(); return 0; }
      return INIT;
    }
    if (tipo === ESCUTA) return b.length;
    if (tipo === PDP) {
      if (b.length < 14) return 0;
      const n = b.readUInt32LE(10);
      if (n > MAX_PDP) { s.destroy(); return 0; }
      if (b.length < 14 + n) return 0;
      const x = sala.sessoes.get(chave('d', b, b.readUInt16LE(8)));
      if (x) { const q = Buffer.from(b.subarray(0, 14 + n)); ficha(mac, porta).copy(q); if (x.s.writableLength < FILA / 2) x.s.write(q); } // e como UDP: com a fila cheia, perde
      return 14 + n;
    }
    if (!par) return 0;
    if (b.length < 4) return 0;
    const n = b.readUInt32LE(0);
    if (n > MAX_PTP) { s.destroy(); return 0; }
    if (b.length < 4 + n) return 0;
    mandar(par.s, Buffer.from(b.subarray(0, 4 + n)));
    return 4 + n;
  };
}

// O site e o jogo atendem em todas as portas: o comeco da conexao diz qual e. Assim nao da para trocar as portas no Railway.
function abrir(...portas) {
  const h = http.createServer(pedido);
  h.requestTimeout = 60e3; // um pedaco de 2 MB por uma internet lenta de celular
  const chegou = s => {
    const erro = () => s.destroy();
    s.on('error', erro); s.setTimeout(10e3, erro);
    s.once('data', d => {
      s.pause(); s.setTimeout(0); s.removeListener('timeout', erro); s.unshift(d);
      if (d[0] === 83) conexao(s); else h.emit('connection', s); // 83: o S de SB1
      process.nextTick(() => s.resume());
    });
  };
  return Promise.all([...new Set(portas.map(Number))].map(p => new Promise((ok, erro) => { const j = net.createServer(chegou); j.on('error', erro); j.listen(p, () => ok(j)); }))).then(js => ({ h, js }));
}
module.exports = { abrir, PUBLICO };
if (require.main === module) abrir(process.env.PORT || 8080, 8080, 27000).then(({ js }) => {
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { perfis.gravar(); painel.gravar(); process.exit(0); }); // cada deploy manda um SIGTERM
  console.log('no ar nas portas', js.map(j => j.address().port).join(', '), '| TCP Proxy', PUBLICO.host ? PUBLICO.host + ':' + PUBLICO.porta : 'NAO LIGADO');
});

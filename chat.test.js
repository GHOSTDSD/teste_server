'use strict';
const { test } = require('node:test'), assert = require('node:assert'), { olhar } = require('./filtro.js'), { criar } = require('./chat.js');
test('filtro: conversa de caçada passa inteira', () => {
  for (const x of ['rola pra esquerda!', 'Bora caçar o Rathalos', 'acerta o peito dele', 'vou comer antes', 'monta nele', 'cura cura', 'o macaco fugiu pra área 7', 'pega o pau de ferro', 'sexta eu jogo', 'to na área 3', 'falta 10 min', 'usa o Demondrug', 'Capturar!', 'kkkkkkk', 'boaaa', 'documento', 'curiosidade', 'cuidado!', 'acumula', 'calculei errado', 'pica-pau', 'análise', 'o canal do jogo', 'peguei 2 gemas', 'ataque 1200 defesa 340', 'espada e escudo', 'disputa boa', 'computador travou', 'reputação', 'me passa a poção', 'manda a armadilha', 'minha arma é a lança', 'ele tem 5000 de vida', 'quantos rabos faltam?', 'corta o rabo', 'que horas são?', 'arco ou besta?', 'gg', 'Lagiacrus.', 'é isso. bora', 'vem ca', 'so mais 1', 'a b c d', 'o que e isso', 'assassino', 'Essex', 'transporte', 'transação', 'Teostra', 'Khezu', 'discorda?', 'discutir', 'aperta x', 'Bob', 'pk nao vale', 'rolao pro lado', 'trepa na parede', 'meu pai chegou', 'sobe a rola de pedra', 'nao pega a pedra', 'xiii', 'ele vai te comer kkk', 'pega o meu', 'bora caçar', 'quer capturar?', 'pasta', 'cama', 'cana', 'pena de Yian', 'penas', 'anos 90', 'colar', 'polar', 'bola', 'para de rolar', 'minha espada', 'meu escudo', 'tetra', 'analisa'])
    assert.deepEqual(olhar(x), { ok: true, texto: x }, x);
});
test('filtro: +18, ofensas e disfarces nao passam', () => {
  for (const x of ['sexo', 'SEXO', 'séxo', 's e x o', 's.e.x.o', 's-e-x-o', 's3x0', 'sexoooo', 'se\u200bxo', 'ѕехо', 'quer ver sexo?', 'p0rn0', 'pornhub', 'pörno', 'p o r n o', 'b.u.c.e.t.a', 'buc3ta', 'bucetas', 'manda nudes', 'n u d e s', 'nud3s', 'cu', 'c.u', 'punheteiro', 'xvideos', 'hentai', 'suruba', 'novinha', 'pedofilo', 'send nudes', 'pussy', 'd1ck', 'viado', 'n4z1sta', 'xxx', 'boobs', 'meu pau', 'chupa minha rola', 'quero te comer', 'bora trepar', 'SÉXØ', 's3xo!!', '$exo', 'sex0', 'pinto? meu pinto'])
    assert.equal(olhar(x).ok, false, x);
});
test('filtro: dados pessoais, contatos e links', () => {
  for (const x of ['quantos anos vc tem', 'quantos anos você tem?', 'qual sua idade', 'onde vc mora', 'me manda uma foto', 'manda foto sua', 'ta sozinha em casa?', 'tenho 13 anos', 'how old are you']) assert.match(olhar(x).motivo, /dados pessoais/, x);
  for (const x of ['me chama no zap', 'meu insta é tal', 'http://a.b', 'site.com', 'entra em site . com', 'discord.gg/abc', '11 98765-4321', '(11)987654321', '@fulano_01', 'qual seu whatsapp']) assert.match(olhar(x).motivo, /redes sociais/, x);
});
test('filtro: palavrao vira estrelas', () => { assert.equal(olhar('que merda, errei').texto, 'que *** errei'); assert.equal(olhar('P0RRA!').texto, '***'); assert.equal(olhar('caralhooo boa').texto, '*** boa'); });

const nova = () => { const codigos = new Map(), sala = {}, x = {}; for (const k of ['a', 'b', 'c']) codigos.set(k, { sala }); codigos.set('fora', { sala: {} }); const chat = criar(codigos, () => false);
  x.pede = (u, d, ip) => chat('/chat/' + u, new URLSearchParams(d), ip || d.codigo); x.solta = k => { codigos.get(k).falou = 0; }; x.manda = (codigo, texto, nome = 'Caçador') => { x.solta(codigo); return x.pede('mandar', { codigo, texto, nome }); }; return x; };
test('chat: chega na sala, em ordem, so para ela', () => {
  const x = nova(); assert.equal(x.manda('a', 'oi')[0], 200); assert.equal(x.manda('b', 'bora\tlá\n!')[0], 200);
  const [n, t] = x.pede('ver', { codigo: 'c', desde: 0 }), l = t.trim().split('\n'); assert.equal(n, 200); assert.equal(l.length, 3); assert.match(l[1], /^1\t[0-9a-f]{8}\tCaçador\toi$/); assert.match(l[2], /\tbora lá !$/);
  assert.equal(x.pede('ver', { codigo: 'c', desde: 1 })[1].trim().split('\n').length, 2); assert.equal(x.pede('ver', { codigo: 'fora' })[1].split('\n')[1], '');
  assert.deepEqual(x.pede('ver', { codigo: 'nada' }), [404, 'Essa sala fechou']); assert.equal(x.pede('mandar', { codigo: 'nada', texto: 'oi', nome: 'x' })[0], 404);
});
test('chat: ritmo, tamanho, apelido', () => {
  const x = nova(); x.manda('a', 'um'); assert.equal(x.pede('mandar', { codigo: 'a', texto: 'dois', nome: 'x' })[0], 429);
  x.manda('b', 'x'.repeat(300)); assert.equal(x.pede('ver', { codigo: 'a', desde: 1 })[1].split('\n')[1].split('\t')[3].length, 60);
  assert.equal(x.manda('c', 'oi', 'sexo')[0], 400); assert.equal(x.manda('c', 'oi', '')[0], 400); for (let i = 0; i < 80; i++) x.manda('a', 'n' + i); assert.equal(x.pede('ver', { codigo: 'a' })[1].trim().split('\n').length, 51);
});
test('chat: tres barradas calam, mesmo com outro codigo; em pedacos tambem barra', () => {
  const x = nova(); x.manda('a', 'sexo'); x.manda('a', 'nudes'); assert.match(x.manda('a', 'porno')[1], /sem chat/); assert.equal(x.manda('a', 'oi')[0], 403);
  x.solta('b'); assert.equal(x.pede('mandar', { codigo: 'b', texto: 'oi', nome: 'x' }, 'a')[0], 403); assert.equal(x.manda('b', 'oi')[0], 200);
  const y = nova(); assert.equal(y.manda('a', 'se')[0], 200); assert.equal(y.manda('a', 'xo')[0], 400); y.manda('b', 'quantos'); assert.equal(y.manda('b', 'anos tem')[0], 400);
});
test('chat: denuncia precisa de duas pessoas', () => {
  const x = nova(); x.manda('a', 'chato'); assert.equal(x.pede('denunciar', { codigo: 'a', id: 1 })[0], 404);
  x.pede('denunciar', { codigo: 'b', id: 1 }); x.pede('denunciar', { codigo: 'c', id: 1 }, 'b'); assert.match(x.pede('ver', { codigo: 'b' })[1], /chato/);
  x.pede('denunciar', { codigo: 'c', id: 1 }); const t = x.pede('ver', { codigo: 'b' })[1]; assert.doesNotMatch(t, /chato/); assert.match(t.split('\n')[0], /\t1$/); assert.equal(x.manda('a', 'oi')[0], 403);
});

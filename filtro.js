// O que pode ser dito no chat das salas. Tem gente de toda idade jogando: nada de +18, de ofensa a grupos, de links nem de contato fora do jogo.
// Palavrao comum nao barra a mensagem, so vira ***. Nenhum filtro pega tudo: por isso existem tambem denunciar, bloquear e as frases prontas do app.
'use strict';
const TROCA = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i', '€': 'e' };
// Letras de outros alfabetos que parecem as nossas.
const PARECE = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', к: 'k', м: 'm', т: 't', н: 'h', в: 'b', ѕ: 's', α: 'a', ο: 'o', ρ: 'p', ε: 'e', υ: 'u', ι: 'i', ν: 'v' };
const letras = s => s.normalize('NFKD').replace(/[\p{M}\p{C}]/gu, '').toLowerCase().replace(/[^\x00-\x7f]/g, c => PARECE[c] || c);
const juntar = s => s.replace(/(.)\1+/g, '$1'); // sexoooo, bucceta
const lista = s => new Set(s.replace(/-/g, '').trim().split(/\s+/).map(juntar));

// Palavras inteiras. As que tem uso comum num jogo ficam de fora de proposito: rola, pau, peito, comer, montar, macaco, gostoso, trepar.
// Letra repetida conta como uma so, na lista e na mensagem: nao ponha aqui palavra que sem a repeticao vire outra (boob vira bob).
const ADULTO = lista(`sexo  sexy sex sexual sexuais sexting xvideos xvideo xhamster redtube onlyfans hentai nude nudes nudez pelada peladas pelado pelados pelad4  milf
 buceta bucetas buceta bct  xota xoxota xereca xana xaninha pepeka piroca pirocas piroka pirok pica picas picao  penis pênis vagina clitoris anus cu cuzinho cuzao cuzudo
 bunda bundas bundao bunduda bundinha raba rabao rabuda teta tetas peitinho peitinhos peitao peitoes peituda mamilo mamilos siririca gozar gozei goza gozou gozada gozadas gozando esporra esporrar ejacular orgasmo
 tesao tesuda tesudo transar transa transou transando  trepada  boquete boquetes boqueteiro boqueteira mamada  chupada chupa-rola punheta punhetas punheteiro bater-uma
 masturbar masturbacao masturba suruba orgia incesto estupro estuprar estuprador estupra estuprada pedofilo pedofilia pedo zoofilia necrofilia fetiche bdsm swing prostituta prostituto prostituicao puteiro putaria garota-de-programa
 camgirl safadeza safadinha safadinho putinha putinho putona vadia vagabunda piranhuda cachorrona novinha novinhas novinho novinhos
 dick dicks cock cocks pussy   tits titties cum cumshot blowjob handjob anal rape raped rapist horny slut whore porno porn porns
 verga polla  culo tetona follar mamadas pene chocho`);
const RAIZ = ['porn', 'pornh', 'punhet', 'pedofil', 'masturb', 'estupr', 'buceta', 'xoxot', 'siriric', 'boquet', 'ejacul', 'xvideo', 'xhamst', 'onlyfan', 'hentai', 'cuzinh', 'pirok', 'piroc'].map(juntar);
const LIVRES = lista('picapau'); // enganos do filtro: a palavra inteira, sem hifen
const ODIO = lista(`viado viados viadinho viadao veado-gay bicha bichona boiola baitola traveco sapatao retardado retardada mongoloide crioulo crioula judeuzinho nazista nazi hitler nigger nigga nigger faggot fag retard tranny`);
const MASCARA = lista(`porra poha caralho caraio krl crl karalho merda bosta puta putas puto putos fdp foda fodas fodeu foder fuder fudeu fudido fodido cacete vsf vtnc vtmnc tnc tmnc pqp arrombado arrombada desgraca otario otaria fuck fucking fucker motherfucker shit bitch asshole mierda pendejo cabron`);

const SEXUAL = [/\bxxx\b/, /\bbo{2,}bs?\b/, /\bp{2}k\b/, /\b(?:meu|minha|teu|tua) (?:pau|rola|pinto|piru|pinta)\b/, /\b(?:chupa|chupar|mama|mamar|senta|sentar|lambe) (?:aqui )?(?:no |na |o |a )?(?:meu |minha )?(?:rola|pinto|pau)\b/, /\bquero te (?:comer|foder|fuder|chupar|pegar)\b/, /\b(?:vamos|bora|quer) (?:fuder|foder|trepar|namorar)\b/, /\bbater uma\b/];
const FRASES = [ // sobre o texto ja limpo, com um espaco entre as palavras
  /\b(?:manda|mande|mandar|envia|enviar|quero|ver|mostra|mostrar|tira|tirar) (?:\w+ ){0,3}(?:foto|fotos|fotinha|selfie|video seu|video sua|nude|nudes)\b/,
  /\b(?:liga|ligar|abre|abrir) (?:\w+ ){0,2}(?:webcam|camera do celular|cam)\b/,
  /\b(?:quantos|qts|qtos|quants) (?:anos|aninhos)\b/, /\bq(?:ual)? (?:e )?(?:a )?(?:sua|tua|su) idade\b/, /\b(?:sua|tua) idade\b/, /\btenho \d{1,2} anos\b/,
  /\b(?:onde|aonde|ond) (?:q )?(?:que )?(?:voce|vc|c|tu|ce) (?:mora|moras|vive|estuda)\b/, /\bseu endereco\b/, /\bqual (?:e )?(?:a )?sua (?:escola|rua|cidade)\b/,
  /\b(?:ta|esta|tah) (?:sozinha|sozinho|so) (?:em )?casa\b/, /\bque (?:roupa|calcinha|cueca)\b/, /\bcalcinha\b/, /\bhow old are (?:you|u)\b/, /\bwhere do (?:you|u) live\b/, /\bsend (?:me )?(?:pics?|photos?|nudes?)\b/];
const CONTATO = /\b(?:whatsapp|whats|whatss|wpp|zap|zapzap|zapp|telegram|insta|instagram|snapchat|snap|discord|disc|facebook|messenger|tiktok|kwai|skype|gmail|hotmail|email|meu numero|seu numero|teu numero|chama no pv|pix)\b/;
const LINK = /https?:|www\.|\b[a-z0-9-]{2,}\s?(?:\.|\(ponto\)|\[ponto\]|\sponto\s)\s?(?:com|net|org|br|gg|me|io|xyz|tv|co|ly|link|site|online|shop|app|info|club|live|to|cc|ru)\b/;

const PROIBIDO = 'Sem conte\u00fado +18 nem ofensas aqui', PESSOAL = 'Por seguran\u00e7a, n\u00e3o pe\u00e7a nem passe dados pessoais', FORA = 'Links, telefones e redes sociais n\u00e3o passam no chat';
const ruim = w => { const j = juntar(w); return !LIVRES.has(j) && (ADULTO.has(j) || ODIO.has(j) || (j.endsWith('s') && (ADULTO.has(j.slice(0, -1)) || ODIO.has(j.slice(0, -1)))) || RAIZ.some(r => j.startsWith(r))); };
const leet = w => w.replace(/^[^a-z0-9@$]+|[^a-z0-9]+$/g, '').replace(/./g, c => TROCA[c] || c); // o ! do fim da frase nao e um i

/** { ok: true, texto } com o que mostrar, ou { ok: false, motivo } com o recado para quem escreveu. */
exports.olhar = bruto => {
  const texto = String(bruto || '').normalize('NFC').replace(/\p{Cf}/gu, '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim();
  if (!texto) return { ok: false, motivo: 'Escreva algo antes' };
  const t = letras(texto), pedacos = t.split(' ');
  if (LINK.test(t)) return { ok: false, motivo: FORA, grave: false };
  if (t.replace(/[\s().+-]/g, '').match(/\d{8,}/) || /(?:^|\s)@[a-z0-9_.]{3,}/.test(t)) return { ok: false, motivo: FORA, grave: false };
  // cada palavra como foi escrita, com numeros no lugar de letras, e sem pontos no meio (s.e.x.o)
  const palavras = new Set();
  for (const p of pedacos) for (const x of [p, leet(p)]) { const inteira = x.replace(/[^a-z0-9]/g, ''); palavras.add(inteira); if (!LIVRES.has(juntar(inteira))) for (const q of x.split(/[^a-z0-9]+/)) palavras.add(q); }
  // letras soltas em seguida: s e x o
  const soltas = pedacos.map(leet).join(' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  for (let i = 0, junto = ''; i <= soltas.length; i++) if (i < soltas.length && soltas[i].length <= 1) junto += soltas[i]; else { if (junto.length > 2) { palavras.add(junto); for (const r of [...RAIZ, 'sexo', 'nudes']) if (juntar(junto).includes(r)) palavras.add(r === 'nudes' ? 'nudes' : 'sexo'); } junto = ''; }
  palavras.delete('');
  for (const w of palavras) if (ruim(w)) return { ok: false, motivo: PROIBIDO, grave: true };
  const corrido = t.replace(/[^a-z0-9]+/g, ' ').trim();
  if (SEXUAL.some(f => f.test(corrido))) return { ok: false, motivo: PROIBIDO, grave: true };
  if (FRASES.some(f => f.test(corrido))) return { ok: false, motivo: PESSOAL, grave: true };
  if (CONTATO.test(corrido)) return { ok: false, motivo: FORA, grave: false };
  const saida = texto.split(' ').map(p => { const l = letras(p); return MASCARA.has(juntar(l.replace(/[^a-z]/g, ''))) || MASCARA.has(juntar(leet(l).replace(/[^a-z]/g, ''))) ? '***' : p; }).join(' ');
  return { ok: true, texto: saida };
};

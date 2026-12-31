# Servidor das salas do Zeraí

Lista de salas com nome e senha, e o repasse dos dados do jogo. Node 20 ou mais novo, sem dependências.

## Colocar no Railway

1. Instale o programa do Railway: `npm install -g @railway/cli`
2. Nesta pasta: `railway login`, depois `railway init` e `railway up`
3. No site, abra o serviço e vá em **Settings > Networking**:
   - **Generate Domain**: é o endereço que se digita no app (algo.up.railway.app)
   - **TCP Proxy**: porta **27000**
4. Faça um novo deploy depois de criar o TCP Proxy, para o servidor saber o endereço dele.
   Nos logs deve aparecer `TCP Proxy algo.proxy.rlwy.net:12345`, e não `NAO LIGADO`.
   Site e jogo atendem nas portas 8080 e 27000: o domínio pode apontar para qualquer uma das duas.
5. Deixe **uma réplica só** e o modo **Serverless desligado**: as salas ficam na memória.

6. Para os perfis de desempenho não sumirem a cada reinício, crie um **Volume** no serviço (botão direito no serviço, **Attach Volume**), montado em `/dados`.

## Perfis de desempenho (v15 do app)

O app manda o modelo do celular, o jogo, o modo de imagem, os cortes do ajuste automático e a velocidade média. Só manda de quem aceitou. Os outros celulares do mesmo modelo recebem o valor do meio.
Não vai nome, conta nem número do aparelho: vai um número sorteado pelo app, só para cada celular contar uma vez. O endereço de internet serve para limitar pedidos e não é gravado.

## Jogos na nuvem (v17 do app)

O administrador envia o jogo uma vez, e ele aparece no app de todas as pessoas, sem código. O app lê o jogo aos pedaços enquanto a pessoa joga: não precisa copiar a ISO para o celular. Precisa de Android 8 ou mais novo.

1. O **Volume** do passo 6 é obrigatório, com espaço para os jogos.
2. Em **Variables**, crie `ADMIN_CODIGOS` com um código por administrador, separados por vírgula, de 16 letras ou mais. Para sortear um: `node -e "console.log(crypto.randomBytes(12).toString('hex'))"`
3. No computador ou no celular, abra `https://SEU-ENDERECO/painel`, digite o código e envie os jogos na aba **Jogos**. Se a internet cair, enviar de novo continua de onde parou.
4. Os jogos aparecem quando a pessoa abre o app, ou em **+ > Procurar de novo**. O que o administrador apaga some para todos.

- Só o administrador envia e apaga. Para tirar um administrador, tire o código dele de `ADMIN_CODIGOS`.
- A estante de todos é aberta: quem souber o endereço do servidor consegue baixar. Ponha nela só jogos livres (homebrew) ou que você tem autorização para distribuir. Ter comprado o jogo não dá esse direito.
- Para trocar um jogo por outra versão, apague o antigo e envie o novo com outro nome de arquivo: o app reconhece o jogo pelo nome e pelo tamanho.
- Os jogos que cada pessoa escolhe no celular ficam só no celular dela.
- O que já foi lido fica no cache do app, e o Android apaga quando falta espaço. Sem internet, o jogo congela até 30 segundos esperando.
- O Railway cobra o espaço do volume e os dados que saem: cada pessoa jogando conta.

**Estante particular (opcional).** Funciona como na v16: `NUVEM_CODIGOS` tem um código por pessoa, e ela vê os jogos de todos e mais os que ela mesma enviou pela página. No app: **+ > Estante particular**. Sem essa variável, só o administrador envia.

## Painel do administrador (v22 do app)

Em `/painel`, com um código de `ADMIN_CODIGOS`: (um código de `NUVEM_CODIGOS` abre só a estante particular da pessoa)

- **Início:** horas jogadas, partidas, jogos mais jogados, salas abertas e espaço livre.
- **Jogos:** enviar e apagar os jogos de todos.
- **Atualizar:** publicar uma novidade, com imagem e, se quiser, o app novo (`.apk`). Ela aparece no app de todos na próxima vez que ele abrir. O servidor confere se o APK é deste app e se o código da versão é maior que o do publicado. Apagar a novidade também tira o APK do ar.
- **App:** desativar e ligar o app, com um recado. Só vale para a v22 em diante. A lista mostra o que cada administrador fez, pelos 4 primeiros números do resumo do código dele.

Para o Android aceitar a atualização, o APK novo precisa ser assinado com **a mesma chave** do anterior. Guarde uma cópia da chave: sem ela, ninguém consegue atualizar.

As horas chegam só com o jogo e os minutos, sem nome, conta nem número do aparelho. Cada pessoa pode desligar em **Configurações > Geral**. Como qualquer um pode mandar um pedido ao servidor, o número é uma estimativa.

Quem tem um código de administrador pode oferecer um app para todas as pessoas: dê um código diferente para cada um, e troque o de quem sair.

## Chat das salas (v55 do app)

Quem está na mesma sala conversa pelo botão de chat. Só lê e escreve quem tem o código da sala, e as mensagens somem com ela: não vão para o disco.

- **Filtro (`filtro.js`):** barra conteúdo +18, ofensas a grupos, links, telefones, redes sociais e pedidos de dados pessoais. Palavrão comum vira `***`. O nome da sala e o apelido passam pelo mesmo filtro.
- **Castigo:** três mensagens barradas em 10 minutos deixam a pessoa 5 minutos sem chat. Duas pessoas denunciando a mesma mensagem tiram ela do ar e calam quem escreveu por 15 minutos.
- Para barrar outra palavra, ponha em `ADULTO`. Para liberar um engano, ponha em `LIVRES`.
- Nenhum filtro pega tudo, e as denúncias não chegam a uma pessoa: a regra acima age sozinha.

## Voz das salas (v57 do app)

- Vai pela mesma porta TCP do jogo, então não precisa configurar nada no Railway. Nada é gravado.
- **Só funciona em sala com senha.** Não existe filtro para o que se fala, então a voz fica entre quem tem a senha.
- Duas pessoas denunciando a mesma calam ela por 15 minutos, no chat e na voz.
- Gasta uns 8 KB por segundo de quem fala, vezes o número de pessoas ouvindo. Só enquanto alguém fala.

## Bom saber

- Reiniciar o servidor apaga as salas. Uma sala vazia some depois de 30 minutos.
- A senha viaja por HTTPS. Os dados do jogo passam sem criptografia, como em qualquer servidor de PSP.
- Limites: 16 jogadores por sala e 200 salas.
- Quem souber o endereço pode criar salas.

Testar no computador: `npm test`

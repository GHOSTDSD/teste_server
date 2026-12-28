# Servidor das salas do ShellBit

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

## Bom saber

- Reiniciar o servidor apaga as salas. Uma sala vazia some depois de 30 minutos.
- A senha viaja por HTTPS. Os dados do jogo passam sem criptografia, como em qualquer servidor de PSP.
- Limites: 16 jogadores por sala e 200 salas.
- Quem souber o endereço pode criar salas.

Testar no computador: `npm test`

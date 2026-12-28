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
5. Deixe **uma réplica só** e o modo **Serverless desligado**: as salas ficam na memória.

## Bom saber

- Reiniciar o servidor apaga as salas. Uma sala vazia some depois de 30 minutos.
- A senha viaja por HTTPS. Os dados do jogo passam sem criptografia, como em qualquer servidor de PSP.
- Limites: 16 jogadores por sala e 200 salas.
- Quem souber o endereço pode criar salas.

Testar no computador: `npm test`

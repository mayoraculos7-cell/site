# Site da Mayoráculos 7

Site da loja (mayoraculos7.com.br), feito com [Eleventy](https://www.11ty.dev/) e publicado no Cloudflare (Workers com arquivos estáticos).

## Onde fica cada coisa

| O quê | Arquivo |
| --- | --- |
| Produtos, preços, pesos e estoque | `src/_data/produtos.json` |
| Contatos, avisos do topo, intenções, frases e modo de uso | `src/_data/site.json` |
| Página inicial | `src/index.njk` |
| Textos das políticas e páginas fixas | `src/*.md` |
| Visual (cores, fontes, espaçamentos) | `src/assets/style.css` |
| Cálculo de frete, pagamento e painel de pedidos | `worker/api/` e `worker/lib/` (entrada em `worker/index.mjs`) |
| Configuração do Cloudflare | `wrangler.jsonc` (os pedidos ficam no KV `PEDIDOS`, criado sozinho no primeiro deploy) |

## Variáveis (Cloudflare → Workers & Pages → mayoraculos7 → Settings → Variables and Secrets, tipo Secret)

| Nome | Para quê |
| --- | --- |
| `SITE_URL` | `https://mayoraculos7.com.br` |
| `MP_ACCESS_TOKEN` | Access token de produção do Mercado Pago |
| `MELHOR_ENVIO_TOKEN` | Token do Melhor Envio (permissão de cálculo de frete) |
| `MELHOR_ENVIO_SANDBOX` | `sim` só durante os testes |
| `CEP_ORIGEM` | CEP de onde os pedidos saem (só números) |
| `MOTOBOY_PRECO` | Preço máximo do motoboy em SP capital (acima da última faixa ou se não achar o CEP). Sem valor, a opção não aparece |
| `MOTOBOY_FAIXAS` | Faixas por distância da loja, `km:preço` (ex.: `3:10,6:15,10:22,15:30`) |
| `ORIGEM_COORD` | Latitude e longitude da loja (ex.: `-23.6717419,-46.6371039`) |
| `CAIXA_CM` | Medidas da caixa padrão: altura,largura,comprimento (padrão `10,15,20`) |
| `EMBALAGEM_PESO_G` | Peso da embalagem em gramas (padrão `150`) |
| `CONTATO_EMAIL` | E-mail usado na identificação com o Melhor Envio |
| `BREVO_API_KEY` | Chave da API do Brevo, para os e-mails automáticos |
| `EMAIL_REMETENTE` | Remetente dos e-mails (padrão contato@mayoraculos7.com.br; o domínio precisa estar autenticado no Brevo) |
| `LOJA_EMAIL` | Onde chega o aviso de pedido pago (padrão mayoraculos7@gmail.com) |
| `PAINEL_SENHA` | Senha do painel de pedidos em /painel/ (mínimo 8 caracteres) |

## Segurança

Os preços do carrinho e o frete são sempre recalculados no servidor (`worker/lib/loja.mjs`) antes de abrir o pagamento. Os dados de cartão ficam só no Mercado Pago.

## Rodar no computador

```
npm install
npm run dev
```

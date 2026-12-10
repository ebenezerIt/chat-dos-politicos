# Despesas dos parlamentares (página "Gastos")

`CamaraDespesasClient` e `PoliticosService.getDespesas(parliamentarianId, ano)` trazem
todas as despesas de um parlamentar num ano, no formato comum `Despesa` (`despesas.ts`).

## Deputados: API da Câmara

`GET https://dadosabertos.camara.leg.br/api/v2/deputados/{idCamara}/despesas?ano=&pagina=&itens=100`

- A API envia `Access-Control-Allow-Origin: *`, então o navegador chama direto
  (em desenvolvimento o proxy `/camara-api` de `src/proxy.conf.json` encaminha).
- A resposta é paginada (15 itens por padrão, no máximo 100). O client lê o link
  `last` da primeira página e busca todas as outras.
- `valorLiquido` vem com o sinal trocado na maioria das linhas; o valor usado é
  `valorDocumento - valorGlosa`, que bate com o portal da Câmara.
- O id da Câmara vem do `id_camara` do ranking (`assets/data/ranking.json`).

A cota anual mostrada é uma estimativa: a soma dos limites mensais da CEAP do estado
(`limiteMensalCeap` em `despesas.ts`, Ato da Mesa nº 43/2009 com o reajuste de 2026).

## Senadores: snapshot dos dados abertos do Senado

A API CEAPS (`https://adm.senado.gov.br/adm-dadosabertos/api/v1/senadores/despesas_ceaps/{ano}`)
não tem CORS. O workflow de deploy roda `npm run update-senado-despesas`, que grava
`src/assets/data/senado-despesas/<codSenador>-<ano>.json` (fora do git). O `codSenador`
é o número da foto oficial do senador (`senador<cod>.jpg`).

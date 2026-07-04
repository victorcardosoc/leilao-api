# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Projeto

API NestJS 11 (TypeScript) que importa o CSV da lista de imóveis de leilão da Caixa Econômica Federal para PostgreSQL, para posterior consulta/enriquecimento. Cada coluna da planilha vive em uma coluna SQL tipada — nunca em JSON.

## Comandos

```bash
npm run start:dev                 # dev server com watch (HTTPS se SSL_* no .env)
npm run build                     # nest build
npm run lint                      # eslint --fix
npm test                          # testes unitários (jest, *.spec.ts em src/)
npm test -- imports.service       # um arquivo de teste específico
npm run test:e2e                  # e2e (test/jest-e2e.json)
npx tsc --noEmit -p tsconfig.json # typecheck completo (o nest build NÃO checa os specs)
```

Teste manual da importação (a app usa certificado wildcard, use `-k` em localhost):

```bash
curl -sk -F "file=@tmp/lista_geral.csv;type=text/csv" https://localhost:3000/imports
```

Swagger em `/docs`. Banco local: PostgreSQL em `localhost:5432`, database `leilao` (credenciais no `.env`).

## Convenções obrigatórias

- Estrutura estritamente igual à saída de `nest g resource`: cada módulo em `src/modules/<nome>/` com controller, service, module, `dto/`, `entities/` e `*.spec.ts`. **Não** criar camadas extras (repositories, use-cases, domain, infra) — decisão explícita do dono do projeto.
- Identificadores de código e colunas de banco em inglês (snake_case no banco). Os nomes em português das colunas do CSV existem em um único lugar: o `HEADER_MAP` em `imports.service.ts`.
- Schema gerenciado por `synchronize` (env `DB_SYNCHRONIZE`) — sem migrations por enquanto. PostGIS poderá ser adotado depois; a config do TypeORM fica centralizada na factory única em `app.module.ts`.
- Logs de importação detalhados são requisito de produto, não cosmético: warnings de colunas desconhecidas/ausentes e de linhas inválidas têm cap de 50 detalhes (depois só o total).

## Arquitetura da importação (o essencial)

Fluxo em `src/modules/imports/imports.service.ts` (todo o parsing vive aí, como funções puras + métodos privados):

1. CSV da Caixa é **Latin-1**, delimitado por `;`, com linha de título ("Data de geração: dd/mm/yyyy") antes do cabeçalho — decodificado com iconv-lite, parseado com csv-parse (`relax_column_count` é obrigatório: a linha de título tem menos campos).
2. O cabeçalho é **detectado** (não assumido na linha 3): primeira linha com ≥6 células reconhecidas no `HEADER_MAP` (chaves normalizadas: sem acento, sem `°`, lowercase).
3. Tolerância a evolução da planilha: coluna desconhecida → warning + `unknownColumns`, ignora valores; coluna esperada ausente → warning + `missingColumns`, campo fica null. Só aborta (422) se não achar o cabeçalho ou a coluna do nº do imóvel.
4. Linha sem nº do imóvel → skip contabilizado; campo com valor inválido → null + warning (linha continua).
5. Inserção em lotes de 1000 via `manager.insert()` dentro de uma transação (sem hidratação de entidade).
6. Cada importação é um **snapshot**: todas as linhas são inseridas vinculadas a um registro em `imports` (sem upsert/dedup — histórico e enriquecimento virão depois).

Armadilhas de parsing já mapeadas:
- `Preço`/`Valor de avaliação` usam formato BR (`62.592,83`), mas `Desconto` usa ponto decimal (`58.28`) — dois parsers distintos, nunca reutilizar um no outro.
- `N° do imóvel` é `varchar(20)` (identificador, 5–13 dígitos observados), não numérico.
- Colunas `numeric` voltam como string do driver `pg`; o `decimalTransformer` na entidade `Property` converte para number.

## Arquitetura do scraper (enriquecimento — `src/modules/scraper/`)

Coleta detalhes de cada imóvel na página da Caixa (Playwright/Chromium) e grava na tabela `property_details` (achatada, sem JSON) + tabela filha `property_images`; baixa as fotos para `STORAGE_DIR`.

- **Bloqueio geográfico**: `venda-imoveis.caixa.gov.br` retorna **403 (WAF/nginx)** para IPs fora do Brasil — o subdomínio inteiro, não só o detalhe. `www.caixa.gov.br` responde normal. Só funciona rodando de IP brasileiro (ou via `SCRAPER_PROXY_URL`). O parser é defensivo mas os **seletores/labels exatos precisam de uma validação contra página real** rodando de IP-BR (o `FIELD_SPECS`/`parseDetailPage` em `scraper.parser.ts` é o ponto único de ajuste, espelhando o `HEADER_MAP`).
- Playwright exige libs de sistema no Debian: `npx playwright install chromium` + as libs (`libnspr4 libnss3 libatk...`). O `npx playwright install-deps` falha se `bullseye-backports` estiver quebrado no apt — instalar as libs direto.
- Estado da coleta fica em colunas na **própria `properties`** (`detail_status` enum pending/processing/done/failed/not_found, `detail_scraped_at`, `detail_attempts`, `detail_error`). `PropertyDetailStatus` é definido em `property.entity.ts`. Seleção pega `pending`+`failed` com `attempts < SCRAPER_MAX_ATTEMPTS` (retry), por `property_number` distinto (snapshots).
- Execução: cron dinâmico via `SchedulerRegistry` (ligado por `SCRAPER_ENABLED`, **off por padrão**) processando `SCRAPER_BATCH_SIZE` por tick com `SCRAPER_CONCURRENCY` páginas em paralelo; `POST /scraper/run {limit?,propertyNumber?}` dispara um lote na hora (validação); `GET /scraper/status` mostra contagens. Um browser Chromium é mantido vivo (`OnModuleInit`/`OnModuleDestroy`); um `context` por lote com warm-up em `busca-imovel.asp` para a sessão ASP.
- `PropertyDetail` reusa o `decimalTransformer` extraído para `src/common/decimal.transformer.ts` (importado também por `property.entity.ts`).

## Ambiente

- `.env` (gitignored; modelo em `.env.example`): DB_*, `PORT`, `SSL_KEY_PATH`/`SSL_CERT_PATH` opcionais (HTTPS quando ambos definidos; certs em `certs/`, gitignored), e `SCRAPER_*`/`STORAGE_DIR`.
- **Boolean env vars**: use o helper `BooleanEnv()` em `env.validation.ts`. Com `enableImplicitConversion`, o class-transformer converte qualquer string não-vazia (inclusive `"false"`) para `true` — o helper lê o valor cru (`obj[key]`) para evitar isso. Nunca use `@Transform(({value})=>...)` direto para boolean aqui.
- `main.ts` importa `dotenv/config` no topo porque as httpsOptions são necessárias antes do bootstrap do Nest.
- Amostra real da planilha para testes: `tmp/lista_geral.csv` (~28k linhas). `storage/` é gitignored.

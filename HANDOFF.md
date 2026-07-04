# Handoff — Leilão API (importador + scraper de imóveis da Caixa)

> Documento de continuidade. Leia junto com o `CLAUDE.md` (que tem as convenções
> e a arquitetura detalhada). Este arquivo foca em **onde paramos, o que falta e
> como subir o projeto em outra máquina**.

## 1. O que é o projeto

Backend **NestJS 11 + TypeScript + PostgreSQL (TypeORM)** para trabalhar com os
imóveis de leilão da Caixa Econômica Federal, em duas fases:

- **Fase 1 — Importação (concluída):** recebe a planilha CSV da Caixa e grava
  cada coluna em uma coluna SQL tipada na tabela `properties`.
- **Fase 2 — Enriquecimento/Scraper (implementada, falta validar em IP-BR):**
  acessa a página de detalhe de cada imóvel via Playwright, extrai todos os
  dados, baixa as fotos e grava refinado em `property_details` + `property_images`.

Sem geolocalização por enquanto (previsto para depois; config do TypeORM já
preparada para PostGIS futuramente).

## 2. Estado atual (o que está pronto e testado)

| Área | Status |
|---|---|
| Importação CSV (`POST /imports`) | ✅ Funcionando. 27.968 imóveis importados em ~3,7s (testado com `tmp/lista_geral.csv`). |
| Consulta (`GET /properties`, `/imports`) | ✅ Paginação + filtros (importId, state, city). |
| Scraper — plumbing completo | ✅ Seleção de pendentes, browser, cron, endpoints, retry, status, download de imagens, gravação. Testado ponta a ponta. |
| Scraper — acesso ao site da Caixa | ⛔ **Bloqueado por IP** (ver seção 3). |
| Scraper — seletores da página de detalhe | ⚠️ Best-effort, **precisam de 1 validação rodando de IP brasileiro**. |
| Testes | ✅ 27 testes passando. Typecheck e lint limpos. |
| HTTPS, Swagger (`/docs`), validação de env | ✅ |
| Git | ✅ Commit `b393901` na branch `main` de `github.com/victorcardosoc/leilao-api`. |

## 3. ⛔ Bloqueio crítico (e a solução já decidida)

O subdomínio **`venda-imoveis.caixa.gov.br` retorna HTTP 403 (WAF/nginx) para
qualquer IP fora do Brasil** — o subdomínio inteiro, não só a página de detalhe.
`www.caixa.gov.br` responde normal. Não é contornável por headers nem navegador
real: é bloqueio por IP/geo.

**Solução (decisão do dono):** migrar o projeto para um **servidor no Brasil**.
Assim que rodar de IP-BR, o scraper funciona. Alternativa opcional já suportada
no código: definir `SCRAPER_PROXY_URL` (proxy residencial BR).

O servidor de desenvolvimento atual **não está no Brasil** (IP visto:
`185.198.27.164`, egress via Europa).

## 4. O que falta fazer (próximos passos, em ordem)

1. **Subir em servidor brasileiro** e configurar o `.env` (ver seção 6).
2. **Validar os seletores do scraper contra uma página real:**
   - Rodar `POST /scraper/run {"propertyNumber":"1444420699441"}` (um imóvel do CSV).
   - Conferir a linha em `property_details`, as imagens em `property_images` e os
     arquivos em `storage/properties/<nº>/`.
   - Se algum campo vier nulo/errado, ajustar **`FIELD_SPECS` / `parseDetailPage`
     em `src/modules/scraper/scraper.parser.ts`** (é o ponto único de manutenção,
     estilo `HEADER_MAP`). O `bodyText` da página é a fonte; use um imóvel real
     para inspecionar os labels exatos que a Caixa usa hoje.
3. **Validar um lote pequeno:** `POST /scraper/run {"limit":10}` e conferir `GET /scraper/status`.
4. **Habilitar o cron:** `SCRAPER_ENABLED=true` no `.env` → o cron drena os ~28k
   em lotes (`SCRAPER_BATCH_SIZE` por tick, `SCRAPER_CONCURRENCY` páginas em
   paralelo, `SCRAPER_INTERVAL_MS` de intervalo). É retomável e faz retry até
   `SCRAPER_MAX_ATTEMPTS`.
5. **Ideias futuras** (mencionadas mas não iniciadas): geolocalização/PostGIS,
   histórico de imóvel/preços ao longo das importações, enriquecimento extra.

## 5. Arquitetura em 1 minuto

Módulos em `src/modules/` (padrão `nest g resource`, **sem camadas extras** —
sem repositories/use-cases/domain/infra; decisão firme do dono):

- **`imports/`** — `imports.service.ts` faz todo o parse do CSV (Latin-1, `;`,
  detecção de cabeçalho, `HEADER_MAP`, batch insert de 1000 em transação).
  Cada importação é um snapshot (sem upsert).
- **`properties/`** — entidade `Property` (cada coluna do CSV tipada) + consulta
  paginada. Tem também as colunas de estado do scraper (`detail_status`,
  `detail_scraped_at`, `detail_attempts`, `detail_error`) e o enum
  `PropertyDetailStatus`.
- **`scraper/`** — `scraper.service.ts` (orquestração: browser Playwright,
  cron dinâmico via `SchedulerRegistry`, seleção de pendentes+failed, download de
  imagens, transições de status) e `scraper.parser.ts` (funções puras +
  `FIELD_SPECS`, o ponto a validar/ajustar). Entidades `PropertyDetail`
  (achatada, sem JSON) e `PropertyImage` (filha).

Tabelas: `imports`, `properties`, `property_details`, `property_images`.
Schema criado por `synchronize` (dev) — sem migrations ainda.

Endpoints: `POST/GET /imports`, `GET /imports/:id`, `GET /properties`,
`POST /scraper/run`, `GET /scraper/status`. Swagger em `/docs`.

## 6. Como subir em outra máquina (do zero)

```bash
git clone git@github.com:victorcardosoc/leilao-api.git
cd leilao-api
npm install

# Playwright (Chromium + libs de sistema)
npx playwright install chromium
npx playwright install-deps chromium
#   ^ se falhar por repo apt quebrado (ex.: bullseye-backports 404), instale as
#   libs direto: apt-get install -y libnspr4 libnss3 libatk1.0-0 libatk-bridge2.0-0 \
#   libcups2 libdrm2 libxkbcommon0 libatspi2.0-0 libxcomposite1 libxdamage1 \
#   libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2

# Banco
createdb leilao   # ou CREATE DATABASE via psql

# Config: copie o exemplo e preencha
cp .env.example .env
#   Ajuste DB_HOST/PORT/USERNAME/PASSWORD/NAME. Deixe DB_SYNCHRONIZE=true (dev).
#   HTTPS é opcional: só sobe em https se SSL_KEY_PATH e SSL_CERT_PATH existirem
#   (os certs iptell.* NÃO estão no git — são gitignored; copie manualmente para
#   certs/ se quiser HTTPS, ou remova as duas linhas para rodar em HTTP).

npm run start:dev     # sobe a API; synchronize cria as tabelas
```

**Importar a planilha** (o CSV de amostra `tmp/lista_geral.csv` NÃO está no git —
baixe a lista atual da Caixa ou traga o arquivo):

```bash
curl -sk -F "file=@tmp/lista_geral.csv;type=text/csv" https://localhost:3000/imports
```

Comandos úteis: `npm test`, `npm run lint`, `npx tsc --noEmit -p tsconfig.json`
(o `nest build` NÃO checa os specs — sempre rode o tsc também).

## 7. Variáveis de ambiente (nomes; valores ficam só no seu `.env` local)

`PORT` · `DB_HOST` `DB_PORT` `DB_USERNAME` `DB_PASSWORD` `DB_NAME` `DB_SYNCHRONIZE`
· `SSL_KEY_PATH` `SSL_CERT_PATH` (opcionais, HTTPS) · `SCRAPER_ENABLED` (off por
padrão) `SCRAPER_INTERVAL_MS` `SCRAPER_BATCH_SIZE` `SCRAPER_CONCURRENCY`
`SCRAPER_MAX_ATTEMPTS` `SCRAPER_MIN_DELAY_MS` `SCRAPER_HEADLESS` `STORAGE_DIR`
`SCRAPER_PROXY_URL` (opcional).

⚠️ **Booleanos de env**: use sempre o helper `BooleanEnv()` em `env.validation.ts`.
Com `enableImplicitConversion`, o class-transformer converte `"false"` → `true`;
o helper lê o valor cru para evitar esse bug. Não use `@Transform` direto.

## 8. Armadilhas já mapeadas (não repita)

- Página de detalhe da Caixa = **403 fora do Brasil** (seção 3).
- `Preço`/`Valor de avaliação` = formato BR (`62.592,83`); `Desconto` = ponto
  decimal (`58.28`). Parsers distintos.
- `N° do imóvel` = `varchar(20)` (identificador, 5–13 dígitos), não numérico.
- Colunas `numeric` voltam como string do driver `pg` → `decimalTransformer`
  (`src/common/decimal.transformer.ts`).
- Linha de título do CSV tem menos campos → `relax_column_count: true`.
- Segredos (`.env`, `certs/`) e dados transitórios (`tmp/`, `storage/`) são
  **gitignored** — não commite.

## 9. Git

- Remoto: `git@github.com:victorcardosoc/leilao-api.git`
- Branch: `main` · Último commit: `b393901`
- `.env`, `certs/`, `tmp/`, `storage/`, `node_modules/` fora do versionamento.

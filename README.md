# dsh-zai-usage-plugin

**[Русский](#ru) · [English](#en)**

<a id="ru"></a>

## Русский

Бандл-плагин для [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH): показывает под формой ввода сессии — рядом со стандартными индикаторами кэша, токенов, контекста и раундов — расход и квоты **GLM Coding Plan** (Z.ai / BigModel) для того маршрута, на котором работает модель текущей сессии.

![Диалог плагина под формой ввода: тариф, окна в кредитах, токены за 24 часа и статистика сессии](docs/preview.svg)

### Совместимость

| Что | Версия / значение |
|---|---|
| DSH, на котором проверено | `@deepseek-ai/dsh` **0.2.2-rc.5**, профиль `web` |
| Пакет провайдера | `@deepseek-ai/dsh-llm-pi-ai` **0.2.2-rc.5** (входит в поставку DSH) |
| Маршрут по умолчанию | **`zai-coding-cn`** — route key из каталога `dsh-llm-pi-ai` 0.2.2-rc.5 (`provider-data.generated.ts`: `ZAI_CODING_CN_API_KEY`, `https://open.bigmodel.cn/api/coding/paas/v4`) |
| Дополнительный маршрут | `zai` — тот же каталог (`ZAI_API_KEY`, `https://api.z.ai/api/coding/paas/v4`) |
| Модели, на которых проверено | `glm-5.4` (также в профиле: `glm-4.6v`, `glm-5.3`, `glm-5.3-flash`, `glm-5.3-highspeed`) |
| Тариф | GLM Coding Lite (BigModel CN) — без лимита MCP-вызовов |

> **Явная зависимость от провайдера.** Плагин рассчитан на маршрут `zai-coding-cn` из `dsh-llm-pi-ai` **0.2.2-rc.5**. Это не npm-пакет, а ключ в `providers` этого плагина, поэтому в `dependencies` он не объявляется; в `package.json` он перечислен в информационном поле `dsh.providers`. На рантайме плагин от `dsh-llm-pi-ai` напрямую не зависит — ключ читается через сервис `ctx.credentials`. При обновлении DSH проверьте, что route key и имя переменной в каталоге `dsh-llm-pi-ai` не изменились (файл `src/provider-data.generated.ts`), иначе задайте их явно в `routes` (см. ниже).

### Что показывает

**Пилюля** — процент 5-часового окна с цветным индикатором (зелёный < 60 %, жёлтый < 85 %, красный ≥ 85 %). Показывается только когда модель сессии идёт через z.ai-маршрут.

**Диалог по клику:**

| Раздел | Данные | Источник |
|---|---|---|
| Тариф | название, уровень (`lite` / `pro` / `max`), дата продления, автопродление | `quota/limit` + `subscription/list` |
| Окно 5 часов | %, использовано / лимит **кредитов**, осталось, сброс через … | `quota/limit` → `TOKENS_LIMIT` unit 3 |
| Недельный лимит | то же | `quota/limit` → `TOKENS_LIMIT` unit 6 |
| Инструменты за месяц | вызовы / лимит, разбивка `search-prime`, `web-reader`, `zread` | `quota/limit` → `TIME_LIMIT` (на Lite отсутствует — раздел скрыт) |
| За последние 24 часа | **токены**, вызовы, веб-поиск / чтение страниц / ZRead / Search MCP, разбивка по моделям | `model-usage`, `tool-usage` (окно в UTC+8) |
| Эта сессия | ввод без кэша, чтение / запись кэша, вывод (токены), маршрут и модель | projection `tokenUsage` самого DSH |

Кнопка ↻ — принудительное обновление мимо кэша.

### Ключи

Плагин **не хранит ключи**. На каждый запрос Host разрешает ключ через `ctx.credentials` из того, что уже настроено для маршрута:

1. ссылка `apiKeyEnv` маршрута (`ZAI_CODING_CN_API_KEY` → `ZAI_CODING_CN_API_KEY`) — сохранённое значение, затем переменная окружения;
2. запасной вариант — любая переменная `ZAI|Z_AI|GLM|BIGMODEL…API_KEY` в окружении хоста;
3. запись `llm-pi-ai/<route>`, если `dsh-llm-pi-ai` сохранил ключ как запись.

Ключ живёт только в рамках одного вызова, уходит в `Authorization` к Z.ai и отбрасывается. В браузер, кэш, логи и конфигурацию он не попадает; при отсутствии ключа диалог показывает «API-ключ ZAI_CODING_CN_API_KEY не задан» (только имя ссылки).

### Настройки

Задаются в строке `zai-usage` файла `cordis.patch.yml` бандла (или в пользовательском слое профиля — он перекрывает бандл).

```yaml
- insert:
    - id: zai-usage
      name: '@ek/dsh-zai-usage-plugin'
      config:
        defaultProvider: zai-coding-cn
        cacheMs: 30000
        timeoutMs: 15000
        fetchSubscription: true
        fetchUsage24h: true
        routes:
          zai-coding-cn:
            label: BigModel GLM Coding Plan
            apiRoot: https://open.bigmodel.cn
            apiKeyEnv: ZAI_CODING_CN_API_KEY
          zai:
            label: Z.ai GLM Coding Plan
            apiRoot: https://api.z.ai
            apiKeyEnv: ZAI_API_KEY
```

| Поле | По умолчанию | Значение |
|---|---|---|
| `defaultProvider` | `zai-coding-cn` | Маршрут, когда у сессии ещё нет выбора модели |
| `cacheMs` | `30000` | Кэш успешного ответа на Host, мс; браузер перезапрашивает каждые 60 с и при фокусе окна |
| `timeoutMs` | `15000` | Таймаут каждого запроса к Z.ai |
| `fetchSubscription` | `true` | Запрашивать название тарифа (best effort) |
| `fetchUsage24h` | `true` | Запрашивать статистику в токенах за 24 ч (best effort) |
| `routes.<id>.label` | id маршрута | Заголовок диалога |
| `routes.<id>.apiRoot` | см. выше | Корень monitor-API (`https://open.bigmodel.cn` или `https://api.z.ai`) |
| `routes.<id>.apiKeyEnv` | см. выше | Имя ссылки на ключ |

**Свой маршрут.** Если в `dsh-llm-pi-ai` объявлен route key с `baseURL` на Z.ai, добавьте его в `routes` с тем же `apiRoot` и `apiKeyEnv`, что у этого маршрута, — пилюля начнёт работать и для него. Маршрут, которого нет в `routes`, отвечает `not-applicable`, и пилюля не рисуется.

**Диагностика.** Откройте в браузере с открытой сессией (нужна cookie DSH):

```
http://127.0.0.1:3080/api/zai-usage?provider=zai-coding-cn            # то, что получает пилюля
http://127.0.0.1:3080/api/zai-usage?provider=zai-coding-cn&raw=1      # + сырые ответы model-usage / tool-usage
```

### Установка и обновление

```
plugin_manager install_bundle  <путь к каталогу>
```

или **Plugins → Add plugin** → локальный каталог. Каталог подключается через `link:`, поэтому изменения файлов подхватываются так: клиентский модуль — после обновления страницы GUI, host-модуль (`index.js`) — после перезапуска `dsh web`.

### Тесты

Без внешних зависимостей — встроенный `node:test`, `npm install` не нужен:

```bash
npm test           # node --test test/*.test.mjs   — все 38 тестов, ~0.2 с
npm run test:watch # то же в режиме наблюдения
npm run check      # node --check index.js && node --check client.js
```

| Файл | Покрывает |
|---|---|
| `test/normalize.test.mjs` | `normalizeQuota` (окна по `unit` независимо от порядка, `CREDIT_LIMIT`, расчёт % из счётчиков, клэмп, «no-data» при нулевом знаменателе, ошибки envelope), `normalizeModelUsage` / `perModelList` / `normalizeToolUsage` — в том числе на реальном payload BigModel CN |
| `test/host-route.test.mjs` | Роут `/api/zai-usage` с фейковым `ctx.credentials` и заглушенным `fetch`: ключ из сохранённой ссылки → env → записи `llm-pi-ai/<route>` → «no-credential»; ключ не попадает ни в один ответ; Bearer → голый ключ при 401; `not-applicable` / 400; кэш и `refresh=1`; коалесценция запросов; окно 24 ч в UTC+8; падение usage-эндпоинта не ломает квоту; `raw=1`; план подписки; `defaultProvider` и свой маршрут |
| `test/client.test.mjs` | Браузерный модуль через минимальный React-шим ([test/react-shim.mjs](test/react-shim.mjs)): регистрация в `conversation.composer.dock`, одинаковые ключи и плейсхолдеры в en/zh/ru, пустой рендер без z.ai-маршрута, чтение пилюли и все секции диалога на живых данных, статус-сообщения, loading, закрытие по Escape/клику мимо, CSS только на `--dsw-*`/`--dsh-*` токенах с префиксом `zu-` |
| `test/package.test.mjs` | `package.json` (экспорты, `files`, `scripts`), патч с `zai-coding-cn`, локали, отсутствие секретов и записи на диск в исходниках, README описывает каждое поле конфига |

При изменении схемы ответа Z.ai добавьте payload в `normalize.test.mjs` — он станет регрессией.

### Ограничения

- Monitor-эндпоинты (`/api/monitor/usage/quota/limit`, `/model-usage`, `/tool-usage`, `/api/biz/subscription/list`) не входят в публичный API Z.ai — они используются консолью подписки и могут меняться без уведомления. Схема проверена 27.11.2026 на BigModel CN.
- Окно `model-usage` отправляется в UTC+8; при другом поясе монитор возвращает нули.
- Ключ без активного Coding Plan → «Нет активного GLM Coding Plan».
- Диалог классифицирует `TOKENS_LIMIT` / `CREDIT_LIMIT` (unit 3 и 6) и `TIME_LIMIT`; прочие записи показываются с их сырым типом.

### Источники по API

- [zai-org/zai-coding-plugins — query-usage.mjs](https://github.com/zai-org/zai-coding-plugins/blob/main/plugins/glm-plan-usage/skills/usage-query-skill/scripts/query-usage.mjs)
- [ecerutti/glm-usage-monitor — background.js](https://github.com/ecerutti/glm-usage-monitor/blob/main/background.js)
- [rarf/hermes-quota-plugin — zai.py](https://github.com/rarf/hermes-quota-plugin/blob/v2.8.2/quota_providers/zai.py)

### Лицензия

MIT (см. [LICENSE](LICENSE)).

---

<a id="en"></a>

**[Русский](#ru) · English**

## English

A bundle plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH): under the session composer — next to the standard cache, token, context and round indicators — it shows the **GLM Coding Plan** (Z.ai / BigModel) usage and quotas for the route the current session's model runs on.

![The plugin dialog under the composer: plan, credit windows, 24-hour tokens and session statistics](docs/preview.svg)

### Compatibility

| What | Version / value |
|---|---|
| DSH verified on | `@deepseek-ai/dsh` **0.2.2-rc.5**, profile `web` |
| Provider package | `@deepseek-ai/dsh-llm-pi-ai` **0.2.2-rc.5** (shipped with DSH) |
| Default route | **`zai-coding-cn`** — route key from the `dsh-llm-pi-ai` 0.2.2-rc.5 catalog (`provider-data.generated.ts`: `ZAI_CODING_CN_API_KEY`, `https://open.bigmodel.cn/api/coding/paas/v4`) |
| Additional route | `zai` — same catalog (`ZAI_API_KEY`, `https://api.z.ai/api/coding/paas/v4`) |
| Models verified on | `glm-5.4` (also in the profile: `glm-4.6v`, `glm-5.3`, `glm-5.3-flash`, `glm-5.3-highspeed`) |
| Plan | GLM Coding Lite (BigModel CN) — no MCP call limit |

> **Explicit provider dependency.** The plugin targets the `zai-coding-cn` route of `dsh-llm-pi-ai` **0.2.2-rc.5**. It is not an npm package but a key in that plugin's `providers`, so it is not declared in `dependencies`; `package.json` lists it in the informational `dsh.providers` field. At runtime the plugin does not depend on `dsh-llm-pi-ai` directly — the key is read through the `ctx.credentials` service. When upgrading DSH, check that the route key and variable name in the `dsh-llm-pi-ai` catalog (`src/provider-data.generated.ts`) are unchanged, or set them explicitly in `routes` (see below).

### What it shows

**Pill** — the 5-hour window percentage with a colored dot (green < 60 %, amber < 85 %, red ≥ 85 %). Rendered only when the session's model runs on a z.ai route.

**Dialog on click:**

| Section | Data | Source |
|---|---|---|
| Plan | name, tier (`lite` / `pro` / `max`), renewal date, auto-renew | `quota/limit` + `subscription/list` |
| 5-hour window | %, used / limit in **credits**, remaining, resets in … | `quota/limit` → `TOKENS_LIMIT` unit 3 |
| Weekly limit | same | `quota/limit` → `TOKENS_LIMIT` unit 6 |
| Monthly tool calls | calls / limit, breakdown `search-prime`, `web-reader`, `zread` | `quota/limit` → `TIME_LIMIT` (absent on Lite — section hidden) |
| Last 24 hours | **tokens**, calls, web search / page reads / ZRead / Search MCP, per-model breakdown | `model-usage`, `tool-usage` (window in UTC+8) |
| This session | uncached input, cache read / write, output (tokens), route and model | DSH's own `tokenUsage` projection |

The ↻ button forces a refresh past the cache.

### Credentials

The plugin **stores no keys**. On every request the Host resolves the key through `ctx.credentials` from what the route already has:

1. the route's `apiKeyEnv` reference (`ZAI_CODING_CN_API_KEY` → `ZAI_CODING_CN_API_KEY`) — stored value, then environment variable;
2. fallback — any `ZAI|Z_AI|GLM|BIGMODEL…API_KEY` variable in the Host environment;
3. the `llm-pi-ai/<route>` record, if `dsh-llm-pi-ai` stored the key as a record.

The key lives only within one call, goes into the `Authorization` header to Z.ai and is dropped. It never reaches the browser, cache, logs or configuration; without a key the dialog shows "API key ZAI_CODING_CN_API_KEY is not set" (reference name only).

### Configuration

Set on the `zai-usage` row of the bundle's `cordis.patch.yml` (or in the user's profile layer, which overrides the bundle).

```yaml
- insert:
    - id: zai-usage
      name: '@ek/dsh-zai-usage-plugin'
      config:
        defaultProvider: zai-coding-cn
        cacheMs: 30000
        timeoutMs: 15000
        fetchSubscription: true
        fetchUsage24h: true
        routes:
          zai-coding-cn:
            label: BigModel GLM Coding Plan
            apiRoot: https://open.bigmodel.cn
            apiKeyEnv: ZAI_CODING_CN_API_KEY
          zai:
            label: Z.ai GLM Coding Plan
            apiRoot: https://api.z.ai
            apiKeyEnv: ZAI_API_KEY
```

| Field | Default | Meaning |
|---|---|---|
| `defaultProvider` | `zai-coding-cn` | Route used when the session has no model selection yet |
| `cacheMs` | `30000` | Host cache of a successful read, ms; the browser re-requests every 60 s and on window focus |
| `timeoutMs` | `15000` | Timeout of each request to Z.ai |
| `fetchSubscription` | `true` | Also read the plan name (best effort) |
| `fetchUsage24h` | `true` | Also read the 24-hour token statistics (best effort) |
| `routes.<id>.label` | route id | Dialog heading |
| `routes.<id>.apiRoot` | see above | Monitor API root (`https://open.bigmodel.cn` or `https://api.z.ai`) |
| `routes.<id>.apiKeyEnv` | see above | Credential reference name |

**Custom route.** If `dsh-llm-pi-ai` declares a route key whose `baseURL` points at Z.ai, add it to `routes` with the same `apiRoot` and `apiKeyEnv` as that route — the pill will work for it too. A route missing from `routes` answers `not-applicable` and no pill is rendered.

**Diagnostics.** Open in a browser with a session active (DSH cookie required):

```
http://127.0.0.1:3080/api/zai-usage?provider=zai-coding-cn            # what the pill receives
http://127.0.0.1:3080/api/zai-usage?provider=zai-coding-cn&raw=1      # + raw model-usage / tool-usage payloads
```

### Installation and updates

```
plugin_manager install_bundle  <path to the directory>
```

or **Plugins → Add plugin** → local directory. The directory is linked via `link:`, so file changes are picked up as follows: the client module — after a GUI page refresh; the Host module (`index.js`) — after restarting `dsh web`.

### Tests

No external dependencies — built-in `node:test`, `npm install` not required:

```bash
npm test           # node --test test/*.test.mjs   — all 38 tests, ~0.2 s
npm run test:watch # same in watch mode
npm run check      # node --check index.js && node --check client.js
```

| File | Covers |
|---|---|
| `test/normalize.test.mjs` | `normalizeQuota` (windows keyed by `unit` regardless of order, `CREDIT_LIMIT`, percent computed from counts, clamping, "no-data" on a zero denominator, envelope failures), `normalizeModelUsage` / `perModelList` / `normalizeToolUsage` — including the real BigModel CN payload |
| `test/host-route.test.mjs` | The `/api/zai-usage` route with a fake `ctx.credentials` and stubbed `fetch`: key from the stored reference → env → `llm-pi-ai/<route>` record → "no-credential"; the key appears in no response; Bearer → bare key on 401; `not-applicable` / 400; cache and `refresh=1`; request coalescing; 24-hour window in UTC+8; a failing usage endpoint never blanks the quota; `raw=1`; subscription plan; `defaultProvider` and a custom route |
| `test/client.test.mjs` | The browser module through a minimal React shim ([test/react-shim.mjs](test/react-shim.mjs)): registration in `conversation.composer.dock`, identical keys and placeholders in en/zh/ru, empty render without a z.ai route, pill reading and every dialog section on live data, status messages, loading, close on Escape / outside click, CSS only on `--dsw-*`/`--dsh-*` tokens with the `zu-` prefix |
| `test/package.test.mjs` | `package.json` (exports, `files`, `scripts`), the patch with `zai-coding-cn`, locales, no secrets or disk writes in sources, README documents every config field |

When Z.ai changes its response schema, add the payload to `normalize.test.mjs` — it becomes a regression test.

### Limitations

- The monitor endpoints (`/api/monitor/usage/quota/limit`, `/model-usage`, `/tool-usage`, `/api/biz/subscription/list`) are not part of Z.ai's public API — they are used by the subscription console and may change without notice. Schema verified on 2026-11-27 against BigModel CN.
- The `model-usage` window is sent in UTC+8; in any other zone the monitor returns zeros.
- A key without an active Coding Plan → "No active GLM Coding Plan".
- The dialog classifies `TOKENS_LIMIT` / `CREDIT_LIMIT` (units 3 and 6) and `TIME_LIMIT`; other entries are shown with their raw type.

### API references

- [zai-org/zai-coding-plugins — query-usage.mjs](https://github.com/zai-org/zai-coding-plugins/blob/main/plugins/glm-plan-usage/skills/usage-query-skill/scripts/query-usage.mjs)
- [ecerutti/glm-usage-monitor — background.js](https://github.com/ecerutti/glm-usage-monitor/blob/main/background.js)
- [rarf/hermes-quota-plugin — zai.py](https://github.com/rarf/hermes-quota-plugin/blob/v2.8.2/quota_providers/zai.py)

### License

MIT (see [LICENSE](LICENSE)).

# Z.ai usage and quota

![A usage pill with a quota dialog below the composer](preview.svg)

Adds one pill to the composer dock under the input form — next to the standard
activity, usage and context-meter readings — for sessions whose model runs on a
z.ai / BigModel route (`zai-coding-cn` by default, `zai` for api.z.ai).

## What it shows

- **Pill:** the used percentage of the 5-hour token window with a colored dot
  (green < 60 %, amber < 85 %, red above). Hover the title for the full reading.
- **Dialog (click the pill):**
  - 5-hour window and weekly limit in **credits** (what the Z.ai console
    shows): percent, used / limit, remaining, and the time until reset;
  - **Last 24 hours in tokens**: total tokens, model calls, a per-model
    breakdown (`modelSummaryList`), and web-search / page-read / ZRead counts
    (`/api/monitor/usage/model-usage`, `/tool-usage`; the window is sent in
    China Standard Time, the zone the monitor aggregates in);
  - monthly tool-call allowance with a per-tool breakdown
    (`search-prime`, `web-reader`, `zread`);
  - plan name, tier and renewal date;
  - this session's token accounting (from the Harness `tokenUsage` projection, so this part is in tokens regardless of the plan) (uncached input, cache read, cache write,
    output) and the current route and model;
  - a Refresh button that bypasses the cache.

## Credentials

The plugin stores no keys. Each request the Host resolves the key through the
Harness credential seam from the reference the route already names
(`ZAI_CODING_CN_API_KEY` for `zai-coding-cn`, `ZAI_API_KEY` for `zai`) or from
the record `dsh-llm-pi-ai` saved for that route, calls the Z.ai monitor API,
and discards it. The browser never receives the key.

## Configuration (`cordis.patch.yml` of the bundle)

| Field | Default | Meaning |
|---|---|---|
| `defaultProvider` | `zai-coding-cn` | Route used when the session has no model selection yet |
| `routes.<id>.apiRoot` | per route | Monitor API root (`https://open.bigmodel.cn`, `https://api.z.ai`) |
| `routes.<id>.apiKeyEnv` | per route | Credential reference to resolve |
| `routes.<id>.label` | route id | Dialog heading |
| `cacheMs` | `30000` | Host-side cache of a successful quota read |
| `timeoutMs` | `15000` | Upstream request timeout |
| `fetchSubscription` | `true` | Also read the plan name (best effort) |
| `fetchUsage24h` | `true` | Also read 24-hour token statistics (best effort) |

Add a route entry keyed by any custom `dsh-llm-pi-ai` provider id whose
`baseURL` points at Z.ai to cover hand-declared routes.

## Limits

- The monitor endpoints (`/api/monitor/usage/quota/limit`,
  `/api/monitor/usage/model-usage`, `/api/monitor/usage/tool-usage`,
  `/api/biz/subscription/list`) are not part of Z.ai's public API reference;
  they are what the subscription console uses and may change.
- A key without an active GLM Coding Plan shows "No active GLM Coding Plan".
- Only `TOKENS_LIMIT` / `CREDIT_LIMIT` (units 3 and 6) and `TIME_LIMIT` entries
  are classified; other entries are listed under their raw type.

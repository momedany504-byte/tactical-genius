# Tactical Operations Room API (async analysis queue)

> **2026-12-25 update:** completed analyses are cached by a normalized SHA-256 payload fingerprint, the per-email quota is 3 AI analyses per rolling 24 hours, and finished queue rows are pruned automatically. Primary analysis providers now rotate round-robin per request while Cloudflare remains the final fallback. See [section 9](#9-caching-rolling-quota-and-retention-2026-12-23) for the current contract; the older quota wording in sections 1–4 is superseded.

The Tactical Operations Room uses a zero-cost, non-cached, high-concurrency **asynchronous queue**. The browser enqueues a version-1 `AnalysisPayload`, receives a `job_id`, and renders the completed structured analysis when its own `analysis_queue` row changes. `/api/analyze` also triggers one worker pass immediately after insert, so jobs never wait for a frequent cron.

```
Browser (AnalystPage)
  |  POST /api/analyze  (Supabase access token)            -> 202 { job_id, remaining_today }
  |                                                           + immediate one-pass worker trigger
  |                                                             (waitUntil on Vercel, inline elsewhere)
  v
public.analysis_queue  (status = pending -> processing -> completed | failed)
  ^
  |  GET/POST /api/worker/process-queue  (CRON_SECRET)     -> optional external/cron trigger, claims one pending job
  |
  +--> Gemini -> Groq -> Cerebras -> Mistral -> OpenRouter -> Cloudflare Workers AI
         (temperature 0.2, strict JSON contract, 60 s cooldown per failing provider in provider_health)

Browser subscribes to UPDATE events for its specific analysis_queue row via Supabase Realtime,
and also polls that row immediately and every 2.5 s while it is pending/processing; once it is
completed/failed polling stops and the channel is removed. The result is validated, stored in
browser history and rendered.
```

Provider credentials stay in server-side environment variables. No provider key is ever exposed to the browser or bundled by Vite.

## 1. Database migration

Apply `supabase/migrations/202612230001_analysis_queue.sql` (for example `supabase db push`, or paste it into the SQL editor of an operator-owned project).

| Object | Purpose |
| --- | --- |
| `public.analysis_queue` | One row per requested analysis: `id`, `user_id` (FK `auth.users` on delete cascade), `payload jsonb`, `priority` (0 admin/owner, 1 live/VIP, 2 first request today, 3 repeat), `status` (`pending`, `processing`, `completed`, `failed`), `provider_used`, `attempts`, `error_message`, `result jsonb`, `created_at`, `updated_at`. Indexed by `(status, priority, created_at)` for the worker claim order and `(user_id, created_at desc)` for quota/lock/history lookups. |
| `public.provider_health` | One row per provider (`gemini`, `groq`, `cerebras`, `mistral`, `openrouter`, `github`, `cloudflare`) with `status` (`active`, `cooldown`), `cooldown_until`, `last_error`, `updated_at`. Seeded idempotently by the migration. |
| RLS | Enabled on both tables. Browser roles (`anon`, `authenticated`) have every privilege revoked. `authenticated` receives `select` on `analysis_queue` only, narrowed by the `analysis_queue_select_own` policy (`using ((select auth.uid()) = user_id)`), which also lets Supabase Realtime deliver only the caller's rows. `provider_health` is server-only. |
| Realtime | `analysis_queue` is added to the `supabase_realtime` publication when the publication exists and the table is not already a member. |

The server handlers use `SUPABASE_SERVICE_ROLE_KEY` for inserts and worker updates; the service-role key bypasses RLS and must never be exposed with a `VITE_` prefix.

## 2. Environment variables

### Server-only (Vercel Functions)

| Variable | Required | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Supabase project URL. |
| `SUPABASE_ANON_KEY` | Yes | Public anon key used server-side to validate the caller's bearer token via `GET /auth/v1/user`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Writes `analysis_queue`, reads/upserts `provider_health`. Never sent to the browser. |
| `ADMIN_PRIORITY_EMAILS` | No | Comma-separated, case-insensitive list of Supabase account emails. Matching users get `priority = 0`, skip the 10/day quota and the pending/processing lock, and receive `remaining_today: null`. |
| `CRON_SECRET` | Yes for the worker | Shared secret checked by `/api/worker/process-queue`. Missing -> `503 worker_not_configured`; wrong -> `401 unauthorized`. Send `Authorization: Bearer <secret>` or `x-cron-secret: <secret>`. |
| `APP_ORIGIN` | No | Canonical origin allowed by `/api/analyze` when a request carries an `Origin` header (falls back to the request URL origin derived from the request host). Cross-origin browser calls require `APP_ORIGIN` to match the Vite app origin; the default same-origin `/api/analyze` route needs no CORS. |
| `GEMINI_API_KEY` | Optional | Enables Gemini (`gemini-3.5-flash-lite` by default, override `GEMINI_MODEL`). Gemini is always tried first when this key is non-blank; if a `GEMINI_MODEL` override is set, remove it or use a currently supported model. |
| `GROQ_API_KEY` | Optional | Enables Groq (`openai/gpt-oss-120b` by default, override `GROQ_MODEL`). `llama-3.3-70b-versatile` is retired on the free/developer tier; if `GROQ_MODEL` is set, remove it or replace it with a currently supported free model. Groq requests send a compacted analysis payload (duplicate team/equipment blocks and display metadata removed; every player, formation, instruction and tactic fact is kept). If the serialized message is still over the request-size budget, raw simulation keyframes are evenly downsampled (keeping the first and last frame) and, only if needed, duplicated fact evidence and other optional detail are reduced. |
| `CEREBRAS_API_KEY` | Optional | Enables Cerebras (`llama-3.3-70b`, override `CEREBRAS_MODEL`). |
| `MISTRAL_API_KEY` | Optional | Enables Mistral (`mistral-small-latest`, override `MISTRAL_MODEL`). |
| `OPENROUTER_API_KEY` | Optional | Enables OpenRouter (`openrouter/free`, override `OPENROUTER_MODEL`). |
| `GITHUB_MODELS_TOKEN` | Retired | GitHub Models was retired on 30 July 2026; the inference endpoint no longer returns chat completions (it answers with an "OK" body). The token is ignored and the provider is not registered; remove the variable and use another provider. |
| `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` | Optional | Both required to enable Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, override `CLOUDFLARE_MODEL`). Requests set `max_tokens: 4096` because Cloudflare's default of 256 truncates the analysis JSON. |

Every provider is optional. The worker fails over in the fixed order `gemini -> groq -> cerebras -> mistral -> openrouter -> cloudflare`, skipping providers whose credentials are missing. If no provider is configured at all, claimed jobs are marked `failed` with `No analysis providers are configured.` so they never loop. GitHub Models is no longer part of the registry (retired 30 July 2026).

### Client (Vite)

| Variable | Notes |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Public Supabase project settings used for sign-in, the Realtime socket and the polling fallback. |
| `VITE_TG_ANALYSIS_ENDPOINT` | Optional override for `/api/analyze`; defaults to the same-origin route. |

## 3. `POST /api/analyze` - enqueue

Implemented by `api/analyze.ts` (Vercel Node adapter) and `server/analysisHandler.ts`. Only `POST` is accepted; cross-origin requests (a present `Origin` header) must match the allowed origin, otherwise the handler returns `403 origin_not_allowed`. Responses include `cache-control: no-store`.

### Authentication and authorization

1. A `schemaVersion: 1` payload is validated first (400 `unsupported_payload` on malformed bodies; 413 when the body is too large; 405 for non-POST).
2. `Authorization: Bearer <Supabase access token>` is required; the token is verified with Supabase Auth (`GET /auth/v1/user`). A missing token receives `401 authentication_required`, an invalid or expired token receives `401 unauthorized`.
3. When the payload carries `organizationId`, the server verifies workspace analysis access through the Supabase RPC (`tg_can_analyze_workspace`); a denial returns `403 workspace_access_denied`.
4. Admin/owner override: the authenticated user's `email` is compared case-insensitively with the comma-separated `ADMIN_PRIORITY_EMAILS`. A match bypasses the quota and the pending/processing lock and inserts a job with `priority = 0`.
5. Daily quota (UTC day): count the caller's rows created today whose `status != 'failed'`. At 10 or more, return `429` with `{ error: 'daily_limit_reached', message }`. The message is localized from `payload.language`: English "Daily analysis limit reached. You have used all 10 analyses for today; your limit resets tomorrow (UTC)." / Arabic "تم بلوغ الحد اليومي للتحليلات. استخدمت جميع التحليلات العشرة لهذا اليوم، ويُعاد ضبط الحد غداً (بتوقيت UTC)."
6. Concurrency lock: if the caller already owns a row with `status in (pending, processing)`, return `409` with `{ error: 'analysis_in_progress', message }` localized from `payload.language` (English "An analysis is already pending for your account. Please wait for it to finish." / Arabic "يوجد تحليل قيد الانتظار لحسابك. يُرجى الانتظار حتى يكتمل.").
7. Priority for accepted requests: `1` when `payload.liveBroadcast === true` or `payload.vip === true`; `2` for the caller's first accepted request of the UTC day; otherwise `3`.
8. Insert `{ user_id, payload, priority, status: 'pending' }` into `analysis_queue` with the service-role key and respond `202` with `{ job_id, remaining_today }` (`remaining_today` is `null` for admins, otherwise the remaining quota after this job). The enqueue path itself makes no AI provider call.
9. Immediately after a successful insert, `api/analyze.ts` triggers one worker pass for the queue by calling `processNextAnalysisJob` directly (`server/analysisWorkerTrigger.ts`), so jobs do not depend on a frequent cron, including on Vercel Hobby:
   - When a Vercel request context with `waitUntil` is available, the worker pass is registered with `waitUntil` from `@vercel/functions`, keeping the function alive after the `202` is sent; failures are logged and never reject the request. `vercel.json` sets `maxDuration: 60` for `api/analyze.ts` as well as the worker endpoint.
   - On runtimes without a Vercel request context (for example a local Node server), `/api/analyze` awaits that same single claim-and-process pass before responding, so the job still reaches `completed` or `failed` without an external worker.
   - The internal trigger calls the worker function directly and therefore needs no `CRON_SECRET` header. It logs failed jobs, thrown errors and all-provider cooldown deferrals with credentials redacted. The `202` + Realtime/polling flow remains the client contract; when congested, jobs behind other pending work still complete via Realtime/polling as later `202` requests or external/cron triggers claim them.

### Payload

`AnalysisPayload` (schemaVersion 1) is built by `src/services/analysis/payload.ts`:

- `schemaVersion: 1`, `sessionId`, `sessionName`, `format` (`11-a-side` | `7-a-side` | `5-a-side`).
- `matchFormat`: `11v11` | `7v7` | `5v5-futsal`.
- `language`: `en` | `ar` - the AI writes every human-readable string in this language.
- `workspace`: the full active `SessionWorkspace` snapshot (pitch, formations, lineup instructions, drawings, optional placed `equipment`).
- `facts`: locally computed grounded spatial facts with evidence references.
- `teams.home` / `teams.away`: `{ name, formation, players[] }`. Every player has `id`, `name`, `number`, `role` (coach-entered tactical role or canonical position label), `position`, `slot`, `duty`, exact global normalised pitch coordinates `(x, y)` (0 = left goal line -> 1 = right goal line, 0 = top touchline -> 1 = bottom touchline; away team-relative slots are mirrored into the same frame), plus optional `instructionTags` and `note`.
- `equipment`: placed training equipment `[{ id, type, label, x, y, rotation, color }]` (`[]` when none is placed). Types: `cone`, `flat-disc-cone`, `slalom-pole`, `agility-ring`, `hurdle`, `agility-ladder`, `mini-goal`, `mannequin`, `rebounder`, `extra-ball`, `shaded-zone`.
- Optional `teamPrinciples: [{ squadName, principles }]`, `organizationId` (UUID), `liveBroadcast: true`, `vip: true`.

### Response summary

| Status | Meaning |
| --- | --- |
| `202` | `{ job_id, remaining_today }`; poll/subscribe to the job row. |
| `400` | `invalid_json` or `unsupported_payload` - invalid payload. |
| `401` | `authentication_required` (missing bearer token) or `unauthorized` (invalid/expired Supabase session). |
| `403` | `origin_not_allowed` or `workspace_access_denied` (no analysis access to the requested workspace). |
| `405` | `method_not_allowed`. |
| `409` | `analysis_in_progress` with localized `message`. |
| `413` | `payload_too_large`. |
| `429` | `daily_limit_reached` with localized `message`. |
| `502` | `queue_unavailable`, `authentication_unavailable` or `authorization_unavailable` - Supabase store/auth failure. |
| `503` | `analysis_not_configured` when server Supabase settings are missing. |

## 4. `GET|POST /api/worker/process-queue` - worker

Implemented by `api/worker/process-queue.ts` and `server/analysisWorker.ts`; `vercel.json` sets `maxDuration: 60` for this function.

- Authorization: `CRON_SECRET` via `Authorization: Bearer <secret>` (Vercel Cron style) or `x-cron-secret`; compared in constant time over SHA-256 digests. No `CRON_SECRET` configured -> `503 { error: 'worker_not_configured' }`; wrong/missing header -> `401 { error: 'unauthorized' }`; any method other than `GET`/`POST` -> `405`.
- Claim: select the next row with `status=eq.pending&order=priority.asc,created_at.asc&limit=1`, then atomically `PATCH ...?id=eq.<id>&status=eq.pending` with `{ status: 'processing', attempts: attempts + 1, updated_at }` and `Prefer: return=representation`. If another worker won the race (empty representation), retry up to 4 candidates before reporting `{ processed: 0 }`.
- Health: read `provider_health` (fail-open if the read fails). Skip a provider while `status = 'cooldown'` and `cooldown_until > now`; once expired it is eligible again.
- Prompt: every configured provider receives the same system prompt (`server/analysisPrompt.ts`: elite UEFA Pro / FIFA Performance Analyst; strict grounding in the supplied coordinates, format, opponent setup and placed equipment; zero generic fluff; every point tied to specific players/numbers/roles, pitch zones, distances and angles; the full Principles of Play vocabulary) plus the exact payload JSON (Groq gets the compacted/downsampled payload described above; other providers get the full payload). Requests use `temperature: 0.2`, `stream: false`, and `response_format: { type: 'json_object' }` (omitted for Cloudflare), with a 30 s timeout. Cloudflare also receives `max_tokens: 4096` (its default is 256, which truncates the JSON).
- Failover: any HTTP error (including `429`), timeout, invalid JSON or schema-invalid output writes a `provider_health` upsert (`on_conflict=provider_name`) with `status: 'cooldown'`, a sanitized `last_error` (Bearer tokens/credentials redacted, capped length), and tries the next provider. Gemini gets one short retry (default 500 ms, honouring a `Retry-After` capped at 2 s) on a transient `HTTP 503`/`429` before it is cooled down. Normal failures cool the provider down for 60 seconds; HTTP `402` billing/account errors use a 24-hour cooldown so a provider without API budget (for example Mistral's `billing_no_api_budget_configured`) is skipped without adding latency to later jobs. Clear the `provider_health` row for that provider after enabling billing to retry immediately. Providers are considered in the fixed registry order with `gemini` first whenever `GEMINI_API_KEY` is configured; a provider with an active cooldown is skipped before any HTTP call. Structured-output failure logs include the exact schema field error; a response stopped by the output-token limit (`finish_reason: length`) is reported as truncated rather than as a schema failure.
- Success: upsert `provider_health` as `active`, then update the queue row to `status: 'completed'`, `result` = validated JSON, `provider_used`, `error_message: null`, `updated_at`. Response: `{ processed: 1, job_id, status: 'completed', provider_used }`.
- All configured providers exhausted: queue row becomes `status: 'failed'` with a sanitized `error_message` summarizing each failure; response `{ processed: 1, job_id, status: 'failed', provider_used: null, error }`.
- Every configured provider currently cooling down: the job is released back to `status: 'pending'` (no health writes, no provider calls) and the response is `{ processed: 1, job_id, status: 'deferred', provider_used: null }`, so the next trigger picks it up after cooldown.
- Queue empty: `{ processed: 0 }`. Store failures: `502 { error: 'worker_failed', message }` without leaking credentials.

### Scheduling

`/api/analyze` triggers one worker pass immediately after every successful enqueue, so a separate scheduler is optional. `vercel.json` intentionally contains no `crons` entry so the repository does not assume a paid Vercel plan; an external trigger or a Vercel Cron on a plan that supports the required frequency can still be added for backlog draining or retries after deferral:

```json
{ "crons": [{ "path": "/api/worker/process-queue", "schedule": "* * * * *" }] }
```

Manual or external trigger examples:

```bash
curl -X POST https://<your-deployment>/api/worker/process-queue \
  -H "Authorization: Bearer $CRON_SECRET"
```

Any scheduler (GitHub Actions, cron-job.org, Cloudflare Cron Trigger, Supabase pg_cron + pg_net) works as long as it sends the `CRON_SECRET` header. Because the worker defers jobs when every provider is cooling down, a 1-minute trigger is sufficient for all configured providers. The internal trigger in `/api/analyze` calls `processNextAnalysisJob` directly (no HTTP hop and no `CRON_SECRET` header needed), awaits the pass inline when no Vercel `waitUntil` context exists, and logs worker failures with credentials redacted; the HTTP endpoint always returns `200` with the worker summary after updating the job row to `completed` or `failed` (`502` only for store/configuration failures).

## 5. Output contract

All providers must return one JSON object matching `TacticalAnalysisOutput` (`src/domain/analysisQueue.ts`). Output text is in `payload.language` (`en` or `ar`):

```json
{
  "executive_summary": "string",
  "principles_of_play": {
    "in_possession": { "width": "", "depth": "", "support_and_triangles": "", "penetration": "", "gk_build_up_role": "" },
    "out_of_possession": { "compactness": "", "cover_and_balance": "", "pressing_traps": "", "rest_defense": "" },
    "transitions": { "attack_to_defense": "", "defense_to_attack": "" }
  },
  "strengths": [{ "title": "", "detail": "", "exploitable_zone": "" }],
  "weaknesses_and_gaps": [{ "title": "", "detail": "", "vulnerability_zone": "" }],
  "player_by_player_movements": [
    { "player_label": "", "current_role": "", "off_ball_movement": "", "trigger": "", "exact_adjustment": "" }
  ],
  "actionable_tactical_solutions": [{ "problem": "", "solution": "", "expected_outcome": "" }]
}
```

The worker validates the provider response with `validateTacticalAnalysisOutput` (bounded lengths, bounded list sizes, required top-level sections) before saving it. Fenced JSON, surrounding prose, trailing commas, comments and literal control characters inside strings are repaired before failing. A blank or missing subordinate text field inside `principles_of_play` (including both `transitions` fields) or a list item is normalized to a safe placeholder rather than rejecting the whole analysis; malformed required containers and the executive summary still cause failover to the next provider. The browser validates the stored `row.result` again before rendering.

## 6. Browser behaviour (Tactical Operations Room)

- `src/features/analyst/AnalystPage.tsx` renders **instant local geometric metrics** computed synchronously with `computeLocalGeometricMetrics` (no network): per-team width, depth, line spacing, average depth, formation-line counts/widths, centroid gap, drawings, equipment and pitch dimensions in metres. This appears immediately on page load and updates as the setup changes.
- On "Analyse my setup", the page builds the payload with `buildAnalysisPayload`, calls `enqueueAnalysis` (`src/services/analysis/client.ts`) and shows a smooth four-stage localized progress panel with **no queue numbers or job ids**:
  1. Reading positioning and spacing between lines
  2. Analyzing Principles of Play: in possession, pressing and transitions
  3. Tracking off-ball movements and gaps
  4. Formulating exact per-player tactical adjustments
- It watches the specific row with `watchAnalysisJob` (`src/services/analysis/realtime.ts`): `subscribeToAnalysisJob` opens a `postgres_changes` listener on `public.analysis_queue` filtered by `id=eq.<job_id>`, while an independent polling loop calls `fetchAnalysisJob` immediately and then every 2.5 s (`ANALYSIS_JOB_POLL_INTERVAL_MS`). Polling is never disabled by a successful Realtime subscription, survives transient poll failures and Realtime errors, and refreshes a near-expiry Supabase session before reading. Once the row is `completed` or `failed` (or the component unmounts), the timer is cleared, any in-flight request is aborted and the Realtime channel is removed immediately before the terminal row is delivered; late events after cleanup are ignored.
- On `completed`, `buildQueuedAnalysisResult` validates the stored schema-version-2 result and `updated_at` timestamp into a `QueuedAnalysisResult` (`validateQueuedAnalysisResult`), which is saved to scoped browser history (`analysisHistoryV2Key`, max 20 entries) and rendered in `data-user-content` with the requested text direction. Sections: Executive Summary, Principles of Play (in possession / out of possession / transitions), Strengths and Gaps, Player-by-Player Movements, Actionable Tactical Solutions.
- On `failed`, a localized retry message is shown. Quota (429) and in-progress (409) server messages are shown as returned by `/api/analyze`; client error codes (`not-configured`, `network`, `invalid`, `unauthorized`, etc.) map to localized messages in `src/services/localization.ts`.
- Legacy schema-version-1 history (`tg:analysis-history:v1`) is left untouched; the Operations Room reads and writes only the v2 `QueuedAnalysisResult` history.

## 7. Training Equipment and analysis

Placed training equipment (`src/domain/equipment.ts`, palette `EquipmentPalette.tsx`, inspector `EquipmentInspector.tsx`, scene layer `EquipmentLayer.tsx`) is stored per format workspace as `workspace.equipment` (optional; omitted when empty), saved/restored with the normal project persistence, and included in the analysis payload as exact pitch coordinates, rotation and colour. The four categories are Markings (Cones, Flat Disc Cones, Slalom Poles, Agility Rings), Agility & Speed (Hurdles, Agility Ladder), Goals & Finishing (Mini Goals, Training Mannequins, Rebounder) and Balls & Zones (Extra Balls, Shaded Drill Zones). All labels are localized in English and Arabic.

## 8. Data handling and operations

- Payloads contain coach-entered names/roles and the active workspace snapshot. Log request ids, job ids and provider metadata only - never full payloads, prompts or secrets.
- Provider error messages are sanitized (Bearer tokens and configured secrets redacted; capped at 400 characters) before being stored in `provider_health.last_error` or `analysis_queue.error_message`.
- In production, use a dedicated Supabase project or apply the migration with RLS intact; verify the policy by signing in as two different users and confirming that Realtime delivers only each user's own rows.
- Completed analyses live in `analysis_queue` until an operator prunes old rows; browser history is limited to 20 validated results per account/guest scope in `localStorage`.

## 9. Caching, rolling quota and retention (2026-12-23)

- **Migration:** apply `supabase/migrations/202612230002_analysis_cache_and_email_quota.sql` after `202612230001_analysis_queue.sql`. It adds nullable `payload_hash text` and `user_email text` columns, backfills email from `auth.users`, and creates `analysis_queue_payload_hash_idx` (partial on completed rows with a hash) plus `analysis_queue_user_email_created_idx` on `(user_email, created_at desc)`.
- **Deterministic cache:** `src/services/analysis/fingerprint.ts` normalizes the tactical payload (format, mode, sorted players/positions, pitch dimensions, ball start, sorted equipment, drawings, team principles, simulation summary including the SHA-256 `frameDigest` of normalized frames, and response language) and hashes its canonical JSON with SHA-256. `POST /api/analyze` checks `analysis_queue` for a completed row with the same `payload_hash` before quota checks; a hit returns `200 { cached: true, remaining_today: null, result: <completed row> }` and inserts nothing. The browser checks its scoped `localStorage` cache (`tg:analysis-cache:v1:<scope>`) first and returns a hit without any network request.
- **Rolling quota:** non-admin callers are limited to **3** AI analyses per email per rolling 24 hours, counted from `analysis_queue` rows created in the last 24 hours (cached hits never enqueue a row and never count). Emails in `ADMIN_PRIORITY_EMAILS` (trimmed, case-insensitive) are unlimited. A blocked request returns `429 { error: 'daily_limit_reached', message }` with the exact English/Arabic message shown in the Tactical Analyst UI. Live Lecture's host-creation limit remains **2 per 24 hours** and is enforced separately by `/api/jitsi-token`.
- **Round-robin providers:** the worker rotates the starting provider across the configured primary pool (`gemini`, `groq`, `cerebras`, `mistral`, `openrouter`) using an in-memory rotating counter plus timestamp jitter (no extra database call). Missing credentials are skipped cleanly. All primaries use the same `server/analysisPrompt.ts` messages, `temperature: 0.2`, and the same validated JSON schema. Each provider call has an 11-second timeout so failures fall back quickly; `cloudflare` is always tried last.
- **Retention:** `/api/worker/process-queue` calls `cleanupFinishedAnalysisJobs` before processing: completed and failed rows older than `ANALYSIS_RETENTION_HOURS` (36 hours) are deleted. Cleanup failures are logged safely and never interrupt job processing.
- **Analyst context:** the payload includes `mode`; new Operations Room requests default to `match-tactic` (the Analyst UI no longer offers Auto-detect or Training Drill), while the prompt and request validator still accept legacy saved `training-drill` records. The payload also includes `pitch` dimensions, `equipmentSummary` (type counts + thirds/channels) and optional `simulationSummary` (frames, duration, ball travel, pass chain). `server/analysisPrompt.ts` appends this board context and mode-specific coaching focus (match tactics vs training drills) to the shared prompt for every provider without touching provider JSON parsing.

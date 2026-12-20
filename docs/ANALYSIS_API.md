# Tactical Analyst API

Phase 7 keeps provider credentials in a server runtime. The browser sends a versioned `AnalysisPayload` to `POST /api/analyze`; it never receives or bundles `AI_PROVIDER_API_KEY`.

## Deploy on Vercel

`api/analyze.ts` exposes `POST /api/analyze` as a Vercel Node.js Function and delegates to `server/analysisHandler.ts`. In the Vercel project dashboard, open **Settings → Environment Variables** and add these server-side variables for the environments you deploy (Production, Preview, and/or Development):

- `AI_PROVIDER_URL`: `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`.
- `AI_PROVIDER_API_KEY`: a Gemini API key. Store it only in Vercel's encrypted environment settings; never use a `VITE_` prefix.
- `AI_PROVIDER_MODEL`: the Gemini model ID enabled for your project, for example `gemini-2.5-flash`.
- `SUPABASE_URL`: the Supabase project URL.
- `SUPABASE_ANON_KEY`: the project's public anon key, used server-side with the caller's bearer token to validate identity through Supabase Auth. Do not use the service-role key.

Add each value directly in Vercel's dashboard or with `vercel env add`, then redeploy so the function receives the settings. For local Vercel development, add the same values to `.env.local` (which must remain untracked) or retrieve them with `vercel env pull .env.local`. Do not commit real credentials or put any of these server variables in browser code. The app's separate `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` settings remain public client configuration and do not replace the server variables above.

The function uses Gemini's OpenAI-compatible chat completions endpoint with JSON-object response mode. The handler's prompt asks the provider for a disclaimer and findings only; the server then attaches the validated request facts and trusted provider/timestamp metadata before running the existing result validator. Supabase authentication, request validation, evidence checks, and safe provider error responses remain in `server/analysisHandler.ts`.

Vercel automatically routes `/api/analyze` to this function while `vercel.json` continues to provide the SPA fallback for client routes.

## Other hosts

Mount `server/analysisHandler.ts` in the host's serverless or edge adapter and provide the same five server-side environment variables. Use an OpenAI-compatible chat completions endpoint; the documented Gemini endpoint is the configured default for this deployment.

The Vite client accepts `VITE_TG_ANALYSIS_ENDPOINT` for a deployed endpoint and otherwise requests `/api/analyze`. It sends the signed-in user's access token; the server validates it with Supabase Auth before calling the provider. A missing endpoint or signed-in session returns an explicit unavailable state. It does not fall back to canned findings.

## Provider contract

The server sets `temperature: 0` and asks the provider for a JSON object containing only:

- a `disclaimer`;
- `findings` with one of the controlled categories and severities, evidence entries whose IDs refer to supplied players, slots, drawings or facts, and assumptions for uncertainty.

The server adds `schemaVersion`, `analysisId`, `createdAt`, provider model/version metadata and the original request facts, then validates the complete `AnalysisResult` from `src/domain/analysis.ts` before returning it. Any other provider fields are ignored. Invalid provider output, provider errors and rate limits become safe HTTP errors. The client validates the response again before displaying or storing it.

The request body must be a version-1 payload with a `facts` array, a workspace UUID (`organizationId`) and, when present, a `language` of `en` or `ar`. Invalid payloads return `400 unsupported_payload` before authentication or configuration is checked. An authenticated caller receives `503 analysis_not_configured` when the provider environment variables are missing.

## Data handling

Payloads contain the selected workspace snapshot, coach-entered names and tactical data, locally computed spatial facts, and an optional simulation summary. Hosts should log request IDs and provider metadata only, never full payloads or secrets, and should apply their own authentication, retention and rate limiting policy. Local history stores validated results in browser `localStorage` and can be cleared by the user through browser storage controls.

# Tactical Analyst API

Phase 7 keeps provider credentials in a server runtime. The browser sends a versioned `AnalysisPayload` to `POST /api/analyze`; it never receives or bundles `AI_PROVIDER_API_KEY`.

## Runtime configuration

Mount `server/analysisHandler.ts` in the host's serverless or edge adapter and provide:

- `AI_PROVIDER_URL`: an OpenAI-compatible chat completion endpoint.
- `AI_PROVIDER_API_KEY`: a server secret.
- `AI_PROVIDER_MODEL`: the approved model identifier.
- `SUPABASE_URL` and `SUPABASE_ANON_KEY`: server runtime settings used to validate the caller's Supabase access token against the Auth service. The endpoint rejects unauthenticated requests.

The Vite client accepts `VITE_TG_ANALYSIS_ENDPOINT` for a deployed endpoint and otherwise requests `/api/analyze`. It sends the signed-in user's access token; the server validates it with Supabase Auth before calling the provider. A missing endpoint or signed-in session returns an explicit unavailable state. It does not fall back to canned findings.

## Provider contract

The server sets `temperature: 0` and asks the provider for JSON matching `AnalysisResult` in `src/domain/analysis.ts`. The response must contain:

- `schemaVersion: 1`;
- provider model/version metadata;
- a disclaimer;
- findings with one of the controlled categories and severities;
- evidence entries whose IDs refer to supplied players, slots, drawings or facts;
- assumptions for uncertainty.

The server validates the response before returning it. Invalid provider output, provider errors and rate limits become safe HTTP errors. The client validates the response again before displaying or storing it.

## Data handling

Payloads contain the selected workspace snapshot, coach-entered names and tactical data, locally computed spatial facts, and an optional simulation summary. Hosts should log request IDs and provider metadata only, never full payloads or secrets, and should apply their own authentication, retention and rate limiting policy. Local history stores validated results in browser `localStorage` and can be cleared by the user through browser storage controls.

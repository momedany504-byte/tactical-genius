# Phase 8 deployment and cloud setup

## Local-first operation

Without cloud variables, Tactical Genius stays in local IndexedDB mode. The Coach Workspace does not make cloud requests and continues to export the project JSON and an HTML report derived from saved sessions. Configure `.env.local` from `.env.example` to enable the optional Supabase-compatible auth and database adapter. `VITE_SUPABASE_ANON_KEY` is a public browser key; never put a service-role key or provider secret in a `VITE_` variable.

## Supabase setup

1. Create a Supabase project and enable email/password auth. Configure confirmation and redirect URLs for the final deployment origin.
2. Apply `supabase/migrations/202612180001_phase8_workspace.sql` with the Supabase CLI or SQL editor.
3. Review the policies and test them with two ordinary users in separate organizations before importing production data. Never use the service-role key in the browser.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the hosting provider's build environment, then rebuild.
5. Deploy the static `dist/` directory. `vercel.json` supplies SPA routing and baseline response headers for Vercel. Other static hosts need an equivalent rewrite to `/index.html` and equivalent headers.
6. Open `/workspace`, create/sign into an account, create an organization, and explicitly choose **Migrate**. Migration upserts one project snapshot per organization and owner. **Restore** replaces the active local project only after a browser confirmation; export a JSON backup first.

## Data, sync and recovery

Local IndexedDB remains the active working copy. Cloud migration and restore are explicit user actions; there is no background queue or automatic two-way sync. The cloud table stores the validated project payload as JSONB, a local save timestamp and a monotonically increasing revision. Replacing an existing cloud copy requires confirmation and uses a revision-checked update; concurrent cloud edits produce a conflict instead of silently overwriting them. Restore checks the supported schema version and then passes the envelope through the existing project validator before installing it. A restore can replace local sessions, squads and formations, so the UI requires confirmation. If the network is unavailable, local editing and exports remain available.

The initial schema covers profiles, organizations, role-bearing memberships and project snapshots. The owner membership is created transactionally when an organization is inserted. RLS restricts organization and project reads to members; project writes require membership and are limited to the owner or organization administrators. Membership changes require an administrator. Invite delivery, scoped share links, shared tactical-library synchronization, Storage uploads and Realtime collaboration are not included in this deployment slice.

## Launch and rollback

- Run `cmd /c npm run check` and `cmd /c npm run smoke:phase8` before deployment.
- Deploy the built static artifact to a preview first and smoke `/`, `/studio`, `/sessions`, `/simulator`, `/analyst` and `/workspace`.
- Keep the previous static artifact available for rollback. Database changes are additive in this migration; take a Supabase backup before applying schema changes or migrating projects.
- Monitor host and Supabase auth/database logs. Do not log passwords, access tokens, full project payloads or analysis prompts.
- If cloud access fails, remove/clear the client cloud variables and redeploy to return to local-only behavior. Existing IndexedDB data is independent of cloud records.

## Known deployment limits

This repository does not contain a Supabase project URL, credentials, a deployed analysis function, or a hosting account. Production auth, RLS behavior against a live database, invite delivery, browser cross-engine checks and hosting deployment must be completed in the operator's configured environment. The migration and policies are committed here, but the Phase 8 launch gate remains incomplete until those external checks pass.

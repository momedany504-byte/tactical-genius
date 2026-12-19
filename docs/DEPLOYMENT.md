# Cloud workspace setup

## Local-first operation

Without cloud variables, Tactical Genius stays in local IndexedDB mode. The Coach Workspace does not make cloud requests and continues to export the project JSON and an HTML report derived from saved sessions. Configure `.env.local` from `.env.example` to enable the optional Supabase-compatible auth and database adapter. `VITE_SUPABASE_ANON_KEY` is a public browser key; never put a service-role key or provider secret in a `VITE_` variable.

## Supabase setup

1. Create a Supabase project and enable email/password auth. In **Authentication → URL Configuration**, set the production origin as the Site URL and add the production URL, preview URL, and local development URL (for example `http://localhost:5173/**`) to Redirect URLs. Also check the email confirmation redirect.
2. Apply `supabase/migrations/202612180001_phase8_workspace.sql`, then `supabase/migrations/202612190001_workspace_simulation_sync.sql`, then `supabase/migrations/202612190002_private_account_workspaces.sql`, with the Supabase CLI or SQL editor. Do not edit an already-applied migration.
3. Run `supabase/tests/private_workspaces_rls.sql` in a disposable project using a privileged SQL editor session with at least three existing test accounts. It rolls back its fixture rows and checks anonymous privilege removal, personal owner isolation, team member reads, viewer write rejection and non-member isolation. Never use the service-role key in the browser.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` for local work and in the hosting provider's build environment. Rebuild after changing either value. These are the only client-side Supabase variables; never expose a service-role key.
5. Deploy the static `dist/` directory. `vercel.json` supplies SPA routing and baseline response headers for Vercel. Other static hosts need an equivalent rewrite to `/index.html` and equivalent headers.
6. Open `/workspace`, create/sign into an account, create or select a workspace, and review the device/shared copy summary. Choose a copy to enable sync; both copies are retained in local recovery storage before a replacement. For a new workspace with no cloud copy, select the device copy to seed it.

## Data, sync and recovery

Local IndexedDB remains the active working copy. Project edits and simulator scenarios/runs are uploaded to the selected workspace using revision-checked writes. Each scope uses separate databases: `tactical-genius-projects:guest`, `tactical-genius-projects:account:<encoded-user-id>`, and matching simulator databases. Signed-out state uses only the guest databases; the older unscoped databases remain untouched and are inspected only after an explicit signed-in import choice. Analysis history follows the same scope key. Offline work remains local and retries when connectivity returns. If both copies changed since the last common snapshot, the app preserves both and asks the coach to choose; it never reports a cloud save before the database confirms it. Cross-tab writes use the browser Web Locks API. Cloud payloads pass the existing project and simulation validators. Keep JSON exports as recovery backups.

The schema covers profiles, organizations, role-bearing memberships, the original owner-scoped project rows and a shared workspace snapshot with JSONB simulation records. Migration 3 gives every account one private personal workspace, preserves existing organizations as team workspaces, blocks anonymous table access, and checks organization and account ownership in RLS and identity triggers. Unambiguous legacy project rows are copied into the shared table; ambiguous rows remain untouched and require an explicit copy choice. Shared snapshots are readable by organization members and writable by owners, admins and coaches. The owner membership is created transactionally when an organization is inserted. Membership changes require an administrator. Invite delivery, scoped share links, Storage uploads and Realtime collaboration are not included.

## Launch and rollback

- Run `cmd /c npm run check` and the browser smoke scripts before deployment. The focused local privacy tests run as part of `npm run test`; run the live RLS SQL script separately against the target project.
- Deploy the built static artifact to a preview first and smoke `/`, `/studio`, `/sessions`, `/simulator`, `/analyst` and `/workspace`.
- Keep the previous static artifact available for rollback. Database changes are additive in this migration; take a Supabase backup before applying schema changes or migrating projects.
- Monitor host and Supabase auth/database logs. Do not log passwords, access tokens, full project payloads or analysis prompts.
- If cloud access fails, remove/clear the client cloud variables and redeploy to return to local-only behavior. Existing IndexedDB data is independent of cloud records.

## Known deployment limits

This repository does not contain a Supabase project URL, credentials, a deployed analysis function, or a hosting account. Apply all three migrations manually in the target Supabase project, then verify auth, RLS and redirect configuration there. The local typecheck, static SQL assertions and mocked cloud tests do not prove live Supabase RLS behavior or cross-device deployment; no migration has been applied to a live project from this workspace.

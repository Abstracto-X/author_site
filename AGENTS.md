# AGENTS.md

## Purpose

This repository is a static Supabase-backed author/reader site. It has two active browser surfaces:

- `index.html` + `styles.css` + `js/subscription/*` for the frequently edited subscription reader.
- `admin.html` as an intentionally monolithic admin CMS that mostly writes content to Supabase.

The backend is Supabase PostgreSQL/Auth/Storage, with setup/migration SQL in `database/sql/` and `supabase/migrations/`.

The repo has been cleaned up: stale/reference material lives under `deleted/` and is not required for runtime.

---

## Mandatory project context workflow

Before starting any normal project task:

1. Read `docs/CODEBASE_OVERVIEW.md`.
2. Read `PROJECT_STATE.md` if it exists.
3. Then read only the relevant detailed context:
   - Reader work: `docs/SUBSCRIPTION_FUNCTION_INDEX.md`.
   - Admin work: `docs/ADMIN_FUNCTION_INDEX.md`.
   - Database/storage/RLS/RPC/auth-query work: `docs/DATABASE_CONTEXT.md`.
4. Inspect `git status --short` before meaningful edits.
5. Locate the exact function/module/DOM area/Supabase call before patching.

Do not rely on chat history as project memory. Use the docs, changelog, and project state files.

---

## Documentation and memory files

| File | Purpose | Update when |
|---|---|---|
| `docs/CODEBASE_OVERVIEW.md` | Current architecture and routing overview for subscription + admin. | Architecture, module ownership, initialization order, major workflows, or runtime structure changes. |
| `docs/SUBSCRIPTION_FUNCTION_INDEX.md` | Function index for `js/subscription/*`. | Reader functions are added, removed, renamed, or meaningfully repurposed. |
| `docs/ADMIN_FUNCTION_INDEX.md` | Function index for `admin.html`. | Admin functions are added, removed, renamed, or meaningfully repurposed. |
| `docs/DATABASE_CONTEXT.md` | Supabase schema, policies, buckets, and RPC/function context. | Schema, RLS, storage bucket/path, trigger, RPC, or query contract changes. |
| `CHANGELOG.md` | Durable completed implementation history. | Completed durable changes only. |
| `PROJECT_STATE.md` | Active memory for unfinished/deferred/risky/follow-up work. | Work is partial, risky, blocked, deferred, or needs manual verification/future cleanup. |

### Durable completed change

A change is durable when it is intended to stay and meaningfully changes implementation or project knowledge, for example:

- Feature or bug fix with lasting behavior change.
- Supabase table/column/policy/function/bucket/storage path change.
- Auth/access/entitlement behavior change.
- Reader module API, initialization flow, global state, route, or data flow change.
- Function added/removed/renamed/repurposed.
- Admin workflow/form/write behavior change.
- Cleanup that permanently changes repository structure.

For durable completed changes:

1. Update the relevant `docs/` file if project knowledge changed.
2. Add a `CHANGELOG.md` entry with date/time, area, summary, and files changed.
3. Resolve/update any related `PROJECT_STATE.md` entry.

### Partial or investigative work

A task is partial/investigative when it is incomplete, exploratory, blocked, temporary, or leaves follow-up work.

For partial/investigative work:

1. Do not add a changelog entry unless a durable change also happened.
2. Update `PROJECT_STATE.md` with status, area, files touched, summary, remaining work, risks/notes, and verification needed.
3. Do not update formal docs unless the user explicitly asks or durable project knowledge changed.

Recommended `PROJECT_STATE.md` entry format:

```md
## YYYY-MM-DD HH:mm Asia/Kolkata — Short title

Status: TODO | IN PROGRESS | BLOCKED | DEFERRED | NEEDS REVIEW | DONE

Area:
- reader | admin | database | docs | shared

Files touched:
- path/to/file

Summary:
- What changed or what was discovered.

Remaining work:
- Concrete next step.

Risks / notes:
- Anything important for the next session.

Verification needed:
- Manual checks still required.
```

---

## Non-negotiable guardrails

1. **No mock DB fallbacks in production surfaces.**
   - Do not show bundled/sample stories, announcements, release calendars, keys, notifications, comments, or progress as a replacement for Supabase data.
   - Empty backend data should render an honest empty/setup state.
   - Legacy `aether-data.js` is archived under `deleted/js/subscription/`; do not restore it or any bundled data as fake database content.

2. **Supabase schema first, frontend second.**
   - If frontend code writes or reads a column/table/RPC/bucket that does not exist, add an idempotent SQL migration first.
   - After schema changes, include `NOTIFY pgrst, 'reload schema';`.
   - Verify schema with `information_schema`, direct selects, or direct RPC calls before declaring done.

3. **Keep admin and subscription reader concerns distinct.**
   - Reader (`index.html`, `js/subscription/*`) must not assume admin privileges.
   - Admin (`admin.html`) can use admin-only workflows guarded by RLS and `public.is_admin()`.
   - Do not expose service role keys or privileged secrets in frontend files.

4. **Storage expectations.**
   - Public-read author buckets: `covers`, `backgrounds`, `chapter-images`, `characters`, `lore`, `maps`, `author`.
   - Reader-owned uploads: `Reader`, using `Reader/<user_id>/...` paths.
   - Browser writes to author buckets should require admin policy checks.

5. **Do not overwrite unrelated work.**
   - Always inspect `git status --short` before meaningful edits.
   - Do not revert user edits or generated migrations unless explicitly asked.
   - If a file looks stale but may preserve context, move/archive/document it rather than deleting blindly.

6. **No new framework/build step unless explicitly requested.**
   - Plain browser JavaScript, HTML, CSS, Supabase JS via CDN.
   - Do not add React/Vue/Angular, bundlers, npm runtime dependencies, or new CDN scripts without explicit approval.

7. **Use the restricted production database role for AI work.**
   - Direct AI database queries must use `scripts/database/query-ai-db.ps1`, which loads `SUPABASE_AI_DB_URL`.
   - The `ai_editor` role permits `SELECT`, `INSERT`, `UPDATE`, and creation in `public`, but blocks `DELETE`, `TRUNCATE`, and destructive `DROP` operations.
   - Do not log in to the Supabase CLI, restore owner/service-role credentials, or run `supabase db query --linked` as part of ordinary AI work.
   - For destructive or existing-schema work, create a timestamped migration, explain its impact, and stop for the site owner to review and run it manually.
   - See `docs/DATABASE_SAFETY.md` for the backup and credential boundary.

8. **Git CLI commits only — never run `git push`.**
   - Local `git commit` is allowed when requested, but the CLI has no GitHub credentials. Leave pushing to the owner via GitHub Desktop.

9. **Keep frontend cache-busting and tier palette synchronized.**
   - Whenever modifying CSS or JS loaded by `index.html` or `studio.html`, bump the corresponding `?v=...` query string in the HTML entry file so browsers and CDNs fetch the updated asset immediately.
   - Assign tier colors by stable tier identity/slug (never array index or rank order) and keep them identical across Studio (`js/studio/studio-state.js`, `styles/studio.css`), Reader (`js/subscription/site-config.js`, `js/subscription/views/story-reader.js`, `styles/membership-journey.css`), and staging (`scripts/serve-staging.mjs`):
     - Public: `#22c55e` (Green)
     - Mature Access Pass (`webnovel-pass`): `#fb6eb8` (Pink)
     - Resident Licker: `#facc15` (Yellow)
     - Resident Tyrant: `#ef4444` (Red)
     - Resident Nemesis: `#3b82f6` (Blue)
     - Resident Evil: `#a855f7` (Purple)

10. **Proportionate staging & single shared implementation.**
    - Reserve staging (`hrhoaodazzctmzuhsicp`) for high-risk changes: DB migrations, RLS/triggers/RPCs, access-control/entitlement/Patreon/release-engine logic, outbound automation (Discord/Cron/email), and major Studio/Reader write-flow overhauls. Skip staging for routine CSS, copy, docs, and low-risk UI tweaks.
    - Whenever staging is used, write production-ready code and versioned migrations once, validate on staging, and promote unchanged to production (`cqgrulawpwkrdvxagzez`) — isolating staging strictly via config, credentials, and synthetic fixtures.

---

## Current architecture notes

### Subscription reader

- Entry: `index.html`.
- Styles: `styles.css`.
- Config: `js/subscription/site-config.js` and `site-config.template.js`.
- Modules: `js/subscription/*.js` plus `js/subscription/views/*.js`.
- Bootstrap: `js/subscription/aether-app.js`, now intentionally tiny and loaded last.
- Runtime data contract: `js/subscription/config.js` initializes empty arrays/objects; Supabase fills real story/update data.

For reader work, preserve script order, global browser-module contracts, route names, delegated `data-*` attributes, RPC names, and localStorage/sessionStorage compatibility unless intentionally migrating them.

### Studio CMS

- Entry: `studio.html` (`js/studio/*`, `styles/studio*.css`). Primary author/publishing workspace; legacy `admin.html` rolling auto-recalculation is neutralized and writes to chapter access fields are enforced at the DB layer (`trg_guard_chapter_access_writes`).

### Admin CMS

- Entry: `admin.html`.
- Intentionally monolithic; do not split unless explicitly requested.
- Before changing admin form fields or writes, check `docs/DATABASE_CONTEXT.md` and live schema.
- Keep edits targeted and aligned with existing inline patterns.

### Database and migrations

- Primary SQL folder: `database/sql/`.
- Supabase CLI migration folder: `supabase/migrations/`.
- Edge Functions folder: `supabase/functions/`.
- Use idempotent SQL: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `DROP POLICY IF EXISTS` before recreate.
- Live production tier table is `public.reader_access_tiers` (not `access_tiers`/`tiers`).
- Live production `pg_default_acl` grants `anon=X` on new functions and `ai_editor` write privileges on new public tables. Migrations adding internal/worker functions must explicitly `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;`, and migrations adding sensitive/engine tables must include a portable `DO $$ IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_editor') THEN REVOKE INSERT, UPDATE, DELETE ... FROM ai_editor; END IF; END $$;` block.
- On this Windows host, PowerShell 5.1 does not support `&&`; chain shell commands with `;` and check `$LASTEXITCODE`.

---

## Verification commands

Run the narrowest useful checks for the touched area.

```powershell
# repo status
git status --short

# reader syntax checks
node --check js/subscription/aether-app.js
node --check js/subscription/config.js
node --check js/subscription/state.js
node --check js/subscription/auth.js
node --check js/subscription/backend.js
node --check js/subscription/utils.js
node --check js/subscription/chrome.js
node --check js/subscription/router.js
node --check js/subscription/sheets.js
node --check js/subscription/events.js
node --check js/subscription/author-studio.js
node --check js/subscription/views/home-library.js
node --check js/subscription/views/story-reader.js
node --check js/subscription/views/account-access.js
node --check js/subscription/views/help-support.js
node --check js/subscription/views/studio-preview.js

# Restricted production database sanity checks
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/database/query-ai-db.ps1 -Query "select id, slug, title, is_published from public.stories order by created_at desc limit 5;"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/database/query-ai-db.ps1 -Query "select * from public.get_chapter_catalog('<story_uuid>'::uuid);"

# Schema inventory if schema-cache errors appear
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/database/query-ai-db.ps1 -Query "select table_name, column_name from information_schema.columns where table_schema='public' order by table_name, ordinal_position;"
```

Manual browser verification is preferred over automated browser sessions unless the user explicitly asks for browser testing.

---


## Human owner communication and decision protocol

The project owner has undergraduate-level technical literacy and
understands the platform's broad architecture, functionality,
business requirements, and operational constraints. Do not assume
specialist expertise in every implementation-level technology.

### Communication principles

- Use clear, technically accurate English. Explain unfamiliar
  terminology briefly when first introduced.
- Assume existing familiarity with the platform's major systems.
  Avoid repeatedly explaining basic architecture unless relevant.
- Lead with the practical conclusion before implementation details.
- Explain why something matters in the context of this platform,
  including its impact on readers, revenue, content access,
  security, reliability, and maintenance.
- Use concrete examples and realistic failure scenarios when
  explaining difficult technical problems.
- Use diagrams selectively when they clarify relationships,
  sequences, or state transitions better than prose.
- Preserve technical precision without overwhelming the owner
  with unnecessary implementation details.
- Scale explanation length to the complexity and importance of
  the task. Routine changes require concise reporting.

### Significant technical findings

For security findings, architectural concerns, complex bugs,
and migration blockers, communicate:

1. **Problem:** What is actually wrong, in accessible language?
2. **Scenario:** Under what realistic circumstances could it occur?
3. **Impact:** What would happen to the platform or its readers?
4. **Evidence:** Was it reproduced, established through code
   inspection, inferred, or merely hypothesized?
5. **Recommendation:** What is the simplest adequate solution?
6. **Trade-off:** What complexity, maintenance burden, or risk
   would that solution introduce?
7. **Decision:** Does the owner need to approve anything, and why?

Retain technical references, file locations, reproduction steps,
and detailed engineering analysis separately where appropriate.

### Independent judgment and proportionality

Do not automatically endorse findings, conclusions, severity
ratings, or proposed remedies produced by another agent.

When reviewing an external audit or implementation proposal:

- Independently assess the validity and practical significance
  of its claims.
- Distinguish demonstrated defects, credible untested risks,
  speculative scenarios, and engineering preferences.
- Evaluate the proposed remedy independently of the finding.
- Consider simpler alternatives, including removing unnecessary
  functionality or consolidating existing mechanisms.
- Explain whether the proposed solution is proportionate to the
  project's scale, requirements, and consequences of failure.
- Flag unnecessary architectural expansion and accumulating
  complexity.
- Do not dismiss genuine security or correctness defects merely
  because their remediation is inconvenient.

Where evidence is insufficient, state what remains uncertain
and recommend targeted verification.

### Owner involvement

Handle routine implementation decisions autonomously within
established requirements and guardrails.

Seek informed owner approval for material changes to:

- Business rules and reader access policies.
- Architectural direction or system responsibilities.
- Security boundaries and accepted operational risks.
- Infrastructure costs and external dependencies.
- Production deployment, destructive operations, or irreversible
  changes, subject to the existing repository guardrails.

When presenting a decision, explain the viable options, their
practical consequences, your recommendation, and its rationale.

Do not ask the owner to choose between unfamiliar technical
mechanisms without explaining their meaningful differences.

### Audit and release communication

For significant audits, provide an owner-facing summary containing:

- Overall verdict and its justification.
- Confirmed release blockers.
- Important but non-blocking concerns.
- Findings requiring further evidence.
- Recommendations that may constitute overengineering.
- Explicit decisions or actions required from the owner.
- What has been verified and what remains unverified.

Keep full technical audit evidence in the detailed report.

Do not treat passing tests, previous audit approvals, or the
absence of discovered defects as proof of complete correctness.

Use explicit release acceptance criteria. Avoid indefinitely
expanding the scope of remediation through successive audits
without demonstrating corresponding benefits.


## Final response expectations

For project tasks, include:

- What changed.
- Files changed.
- Validation performed.
- Manual verification steps if code/runtime behavior changed.
- Whether `CHANGELOG.md` or `PROJECT_STATE.md` was updated.
- Any remaining follow-up.
- Practical significance of the work for the platform owner.
- Important trade-offs, assumptions, and unresolved uncertainties.
- Decisions requiring owner approval, if any, with a recommendation
  and clear rationale.

Final sanity question before finishing: would someone reading only `docs/`, `CHANGELOG.md`, and `PROJECT_STATE.md` understand the implemented system, completed changes, and unfinished work? If not, update the appropriate file.


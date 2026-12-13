# Admin Patreon Recheck Implementation Plan

> **For agentic workers:** Use Superpowers test-driven development and execute the steps in order.

**Goal:** Let a signed-in Admin manually retry Patreon verification for one explicitly selected linked reader without involving the reader.

**Architecture:** Route an explicit connection-ID request through the existing Edge Function. Verify the caller and `is_admin()` before service-side access, pin the retry to the stored active Patreon identity, and reuse the existing sync. Show only a safe outcome, stage, and reference in Admin.

**Tech stack:** Static Admin CMS, Supabase Edge Functions, Deno, Node test runner. No migration or browser credentials.

**Approved scope:** The conversation's “Recheck Patreon” action and sanitized diagnostics. No deployment or diagnosis trial in this change.

- [x] Write failing tests for authorization, stale connections, audit failure, successful targeted sync, and safe refresh/lookup failures.
- [x] Implement admin-gated Edge handling and wire it to the existing Patreon sync path.
- [x] Add exact reader UUID lookup and the confirmed action to Readers / CRM → Provider Links.
- [x] Verify locally, update project documentation, and leave deployment and the reader trial on hold.

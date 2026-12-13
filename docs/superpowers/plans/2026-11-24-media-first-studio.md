# Media-first Studio implementation

## Implementation checkpoint

The code and migration are in the working tree. Local verification uses Node tests and a disposable PostgreSQL database with the fixtures in `tests/studio-media-bootstrap.sql` and `tests/studio-media-access.sql`. Run the bootstrap, the two Media migrations in chronological order, reapply the Studio migration to check idempotence, then run the access fixture. Never run those fixtures against a connected Supabase project. Actual Storage API signing and the signed-in Studio browser flow remain a staging gate.

1. Test classification, multi-selection, shared geometry and safe URL resolution.
2. Stage private storage and atomic saves without applying to production.
3. Build an independent Studio shell and Media screens; preserve old entrypoints.
4. Verify focused tests and stage owner acceptance before rollout.

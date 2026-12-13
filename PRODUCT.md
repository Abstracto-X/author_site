# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Returning supporters** are the priority on the public reader. They come back to pick up where they left off, find new chapters or artwork, and read what their membership unlocks.
- **New readers and guests** use the public reader to discover the fiction, read what is already open, and understand how to get access to the rest.
- **The author and site admins** use Admin and Writer to draft and publish chapters, manage artwork and story material, and control reader access.

Reader and author workflows are equally important to the product. The public reader's priority for returning supporters does not make authoring secondary.

## Product Purpose

EvilArchives gives readers one place for serial fiction, related artwork, and their reading activity. A reader should be able to return, find what is new, see what they can access, and continue the story. The author should be able to publish and manage that same archive without losing control over what is live or who can see it.

## Positioning

This is an author-run archive, not a general fiction marketplace or just a membership portal. Supporter access serves the archive: stories, chapter catalogs, artwork, and personal reading activity belong together even when membership is managed through a supported external provider.

## Operating Context

- `index.html` is the public reader. It brings together the library, chapter reader, gallery, release updates, and personal activity such as progress, bookmarks, saved quotes, and history.
- `admin.html` manages archive content and access. `writer.html` is the focused chapter workspace. Drafts can autosave; an explicit **Save Live Changes** action updates a published chapter directly, not a private revision.

## Capabilities and Constraints

- Preserve the distinction between what a guest can discover, what is open to read, and what requires an active entitlement. Explain a lock or unavailable state without implying the reader has access they do not have.
- Supabase is the source of truth for live content, identity, storage, and permissions. Empty, unavailable, or unconfigured states must be honest; never substitute bundled stories or fake accounts, activity, or releases.
- The public reader must not require admin privileges. Admin and Writer are separate, protected authoring workflows. The site runs as plain browser HTML, CSS, and JavaScript without a frontend build step.

## Brand Commitments

EvilArchives is the identity of the source deployment. Do not treat it, its artwork, or its membership labels as universal defaults for another deployment. Site identity and provider availability are configurable.

## Evidence on Hand

- The published catalog and gallery are the evidence for available stories and artwork; the repository is not a copy of the live catalog.
- `docs/CODEBASE_OVERVIEW.md` describes the active surfaces. `docs/READER_REDESIGN.md` records existing reader workflows, and `docs/WRITER_MANUAL_QA.md` documents the signed-in authoring checks.
- Do not invent testimonials, readership counts, or release commitments. Use verified site data or owner-supplied material when a claim needs support.

## Product Principles

1. Make it easy to resume a serial; show returning supporters what changed and where they left off.
2. Keep fiction, related artwork, and reading activity connected without making any of them an obstacle to reading.
3. Make access and publishing consequences explicit: what is open, what is locked, and whether an author action changes the live archive.
4. Give author workflows the same care as reader workflows without mixing their roles or permissions.

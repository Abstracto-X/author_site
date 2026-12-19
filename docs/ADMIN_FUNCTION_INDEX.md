# Admin CMS Function Index

Generated from the current codebase. One-line descriptions are intentionally concise so agents can quickly locate ownership before editing.

## `admin.html`

- **Webnovel mature threshold & hosted NSFW toggles (2026-12-13):** `Forms.storyForm()` / `Forms.saveStory()` expose `stories.mature_code_max_chapter`. `Forms.quickToggleChapterNsfw(id, nextIsNsfw)` and `Forms.quickClearChapterTier(id)` provide one-click chapter-list `NSFW` toggling and tier-clearing in both the chapters table and embedded Writer sidebar. Legacy `if (isNsfw && !externalUrl)` validation was removed from `Forms.saveChapter()` and `Forms.saveInlineChapter()`. `DB.saveChapter()` recalculates word counts only on writes containing content. Mature chapters no longer auto-generate public previews. The pass is excluded from provider, chapter and rolling tier choices.
- In `writer.html`, `AccessPanel.open()` loads the current story and site-wide pass codes. `step()` and `save()` use `DB.updateStoryMatureThreshold()`. `bulk()` updates selected published rows under the save lock. `keys()`, `generate()`, `copy()` and `revoke()` handle code management. `wordCode()` generates two words totaling 6–10 letters. Writer retries duplicate hashes up to four times. `TestAccount.open()` includes the pass. `App.quickToggleChapterNsfw()` edits one row. `writerAudience()` drives index labels, warnings and `chapterAccessListEntries()`, which refuses to announce unavailable chapters.
- **Reader CRM → Provider Links:** `Forms.recheckPatreon(button)` confirms and retries one active Patreon connection, rendering sanitized results and a log reference. `DB.getProviderConnections(readerId)` and `DB.getEntitlements(readerId)` accept an exact reader UUID to find older links/grants beyond the recent rows; ordinary unscoped callers are unchanged.
- **Look up Patreon tier:** `Forms.lookupPatreonTier(button)` uses the campaign owner's credential on the server to report Patreon’s current tiers for one linked account. It does not grant or revoke access and is separate from **Recheck Patreon**.

| Line | Function | Purpose |
|---:|---|---|
| n/a | `Utils.htmlToPlainText(html)` | Extracts text for editor word counts and previews. |
| n/a | `Utils.markdownInlineToHtml(text)` | Converts safe inline Markdown emphasis/code markers into editor HTML. |
| n/a | `Utils.markdownToChapterHtml(markdown)` | Converts pasted/plain Markdown chapter input into sanitized chapter HTML with paragraphs, breaks, headings, quotes, lists, and scene breaks. |
| n/a | `Utils.sanitizeChapterHtml(html)` | Whitelists safe chapter formatting before saving/rendering. |
| n/a | `Utils.removeExtraChapterBreaks(html)` | Removes empty paragraph/break filler from chapter HTML and converts standalone `--` markers to scene breaks. |
| n/a | `Utils.normalizeEditorHtml(html)` | Normalizes editor HTML or plain/Markdown text before displaying or saving chapter content. |
| n/a | `Utils.makePreviewFromHtml(html, max = 340)` | Builds a teaser from rich chapter HTML. |
| n/a | `DB.getStoryAccessPolicy(storyId)` | Loads a story rolling-access policy. |
| n/a | `DB.getStoryAccessPolicies()` | Loads rolling-access policies for the Admin cockpit. |
| n/a | `DB.saveStoryAccessPolicy(storyId, rules, enabled = true)` | Persists per-story rolling-access rules. |
| n/a | `DB.recalculateStoryAccess(storyId)` | Applies rolling tier windows to published non-NSFW chapters. |
| n/a | `DB.getReaderProfiles()` | Loads reader profiles for CRM. |
| n/a | `DB.getProviderConnections()` | Loads provider connection visibility for CRM. |
| n/a | `DB.getAccessRedemptions()` | Loads access key redemption history. |
| n/a | `DB.getEntitlementAuditLog()` | Loads entitlement audit events. |
| n/a | `DB.getCommunityComments()` | Loads recent reader comments for moderation/read view. |
| n/a | `DB.getReactionTotals()` | Loads chapter reaction rows for aggregate display. |
| n/a | `Forms.editorCommand(cmd)` | Runs rich editor inline formatting commands. |
| n/a | `Forms.editorBlock(tag)` | Applies rich editor block styles. |
| n/a | `Forms.insertSceneBreak()` | Inserts a scene break into the rich chapter editor. |
| n/a | `Forms.removeExtraLineBreaks()` | Cleans the active chapter editor by removing blank lines between paragraphs. |
| n/a | `Forms.clearEditorFormatting()` | Removes rich editor inline formatting. |
| n/a | `Forms.handleEditorPaste(event)` | Handles chapter editor paste, preserving rich HTML or converting plain Markdown/text into safe chapter HTML. |
| n/a | `Forms.normalizeEditorNow()` | Normalizes the active chapter editor to safe HTML immediately before save. |
| n/a | `Forms.isMeaningfulEditorHtml(html)` | Detects whether editor/autosave content contains real text instead of only browser filler like non-breaking spaces. |
| n/a | `Forms.convertMarkdownEditor()` | Converts the current editor text from Markdown into safe chapter HTML on demand. |
| n/a | `Forms.showWriterPanel(panel = 'write')` | Switches Writer / Chapters between focused Write, Access, and Teaser panels without re-rendering. |
| n/a | `Forms.saveRollingPolicy()` | Saves and applies rolling-access policy inputs. |
| n/a | `Forms.recalculateRollingNow()` | Reapplies the selected story rolling-access policy. |
| n/a | `Forms.saveReaderBehavior()` | Persists reader guide/provider/external fallback behavior defaults plus reader background image URL/toggle under `site_settings.reader_behavior`. |
| n/a | `Forms.saveInlineChapter(id, publishOverride = null)` | Saves the inline/fullscreen Writer / Chapters editor and triggers rolling access recalculation. |
| n/a | `Forms.chapterForm(id = null)` | Redirects legacy chapter form calls into the inline/fullscreen Writer / Chapters editor. |
| n/a | `Views.rollingAccess(container)` | Renders per-story tier window editor and chapter access matrix. |
| n/a | `Views.readers(container)` | Renders reader CRM, provider, redemption, and audit data. |
| n/a | `Views.community(container)` | Renders comments and reaction totals. |
| n/a | `Views.storyExtras(container)` | Renders secondary links for world-building/extras tools. |
| n/a | `Views.chapters(container)` | Rebuilt Writer / Chapters view with story selector, collapsible tier-aware chapter rail, focused manuscript editor with inline chapter index, and Access/Teaser panels. |
| 1142 | `escapeHtml(unsafe)` | Escapes or normalizes unsafe/display text. |
| 1151 | `escapeAttr(unsafe)` | Escapes or normalizes unsafe/display text. |
| 1158 | `formatRelativeDate(dateString)` | Formats a value for display. |
| 1168 | `isGalleryImagePublished(image)` | Handles image preview/upload/storage URL behavior. |
| 1169 | `isGalleryImageNsfw(image)` | Handles image preview/upload/storage URL behavior. |
| 1170 | `normalizeAccessKey(value)` | Admin CMS helper used by the single-file admin app. |
| 1171 | `generateAccessCode()` | Admin CMS helper used by the single-file admin app. |
| 1178 | `sha256Hex(value)` | Admin CMS helper used by the single-file admin app. |
| 1183 | `getImageUploadPayload(file, options = {})` | Loads fresh data/state from Supabase or local runtime state. |
| 1232 | `uploadImage(file, bucketName, folderPath = '', options = {})` | Loads fresh data/state from Supabase or local runtime state. |
| 1263 | `imageUploadField(id, label, currentValue, bucketName, multiple = false)` | Loads fresh data/state from Supabase or local runtime state. |
| 1289 | `handleFileSelection(input, listId, urlInputId)` | Handles a delegated event, route, or async workflow. |
| 1310 | `handleUrlInput(input, listId)` | Handles a delegated event, route, or async workflow. |
| 1329 | `clearPreviews(listId, urlInputId)` | Admin CMS helper used by the single-file admin app. |
| 1341 | `initDragAndDrop(id)` | Admin CMS helper used by the single-file admin app. |
| 1375 | `initTagComponent(elementId, initialTags = [])` | Admin CMS helper used by the single-file admin app. |
| 1402 | `renderChips()` | Builds and returns or injects the HTML for this UI section. |
| 1459 | `initTagAutocomplete(containerId, initialTags = [])` | Admin CMS helper used by the single-file admin app. |
| 1469 | `render()` | Builds and returns or injects the HTML for this UI section. |
| 1573 | `highlightItem(items)` | Admin CMS helper used by the single-file admin app. |
| 1582 | `addTag(tag)` | Admin CMS helper used by the single-file admin app. |
| 1616 | `getTagValues(containerId)` | Admin CMS helper used by the single-file admin app. |
| 1638 | `showLoading()` | Loads fresh data/state from Supabase or local runtime state. |
| 1639 | `hideLoading()` | Loads fresh data/state from Supabase or local runtime state. |
| 1640 | `showToast(message, type = 'success')` | Displays a transient status message. |
| 1650 | `setAdminWallpaper(url)` | Admin CMS helper used by the single-file admin app. |
| 1656 | `applyAdminWallpaper()` | Admin CMS helper used by the single-file admin app. |
| 1676 | `open(title, bodyHtml, footerHtml = '')` | Opens the related modal, sheet, route, or external flow. |
| 1688 | `close()` | Closes the related modal, sheet, or transient UI. |
| 1692 | `confirm(message)` | Admin CMS helper used by the single-file admin app. |
| 1708 | `init()` | Initializes this module or application surface. |
| 1742 | `loadProfile()` | Loads fresh data/state from Supabase or local runtime state. |
| 1778 | `showLoginView()` | Admin CMS helper used by the single-file admin app. |
| 1783 | `showAdminView()` | Admin CMS helper used by the single-file admin app. |
| 1789 | `login(email, password)` | Admin CMS helper used by the single-file admin app. |
| 1806 | `logout()` | Admin CMS helper used by the single-file admin app. |
| 1819 | `getStories()` | Admin CMS helper used by the single-file admin app. |
| 1823 | `getStory(id)` | Handles story data or story-facing UI behavior. |
| 1828 | `saveStory(id, record)` | Persists changes to Supabase or updates local state. |
| 1840 | `deleteStory(id)` | Deletes/removes the selected item or UI state. |
| 1847 | `getChapters(storyId)` | Handles chapter catalog, reader, or chapter form behavior. |
| 1851 | `getChapter(id)` | Handles chapter catalog, reader, or chapter form behavior. |
| 1856 | `saveChapter(id, record)` | Persists changes to Supabase or updates local state. |
| 1871 | `deleteChapter(id)` | Deletes/removes the selected item or UI state. |
| 1878 | `getCharacters(storyId)` | Admin CMS helper used by the single-file admin app. |
| 1882 | `getCharacter(id)` | Admin CMS helper used by the single-file admin app. |
| 1887 | `saveCharacter(id, record)` | Persists changes to Supabase or updates local state. |
| 1899 | `deleteCharacter(id)` | Deletes/removes the selected item or UI state. |
| 1906 | `getGalleryImages(characterId)` | Handles image preview/upload/storage URL behavior. |
| 1910 | `getStoryGalleryImages(storyId)` | Handles story data or story-facing UI behavior. |
| 1922 | `saveGalleryImage(id, record)` | Persists changes to Supabase or updates local state. |
| 1934 | `deleteGalleryImage(id)` | Deletes/removes the selected item or UI state. |
| 1941 | `getWallpapers(storyId)` | Admin CMS helper used by the single-file admin app. |
| 1945 | `saveWallpaper(id, record)` | Persists changes to Supabase or updates local state. |
| 1957 | `deleteWallpaper(id)` | Deletes/removes the selected item or UI state. |
| 1964 | `getLoreCategories(storyId)` | Admin CMS helper used by the single-file admin app. |
| 1968 | `getLoreEntries(storyId)` | Admin CMS helper used by the single-file admin app. |
| 1973 | `saveLoreEntry(id, record, categoryName, storyId)` | Persists changes to Supabase or updates local state. |
| 2011 | `deleteLoreEntry(id)` | Deletes/removes the selected item or UI state. |
| 2017 | `cleanOrphanedCategories()` | Admin CMS helper used by the single-file admin app. |
| 2033 | `getTimelineEvents(storyId)` | Admin CMS helper used by the single-file admin app. |
| 2037 | `saveTimelineEvent(id, record)` | Persists changes to Supabase or updates local state. |
| 2049 | `deleteTimelineEvent(id)` | Deletes/removes the selected item or UI state. |
| 2056 | `getMaps(storyId)` | Admin CMS helper used by the single-file admin app. |
| 2060 | `saveMap(id, record)` | Persists changes to Supabase or updates local state. |
| 2072 | `deleteMap(id)` | Deletes/removes the selected item or UI state. |
| 2079 | `getMapRequests()` | Admin CMS helper used by the single-file admin app. |
| 2086 | `getRequestItems(reqId)` | Admin CMS helper used by the single-file admin app. |
| 2094 | `updateRequestStatus(reqId, status, feedback = '')` | Persists changes to Supabase or updates local state. |
| 2102 | `deleteMapRequest(reqId)` | Deletes/removes the selected item or UI state. |
| 2107 | `approveMapRequest(reqId)` | Admin CMS helper used by the single-file admin app. |
| 2145 | `getAccessTiers()` | Admin CMS helper used by the single-file admin app. |
| 2150 | `saveAccessTier(id, record)` | Persists changes to Supabase or updates local state. |
| 2160 | `deleteAccessTier(id)` | Deletes/removes the selected item or UI state. |
| 2164 | `getAccessKeys()` | Admin CMS helper used by the single-file admin app. |
| 2172 | `saveAccessKey(record)` | Persists changes to Supabase or updates local state. |
| 2177 | `updateAccessKey(id, record)` | Persists changes to Supabase or updates local state. |
| 2182 | `getEntitlements()` | Admin CMS helper used by the single-file admin app. |
| 2190 | `saveEntitlement(record)` | Persists changes to Supabase or updates local state. |
| 2195 | `updateEntitlement(id, record)` | Persists changes to Supabase or updates local state. |
| 2200 | `findProfileForAccess(query)` | Admin CMS helper used by the single-file admin app. |
| 2213 | `getProviderMappings()` | Admin CMS helper used by the single-file admin app. |
| 2222 | `saveProviderMapping(id, record)` | Persists changes to Supabase or updates local state. |
| 2234 | `getSettings()` | Admin CMS helper used by the single-file admin app. |
| 2238 | `saveSetting(id, record)` | Persists changes to Supabase or updates local state. |
| 2250 | `upsertSettingByKey(key, value)` | Persists a named site setting without creating duplicate keys. |
| 2249 | `deleteSetting(id)` | Deletes/removes the selected item or UI state. |
| 2255 | `getAuthorProfile()` | Coordinates authentication/session behavior. |
| 2262 | `saveAuthorProfile(id, record)` | Persists changes to Supabase or updates local state. |
| 2268 | `saveAuthorLink(id, record)` | Persists changes to Supabase or updates local state. |
| 2280 | `deleteAuthorLink(id)` | Deletes/removes the selected item or UI state. |
| 2287 | `getStats()` | Admin CMS helper used by the single-file admin app. |
| 2308 | `viewMapRequest(reqId)` | Admin CMS helper used by the single-file admin app. |
| 2366 | `approveMapRequest(reqId)` | Admin CMS helper used by the single-file admin app. |
| 2376 | `rejectMapRequest(reqId)` | Admin CMS helper used by the single-file admin app. |
| 2387 | `deleteMapRequest(reqId)` | Deletes/removes the selected item or UI state. |
| 2399 | `storyForm(id = null)` | Handles story data or story-facing UI behavior. |
| 2477 | `saveStory(id)` | Persists changes to Supabase or updates local state. |
| 2519 | `deleteStory(id)` | Deletes/removes the selected item or UI state. |
| 2551 | `chapterForm(id = null)` | Handles chapter catalog, reader, or chapter form behavior. |
| 2612 | `saveChapter(id)` | Persists changes to Supabase or updates local state. |
| 2646 | `deleteChapter(id)` | Deletes/removes the selected item or UI state. |
| 2663 | `accessTierForm(id = null)` | Admin CMS helper used by the single-file admin app. |
| 2677 | `saveAccessTier(id)` | Persists changes to Supabase or updates local state. |
| 2697 | `deleteAccessTier(id)` | Deletes/removes the selected item or UI state. |
| 2704 | `accessKeyForm()` | Admin CMS helper used by the single-file admin app. |
| 2724 | `saveAccessKey()` | Persists changes to Supabase or updates local state. |
| 2749 | `revokeAccessKey(id)` | Admin CMS helper used by the single-file admin app. |
| 2756 | `manualGrantForm()` | Admin CMS helper used by the single-file admin app. |
| 2771 | `saveManualGrant()` | Persists changes to Supabase or updates local state. |
| 2792 | `revokeEntitlement(id)` | Admin CMS helper used by the single-file admin app. |
| 2799 | `providerMappingForm(id = null)` | Creates or edits provider tier mappings, including `boosty_discord` role IDs. |
| 2817 | `saveProviderMapping(id)` | Persists changes to Supabase or updates local state. |
| 2838 | `characterForm(id = null)` | Admin CMS helper used by the single-file admin app. |
| 2870 | `saveCharacter(id)` | Persists changes to Supabase or updates local state. |
| 2895 | `deleteCharacter(id)` | Deletes/removes the selected item or UI state. |
| 2912 | `galleryImageForm(id = null, defaultPublished = true)` | Handles image preview/upload/storage URL behavior. |
| 2987 | `saveGalleryImage(id)` | Persists changes to Supabase or updates local state. |
| 3048 | `setGalleryImagePublished(id, isPublished)` | Handles image preview/upload/storage URL behavior. |
| 3061 | `deleteGalleryImage(id)` | Deletes/removes the selected item or UI state. |
| 3078 | `wallpaperForm(id = null)` | Admin CMS helper used by the single-file admin app. |
| 3103 | `saveWallpaper(id)` | Persists changes to Supabase or updates local state. |
| 3138 | `deleteWallpaper(id)` | Deletes/removes the selected item or UI state. |
| 3155 | `loreForm(id = null)` | Admin CMS helper used by the single-file admin app. |
| 3194 | `saveLoreEntry(id)` | Persists changes to Supabase or updates local state. |
| 3222 | `deleteLoreEntry(id)` | Deletes/removes the selected item or UI state. |
| 3239 | `timelineForm(id = null)` | Admin CMS helper used by the single-file admin app. |
| 3296 | `saveTimelineEvent(id)` | Persists changes to Supabase or updates local state. |
| 3336 | `deleteTimelineEvent(id)` | Deletes/removes the selected item or UI state. |
| 3353 | `mapForm(id = null)` | Admin CMS helper used by the single-file admin app. |
| 3384 | `saveMap(id)` | Persists changes to Supabase or updates local state. |
| 3408 | `deleteMap(id)` | Deletes/removes the selected item or UI state. |
| 3425 | `settingForm(id = null)` | Admin CMS helper used by the single-file admin app. |
| 3452 | `saveSetting(id)` | Persists changes to Supabase or updates local state. |
| 3496 | `saveSiteIdentity()` | Persists the production reader name/tagline/meta settings. |
| 3477 | `deleteSetting(id)` | Deletes/removes the selected item or UI state. |
| 3494 | `authorLinkForm(profileId, id = null)` | Coordinates authentication/session behavior. |
| 3526 | `saveAuthorLink(profileId, id)` | Persists changes to Supabase or updates local state. |
| 3551 | `deleteAuthorLink(id)` | Deletes/removes the selected item or UI state. |
| 3572 | `render(viewName)` | Builds and returns or injects the HTML for this UI section. |
| 3606 | `dashboard(container)` | Admin CMS helper used by the single-file admin app. |
| 3700 | `stories(container)` | Admin CMS helper used by the single-file admin app. |
| 3750 | `chapters(container)` | Handles chapter catalog, reader, or chapter form behavior. |
| 3819 | `characters(container)` | Admin CMS helper used by the single-file admin app. |
| 3881 | `gallery(container)` | Admin CMS helper used by the single-file admin app. |
| 3950 | `renderGalleryCards(images, isHiddenPool = false)` | Builds and returns or injects the HTML for this UI section. |
| 4111 | `wallpapers(container)` | Admin CMS helper used by the single-file admin app. |
| 4160 | `lore(container)` | Admin CMS helper used by the single-file admin app. |
| 4222 | `timeline(container)` | Admin CMS helper used by the single-file admin app. |
| 4284 | `maps(container)` | Admin CMS helper used by the single-file admin app. |
| 4346 | `mapRequests(container)` | Admin CMS helper used by the single-file admin app. |
| 4396 | `access(container)` | Admin CMS helper used by the single-file admin app. |
| 4509 | `settings(container)` | Renders Site Settings and exposes Patreon plus Boosty/Discord provider feature status. |
| 4549 | `profile(container)` | Admin CMS helper used by the single-file admin app. |
| 4622 | `editProfile(id)` | Admin CMS helper used by the single-file admin app. |
| 4646 | `saveProfile(id)` | Persists changes to Supabase or updates local state. |
| 4698 | `openSidebar()` | Opens the related modal, sheet, route, or external flow. |
| 4703 | `closeSidebar()` | Closes the related modal, sheet, or transient UI. |
| 4729 | `init()` | Initializes this module or application surface. |
| 4735 | `resize()` | Admin CMS helper used by the single-file admin app. |
| 4737 | `constructor()` | Admin CMS helper used by the single-file admin app. |
| 4738 | `reset()` | Admin CMS helper used by the single-file admin app. |
| 4739 | `update()` | Persists changes to Supabase or updates local state. |
| 4740 | `draw()` | Admin CMS helper used by the single-file admin app. |
| 4744 | `animate()` | Admin CMS helper used by the single-file admin app. |


## 2026-07-06 01:53 Asia/Kolkata - Standalone Writer handoff

- Admin sidebar `Writer / Chapters` opens the embedded Admin CMS chapter workspace; the standalone `writer.html` remains available from reader/admin cross-links.
- `Views.chapters` in `admin.html` renders the embedded Writer / Chapters workspace instead of redirecting, so stale `ea-admin-last-view = chapters` localStorage does not bounce `admin.html` into `writer.html`.
- `writer.html` is now the active Supabase-backed Writer surface; its current Quill/editor logic is inline in that file, while `js/admin-writer.js` remains an alternate/legacy helper unless the page explicitly loads it.

## 2026-11-03 04:33 Asia/Kolkata - Writer test account tier control (pending migration)

- `UI.toggleWriterMenu()` / `closeWriterMenu()` expose a compact hamburger menu without changing Writer navigation or editor state.
- `TestAccount.open()` / `load()` / `change(slug)` / `save()` / `restore()` manage the single Divine Devil reader's effective test tier through admin-checked `get_writer_test_account_tier` and `set_writer_test_account_tier` RPCs. The UI remains unavailable until the owner applies the reviewed database migration; it never updates `user_entitlements` directly.

## 2026-09-30 21:00 Asia/Kolkata - Writer safety and navigation functions

- `withWriterDeadline(promise, label, milliseconds)` bounds Writer admin/session/workspace/chapter reads and yields a retryable error instead of indefinite startup.
- `runWriterMutation(query, label, milliseconds)` adds an abort deadline to chapter/note mutations and reports timed-out writes as unconfirmed rather than safely retryable.
- `Editor.scheduleAutosave()` autosaves only unpublished chapters/notes; `Editor.markUnsaved()`, `markSaved(persistedAt)`, and `markSaveFailed()` maintain revision-linked, persistent save status.
- `App.flushPendingEdits()` repeatedly saves through the latest edit revision before story/chapter transitions; `App.saveDraft()` serializes writes and `App.saveDraftOnce()` guards each acknowledgement against newer typing.
- `App.openEditorForChapter()` serializes rapid tab switches before delegating hydration to `openEditorForChapterOnce()`; `publishChapter()` and `unpublishChapter()` share the save-in-flight lock with drafts so publish state cannot race an autosave.
- `Router.navigate(view, options)` updates Writer hash history and view focus. `State.editorPositions` tracks chapter caret/scroll positions for in-session tab switches.
- `UI.openModal()` / `closeModal()` preserve return focus; the global key handler traps focus in active Writer dialogs and scopes publishing shortcuts to an unobstructed Editor.
- `DB.loadWorkspace()` no longer loads chapter-linked notes a second time after `DB.loadChapters()` already did so.
- `ContextWorkspace.load(storyId)`, `AIChat.loadStory(storyId)` / `openThread(id)`, and `SummaryManager.loadStory(storyId)` bound their remote reads and discard stale responses after a newer story/thread load begins.
- `SummaryManager.generate()` bounds the Edge Function request and ignores canceled responses; `cancelGeneration()` aborts the request and clears the busy state, including when the Summary Manager is dismissed.

## 2026-08-20 12:57 Asia/Kolkata - Writer system-dialogue source editing and bulk formatting

- `Editor.refreshSystemMessageEditingState(range)` gives the system-message block containing the caret a temporary bracket-source appearance. Moving the caret away restores the rendered blue/red box; the temporary class is stripped during save serialization.
- `Editor.toggleSystemMessageRendering()` and `Editor.applySystemMessageRenderingPreference()` switch every system dialogue between rendered boxes and bracket-source text, persisted in `ea-writer-system-message-rendering`.
- `Editor.toggleSelectedSystemMessage()` adds or removes the toolbar format. `Editor.wrapSelectionAsSingleSystemMessage(range)` applies Quill's block format directly across the selected paragraphs without deleting or reinserting their authored contents.
- `mergeAdjacentSystemMessageBlocks(quill)` replaces only the structural Quill newline between adjacent system-formatted paragraphs with a `soft-break` embed. This automatically normalizes pasted, hydrated, or selection-formatted consecutive lines into one real live-editor `div.sys-msg-box`, rather than merely styling several framed blocks to look grouped.
- `Editor.unwrapSystemMessageLines(lines)` removes only the Quill system format and its transient visual classes. It never calls `deleteText()` or reconstructs dialogue contents. The toolbar supports bulk removal, and Backspace at the beginning of a system dialogue performs the same content-preserving format removal.

## 2026-07-07 00:00 Asia/Kolkata - Writer mock removal and Supabase binding

- `writer.html` now loads `js/subscription/site-config.js` plus Supabase JS, requires a signed-in admin profile, loads real `stories`, `chapters`, and `reader_access_tiers`, and writes chapter drafts/published updates to `public.chapters`.
- Demo `MockDB` seed content was removed; the in-page store is now only a runtime cache of Supabase rows.
- Quill system-message blocks continue to save as `div.sys-msg-box` in chapter HTML.

## 2026-07-08 01:08 Asia/Kolkata - Standalone Writer linked system captions

- `writer.html` adds `updateSystemMessageVariants()` to mark Quill system-message boxes containing links as `sys-msg-caption` during edits, hydration, cleanup, and save serialization.
- Linked system-message boxes render as red caption dialogs in the Writer editor; unlinked system-message boxes retain the existing blue system styling.

## 2026-07-08 14:01 Asia/Kolkata - Reader CRM sub-tabs

- `Views.readers(container)` now renders an internal CRM console with sub-tabs for Readers & Grants, Provider Links, Key Redemptions, and Audit Log instead of stacking all CRM tables in one long page.
- Reader CRM tables use scroll-safe wrappers and shared search filtering across reader IDs, profile names, provider fields, access key data, and audit details.

## 2026-07-16 05:52 Asia/Kolkata - Standalone Writer chapter navigation and management

- `DB.updateChapterFields(id, fields)` updates index-level chapter fields without rewriting manuscript content; `DB.deleteChapter(id)` permanently deletes an admin-selected chapter through Supabase/RLS.
- `Dashboard.renderSidebarChapters()` fills the persistent, scrollable left chapter rail and `Dashboard.renderEditorTabs()` renders the currently open chapter tabs.
- `Dashboard.render()` applies the persisted `State.dashboardSort` choice for chapter order, reversed chapter order, newest updated, or oldest updated.
- `App.openEditorForChapter(id)` now adds/switches tabs and saves dirty content before switching; `App.closeChapterTab(id)` closes a tab without deleting its chapter.
- `App.createNewChapter()` saves a dirty active tab first, creates the next `chapter_order` draft, and opens it from the editor tab-strip plus control.
- `App.quickSetChapterTier(id, tierId)` changes access directly from the chapter index; `tierRowVisual(tierId)` gives each tier a stable row tint/accent while Free Access stays green; `App.copyChapterLink(id)` copies the reader's direct `/read/<chapter-id>` URL from the chapter index; `App.deleteChapter(id)` confirms and deletes from either the index or editor settings.
- The standalone Writer's `Dashboard.toggleChapterSelection(id, selected)` and `App.copyAccessList()` support published-chapter checkboxes and a one-click rich-text access-list export; `chapterAccessListEntries()`, `chapterAccessListHtml()`, and `chapterAccessListText()` format current tier labels and direct reader links as HTML anchors plus plain Markdown fallback without any database write or Patreon integration.
- `Editor.deleteCurrentSystemMessage()` deletes the system-message block containing the current cursor.
- `App.copyAsMarkdown()` exports conventional LLM-friendly Markdown: `*` emphasis, `**` strong text, `-` bullets, fenced code, one bracket pair around each system box, and `---` scene dividers; internal system-box line breaks stay inside the same pair and empty boxes are omitted.

## 2026-07-20 17:00 Asia/Kolkata - Chapter Scratchpads & Export menu options

- `DB.loadScratchpads(storyId)`, `DB.saveScratchpad(id, record)`, and `DB.deleteScratchpad(id)` manage unlisted reference notes attached to chapters in `public.scratchpads`.
- `App.createScratchpadForChapter(chapterId)` attaches a new scratchpad note directly to a chapter, opening it as a dashed tab in the editor tab strip and rendering it under its parent chapter in the index table and left sidebar.
- `App.openEditorForScratchpad(id)` switches the editor view to a scratchpad note, adjusting header badge (`SP`), hiding publish/live controls, and displaying scratchpad settings. `App.closeScratchpadTab(id)` and `App.deleteScratchpad(id)` handle tab closure and permanent deletion.
- Export menu in `writer.html` provides Copy as Markdown, Copy as Plain Text (without system brackets), Copy as Rich Text, and preset-based text censorship filters. `App.formatSystemMessagesForRichExport()` adds square brackets around every individual system-dialogue line without mutating the editor/saved HTML, while `App.richExportPlainText()` produces the matching bracketed plain-text clipboard flavor.

## 2026-07-23 09:20 Asia/Kolkata - Writer responsive workspace controls

- `UI.syncPanelState()` applies the persisted left-navigation and right-settings rail states; `UI.togglePrimarySidebar()` and `UI.toggleEditorSettings(open)` change and persist each rail's visibility.
- The Writer keeps the manuscript usable on compact screens by overlaying the chapter-settings rail, compacting dashboard/editor controls, adding horizontal containment for wide tables/toolbars, and reflowing writer modals for narrow phones.
- The navigation and settings toggles now live beside the Writer Studio brand with supported FontAwesome controls; the manuscript header uses a spinner-free chapter-number capsule and a normalized Export/Save/Publish command group without destructive system-box actions.

## 2026-07-17 10:41 Asia/Kolkata - Structured system integration status

- `writer.html` does not currently load or expose the structured system builder. The initial frontend prototype was detached pending visual approval.
- `js/writer-system.js` remains an inactive implementation reference for version/checkpoint workflows; do not treat its functions as active Writer routes.
- The approved implementation must edit chapter values directly inside the system dialogue and provide a Reader Preview in chapter context.
- Standalone visual concepts live under `design/system-panels/` and deliberately have no Writer or reader dependencies.

## 2026-07-23 19:20 Asia/Kolkata - Writer Context Workspace phases 1-2

- `ContextWorkspace.load(storyId)` loads story context blocks and saved presets/items from Supabase while reusing the active story's chapter and scratchpad caches.
- `ContextWorkspace.render()`, `renderLibrary()`, `renderSectionTabs()`, `renderSectionOrder()`, `renderItemOrder()`, and `renderPreview()` build browser-style section tabs, whole-card selection states, ordering controls, prompt preview, and live word/token budget status; prompt Markdown conversion omits embedded images and their URLs.
- `ContextWorkspace.setActiveSection(section)` switches the persisted active library tab. `startLibraryDrag()` / `dropLibraryItem()` persist reusable-block sorting inside a tab; `startAdvancedDrag()` / `dropAdvancedItem()` provide drag sorting across the advanced selected-item order.
- `ContextWorkspace.stateKey(storyId)`, `restoreState(storyId)`, and `persistState()` maintain a per-story local session snapshot; `setSearch(value)` persists and reapplies the current filter. The snapshot covers transient selection/order, mode, active tab/preset, token budget, and library/preview scroll positions.
- `ContextWorkspace.setShowChapterNotes(show)` persists whether chapter-linked notes appear beside independent scratchpad blocks. `createChapterNoteFromContext()` opens a new note for the chapter selected inside the Scratchpads dock.
- `ContextWorkspace.editItem(key)`, `openItemPreview(key)`, `showCanvasTab(tab)`, and `renderCanvas()` show chapter/note content or the context-block editor in the central Context canvas; chapter editing remains an explicit Writer action. Chapter cards copy original rich content rather than duplicating chapters.
- `ContextWorkspace.cachedMarkdown(key, rawValue)` lazily converts and caches item content; `setSearch(value)` debounces library redraws and selected-item changes coalesce prompt-preview redraws.
- `ContextWorkspace.openBlockModal()`, `markBlockDirty()`, `formatBlock()`, `saveBlock(event)`, `duplicateOpenBlock()`, `deleteOpenBlock()`, and `closeBlockEditor()` provide integrated rich block editing, live counts, keyboard save, and unsaved-change protection.
- `ContextWorkspace.selectActiveSection()`, `clearActiveSection()`, and `clearSelection()` provide active-tab and global selection controls.
- `ContextWorkspace.savePreset(saveAs)`, `loadPreset(id)`, `renamePreset()`, `duplicatePreset()`, and `deletePreset()` manage named context/scene presets with section order, item order, mode, active tab, selection, and token budget. Save/Save As and Duplicate use one `save_writer_context_preset` RPC each for atomic item replacement/creation; failed display refreshes are reported separately from write failures.
- `ContextWorkspace.outputForFormat(format)`, `copy(format)`, and `download(format)` export selected context as Markdown, plain text, or ChatGPT-compatible system/user message JSON.
- `Router.navigate('context')` exposes the workspace as the third admin Writer surface and persists the current top-level Writer surface; changing the active story reloads its isolated database data and per-story local session.
- `ChapterNotes.create(chapterId)`, `open(id)`, `show(note)`, `save(event)`, `delete(id)`, `close(force)`, and `renderForChapter(chapterId)` manage chapter-linked private notes in an in-screen drawer. Dirty-state confirmation and the global reload guard protect unsaved note edits; deletion is blocked while a note save is in flight.
- `App.createScratchpadForChapter(id)`, `openEditorForScratchpad(id)`, and `deleteScratchpad(id)` remain compatibility entry points but now dispatch to `ChapterNotes`; chapter notes are no longer rendered in `Dashboard.renderEditorTabs()`.

## 2026-07-25 09:43 Asia/Kolkata - Standalone Writer AI chat drawer

- `AIChat.init()`, `loadStory(storyId)`, `open()`, `close()`, and `toggle()` initialize the persistent drawer, restore local UI state, and isolate chat data when the active story changes.
- `AIChat.createThread()`, `openThread(id)`, `renameThread(id)`, `deleteThread(id)`, `threadMenu(event, id)`, and `renderThreads()` provide story-scoped Supabase thread CRUD, search, selection, and reload continuity.
- `AIChat.loadModels()`, `renderHeader()`, `queueSettingsSave()`, and `saveThreadSettings()` load the public OpenRouter model catalog with a bounded local cache and persist model, temperature, and maximum-token settings per thread.
- `AIChat.mountChat(thread, messages)` recreates the pinned Deep Chat component for each selected thread, supplies Supabase history, configures Writer-compatible styles, and attaches the custom streaming handler without Deep Chat browser storage.
- `AIChat.handleRequest(threadId, body, signals)`, `providerMessages(body)`, `stopStream()`, `persistUserMessage()`, `persistMessage()`, and `autoTitleThread()` call the authenticated Edge Function, parse SSE deltas, support Stop, and persist sequence-ordered messages.
- `AIChat.copyLatest()`, `saveLatestToScratchpad(role)`, and `copyContextAndOpen()` provide explicit copy/save actions. AI saves create independent `writer_context_blocks` Scratchpads; the Context shortcut copies and opens only.

## 2026-07-25 10:15 Asia/Kolkata - Standalone Writer Summary Manager

- `SummaryManager.init()`, `loadStory(storyId)`, `open()`, `close()`, `newSummary(kind)`, `setKind(kind)`, and `selectRecord(id)` initialize the separate summary surface and isolate its library by active story.
- `SummaryManager.sourceItems()`, `toggleSource(id, selected)`, `selectRangeSources()`, `requestPayload()`, `requestSignature()`, and `renderWarnings()` maintain exact factual sources, structured coverage, stale-setting detection, and visible gap/overlap/unsaved-source warnings.
- `SummaryManager.generate()` calls the authenticated `writer-generate-summary` Edge Function with the selected Gemma model, exact source IDs, separate style reference, range, and instructions. It does not write a summary or chapter.
- `SummaryManager.saveDraft()`, `accept()`, `archive()`, and `setRecordStatus()` persist review lifecycle metadata. Only explicit acceptance exposes a summary to reusable Context; accepted edits create a new draft instead of silently overwriting the accepted row.
- `ContextWorkspace.load(storyId)` joins summary lifecycle state and includes legacy or accepted summaries while excluding managed drafts and archived summaries.

2026-11-09: Admin now runs shared site-bootstrap.js before its inline SUPABASE CLIENT section; invalid pairing clears connection config so existing setup-required handling prevents client creation. No CMS write behavior changed.

## 2026-11-09 — Repository identity authority

Forms.saveSiteIdentity(): retired write path, now explains repo ownership without database mutation. Views.settings identity card renders repository values read-only; existing generic settings table remains legacy/operational JSON management.

## 2026-11-09 — Repository appearance boundary

Repository profiles now own appearance.appBackgroundUrl (absolute HTTPS or empty), enableAppBackground, enableOrnateSystemDialog and ornateSystemDialogAfterChapter. Resolver validates and detaches these fields; missing profile appearance defaults to no ornate decoration. Existing source profile explicitly retains ornate cutoff 70. Bootstrap forwards appearance; config initializes from it and ignores DB appearance aliases. Story background/content upload workflows are unchanged. Admin disables appearance controls with repo-ownership labels; saveReaderBehavior updates only guides/external URL/provider note and preserves legacy/unknown stored values. Generic JSON editor explains ignored presentation values.

## 2026-11-09 — Neutral startup and destination reader links

Admin static login/sidebar/title are neutral Reader until repository identity loads; bootstrap assigns identity Admin title immediately. No CMS persistence changed.

## 2026-11-09 — Authoring site storage namespaces

Admin State selection persistence, chapter draft buffers and UI background use AppStorage (site/backend-scoped adapter). Admin draft access is not yet account-scoped. Old unscoped buffers remain untouched and need explicit recovery, not silent import.

## 2026-11-09 — Verified author account storage

Auth.loadProfile captures requested user, rejects stale user response, verifies role then binds SiteStorage.author and restores story/chapter selections. Existing onAuthStateChange reloads when a verified workspace changes session user. Other pre-auth UI preferences still require explicit post-auth hydration.

## 2026-11-09 — Author preference hydration and legacy recovery

Forms.exportLegacyDrafts(): downloads SiteStorage.legacyDrafts() as private JSON, catches setup errors, revokes object URL. Settings explains unowned draft preservation/manual review. Auth.loadProfile restores allowed saved view and account-local panel selections after storage binding.

## 2026-11-09 — Generic audiences and trusted entitlement summaries

Writer chapterAccessListEntries(): cumulative audience wording derives from real active tier ranks, not source slugs. Existing clipboard publication and selected-story bounds remain unchanged.

## 2026-11-09 — Source tool isolation and legacy access cleanup

Writer TestAccount controller: opt-in CONFIG.writerTestAccount; labels/account identity from normalized profile, safe DOM option creation, load/change refuse disabled/unlisted choices; server RPC remains authority. Menu hidden until configured verified startup.

## 2026-11-09 — Scoped story decoration and neutral author defaults

Forms.storyForm(): new/unspecified loader defaults to primary monogram. Legacy lightsaber/other saved choices remain available and unchanged.

## 2026-11-09 — Neutral setup recovery and provider-aware guidance

Admin/Writer CONFIGURED_SUPABASE requires successful shared validation. Dependency-free entrypoint fallback renders neutral setup when config/bootstrap/storage fails; no client is created from raw unvalidated config.

## 2026-11-09 — Author request lifetime boundaries

Admin/Writer createClient global.fetch is AuthorSession.fetch. Auth.loadProfile/Writer DB.requireAdmin bind verified account; auth-change callbacks invalidate guard before reload. Writer stops AI/summary controllers. runWriterMutation preserves uncertain-write code from guarded fetch.

## 2026-11-09 — Story appearance ownership completed

Forms.storyForm(): disabled repo-managed color/loader display from storyPresentation; content save omits legacy appearance columns. Covers/background uploads and content/publication remain unchanged.

## 2026-11-09 — Independent backup targets and Admin selection validation

resolveAdminStoryId(stories,savedId): retain only current catalog ID, else first real story/null. All State.stories assignment paths normalize selection, including empty catalogs; no stale truthy ID fallback.

## 2026-11-09 — Frontend key and Admin auth callback audit fixes

Auth.init onAuthStateChange callback is synchronous; SIGNED_IN schedules guarded loadProfile after auth lock. loadProfile ignores stale success/error for another State.user.

## 2026-11-09 — Two-identity integration and acceptance ledger

Later Views.chapters override now normalizes selected story even for empty catalogs and clears editingChapterId when not new/not in selected story chapters. Gallery already validates selected character against current options.

## 2026-12-19 — Phase 4 Patreon reconciler cutover readiness (staged locally, not yet live in prod)

- `admin.html` (`AdminCRM.recheckPatreon` / `Views.users`): retired legacy mutating `Recheck Patreon` button and handler (never invokes `admin_patreon_recheck`); retained read-only `Look up Patreon tier` (`admin_patreon_creator_lookup`).
- `admin.html` (`Forms.revokeEntitlement` / `Forms.manualGrantForm`): blocks direct admin revocation of `provider === 'patreon'` rows (`Managed by reconciler`) and constrains manual grants to allowlisted manual sources.

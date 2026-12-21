/* EvilArchives Author Studio — Manuscript Editor View (#/writer/editor/:id)
   Multi-chapter 36px tab bar, 68ch Lora Quill canvas, Focus Mode (Cmd+\ / Ctrl+\),
   Draft 1.5s debounced autosave vs. Published explicit Save live changes,
   editRevision stale-ack guard, per-chapter caret/scroll restore, Export split-button,
   and non-blocking docked Notes (scratchpads) & Settings inspectors. */
(function () {
  'use strict';

  var viewState = {
    root: null,
    chapterId: '',
    chapterSnapshot: null,
    inspectorTab: '', // '', 'notes', 'settings'
    activeNoteId: '',
    autosaveTimer: 0,
    hydrating: false,
    saveStatus: 'saved', // saved | dirty | saving | error | uncertain
    saveLabel: 'Saved',
    caretMemory: new Map(), // chapterId -> { range, scrollTop }
    detachFns: [],
    keyListener: null,
    toolbarRefs: {},
    quillEl: null,
    titleInput: null,
    orderInput: null,
    metaBar: null,
    savePill: null,
    primarySaveBtn: null,
    publishBtn: null
  };

  function svg(name, size) {
    return window.StudioIcons ? window.StudioIcons.svg(name, size || 14) : '';
  }

  function h() {
    return window.StudioUI.h.apply(null, arguments);
  }

  function clearDetachers() {
    viewState.detachFns.forEach(function (fn) { try { fn(); } catch (_) {} });
    viewState.detachFns = [];
  }

  function persistSession() {
    var st = window.StudioState;
    if (!st.activeStoryId) return;
    st.storageSetJson(st.KEYS.editorSession(st.activeStoryId), {
      activeChapterId: st.activeChapterId,
      openTabIds: st.openTabIds.slice(0, 16)
    });
  }

  function restoreSession() {
    var st = window.StudioState;
    if (!st.activeStoryId) return;
    var saved = st.storageGetJson(st.KEYS.editorSession(st.activeStoryId), null);
    if (!saved || typeof saved !== 'object') return;
    if (Array.isArray(saved.openTabIds)) {
      st.openTabIds = saved.openTabIds.filter(function (id) { return Boolean(st.getChapter(id)); });
    }
    if (!viewState.chapterId && saved.activeChapterId && st.getChapter(saved.activeChapterId)) {
      viewState.chapterId = saved.activeChapterId;
    }
  }

  function saveCaretSnapshot() {
    var q = window.StudioWriterEditor && window.StudioWriterEditor.getQuill();
    if (!q || !viewState.chapterId) return;
    viewState.caretMemory.set(viewState.chapterId, {
      range: q.getSelection(),
      scrollTop: window.scrollY || 0
    });
  }

  function restoreCaretSnapshot(chapterId) {
    var q = window.StudioWriterEditor && window.StudioWriterEditor.getQuill();
    var mem = viewState.caretMemory.get(chapterId);
    if (!q || !mem) return;
    setTimeout(function () {
      try {
        if (mem.range) q.setSelection(Math.min(mem.range.index, Math.max(0, q.getLength() - 1)), mem.range.length || 0, 'silent');
        window.scrollTo({ top: mem.scrollTop || 0, behavior: 'auto' });
      } catch (_) {}
    }, 30);
  }

  function setSavePill(stateName, label) {
    viewState.saveStatus = stateName;
    viewState.saveLabel = label;
    if (viewState.savePill) {
      viewState.savePill.dataset.state = stateName;
      viewState.savePill.textContent = label;
    }
  }

  function updateFooterMeta() {
    if (!viewState.metaBar) return;
    var q = window.StudioWriterEditor && window.StudioWriterEditor.getQuill();
    var cleanHtml = window.StudioWriterEditor ? window.StudioWriterEditor.getCleanHtml() : '';
    var words = window.StudioDB.countWords(cleanHtml);
    var chars = q ? q.getText().replace(/\n$/, '').length : 0;
    var tokens = window.StudioWriterWorkbench.estimateTokens(window.StudioWriterWorkbench.plainFromHtml(cleanHtml));
    var ch = window.StudioState.getChapter(viewState.chapterId);
    viewState.metaBar.textContent =
      words.toLocaleString() + ' words · ' +
      chars.toLocaleString() + ' chars · ~' +
      tokens.toLocaleString() + ' tok' +
      (ch && ch.updated_at ? ' · Updated ' + window.StudioUI.formatRelativeTime(ch.updated_at) : '');
  }

  function currentEditorPayload() {
    var ch = window.StudioState.getChapter(viewState.chapterId);
    if (!ch) return null;
    var dispRaw = viewState.orderInput ? String(viewState.orderInput.value || '').trim() : (ch.display_number != null ? String(ch.display_number) : '');
    var dispFallback = dispRaw || (ch.chapter_order != null ? String(ch.chapter_order) : String(ch.reading_position || 1));
    // Prose/metadata payload ONLY — never includes guarded fields (is_published, required_tier_id, release_behavior, reading_position).
    return {
      story_id: ch.story_id,
      display_number: dispRaw || null,
      title: (viewState.titleInput ? viewState.titleInput.value : ch.title || '').trim() || ('Chapter ' + dispFallback),
      content: window.StudioWriterEditor ? window.StudioWriterEditor.getCleanHtml() : (ch.content || ''),
      cover_image_url: ch.cover_image_url || '',
      external_url: ch.external_url || '',
      preview_text: ch.preview_text || ''
    };
  }

  function markDirty() {
    if (viewState.hydrating) return;
    var st = window.StudioState;
    st.editRevision += 1;
    st.unsavedChapterChanges = true;
    updateFooterMeta();

    var ch = st.getChapter(viewState.chapterId);
    if (st.saveOutcomeUncertain) {
      setSavePill('uncertain', 'Save unconfirmed — writes locked');
      return;
    }
    if (ch && ch.is_published) {
      // Published chapters NEVER autosave!
      setSavePill('dirty', 'Live changes unsaved');
      return;
    }
    setSavePill('dirty', 'Unsaved draft');
    scheduleAutosave();
  }

  function scheduleAutosave() {
    clearTimeout(viewState.autosaveTimer);
    var st = window.StudioState;
    var ch = st.getChapter(viewState.chapterId);
    if (!ch || ch.is_published || st.saveOutcomeUncertain) return;
    viewState.autosaveTimer = setTimeout(function () {
      saveCurrentChapter({ silent: true });
    }, 1500);
  }

  async function saveCurrentChapter(opts) {
    var options = opts || {};
    var st = window.StudioState;
    var ch = st.getChapter(viewState.chapterId);
    if (!ch) return false;
    if (st.saveOutcomeUncertain) {
      setSavePill('uncertain', 'Save unconfirmed — writes locked');
      if (!options.silent) window.StudioUI.toast('Save unconfirmed — copy your work and reload Studio.', 'error');
      return false;
    }
    // Safety invariant: Published chapters MUST NEVER autosave!
    if (options.silent && ch.is_published) {
      window.StudioUI.toast('Published chapters never autosave — use Save live changes.', 'warn');
      return false;
    }

    if (st.saveInFlight) {
      try { await st.saveInFlight; } catch (_) {}
    }

    clearTimeout(viewState.autosaveTimer);
    var targetId = ch.id;
    var revision = st.editRevision;
    var payload = currentEditorPayload();
    if (!payload) return false;

    setSavePill('saving', ch.is_published ? 'Saving live…' : 'Saving…');
    var promise = window.StudioDB.saveChapter(targetId, payload);
    st.saveInFlight = promise;
    try {
      var saved = await promise;
      var idx = st.chapters.findIndex(function (c) { return c.id === targetId; });
      if (idx >= 0) st.chapters[idx] = saved;
      if (viewState.chapterId === targetId) {
        if (st.editRevision === revision) {
          st.unsavedChapterChanges = false;
          setSavePill('saved', saved.is_published ? 'Live · Saved' : 'Draft · Saved');
        } else {
          // User typed while save was in flight: keep dirty and reschedule only if draft
          st.unsavedChapterChanges = true;
          if (!saved.is_published) {
            setSavePill('dirty', 'Unsaved newer edits');
            scheduleAutosave();
          } else {
            setSavePill('dirty', 'Live changes unsaved');
          }
        }
        updateFooterMeta();
      }
      if (!options.silent) {
        window.StudioUI.toast(options.toast || (saved.is_published ? 'Live chapter saved.' : 'Draft saved.'), 'success');
      }
      return true;
    } catch (err) {
      if (err && err.code === 'writer_save_uncertain') {
        setSavePill('uncertain', 'Save unconfirmed — writes locked');
      } else {
        setSavePill('error', 'Save failed');
      }
      if (!options.silent) window.StudioUI.toast((err && err.message) || 'Could not save chapter.', 'error', 4800);
      return false;
    } finally {
      st.saveInFlight = null;
    }
  }

  // Prose-independent Unpublish: calls unpublish_chapters() directly — NEVER saves dirty editor prose!
  async function unpublishCurrentChapter() {
    var st = window.StudioState;
    var ch = st.getChapter(viewState.chapterId);
    if (!ch || !ch.is_published) return;
    if (st.saveOutcomeUncertain) {
      return window.StudioUI.toast('Save unconfirmed — reload Studio before unpublishing.', 'error');
    }
    var dirtyNote = st.unsavedChapterChanges
      ? ' Your unsaved editor edits will NOT be saved to the database.'
      : '';
    var ok = await window.StudioUI.confirm({
      title: 'Revert chapter to draft (Unpublish)?',
      message: 'Unpublish "' + window.StudioWriterWorkbench.formatChapterDisplayTitle(ch) + '"? Readers will see "temporarily unavailable", pending schedules will cancel, unread alerts & queued emails will withdraw, and any Discord announcement will cancel or retract.' + dirtyNote,
      confirmLabel: 'Unpublish (Draft)',
      danger: true
    });
    if (!ok) return;
    try {
      var res = await window.StudioDB.unpublishChapters(ch.story_id, [ch.id]);
      if (!res || res.ok === false) {
        throw new Error((res && res.message) || 'Could not unpublish chapter.');
      }
      var idx = st.chapters.findIndex(function (c) { return c.id === ch.id; });
      if (idx >= 0) st.chapters[idx] = Object.assign({}, st.chapters[idx], { is_published: false });
      renderChromeOnly();
      if (st.unsavedChapterChanges) {
        setSavePill('dirty', 'Draft · Unsaved prose (not saved)');
      } else {
        setSavePill('saved', 'Draft · Saved');
      }
      if (viewState.inspectorTab === 'settings') render();
      window.StudioUI.toast('Chapter reverted to Draft (prose untouched).', 'info', 4200);
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not unpublish chapter.', 'error', 4800);
    }
  }

  async function openPublishCascadeModal(chapter) {
    var st = window.StudioState;
    var WB = window.StudioWriterWorkbench;
    var DB = window.StudioDB;
    var UI = window.StudioUI;
    var story = st.getActiveStory();
    if (!story || !chapter) return;

    var paidTiers = st.getPaidTiers();
    var topPaid = paidTiers.length ? paidTiers[paidTiers.length - 1] : null;
    var nextBelowTop = paidTiers.length >= 2 ? paidTiers[paidTiers.length - 2] : null;

    var formState = {
      target_tier_id: chapter.required_tier_id || (topPaid ? topPaid.id : null),
      is_nsfw: Boolean(chapter.is_nsfw),
      release_behavior: chapter.release_behavior || 'standard',
      cascade_mode: 'publish_only',
      shortfall_policy: 'preserve_gaps',
      allow_reading_gap: false,
      allow_hierarchy_expansion: false,
      announce_discord: true,
      save_prose_first: Boolean(st.unsavedChapterChanges),
      inline_schedule_drop: false,
      inline_drop_tier_id: nextBelowTop ? nextBelowTop.id : '',
      inline_drop_at: WB.toDatetimeLocal(new Date(Date.now() + 24 * 3600 * 1000).toISOString())
    };
    if (formState.is_nsfw && !formState.target_tier_id) {
      var pass = WB.getWebnovelPassTier(st.tiers);
      formState.target_tier_id = pass ? pass.id : (paidTiers[0] ? paidTiers[0].id : null);
    }

    var previewTab = 'gains';
    var previewData = null;
    var previewLoading = false;
    var previewError = '';
    var readinessData = null;
    var mediaPosts = [];
    var galleryImages = [];
    var commitIdemKey = DB.makeUniqueId();
    var seq = 0;

    // Load media & gallery lookups in parallel for embedded media tier mismatch checks
    Promise.all([
      DB.getMediaPostsLookup(story.id).catch(function () { return []; }),
      DB.getGalleryImagesLookup(story.id).catch(function () { return []; })
    ]).then(function (lookups) {
      mediaPosts = lookups[0] || [];
      galleryImages = lookups[1] || [];
      recomputeReadiness();
      renderPreviewSlot();
    });

    function selectedTargetRank() {
      if (!formState.target_tier_id) return 0;
      var t = st.getTier(formState.target_tier_id);
      return t ? WB.rankOf(t) : 0;
    }

    function recomputeReadiness() {
      var liveDraftView = Object.assign({}, chapter, {
        title: (viewState.titleInput ? viewState.titleInput.value : chapter.title || '').trim(),
        content: window.StudioWriterEditor ? window.StudioWriterEditor.getCleanHtml() : (chapter.content || '')
      });
      readinessData = WB.checkChapterReadiness(
        liveDraftView,
        selectedTargetRank(),
        mediaPosts,
        galleryImages,
        st.tiers || [],
        { unsavedChanges: Boolean(st.unsavedChapterChanges) && !formState.save_prose_first }
      );
    }

    function buildPublishRequest() {
      return {
        mode: 'publish',
        chapter_id: chapter.id,
        target_tier_id: formState.target_tier_id || null,
        is_nsfw: formState.is_nsfw,
        release_behavior: formState.release_behavior,
        cascade_mode: formState.release_behavior === 'fixed_audience' ? 'publish_only' : formState.cascade_mode,
        shortfall_policy: formState.shortfall_policy,
        allow_reading_gap: formState.allow_reading_gap,
        allow_hierarchy_expansion: formState.allow_hierarchy_expansion,
        announce_discord: formState.announce_discord
      };
    }

    var controlsSlot = h('div', { className: 'release-controls-grid' });
    var previewSlot = h('div', { className: 'release-preview-slot' });
    var publishCommitBtn = h('button', { type: 'button', className: 'btn story sm', disabled: true }, 'Publish chapter');

    async function runPreview() {
      var mySeq = ++seq;
      commitIdemKey = DB.makeUniqueId();
      recomputeReadiness();
      previewLoading = true;
      previewError = '';
      renderPreviewSlot();
      try {
        var res = await DB.previewChapterRelease(story.id, buildPublishRequest());
        if (mySeq !== seq) return;
        previewData = res;
      } catch (err) {
        if (mySeq !== seq) return;
        previewData = null;
        previewError = (err && err.message) || 'Could not simulate publish preview.';
      } finally {
        if (mySeq === seq) {
          previewLoading = false;
          renderPreviewSlot();
        }
      }
    }

    function renderControls() {
      controlsSlot.innerHTML = '';
      var allowedTiers = st.getChapterSelectableTiers(formState.is_nsfw);
      // Ensure selected tier is valid under NSFW floor
      if (!allowedTiers.some(function (t) { return (t.id || null) === (formState.target_tier_id || null); })) {
        formState.target_tier_id = allowedTiers[0] ? (allowedTiers[0].id || null) : null;
      }

      var tierSelect = h('select', {
        className: 'studio-select',
        onChange: function (ev) {
          formState.target_tier_id = ev.target.value || null;
          formState.allow_reading_gap = false;
          // Smart default: top paid tier (surplus) defaults to publish_only; lower paid defaults to publish_and_advance_all
          if (topPaid && formState.target_tier_id === topPaid.id) {
            formState.cascade_mode = 'publish_only';
          } else if (formState.target_tier_id && formState.release_behavior === 'standard') {
            formState.cascade_mode = 'publish_and_advance_all';
          } else {
            formState.cascade_mode = 'publish_only';
          }
          renderControls();
          runPreview();
        }
      }, allowedTiers.slice().reverse().map(function (t) {
        var v = t.id || '';
        return h('option', { value: v, selected: (t.id || null) === (formState.target_tier_id || null) }, t.displayLabel || t.name);
      }));

      var cascadeSelect = h('select', {
        className: 'studio-select',
        disabled: formState.release_behavior === 'fixed_audience',
        onChange: function (ev) {
          formState.cascade_mode = ev.target.value;
          runPreview();
        }
      },
        h('option', { value: 'publish_only', selected: formState.cascade_mode === 'publish_only' }, 'Publish only (no ladder shift)'),
        h('option', { value: 'publish_and_advance_all', selected: formState.cascade_mode === 'publish_and_advance_all' }, 'Publish + advance all audiences (+1)'),
        h('option', { value: 'publish_and_advance_paid', selected: formState.cascade_mode === 'publish_and_advance_paid' }, 'Publish + advance paid subscribers (+1)')
      );

      var nsfwCheck = h('input', {
        type: 'checkbox', checked: formState.is_nsfw,
        onChange: function (ev) {
          formState.is_nsfw = ev.target.checked;
          if (formState.is_nsfw && !formState.target_tier_id) {
            var pass = WB.getWebnovelPassTier(st.tiers);
            formState.target_tier_id = pass ? pass.id : (paidTiers[0] ? paidTiers[0].id : null);
          }
          renderControls();
          runPreview();
        }
      });

      var fixedCheck = h('input', {
        type: 'checkbox', checked: formState.release_behavior === 'fixed_audience',
        onChange: function (ev) {
          formState.release_behavior = ev.target.checked ? 'fixed_audience' : 'standard';
          if (ev.target.checked) formState.cascade_mode = 'publish_only';
          renderControls();
          runPreview();
        }
      });

      var discordCheck = h('input', {
        type: 'checkbox', checked: formState.announce_discord,
        onChange: function (ev) { formState.announce_discord = ev.target.checked; }
      });

      controlsSlot.appendChild(h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Initial audience', tierSelect),
        h('label', { className: 'field-label' }, 'Cascade behavior', cascadeSelect)
      ));

      controlsSlot.appendChild(h('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap' } },
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12px', cursor: 'pointer' } }, nsfwCheck, 'Mature (18+)'),
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12px', cursor: 'pointer' } }, fixedCheck, 'Fixed audience (bonus)'),
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12px', cursor: 'pointer' } }, discordCheck, 'Queue Discord (grace window)')
      ));

      if (st.unsavedChapterChanges) {
        controlsSlot.appendChild(h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12px', cursor: 'pointer', color: 'var(--brand)' } },
          h('input', {
            type: 'checkbox', checked: formState.save_prose_first,
            onChange: function (ev) { formState.save_prose_first = ev.target.checked; recomputeReadiness(); renderPreviewSlot(); }
          }),
          'Save current draft prose before publishing'
        ));
      }

      // Optional inline schedule drop when publishing to top surplus tier
      if (topPaid && formState.target_tier_id === topPaid.id && nextBelowTop && formState.release_behavior === 'standard') {
        var inlineCheck = h('input', {
          type: 'checkbox', checked: formState.inline_schedule_drop,
          onChange: function (ev) { formState.inline_schedule_drop = ev.target.checked; renderControls(); }
        });
        var dropRow = h('div', { className: 'inline-schedule-box' },
          h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12px', cursor: 'pointer' } },
            inlineCheck,
            'Also schedule drop to ' + nextBelowTop.name
          ),
          formState.inline_schedule_drop
            ? h('input', {
                type: 'datetime-local', className: 'studio-input', value: formState.inline_drop_at,
                style: { maxWidth: '220px', minHeight: '30px', fontSize: '12px' },
                onChange: function (ev) { formState.inline_drop_at = ev.target.value; }
              })
            : null
        );
        controlsSlot.appendChild(dropRow);
      }
    }

    function renderPreviewSlot() {
      previewSlot.innerHTML = '';

      if (readinessData && readinessData.warnings && readinessData.warnings.length) {
        previewSlot.appendChild(h('div', { className: 'readiness-box' },
          h('strong', { style: { fontSize: '12px' } }, 'Readiness checks (' + readinessData.warnings.length + ')'),
          h('ul', { className: 'readiness-list' }, readinessData.warnings.map(function (w) {
            return h('li', null, w.message);
          }))
        ));
      }

      if (previewLoading) {
        publishCommitBtn.disabled = true;
        previewSlot.appendChild(h('div', { className: 'studio-empty', style: { padding: '20px' } }, 'Simulating release preview…'));
        return;
      }
      if (previewError) {
        publishCommitBtn.disabled = true;
        previewSlot.appendChild(h('div', { className: 'warn-banner' }, previewError));
        return;
      }
      if (!previewData) {
        publishCommitBtn.disabled = true;
        return;
      }

      var blocking = Array.isArray(previewData.blocking_conflicts) ? previewData.blocking_conflicts : [];
      var warnings = Array.isArray(previewData.warnings) ? previewData.warnings : [];
      var gains = Array.isArray(previewData.reader_gains) ? previewData.reader_gains : [];
      var movements = Array.isArray(previewData.chapter_movements) ? previewData.chapter_movements : [];

      publishCommitBtn.disabled = !previewData.can_apply;
      publishCommitBtn.textContent = movements.length > 1
        ? ('Publish & move ' + movements.length + ' chapters')
        : 'Publish chapter';

      blocking.forEach(function (blk) {
        var actions = [];
        if (blk.code === 'reading_order_inversion') {
          if (topPaid && formState.target_tier_id !== topPaid.id) {
            actions.push(h('button', {
              type: 'button', className: 'btn gold sm',
              onClick: function () {
                formState.target_tier_id = topPaid.id;
                formState.cascade_mode = 'publish_and_advance_all';
                formState.allow_reading_gap = false;
                renderControls();
                runPreview();
              }
            }, 'Recommended: Publish to ' + topPaid.name + ' & advance earlier'));
          }
          actions.push(h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () { formState.allow_reading_gap = true; runPreview(); }
          }, 'Publish anyway (allow reading gap)'));
        } else if (blk.code === 'hierarchy_inversion') {
          actions.push(h('button', {
            type: 'button', className: 'btn gold sm',
            onClick: function () { formState.allow_hierarchy_expansion = true; runPreview(); }
          }, 'Accept expanded higher-tier access'));
        }
        previewSlot.appendChild(h('div', { className: 'release-alert is-blocking' },
          h('div', null, h('strong', null, 'Blocked: '), blk.message || blk.code),
          actions.length ? h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' } }, actions) : null
        ));
      });

      warnings.forEach(function (w) {
        previewSlot.appendChild(h('div', { className: 'release-alert is-warn' }, w.message || w.code));
      });

      var tabs = h('div', { className: 'studio-seg compact', role: 'tablist' },
        h('button', {
          type: 'button', role: 'tab', className: previewTab === 'gains' ? 'is-active' : '',
          onClick: function () { previewTab = 'gains'; renderPreviewSlot(); }
        }, 'Reader gains (' + gains.reduce(function (s, g) { return s + (g.chapter_count || 0); }, 0) + ')'),
        h('button', {
          type: 'button', role: 'tab', className: previewTab === 'movements' ? 'is-active' : '',
          onClick: function () { previewTab = 'movements'; renderPreviewSlot(); }
        }, 'Chapter movements (' + movements.length + ')')
      );
      previewSlot.appendChild(tabs);

      if (previewTab === 'gains') {
        previewSlot.appendChild(h('div', { className: 'preview-list' }, gains.map(function (g) {
          return h('div', { className: 'preview-group-card' },
            h('div', { className: 'preview-group-head' },
              h('strong', null, g.audience_name),
              h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11.5px' } }, '+' + g.chapter_count)
            ),
            h('ul', { className: 'preview-group-items' }, (g.chapters || []).map(function (c) {
              return h('li', null, (c.display_number ? ('Ch. ' + c.display_number + ' · ') : '') + (c.title || ''));
            }))
          );
        })));
      } else {
        previewSlot.appendChild(h('div', { className: 'preview-list' }, movements.map(function (m) {
          return h('div', { className: 'preview-move-row' },
            h('div', null,
              h('div', { style: { fontWeight: '600', color: 'var(--text)' } }, (m.display_number ? ('Ch. ' + m.display_number + ' · ') : '') + (m.title || '')),
              h('div', { className: 'studio-muted', style: { fontSize: '11.5px' } }, m.from_tier_name + ' → ' + m.to_tier_name)
            ),
            (Number(m.boundaries_crossed) || 0) >= 2 ? h('span', { className: 'boundary-pill' }, m.boundaries_crossed + '×') : null
          );
        })));
      }
    }

    var body = h('div', { style: { display: 'grid', gap: '14px' } }, controlsSlot, previewSlot);
    renderControls();
    runPreview();

    UI.openModal({
      title: 'Publish & cascade · ' + WB.formatChapterDisplayTitle(chapter),
      wide: true,
      bodyNode: body,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          publishCommitBtn.addEventListener('click', async function () {
            if (!previewData || !previewData.can_apply) return;
            publishCommitBtn.disabled = true;
            publishCommitBtn.textContent = 'Publishing…';
            try {
              if (formState.save_prose_first && st.unsavedChapterChanges) {
                var proseOk = await saveCurrentChapter({ silent: true });
                if (!proseOk) {
                  renderPreviewSlot();
                  return;
                }
              }
              var res = await DB.applyChapterReleaseBatch(
                story.id,
                buildPublishRequest(),
                previewData.state_fingerprint,
                commitIdemKey
              );
              if (res && res.error === 'stale_preview') {
                UI.toast('Chapter state changed in another tab — preview refreshed. Review and click Publish again.', 'warn', 5200);
                previewData = res.fresh_preview || null;
                commitIdemKey = DB.makeUniqueId();
                renderPreviewSlot();
                return;
              }
              if (!res || res.ok === false) {
                throw new Error((res && res.message) || 'Publish failed.');
              }
              // Optional inline schedule drop for surplus chapters
              if (formState.inline_schedule_drop && formState.inline_drop_tier_id && formState.inline_drop_at) {
                await DB.upsertChapterReleaseSchedule({
                  story_id: story.id,
                  chapter_id: chapter.id,
                  schedule_kind: 'tier_drop',
                  target_tier_id: formState.inline_drop_tier_id,
                  release_at: new Date(formState.inline_drop_at).toISOString(),
                  advance_mode: 'none',
                  show_reader_timer: true,
                  announce_discord: formState.announce_discord
                }).catch(function (sErr) {
                  UI.toast('Chapter published, but inline drop schedule failed: ' + ((sErr && sErr.message) || ''), 'warn', 5200);
                });
              }
              await WB.loadStoryChaptersAndNotes(story.id);
              finish(true);
              render();
              WB.showReleaseReceiptModal(res, story, {
                onRefresh: async function () {
                  await WB.loadStoryChaptersAndNotes(story.id);
                  if (viewState.root) render();
                }
              });
            } catch (err) {
              UI.toast((err && err.message) || 'Could not publish chapter.', 'error', 5200);
              renderPreviewSlot();
            }
          });
          return publishCommitBtn;
        }
      ]
    });
  }

  async function publishOrUnpublish() {
    var ch = window.StudioState.getChapter(viewState.chapterId);
    if (!ch) return;
    if (window.StudioState.saveOutcomeUncertain) {
      return window.StudioUI.toast('Save unconfirmed — reload Studio before changing publish status.', 'error');
    }
    if (ch.is_published) {
      await unpublishCurrentChapter();
    } else {
      await openPublishCascadeModal(ch);
    }
  }

  async function flush() {
    var st = window.StudioState;
    if (!st.unsavedChapterChanges) return true;
    var ch = st.getChapter(viewState.chapterId);
    if (!ch) return true;
    if (st.saveOutcomeUncertain) return false;
    if (ch.is_published) {
      var discard = await window.StudioUI.confirm({
        title: 'Unsaved live changes',
        message: 'This published chapter has unsaved edits (live chapters never autosave). Discard them and leave?',
        confirmLabel: 'Discard & leave',
        cancelLabel: 'Stay here',
        danger: true
      });
      if (discard) {
        st.unsavedChapterChanges = false;
        return true;
      }
      return false;
    }
    for (var attempt = 0; attempt < 4; attempt++) {
      var ok = await saveCurrentChapter({ silent: true });
      if (!ok) return false;
      if (!st.unsavedChapterChanges) return true;
    }
    return !st.unsavedChapterChanges;
  }

  async function switchChapter(targetId) {
    if (!targetId || targetId === viewState.chapterId) return;
    var st = window.StudioState;
    if (st.editorTransitionInFlight) return;
    st.editorTransitionInFlight = true;
    try {
      saveCaretSnapshot();
      var ok = await flush();
      if (!ok) return;
      viewState.chapterId = targetId;
      st.activeChapterId = targetId;
      if (!st.openTabIds.includes(targetId)) st.openTabIds.push(targetId);
      persistSession();
      render();
      restoreCaretSnapshot(targetId);
    } finally {
      st.editorTransitionInFlight = false;
    }
  }

  function closeTab(tabId, ev) {
    if (ev) ev.stopPropagation();
    var st = window.StudioState;
    st.openTabIds = st.openTabIds.filter(function (id) { return id !== tabId; });
    if (tabId === viewState.chapterId) {
      var next = st.openTabIds[st.openTabIds.length - 1] || '';
      if (next) {
        switchChapter(next);
        return;
      }
      viewState.chapterId = '';
      st.activeChapterId = '';
      persistSession();
      window.StudioRouter.navigate('#/writer/chapters');
      return;
    }
    persistSession();
    render();
  }

  function toggleFocusMode() {
    var st = window.StudioState;
    st.focusMode = !st.focusMode;
    var host = document.querySelector('.studio-host');
    if (host) host.classList.toggle('is-focus-mode', st.focusMode);
    var btn = document.querySelector('[data-editor-action="focus"]');
    if (btn) btn.setAttribute('aria-pressed', String(st.focusMode));
    if (st.focusMode) window.StudioUI.toast('Focus mode on (⌘\\ / Ctrl+\\ to exit).', 'info', 2000);
  }

  function renderChromeOnly() {
    var ch = window.StudioState.getChapter(viewState.chapterId);
    if (!ch) return;
    if (viewState.primarySaveBtn) {
      viewState.primarySaveBtn.textContent = ch.is_published ? 'Save live changes' : 'Save draft';
    }
    if (viewState.publishBtn) {
      viewState.publishBtn.textContent = ch.is_published ? 'Unpublish (Draft)' : 'Publish…';
      viewState.publishBtn.className = 'btn sm ' + (ch.is_published ? 'ghost' : 'gold');
    }
  }

  function buildNotesInspector(chapter) {
    var st = window.StudioState;
    var notes = (st.scratchpads || []).filter(function (n) { return n.chapter_id === chapter.id; });
    var activeNote = notes.find(function (n) { return n.id === viewState.activeNoteId; }) || notes[0] || null;
    if (activeNote) viewState.activeNoteId = activeNote.id;

    var titleInput = h('input', { type: 'text', className: 'studio-input', placeholder: 'Note title…', value: activeNote ? (activeNote.title || '') : '' });
    var contentArea = h('textarea', {
      className: 'studio-textarea',
      rows: 11,
      placeholder: 'Private notes, continuity reminders, scene beats…',
      style: { minHeight: '220px' }
    });
    contentArea.value = activeNote ? window.StudioWriterWorkbench.plainFromHtml(activeNote.content || '') : '';
    var countsEl = h('span', { className: 'studio-muted', style: { fontSize: '11.5px', fontFamily: 'var(--mono)' } });
    var noteStateEl = h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, st.notesDirty ? 'Unsaved changes' : (activeNote ? 'Saved' : 'New note'));

    function refreshCounts() {
      var words = window.StudioWriterWorkbench.countWords(contentArea.value);
      var tok = window.StudioWriterWorkbench.estimateTokens(contentArea.value);
      countsEl.textContent = words.toLocaleString() + ' words · ~' + tok.toLocaleString() + ' tok';
    }
    refreshCounts();

    function onNoteEdit() {
      st.notesRevision += 1;
      st.notesDirty = true;
      noteStateEl.textContent = 'Unsaved changes';
      refreshCounts();
    }
    titleInput.addEventListener('input', onNoteEdit);
    contentArea.addEventListener('input', onNoteEdit);

    var noteList = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } });
    notes.forEach(function (n) {
      noteList.appendChild(h('button', {
        type: 'button',
        className: 'btn sm ' + (activeNote && activeNote.id === n.id ? 'gold' : 'ghost'),
        style: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' },
        onClick: async function () {
          if (st.notesDirty) {
            var ok = await window.StudioUI.confirm({ title: 'Discard note edits?', message: 'Switch notes and discard unsaved note changes?', confirmLabel: 'Discard', danger: true });
            if (!ok) return;
            st.notesDirty = false;
          }
          viewState.activeNoteId = n.id;
          render();
        }
      }, n.title || 'Untitled note'));
    });

    var saveNoteBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      onClick: async function () {
        var startRev = st.notesRevision;
        var title = titleInput.value.trim() || 'Chapter note';
        var html = window.StudioWriterWorkbench.plainToHtml(contentArea.value);
        try {
          var res = await window.StudioWriterWorkbench.saveScratchpadNote(activeNote ? activeNote.id : null, {
            chapter_id: chapter.id,
            title: title,
            content: html
          }, startRev);
          viewState.activeNoteId = res.saved.id;
          noteStateEl.textContent = res.stale ? 'Unsaved newer edits — save again' : 'Saved';
          window.StudioUI.toast(res.stale ? 'Note saved, but newer edits remain unsaved.' : 'Chapter note saved.', res.stale ? 'warn' : 'success');
          if (!res.stale) render();
        } catch (err) {
          window.StudioUI.toast((err && err.message) || 'Could not save note.', 'error');
        }
      }
    }, 'Save note');

    return h('aside', { className: 'docked-inspector', 'aria-label': 'Chapter notes' },
      h('div', { className: 'inspector-head' },
        h('h2', null, 'Chapter notes'),
        h('div', { style: { display: 'flex', gap: '4px' } },
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            onClick: function () {
              viewState.activeNoteId = '__new__';
              st.notesDirty = false;
              render();
            }
          }, '+ New'),
          h('button', {
            type: 'button',
            className: 'icon-btn',
            html: svg('close', 14),
            'aria-label': 'Close notes',
            onClick: function () { viewState.inspectorTab = ''; render(); }
          })
        )
      ),
      notes.length ? noteList : h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, 'No notes for this chapter yet.'),
      h('div', { className: 'inspector-section' },
        h('label', { className: 'field-label' }, 'Title', titleInput),
        h('label', { className: 'field-label' }, 'Note', contentArea),
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
          countsEl,
          noteStateEl
        ),
        h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } },
          activeNote ? h('button', {
            type: 'button',
            className: 'btn danger-ghost sm',
            disabled: st.notesSaveInFlight,
            onClick: async function () {
              var ok = await window.StudioUI.confirm({ title: 'Delete note', message: 'Delete "' + (activeNote.title || 'this note') + '"?', confirmLabel: 'Delete', danger: true });
              if (!ok) return;
              try {
                await window.StudioWriterWorkbench.deleteScratchpadNote(activeNote.id);
                viewState.activeNoteId = '';
                window.StudioUI.toast('Note deleted.', 'info');
                render();
              } catch (err) {
                window.StudioUI.toast((err && err.message) || 'Could not delete note.', 'error');
              }
            }
          }, 'Delete') : h('span'),
          saveNoteBtn
        )
      )
    );
  }

  function buildSettingsInspector(chapter) {
    var st = window.StudioState;
    var WB = window.StudioWriterWorkbench;
    var DB = window.StudioDB;
    var UI = window.StudioUI;
    var story = st.getActiveStory();

    var orderedChapters = (st.chapters || []).slice().sort(function (a, b) {
      return WB.positionOf(a) - WB.positionOf(b);
    });
    var posIdx = orderedChapters.findIndex(function (c) { return c.id === chapter.id; });
    var prevCh = posIdx > 0 ? orderedChapters[posIdx - 1] : null;
    var nextCh = posIdx >= 0 && posIdx < orderedChapters.length - 1 ? orderedChapters[posIdx + 1] : null;
    var activeSched = (st.chapterSchedules || []).find(function (s) {
      return s && s.chapter_id === chapter.id && (s.status === 'pending' || s.status === 'needs_review');
    }) || null;

    // 1. Access & release (routed strictly via applyChapterReleaseBatch manual mode)
    var nsfwCheck = h('input', { type: 'checkbox', checked: Boolean(chapter.is_nsfw) });
    var fixedCheck = h('input', { type: 'checkbox', checked: chapter.release_behavior === 'fixed_audience' });
    var tierSelect = h('select', { className: 'studio-select' });

    function populateAccessTiers() {
      var opts = st.getChapterSelectableTiers(nsfwCheck.checked);
      var currentVal = tierSelect.value || (chapter.required_tier_id || '');
      if (nsfwCheck.checked && !currentVal) {
        var pass = WB.getWebnovelPassTier(st.tiers);
        currentVal = pass ? pass.id : (opts[0] ? (opts[0].id || '') : '');
      }
      tierSelect.innerHTML = '';
      opts.forEach(function (t) {
        var v = t.id || '';
        tierSelect.appendChild(h('option', { value: v, selected: v === currentVal }, t.displayLabel || t.name));
      });
    }
    nsfwCheck.addEventListener('change', populateAccessTiers);
    populateAccessTiers();

    var applyAccessBtn = h('button', {
      type: 'button',
      className: 'btn gold sm',
      onClick: async function () {
        if (st.saveOutcomeUncertain) return UI.toast('Save unconfirmed — reload Studio first.', 'error');
        if (!story) return;
        try {
          var req = {
            mode: 'manual',
            changes: [{
              chapter_id: chapter.id,
              required_tier_id: tierSelect.value || null,
              is_nsfw: nsfwCheck.checked,
              release_behavior: fixedCheck.checked ? 'fixed_audience' : 'standard'
            }],
            announce_discord: false,
            summary_label: 'Editor access update: ' + WB.formatChapterDisplayTitle(chapter)
          };
          var preview = await DB.previewChapterRelease(story.id, req);
          if (!preview || preview.ok === false) {
            var msg = (preview && preview.blocking_conflicts && preview.blocking_conflicts[0] && preview.blocking_conflicts[0].message)
              || 'Access change blocked.';
            return UI.toast(msg, 'error', 4800);
          }
          if (Array.isArray(preview.conflicting_schedules) && preview.conflicting_schedules.length) {
            var cancelSched = await UI.confirm({
              title: 'Conflicting pending schedule',
              message: 'This chapter has a pending schedule. Cancel it while applying this manual audience change?',
              confirmLabel: 'Apply & cancel schedule',
              cancelLabel: 'Keep schedule (mark needs_review)'
            });
            req.cancel_conflicting_schedules = Boolean(cancelSched);
          }
          var res = await DB.applyChapterReleaseBatch(story.id, req, preview.state_fingerprint);
          if (!res || res.ok === false) throw new Error((res && res.message) || 'Could not update access.');
          await WB.loadStoryChaptersAndNotes(story.id);
          UI.toast('Chapter access updated via Release Engine.', 'success');
          render();
        } catch (err) {
          UI.toast((err && err.message) || 'Could not update chapter access.', 'error', 4800);
        }
      }
    }, 'Apply access changes');

    // 2. Chapter Position Card (§7A.3)
    var dispNumInput = h('input', {
      type: 'text',
      className: 'studio-input',
      placeholder: 'e.g. 31, 30.5, 31 Part I (blank = unnumbered)',
      value: chapter.display_number != null ? String(chapter.display_number) : ''
    });

    var saveDispBtn = h('button', {
      type: 'button',
      className: 'btn ghost sm',
      onClick: async function () {
        if (st.saveOutcomeUncertain) return UI.toast('Save unconfirmed — reload Studio first.', 'error');
        var nextDisp = dispNumInput.value.trim() || null;
        try {
          var saved = await DB.updateChapterFields(chapter.id, { display_number: nextDisp });
          var idx = st.chapters.findIndex(function (c) { return c.id === chapter.id; });
          if (idx >= 0) st.chapters[idx] = Object.assign({}, st.chapters[idx], saved);
          if (viewState.orderInput) viewState.orderInput.value = nextDisp || '';
          UI.toast('Display number saved (title & access untouched).', 'success');
        } catch (err) {
          UI.toast((err && err.message) || 'Could not save display number.', 'error');
        }
      }
    }, 'Save display #');

    var positionCard = h('div', { className: 'inspector-section chapter-position-card' },
      h('h3', null, 'Chapter position'),
      h('div', { className: 'pos-summary-line' },
        h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, 'Canonical order'),
        h('strong', { className: 'studio-mono', style: { color: 'var(--brand)', fontSize: '12.5px' } },
          'Reading position ' + (posIdx + 1) + ' of ' + orderedChapters.length
        )
      ),
      h('label', { className: 'field-label' }, 'Display number',
        h('div', { style: { display: 'flex', gap: '6px' } }, dispNumInput, saveDispBtn)
      ),
      h('div', { className: 'pos-neighbors-row' },
        h('button', {
          type: 'button', className: 'btn ghost sm', disabled: !prevCh,
          title: prevCh ? WB.formatChapterDisplayTitle(prevCh) : 'First chapter',
          onClick: function () { if (prevCh) switchChapter(prevCh.id); }
        }, '← Prev' + (prevCh ? (' #' + WB.positionOf(prevCh)) : '')),
        h('button', {
          type: 'button', className: 'btn ghost sm', disabled: !nextCh,
          title: nextCh ? WB.formatChapterDisplayTitle(nextCh) : 'Last chapter',
          onClick: function () { if (nextCh) switchChapter(nextCh.id); }
        }, 'Next' + (nextCh ? (' #' + WB.positionOf(nextCh)) : '') + ' →')
      ),
      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        h('button', {
          type: 'button', className: 'btn ghost sm',
          onClick: function () {
            WB.openMoveDestinationModal([chapter.id], orderedChapters, async function (nextIds) {
              if (!story) return;
              try {
                var fp = await DB.computeStoryReleaseFingerprint(story.id);
                var res = await DB.reorderStoryChapters(story.id, nextIds, 'preserve', {}, fp);
                if (!res || res.ok === false) throw new Error((res && res.message) || 'Could not change position.');
                await WB.loadStoryChaptersAndNotes(story.id);
                UI.toast('Chapter position updated.', 'success');
                render();
              } catch (err) {
                UI.toast((err && err.message) || 'Could not move chapter.', 'error');
              }
            });
          }
        }, 'Change position'),
        h('button', {
          type: 'button', className: 'btn ghost sm',
          onClick: function () { WB.openInsertChapterModal(story, chapter, 'before', function () { render(); }); }
        }, 'Insert before'),
        h('button', {
          type: 'button', className: 'btn ghost sm',
          onClick: function () { WB.openInsertChapterModal(story, chapter, 'after', function () { render(); }); }
        }, 'Insert after')
      )
    );

    // 3. Metadata (non-guarded fields only — safe via updateChapterFields)
    var coverInput = h('input', { type: 'url', className: 'studio-input', placeholder: 'https://…', value: chapter.cover_image_url || '' });
    var extInput = h('input', { type: 'url', className: 'studio-input', placeholder: 'https://…', value: chapter.external_url || '' });
    var previewArea = h('textarea', { className: 'studio-textarea', rows: 4, placeholder: 'Optional teaser preview shown to locked readers…' });
    previewArea.value = chapter.preview_text || '';

    var applyMetaBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      onClick: async function () {
        if (st.saveOutcomeUncertain) return UI.toast('Save unconfirmed — reload Studio first.', 'error');
        var patch = {
          cover_image_url: coverInput.value.trim(),
          external_url: extInput.value.trim(),
          preview_text: previewArea.value.trim()
        };
        try {
          var saved = await DB.updateChapterFields(chapter.id, patch);
          var idx = st.chapters.findIndex(function (c) { return c.id === chapter.id; });
          if (idx >= 0) st.chapters[idx] = Object.assign({}, st.chapters[idx], saved);
          UI.toast('Chapter metadata saved.', 'success');
        } catch (err) {
          UI.toast((err && err.message) || 'Could not save metadata.', 'error');
        }
      }
    }, 'Save metadata');

    return h('aside', { className: 'docked-inspector', 'aria-label': 'Chapter settings' },
      h('div', { className: 'inspector-head' },
        h('h2', null, 'Chapter settings'),
        h('button', {
          type: 'button', className: 'icon-btn', html: svg('close', 14), 'aria-label': 'Close settings',
          onClick: function () { viewState.inspectorTab = ''; render(); }
        })
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Access & release'),
        h('label', { className: 'field-label' }, 'Minimum audience', tierSelect),
        h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-soft)', cursor: 'pointer' } }, nsfwCheck, 'Mature (18+) chapter'),
        h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-soft)', cursor: 'pointer' } }, fixedCheck, 'Fixed audience (exclude from advancement)'),
        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          applyAccessBtn,
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              WB.openScheduleModal(story, chapter, activeSched, async function () {
                await WB.loadStoryChaptersAndNotes(story.id);
                if (viewState.root) render();
              });
            }
          }, activeSched ? 'Edit schedule' : 'Schedule…')
        )
      ),
      positionCard,
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Metadata'),
        h('label', { className: 'field-label' }, 'Cover image URL', coverInput),
        h('label', { className: 'field-label' }, 'External URL', extInput),
        h('label', { className: 'field-label' }, 'Preview text', previewArea),
        applyMetaBtn
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Publication & danger zone'),
        h('button', {
          type: 'button', className: 'btn ghost sm',
          onClick: function () {
            var deleted = window.StudioWriterEditor.deleteCurrentSystemMessage(markDirty);
            UI.toast(deleted ? 'Selected system box deleted.' : 'Place the caret inside a system box first.', deleted ? 'info' : 'warn');
          }
        }, 'Delete selected system box'),
        chapter.is_published ? h('button', {
          type: 'button', className: 'btn gold sm',
          onClick: unpublishCurrentChapter
        }, 'Revert to Draft (Unpublish)') : null,
        h('div', { style: { height: '1px', background: 'var(--line)', margin: '4px 0' } }),
        h('button', {
          type: 'button',
          className: 'btn danger-ghost sm',
          onClick: async function () {
            var ok = await UI.confirm({
              title: 'Delete chapter permanently',
              message: 'Permanently delete "' + WB.formatChapterDisplayTitle(chapter) + '"? This destroys prose and comments forever.',
              confirmLabel: 'Delete permanently',
              danger: true
            });
            if (!ok) return;
            try {
              if (chapter.is_published && story) {
                await DB.unpublishChapters(story.id, [chapter.id]).catch(function () {});
              }
              await DB.deleteChapter(chapter.id);
              st.chapters = st.chapters.filter(function (c) { return c.id !== chapter.id; });
              st.openTabIds = st.openTabIds.filter(function (id) { return id !== chapter.id; });
              st.unsavedChapterChanges = false;
              viewState.chapterId = '';
              st.activeChapterId = '';
              UI.toast('Chapter deleted.', 'info');
              window.StudioRouter.navigate('#/writer/chapters');
            } catch (err) {
              UI.toast((err && err.message) || 'Could not delete chapter.', 'error');
            }
          }
        }, 'Delete chapter')
      )
    );
  }

  function render() {
    var root = viewState.root;
    if (!root) return;
    clearDetachers();
    window.StudioWriterEditor.unmountQuill();
    root.innerHTML = '';

    var st = window.StudioState;
    var ch = st.getChapter(viewState.chapterId);

    if (!ch) {
      root.appendChild(h('header', { className: 'studio-header' },
        h('div', { className: 'studio-heading' },
          h('button', { type: 'button', className: 'studio-back', html: svg('arrowLeft', 15), 'aria-label': 'Back to chapters', onClick: function () { window.StudioRouter.navigate('#/writer/chapters'); } }),
          h('h1', null, 'Editor')
        )
      ));
      root.appendChild(h('div', { className: 'ws-pad' },
        h('div', { className: 'studio-empty' }, 'No chapter selected. Open one from Chapters to start writing.')
      ));
      return;
    }

    st.activeChapterId = ch.id;
    if (!st.openTabIds.includes(ch.id)) st.openTabIds.push(ch.id);
    persistSession();

    // Header
    var savePill = h('span', { className: 'save-pill', dataset: { state: st.saveOutcomeUncertain ? 'uncertain' : (ch.is_published ? 'saved' : 'saved') } },
      st.saveOutcomeUncertain ? 'Save unconfirmed — writes locked' : (ch.is_published ? 'Live · Saved' : 'Draft · Saved')
    );
    viewState.savePill = savePill;

    var exportTrigger = h('button', { type: 'button', className: 'btn ghost sm popover-trigger' }, 'Export', h('span', { html: svg('chevronDown', 12) }));
    var exportMenu = h('div', { className: 'studio-popover', hidden: true });
    function rebuildExportMenu() {
      exportMenu.innerHTML = '';
      exportMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); window.StudioWriterEditor.copyExport('markdown'); } }, h('span', { html: svg('copy', 13) }), 'Copy as Markdown'));
      exportMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); window.StudioWriterEditor.copyExport('text'); } }, h('span', { html: svg('copy', 13) }), 'Copy as Plain Text'));
      exportMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); window.StudioWriterEditor.copyExport('rich'); } }, h('span', { html: svg('copy', 13) }), 'Copy as Rich Text'));
      exportMenu.appendChild(h('div', { className: 'studio-popover-sep' }));
      var activePreset = window.StudioWriterEditor.getActiveCensorPreset();
      var presetSelect = h('select', {
        className: 'studio-select',
        style: { minHeight: '30px', fontSize: '12px', margin: '2px 6px', width: 'calc(100% - 12px)' },
        onChange: function (ev) { window.StudioWriterEditor.setActiveCensorPreset(ev.target.value); window.StudioUI.toast('Export censor: ' + ev.target.value, 'info'); }
      },
        h('option', { value: 'None', selected: activePreset === 'None' }, 'Censor: Off'),
        window.StudioWriterEditor.getCensorPresets().map(function (p) {
          return h('option', { value: p, selected: activePreset === p }, 'Censor: ' + p);
        })
      );
      exportMenu.appendChild(presetSelect);
      exportMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); window.StudioWriterEditor.openCensorModal(rebuildExportMenu); } }, h('span', { html: svg('shield', 13) }), 'Censorship Dictionary…'));
    }
    rebuildExportMenu();
    document.body.appendChild(exportMenu);
    var detachExport = window.StudioUI.attachPopover(exportTrigger, exportMenu, { floating: true, align: 'right', onOpen: rebuildExportMenu });
    viewState.detachFns.push(function () { detachExport(); exportMenu.remove(); });

    var publishBtn = h('button', { type: 'button', className: 'btn sm ' + (ch.is_published ? 'ghost' : 'gold'), onClick: publishOrUnpublish }, ch.is_published ? 'Unpublish (Draft)' : 'Publish…');
    var primarySaveBtn = h('button', { type: 'button', className: 'btn story sm', onClick: function () { saveCurrentChapter({ silent: false }); } }, ch.is_published ? 'Save live changes' : 'Save draft');
    viewState.publishBtn = publishBtn;
    viewState.primarySaveBtn = primarySaveBtn;

    var dispLabel = window.StudioWriterWorkbench.displayNumberOf(ch);
    var header = h('header', { className: 'studio-header' },
      h('div', { className: 'studio-heading' },
        h('button', {
          type: 'button',
          className: 'studio-back',
          html: svg('arrowLeft', 15),
          'aria-label': 'Back to Chapters',
          onClick: async function () {
            if (await flush()) window.StudioRouter.navigate('#/writer/chapters');
          }
        }),
        h('h1', null, dispLabel ? ('Ch. ' + dispLabel) : ('#' + window.StudioWriterWorkbench.positionOf(ch))),
        savePill
      ),
      h('div', { className: 'studio-actions' },
        exportTrigger,
        h('button', {
          type: 'button',
          className: 'btn sm ' + (viewState.inspectorTab === 'notes' ? 'gold' : 'ghost'),
          onClick: function () { viewState.inspectorTab = viewState.inspectorTab === 'notes' ? '' : 'notes'; render(); }
        }, h('span', { html: svg('note', 13) }), 'Notes'),
        h('button', {
          type: 'button',
          className: 'btn sm ' + (viewState.inspectorTab === 'settings' ? 'gold' : 'ghost'),
          onClick: function () { viewState.inspectorTab = viewState.inspectorTab === 'settings' ? '' : 'settings'; render(); }
        }, h('span', { html: svg('inspector', 13) }), 'Settings'),
        publishBtn,
        primarySaveBtn
      )
    );
    root.appendChild(header);

    // Multi-chapter 36px Tab Bar
    var tabBar = h('div', { className: 'editor-tab-bar', role: 'tablist', 'aria-label': 'Open chapters' });
    st.openTabIds.forEach(function (id) {
      var tabCh = st.getChapter(id);
      if (!tabCh) return;
      var active = id === ch.id;
      tabBar.appendChild(h('div', { className: 'editor-tab' + (active ? ' is-active' : ''), role: 'tab', 'aria-selected': String(active) },
        tabCh.is_published ? h('span', { className: 'editor-tab-dot', title: 'Live' }) : null,
        h('button', { type: 'button', className: 'editor-tab-label', onClick: function () { switchChapter(id); } }, 'Ch. ' + (tabCh.chapter_order || '?') + (tabCh.title ? ': ' + tabCh.title : '')),
        h('button', { type: 'button', className: 'editor-tab-close', 'aria-label': 'Close tab', onClick: function (ev) { closeTab(id, ev); } }, '×')
      ));
    });
    tabBar.appendChild(h('button', {
      type: 'button',
      className: 'icon-btn',
      style: { width: '24px', height: '24px' },
      title: 'Back to chapter list',
      html: svg('plus', 13),
      onClick: async function () { if (await flush()) window.StudioRouter.navigate('#/writer/chapters'); }
    }));
    root.appendChild(tabBar);

    // Obsidian Formatting Toolbar — visual thumbnail picker modals for Media Post & Gallery
    function currentCursorIndex() {
      var q = window.StudioWriterEditor.getQuill();
      var r = q && q.getSelection();
      return r ? r.index : undefined;
    }
    var mediaPickerTrigger = h('button', {
      type: 'button',
      title: 'Embed Media Post (or type /media)',
      onClick: function () {
        window.StudioWriterEditor.openMediaPostPickerModal({
          storyId: st.activeStoryId,
          cursorIndex: currentCursorIndex(),
          onMutate: markDirty
        });
      }
    }, h('span', { html: svg('media', 13) }), 'Media Post');
    var galleryPickerTrigger = h('button', {
      type: 'button',
      title: 'Embed Gallery Carousel (or type /gallery)',
      onClick: function () {
        window.StudioWriterEditor.openGalleryPickerModal({
          storyId: st.activeStoryId,
          cursorIndex: currentCursorIndex(),
          onMutate: markDirty
        });
      }
    }, h('span', { html: svg('gallery', 13) }), 'Gallery');

    function fmtBtn(action, label, iconName, onClick) {
      return h('button', {
        type: 'button',
        title: label,
        'aria-label': label,
        dataset: { editorAction: action },
        html: svg(iconName, 14),
        onClick: onClick
      });
    }

    var toolbar = h('div', { className: 'obsidian-toolbar', role: 'toolbar', 'aria-label': 'Manuscript formatting' },
      fmtBtn('bold', 'Bold', 'bold', function () {
        var q = window.StudioWriterEditor.getQuill();
        if (q) { var f = q.getFormat(); q.format('bold', !f.bold, 'user'); }
      }),
      fmtBtn('italic', 'Italic', 'italic', function () {
        var q = window.StudioWriterEditor.getQuill();
        if (q) { var f = q.getFormat(); q.format('italic', !f.italic, 'user'); }
      }),
      fmtBtn('underline', 'Underline', 'underline', function () {
        var q = window.StudioWriterEditor.getQuill();
        if (q) { var f = q.getFormat(); q.format('underline', !f.underline, 'user'); }
      }),
      h('button', {
        type: 'button',
        title: 'Heading 2',
        'aria-label': 'Heading 2',
        onClick: function () {
          var q = window.StudioWriterEditor.getQuill();
          if (q) { var f = q.getFormat(); q.format('header', f.header === 2 ? false : 2, 'user'); }
        }
      }, 'H2'),
      fmtBtn('blockquote', 'Blockquote', 'quote', function () {
        var q = window.StudioWriterEditor.getQuill();
        if (q) { var f = q.getFormat(); q.format('blockquote', !f.blockquote, 'user'); }
      }),
      h('span', { className: 'toolbar-sep' }),
      fmtBtn('system-message', 'Wrap/unwrap system dialogue box', 'system', function () {
        window.StudioWriterEditor.toggleSelectedSystemMessage(markDirty);
      }),
      fmtBtn('system-preview', 'Toggle rendered system boxes / bracket source', 'eye', function () {
        window.StudioWriterEditor.toggleSystemMessageRendering();
      }),
      fmtBtn('scene', 'Insert scene break', 'scene', function () {
        window.StudioWriterEditor.insertSceneBreak(markDirty);
      }),
      fmtBtn('clean', 'Remove extra blank lines', 'clean', function () {
        window.StudioWriterEditor.removeExtraLineBreaks(markDirty);
      }),
      h('span', { className: 'toolbar-sep' }),
      fmtBtn('image', 'Upload inline chapter image', 'upload', function () {
        window.StudioWriterEditor.pickAndInsertInlineImage({
          getContext: function () { return { storyId: st.activeStoryId, chapterId: viewState.chapterId }; },
          onMutate: markDirty
        });
      }),
      mediaPickerTrigger,
      galleryPickerTrigger,
      h('span', { className: 'toolbar-sep' }),
      fmtBtn('focus', 'Focus mode (Cmd+\\ / Ctrl+\\)', 'focus', toggleFocusMode)
    );

    var orderInput = h('input', {
      type: 'text',
      className: 'editor-ch-capsule',
      value: ch.display_number != null ? String(ch.display_number) : '',
      placeholder: '#',
      title: 'Display number (e.g. 31, 30.5, or blank for unnumbered)',
      'aria-label': 'Display number'
    });
    var titleInput = h('input', {
      type: 'text',
      className: 'editor-title-input',
      value: ch.title || '',
      placeholder: 'Chapter title…',
      'aria-label': 'Chapter title'
    });
    orderInput.addEventListener('input', markDirty);
    titleInput.addEventListener('input', markDirty);
    viewState.orderInput = orderInput;
    viewState.titleInput = titleInput;

    var quillHost = h('div', { id: 'studio-quill-editor' });
    viewState.quillEl = quillHost;

    var metaBar = h('div', { className: 'prose-footer-meta' });
    viewState.metaBar = metaBar;

    var sheet = h('article', { className: 'editor-sheet' },
      h('div', { className: 'editor-sheet-toolbar' }, toolbar),
      h('div', { className: 'editor-sheet-body' },
        h('div', { className: 'editor-prose-head' }, orderInput, titleInput),
        quillHost,
        metaBar
      )
    );

    var stage = h('div', { className: 'editor-stage' + (viewState.inspectorTab ? ' has-inspector' : '') }, sheet);
    if (viewState.inspectorTab === 'notes') stage.appendChild(buildNotesInspector(ch));
    else if (viewState.inspectorTab === 'settings') stage.appendChild(buildSettingsInspector(ch));
    root.appendChild(stage);

    // Mount Quill 1.3.6 & hydrate chapter content
    window.StudioWriterEditor.mountQuill(quillHost, {
      isHydrating: function () { return viewState.hydrating; },
      onMutate: markDirty,
      getContext: function () { return { storyId: st.activeStoryId, chapterId: viewState.chapterId }; },
      onOpenMediaPicker: function (cursorIdx) {
        window.StudioWriterEditor.openMediaPostPickerModal({
          storyId: st.activeStoryId,
          cursorIndex: cursorIdx,
          onMutate: markDirty
        });
      },
      onOpenGalleryPicker: function (cursorIdx) {
        window.StudioWriterEditor.openGalleryPickerModal({
          storyId: st.activeStoryId,
          cursorIndex: cursorIdx,
          onMutate: markDirty
        });
      }
    });

    viewState.hydrating = true;
    window.StudioWriterEditor.setHtml(ch.content || '');
    viewState.hydrating = false;
    updateFooterMeta();

    // Hydrate media post & gallery embed chip thumbnails in background (non-blocking)
    window.StudioWriterEditor.loadMediaPostsForStory(st.activeStoryId, false).catch(function () {});
    window.StudioWriterEditor.loadGalleryImagesForStory(st.activeStoryId, false).catch(function () {});
  }

  function bindHotkeys() {
    if (viewState.keyListener) return;
    viewState.keyListener = function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key === '\\') {
        event.preventDefault();
        toggleFocusMode();
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        if (window.StudioState.route === 'writer/editor') {
          event.preventDefault();
          saveCurrentChapter({ silent: false });
        }
      }
    };
    window.addEventListener('keydown', viewState.keyListener);
  }

  async function mount(container, route) {
    viewState.root = container;
    var st = window.StudioState;
    if (!st.activeStoryId && st.stories.length) st.activeStoryId = st.stories[0].id;
    if (st.activeStoryId && !st.chapters.length) {
      container.innerHTML = '<div class="ws-pad"><div class="studio-empty">Loading manuscript…</div></div>';
      try {
        await window.StudioWriterWorkbench.loadStoryChaptersAndNotes(st.activeStoryId);
      } catch (err) {
        container.innerHTML = '<div class="ws-pad"><div class="studio-empty">' + window.StudioUI.escapeHtml((err && err.message) || 'Could not load chapters.') + '</div></div>';
        return;
      }
    }
    viewState.chapterId = (route && route.id) || st.activeChapterId || '';
    restoreSession();
    if (!viewState.chapterId && st.chapters.length) {
      viewState.chapterId = st.chapters[st.chapters.length - 1].id;
    }
    bindHotkeys();
    render();
    if (viewState.chapterId) restoreCaretSnapshot(viewState.chapterId);
  }

  function unmount() {
    saveCaretSnapshot();
    clearTimeout(viewState.autosaveTimer);
    clearDetachers();
    window.StudioWriterEditor.unmountQuill();
    if (viewState.keyListener) {
      window.removeEventListener('keydown', viewState.keyListener);
      viewState.keyListener = null;
    }
    var host = document.querySelector('.studio-host');
    if (host) host.classList.remove('is-focus-mode');
    window.StudioState.focusMode = false;
    viewState.root = null;
  }

  window.StudioRouter.registerView('writer/editor', {
    mount: mount,
    unmount: unmount,
    isDirty: function () { return Boolean(window.StudioState.unsavedChapterChanges || window.StudioState.notesDirty); },
    flush: flush
  });
}());

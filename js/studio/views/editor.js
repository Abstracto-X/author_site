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
    var orderVal = parseInt(viewState.orderInput && viewState.orderInput.value, 10);
    return {
      story_id: ch.story_id,
      chapter_order: Number.isFinite(orderVal) && orderVal > 0 ? orderVal : (ch.chapter_order || 1),
      title: (viewState.titleInput ? viewState.titleInput.value : ch.title || '').trim() || ('Chapter ' + (ch.chapter_order || 1)),
      content: window.StudioWriterEditor ? window.StudioWriterEditor.getCleanHtml() : (ch.content || ''),
      is_published: Boolean(ch.is_published),
      is_nsfw: Boolean(ch.is_nsfw),
      required_tier_id: ch.required_tier_id || null,
      cover_image_url: ch.cover_image_url || '',
      external_url: ch.external_url || '',
      preview_text: ch.preview_text || '',
      public_release_at: ch.public_release_at || null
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
    if (typeof options.is_published === 'boolean') payload.is_published = options.is_published;

    setSavePill('saving', payload.is_published && !options.is_published ? 'Saving live…' : 'Saving…');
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

  async function publishOrUnpublish() {
    var ch = window.StudioState.getChapter(viewState.chapterId);
    if (!ch) return;
    if (window.StudioState.saveOutcomeUncertain) {
      return window.StudioUI.toast('Save unconfirmed — reload Studio before changing publish status.', 'error');
    }
    var goingLive = !ch.is_published;
    var ok = await window.StudioUI.confirm({
      title: goingLive ? 'Publish chapter?' : 'Revert chapter to draft?',
      message: goingLive
        ? 'Publish "' + (ch.title || 'this chapter') + '" to the live reader?'
        : 'Unpublish "' + (ch.title || 'this chapter') + '"? Readers will lose access immediately.',
      confirmLabel: goingLive ? 'Publish live' : 'Revert to draft',
      danger: !goingLive
    });
    if (!ok) return;
    var saved = await saveCurrentChapter({
      silent: false,
      is_published: goingLive,
      toast: goingLive ? 'Chapter published live.' : 'Chapter reverted to draft.'
    });
    if (saved) renderChromeOnly();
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
      viewState.publishBtn.textContent = ch.is_published ? 'Unpublish' : 'Publish';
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
    var tiers = st.getSelectableTiers();

    var tierSelect = h('select', { className: 'studio-select' },
      h('option', { value: '', selected: !chapter.required_tier_id }, 'Free (Everyone)'),
      tiers.map(function (t) {
        return h('option', { value: t.id, selected: chapter.required_tier_id === t.id }, t.name);
      })
    );
    var nsfwCheck = h('input', { type: 'checkbox', checked: Boolean(chapter.is_nsfw) });
    var coverInput = h('input', { type: 'url', className: 'studio-input', placeholder: 'https://…', value: chapter.cover_image_url || '' });
    var extInput = h('input', { type: 'url', className: 'studio-input', placeholder: 'https://…', value: chapter.external_url || '' });
    var releaseInput = h('input', { type: 'datetime-local', className: 'studio-input', value: window.StudioWriterWorkbench.toDatetimeLocal(chapter.public_release_at) });
    var previewArea = h('textarea', { className: 'studio-textarea', rows: 4, placeholder: 'Optional teaser preview shown to locked readers…' });
    previewArea.value = chapter.preview_text || '';

    var applySettingsBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      onClick: async function () {
        if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
        var patch = {
          required_tier_id: tierSelect.value || null,
          is_nsfw: nsfwCheck.checked,
          cover_image_url: coverInput.value.trim(),
          external_url: extInput.value.trim(),
          preview_text: previewArea.value.trim(),
          public_release_at: releaseInput.value ? new Date(releaseInput.value).toISOString() : null
        };
        try {
          var saved = await window.StudioDB.updateChapterFields(chapter.id, patch);
          var idx = st.chapters.findIndex(function (c) { return c.id === chapter.id; });
          if (idx >= 0) st.chapters[idx] = Object.assign({}, st.chapters[idx], saved);
          window.StudioUI.toast('Chapter settings saved.', 'success');
        } catch (err) {
          window.StudioUI.toast((err && err.message) || 'Could not save settings.', 'error');
        }
      }
    }, 'Save settings');

    return h('aside', { className: 'docked-inspector', 'aria-label': 'Chapter settings' },
      h('div', { className: 'inspector-head' },
        h('h2', null, 'Chapter settings'),
        h('button', {
          type: 'button',
          className: 'icon-btn',
          html: svg('close', 14),
          'aria-label': 'Close settings',
          onClick: function () { viewState.inspectorTab = ''; render(); }
        })
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Access & release'),
        h('label', { className: 'field-label' }, 'Required tier', tierSelect),
        h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-soft)', cursor: 'pointer' } }, nsfwCheck, 'Mature / NSFW chapter'),
        h('label', { className: 'field-label' }, 'Public release date (optional)', releaseInput)
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Metadata'),
        h('label', { className: 'field-label' }, 'Cover image URL', coverInput),
        h('label', { className: 'field-label' }, 'External URL', extInput),
        h('label', { className: 'field-label' }, 'Preview text', previewArea),
        applySettingsBtn
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Editing utilities'),
        h('button', {
          type: 'button',
          className: 'btn ghost sm',
          onClick: function () {
            var deleted = window.StudioWriterEditor.deleteCurrentSystemMessage(markDirty);
            window.StudioUI.toast(deleted ? 'Selected system box deleted.' : 'Place the caret inside a system box first.', deleted ? 'info' : 'warn');
          }
        }, 'Delete selected system box'),
        h('button', {
          type: 'button',
          className: 'btn danger-ghost sm',
          onClick: async function () {
            var ok = await window.StudioUI.confirm({
              title: 'Delete chapter',
              message: 'Permanently delete "' + (chapter.title || 'this chapter') + '"?',
              confirmLabel: 'Delete chapter',
              danger: true
            });
            if (!ok) return;
            try {
              await window.StudioDB.deleteChapter(chapter.id);
              st.chapters = st.chapters.filter(function (c) { return c.id !== chapter.id; });
              st.openTabIds = st.openTabIds.filter(function (id) { return id !== chapter.id; });
              st.unsavedChapterChanges = false;
              viewState.chapterId = '';
              st.activeChapterId = '';
              window.StudioUI.toast('Chapter deleted.', 'info');
              window.StudioRouter.navigate('#/writer/chapters');
            } catch (err) {
              window.StudioUI.toast((err && err.message) || 'Could not delete chapter.', 'error');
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

    var publishBtn = h('button', { type: 'button', className: 'btn sm ' + (ch.is_published ? 'ghost' : 'gold'), onClick: publishOrUnpublish }, ch.is_published ? 'Unpublish' : 'Publish');
    var primarySaveBtn = h('button', { type: 'button', className: 'btn story sm', onClick: function () { saveCurrentChapter({ silent: false }); } }, ch.is_published ? 'Save live changes' : 'Save draft');
    viewState.publishBtn = publishBtn;
    viewState.primarySaveBtn = primarySaveBtn;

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
        h('h1', null, 'Ch. ' + (ch.chapter_order || '?')),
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
      type: 'number',
      min: '1',
      className: 'editor-ch-capsule',
      value: String(ch.chapter_order || 1),
      'aria-label': 'Chapter number'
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

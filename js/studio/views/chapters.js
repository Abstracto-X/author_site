/* EvilArchives Author Studio — Writer Chapters View (#/writer/chapters)
   Full-width chapter index, inline tier popover (excludes webnovel-pass),
   1-click NSFW toggle, floating .studio-bulk pill, docked 380px Access & publishing inspector. */
(function () {
  'use strict';

  var viewState = {
    root: null,
    filter: 'all',
    search: '',
    inspectorOpen: false,
    accessKeys: [],
    keysLoaded: false,
    keysLoading: false,
    keysError: '',
    generatedCode: '',
    detachFns: []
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

  function activeStory() {
    return window.StudioState.getActiveStory();
  }

  function getFilteredChapters() {
    var st = window.StudioState;
    var q = viewState.search.trim().toLowerCase();
    var list = (st.chapters || []).filter(function (ch) {
      if (viewState.filter === 'published' && !ch.is_published) return false;
      if (viewState.filter === 'drafts' && ch.is_published) return false;
      if (viewState.filter === 'nsfw' && !ch.is_nsfw) return false;
      if (q) {
        var hay = ('chapter ' + (ch.chapter_order || '') + ' ' + (ch.title || '')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    var sort = st.dashboardSort || 'chapter-asc';
    list.sort(function (a, b) {
      if (sort === 'chapter-desc') return (Number(b.chapter_order) || 0) - (Number(a.chapter_order) || 0);
      if (sort === 'newest') return Date.parse(b.updated_at || 0) - Date.parse(a.updated_at || 0);
      if (sort === 'oldest') return Date.parse(a.updated_at || 0) - Date.parse(b.updated_at || 0);
      return (Number(a.chapter_order) || 0) - (Number(b.chapter_order) || 0);
    });
    return list;
  }

  function noteCountByChapter() {
    var map = new Map();
    (window.StudioState.scratchpads || []).forEach(function (n) {
      if (!n.chapter_id) return;
      map.set(n.chapter_id, (map.get(n.chapter_id) || 0) + 1);
    });
    return map;
  }

  async function loadAccessKeys() {
    if (viewState.keysLoading) return;
    var passTier = window.StudioWriterWorkbench.getWebnovelPassTier();
    if (!passTier) {
      viewState.accessKeys = [];
      viewState.keysError = 'The Mature Access Pass tier (webnovel-pass) is not configured.';
      viewState.keysLoaded = true;
      return;
    }
    viewState.keysLoading = true;
    viewState.keysError = '';
    try {
      viewState.accessKeys = await window.StudioDB.listAccessKeys(passTier.id);
      viewState.keysLoaded = true;
    } catch (err) {
      viewState.keysError = (err && err.message) || 'Could not load access codes.';
    } finally {
      viewState.keysLoading = false;
    }
  }

  async function createNewChapter() {
    var st = window.StudioState;
    var story = activeStory();
    if (!story) return window.StudioUI.toast('Select or create a story first.', 'warn');
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio before creating chapters.', 'error');
    if (st.chapterCreateInFlight) return;

    st.chapterCreateInFlight = true;
    render();
    try {
      var maxOrder = (st.chapters || []).reduce(function (m, c) { return Math.max(m, Number(c.chapter_order) || 0); }, 0);
      var nextOrder = maxOrder + 1;
      var saved = await window.StudioDB.saveChapter(null, {
        story_id: story.id,
        chapter_order: nextOrder,
        title: 'Chapter ' + nextOrder,
        content: '',
        is_published: false,
        is_nsfw: false,
        required_tier_id: null
      });
      st.chapters.push(saved);
      window.StudioUI.toast('Created draft Chapter ' + nextOrder + '.', 'success');
      window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(saved.id));
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not create chapter.', 'error');
    } finally {
      st.chapterCreateInFlight = false;
      if (viewState.root) render();
    }
  }

  async function updateChapterTier(chapter, tierId) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio before updating tiers.', 'error');
    if (st.saveInFlight || st.tierUpdateInFlight) return window.StudioUI.toast('Another chapter update is in progress.', 'warn');
    st.tierUpdateInFlight = true;
    var promise = window.StudioDB.updateChapterFields(chapter.id, { required_tier_id: tierId || null });
    st.saveInFlight = promise;
    try {
      var saved = await promise;
      var idx = st.chapters.findIndex(function (c) { return c.id === chapter.id; });
      if (idx >= 0) st.chapters[idx] = Object.assign({}, st.chapters[idx], saved);
      window.StudioUI.toast('Tier updated.', 'success');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not update tier.', 'error');
    } finally {
      st.saveInFlight = null;
      st.tierUpdateInFlight = false;
      if (viewState.root) render();
    }
  }

  async function toggleChapterNsfw(chapter) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio before updating mature flag.', 'error');
    if (st.saveInFlight || st.tierUpdateInFlight) return window.StudioUI.toast('Another chapter update is in progress.', 'warn');
    st.tierUpdateInFlight = true;
    var nextFlag = !chapter.is_nsfw;
    var promise = window.StudioDB.updateChapterFields(chapter.id, { is_nsfw: nextFlag });
    st.saveInFlight = promise;
    try {
      var saved = await promise;
      var idx = st.chapters.findIndex(function (c) { return c.id === chapter.id; });
      if (idx >= 0) st.chapters[idx] = Object.assign({}, st.chapters[idx], saved);
      window.StudioUI.toast(nextFlag ? 'Marked mature (NSFW).' : 'Cleared mature flag.', 'success');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not update mature flag.', 'error');
    } finally {
      st.saveInFlight = null;
      st.tierUpdateInFlight = false;
      if (viewState.root) render();
    }
  }

  async function deleteChapterRow(chapter) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio before deleting chapters.', 'error');
    var ok = await window.StudioUI.confirm({
      title: 'Delete chapter',
      message: 'Permanently delete "' + (chapter.title || ('Chapter ' + chapter.chapter_order)) + '"? This cannot be undone.',
      confirmLabel: 'Delete chapter',
      danger: true
    });
    if (!ok) return;
    try {
      await window.StudioDB.deleteChapter(chapter.id);
      st.chapters = st.chapters.filter(function (c) { return c.id !== chapter.id; });
      st.scratchpads = st.scratchpads.filter(function (n) { return n.chapter_id !== chapter.id; });
      st.accessListChapterIds.delete(chapter.id);
      st.openTabIds = st.openTabIds.filter(function (id) { return id !== chapter.id; });
      if (st.activeChapterId === chapter.id) st.activeChapterId = '';
      window.StudioUI.toast('Chapter deleted.', 'info');
      render();
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not delete chapter.', 'error');
    }
  }

  async function handleBulkNsfw(flag) {
    var st = window.StudioState;
    var story = activeStory();
    if (!story) return;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    if (st.saveInFlight || st.tierUpdateInFlight) return window.StudioUI.toast('Another update is in progress.', 'warn');
    var publishedIds = Array.from(st.accessListChapterIds).filter(function (id) {
      var ch = st.getChapter(id);
      return ch && ch.is_published;
    });
    if (!publishedIds.length) return window.StudioUI.toast('Select at least one published chapter.', 'warn');
    st.tierUpdateInFlight = true;
    var p = window.StudioDB.bulkUpdateChapterNsfw(story.id, publishedIds, flag);
    st.saveInFlight = p;
    try {
      var updated = await p;
      var byId = new Map(updated.map(function (r) { return [r.id, r]; }));
      st.chapters = st.chapters.map(function (ch) {
        return byId.has(ch.id) ? Object.assign({}, ch, byId.get(ch.id)) : ch;
      });
      window.StudioUI.toast((flag ? 'Marked ' : 'Cleared NSFW on ') + updated.length + ' published chapter' + (updated.length === 1 ? '' : 's') + '.', 'success');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Bulk NSFW update failed.', 'error');
    } finally {
      st.saveInFlight = null;
      st.tierUpdateInFlight = false;
      render();
    }
  }

  async function handleBulkTier(tierId) {
    var st = window.StudioState;
    var story = activeStory();
    if (!story) return;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    if (st.saveInFlight || st.tierUpdateInFlight) return window.StudioUI.toast('Another update is in progress.', 'warn');
    var ids = Array.from(st.accessListChapterIds);
    if (!ids.length) return;
    st.tierUpdateInFlight = true;
    var p = window.StudioDB.bulkUpdateChapterTier(story.id, ids, tierId || null);
    st.saveInFlight = p;
    try {
      var updated = await p;
      var byId = new Map(updated.map(function (r) { return [r.id, r]; }));
      st.chapters = st.chapters.map(function (ch) {
        return byId.has(ch.id) ? Object.assign({}, ch, byId.get(ch.id)) : ch;
      });
      window.StudioUI.toast('Updated tier on ' + updated.length + ' chapter' + (updated.length === 1 ? '' : 's') + '.', 'success');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Bulk tier update failed.', 'error');
    } finally {
      st.saveInFlight = null;
      st.tierUpdateInFlight = false;
      render();
    }
  }

  function buildInspector() {
    var st = window.StudioState;
    var story = activeStory();
    var cutoff = Number(story && story.mature_code_max_chapter) || 0;
    var cutoffInput = h('input', {
      type: 'number',
      min: '0',
      className: 'studio-input',
      value: String(cutoff)
    });
    var saveCutoffBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      onClick: async function () {
        if (!story) return;
        if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
        var nextVal = Math.max(0, parseInt(cutoffInput.value, 10) || 0);
        try {
          var updated = await window.StudioDB.updateStoryMatureThreshold(story.id, nextVal);
          var idx = st.stories.findIndex(function (s) { return s.id === story.id; });
          if (idx >= 0) st.stories[idx] = Object.assign({}, st.stories[idx], updated);
          window.StudioUI.toast('Webnovel cutoff saved (Ch. ' + nextVal + ').', 'success');
          render();
        } catch (err) {
          window.StudioUI.toast((err && err.message) || 'Could not update cutoff.', 'error');
        }
      }
    }, 'Save');

    var maxUsesInput = h('input', { type: 'number', min: '1', className: 'studio-input', value: '1', style: { width: '74px' } });
    var genBtn = h('button', {
      type: 'button',
      className: 'btn sm gold',
      onClick: async function () {
        if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
        try {
          var created = await window.StudioWriterWorkbench.generateMaturePassCode({
            max_uses: Math.max(1, parseInt(maxUsesInput.value, 10) || 1)
          });
          viewState.generatedCode = created.code;
          await loadAccessKeys();
          window.StudioUI.toast('Code generated — copy it now (only the hash is stored).', 'success', 4500);
          render();
        } catch (err) {
          window.StudioUI.toast((err && err.message) || 'Could not generate access code.', 'error');
        }
      }
    }, h('span', { html: svg('key', 13) }), 'Generate');

    var generatedBox = null;
    if (viewState.generatedCode) {
      var codeOut = h('input', { type: 'text', className: 'studio-input', readOnly: true, value: viewState.generatedCode, style: { fontFamily: 'var(--mono)', color: 'var(--brand)', fontWeight: '700' } });
      generatedBox = h('div', { style: { display: 'grid', gap: '6px', padding: '10px', borderRadius: 'var(--r-md)', background: 'var(--brand-soft)', border: '1px solid var(--brand-border)' } },
        h('span', { style: { fontSize: '11.5px', fontWeight: '600', color: 'var(--brand)' } }, 'Copy now — shown once only'),
        h('div', { style: { display: 'flex', gap: '6px' } },
          codeOut,
          h('button', {
            type: 'button',
            className: 'btn sm story',
            onClick: async function () {
              await window.StudioUI.copyToClipboard(viewState.generatedCode);
              window.StudioUI.toast('Copied code ' + viewState.generatedCode, 'success');
            }
          }, 'Copy')
        )
      );
    }

    var keysList = h('div', { className: 'clean-list' });
    if (viewState.keysError) {
      keysList.appendChild(h('p', { className: 'studio-muted', style: { color: 'var(--bad)', margin: '0', fontSize: '12px' } }, viewState.keysError));
    } else if (viewState.keysLoading) {
      keysList.appendChild(h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, 'Loading codes…'));
    } else if (!viewState.accessKeys.length) {
      keysList.appendChild(h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, 'No Mature Access Pass codes yet.'));
    } else {
      viewState.accessKeys.slice(0, 20).forEach(function (key) {
        var revoked = key.status === 'revoked';
        keysList.appendChild(h('div', { className: 'clean-row', style: { padding: '7px 4px' } },
          h('div', { style: { display: 'grid', gap: '2px', minWidth: '0' } },
            h('span', { style: { fontFamily: 'var(--mono)', fontSize: '12px', color: revoked ? 'var(--muted)' : 'var(--text)' } }, (key.key_prefix || 'CODE') + '••••'),
            h('span', { style: { fontSize: '11px', color: 'var(--muted)' } }, (key.uses_count || 0) + '/' + (key.max_uses || 1) + ' uses · ' + (key.status || 'active'))
          ),
          !revoked ? h('button', {
            type: 'button',
            className: 'btn danger-ghost sm',
            style: { minHeight: '26px', padding: '2px 8px', fontSize: '11px' },
            onClick: async function () {
              var ok = await window.StudioUI.confirm({
                title: 'Revoke access code',
                message: 'Revoke code ' + (key.key_prefix || '') + '••••? Readers who have not redeemed it will no longer be able to use it.',
                confirmLabel: 'Revoke',
                danger: true
              });
              if (!ok) return;
              try {
                await window.StudioDB.revokeAccessKey(key.id, key.tier_id);
                await loadAccessKeys();
                window.StudioUI.toast('Code revoked.', 'info');
                render();
              } catch (err) {
                window.StudioUI.toast((err && err.message) || 'Could not revoke code.', 'error');
              }
            }
          }, 'Revoke') : h('span', { className: 'status-pill', dataset: { status: 'revoked' } }, 'Revoked')
        ));
      });
    }

    return h('aside', { className: 'docked-inspector', 'aria-label': 'Access and publishing inspector' },
      h('div', { className: 'inspector-head' },
        h('h2', null, 'Access & publishing'),
        h('button', {
          type: 'button',
          className: 'icon-btn',
          'aria-label': 'Close inspector',
          html: svg('close', 14),
          onClick: function () { viewState.inspectorOpen = false; render(); }
        })
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Webnovel mature cutoff'),
        h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, 'NSFW chapters at or below this number unlock for Mature Access Pass and paid tiers.'),
        h('div', { className: 'stepper-row' },
          h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { cutoffInput.value = String(Math.max(0, (parseInt(cutoffInput.value, 10) || 0) - 1)); } }, '−'),
          cutoffInput,
          h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { cutoffInput.value = String((parseInt(cutoffInput.value, 10) || 0) + 1); } }, '+'),
          saveCutoffBtn
        )
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Lifetime Mature Access Pass codes'),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, 'Max uses'),
          maxUsesInput,
          genBtn
        ),
        generatedBox,
        keysList
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Author tools'),
        h('div', { style: { display: 'grid', gap: '6px' } },
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            style: { justifyContent: 'space-between' },
            onClick: function () { window.StudioWriterWorkbench.openTestAccountModal(); }
          }, 'Test Account tier override', h('span', { html: svg('external', 13) })),
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            style: { justifyContent: 'space-between' },
            onClick: function () { if (window.StudioWriterEditor) window.StudioWriterEditor.openCensorModal(); }
          }, 'Censorship Dictionary', h('span', { html: svg('shield', 13) }))
        )
      )
    );
  }

  function render() {
    var root = viewState.root;
    if (!root) return;
    clearDetachers();

    var st = window.StudioState;
    var story = activeStory();
    var chapters = st.chapters || [];
    var filtered = getFilteredChapters();
    var noteCounts = noteCountByChapter();
    var nsfwCount = chapters.filter(function (c) { return c.is_nsfw; }).length;
    var pubCount = chapters.filter(function (c) { return c.is_published; }).length;
    var draftCount = chapters.length - pubCount;
    var selectableTiers = st.getSelectableTiers();

    root.innerHTML = '';

    // Sticky Header
    var storySelect = null;
    if (st.stories.length > 0) {
      storySelect = h('select', {
        className: 'studio-select',
        'aria-label': 'Active story',
        style: { width: 'auto', minHeight: '34px', maxWidth: '280px', fontSize: '12.5px', fontWeight: '600' },
        onChange: async function (ev) {
          var nextId = ev.target.value;
          if (!nextId || nextId === st.activeStoryId) return;
          if (st.hasPendingLocks() || st.hasDirtyBuffers()) {
            ev.target.value = st.activeStoryId;
            return window.StudioUI.toast('Save or finish active work before switching stories.', 'warn');
          }
          st.setActiveStoryId(nextId);
          st.accessListChapterIds.clear();
          try {
            await window.StudioWriterWorkbench.loadStoryChaptersAndNotes(nextId);
          } catch (err) {
            window.StudioUI.toast((err && err.message) || 'Could not load story chapters.', 'error');
          }
          render();
        }
      }, st.stories.map(function (s) {
        return h('option', { value: s.id, selected: story && s.id === story.id }, s.title || s.slug || 'Untitled story');
      }));
    }

    var header = h('header', { className: 'studio-header' },
      h('div', { className: 'studio-heading' },
        h('h1', null, 'Chapters'),
        h('span', { className: 'header-meta-inline' }, chapters.length + ' total · ' + pubCount + ' live · ' + draftCount + ' draft · ' + nsfwCount + ' NSFW'),
        storySelect
      ),
      h('div', { className: 'studio-actions' },
        h('button', {
          type: 'button',
          className: 'btn sm ' + (viewState.inspectorOpen ? 'gold' : 'ghost'),
          'aria-expanded': String(viewState.inspectorOpen),
          onClick: async function () {
            viewState.inspectorOpen = !viewState.inspectorOpen;
            render();
            if (viewState.inspectorOpen && !viewState.keysLoaded) {
              await loadAccessKeys();
              if (viewState.root) render();
            }
          }
        }, h('span', { html: svg('access', 14) }), 'Access & publishing'),
        h('button', {
          type: 'button',
          className: 'btn story sm',
          disabled: !story || st.chapterCreateInFlight || st.saveOutcomeUncertain,
          onClick: createNewChapter
        }, h('span', { html: svg('plus', 14) }), st.chapterCreateInFlight ? 'Creating…' : 'New chapter')
      )
    );

    root.appendChild(header);

    var pad = h('div', { className: 'ws-pad' });

    if (!story) {
      pad.appendChild(h('div', { className: 'studio-empty' }, 'No stories found in Supabase yet. Create one in Admin → Stories before writing chapters.'));
      root.appendChild(pad);
      return;
    }

    // Filter Bar
    var searchInput = h('input', {
      type: 'search',
      placeholder: 'Search chapters…',
      value: viewState.search,
      'aria-label': 'Search chapters'
    });
    searchInput.addEventListener('input', function () {
      viewState.search = searchInput.value;
      renderTableBodyOnly();
    });

    var sortSelect = h('select', {
      className: 'studio-select',
      'aria-label': 'Sort chapters',
      style: { width: 'auto', minHeight: '34px', fontSize: '12px' },
      onChange: function (ev) {
        st.dashboardSort = ev.target.value;
        st.storageSet(st.KEYS.chapterSort, st.dashboardSort);
        renderTableBodyOnly();
      }
    },
      h('option', { value: 'chapter-desc', selected: st.dashboardSort === 'chapter-desc' }, 'Chapter ↓'),
      h('option', { value: 'chapter-asc', selected: st.dashboardSort === 'chapter-asc' }, 'Chapter ↑'),
      h('option', { value: 'newest', selected: st.dashboardSort === 'newest' }, 'Recently updated'),
      h('option', { value: 'oldest', selected: st.dashboardSort === 'oldest' }, 'Oldest updated')
    );

    var filterSeg = h('div', { className: 'studio-seg compact', role: 'tablist', 'aria-label': 'Filter chapters' },
      [
        ['all', 'All'],
        ['published', 'Published'],
        ['drafts', 'Drafts'],
        ['nsfw', 'NSFW']
      ].map(function (item) {
        return h('button', {
          type: 'button',
          role: 'tab',
          className: viewState.filter === item[0] ? 'is-active' : '',
          'aria-selected': String(viewState.filter === item[0]),
          onClick: function () {
            viewState.filter = item[0];
            render();
          }
        }, item[1]);
      })
    );

    var filterBar = h('div', { className: 'filter-bar' },
      h('div', { className: 'filter-bar-left' }, filterSeg),
      h('div', { className: 'filter-bar-right' },
        h('div', { className: 'search-input-wrap' }, h('span', { html: svg('search', 14), style: { display: 'contents' } }), searchInput),
        sortSelect
      )
    );

    var tbody = h('tbody');
    var masterCheck = h('input', {
      type: 'checkbox',
      'aria-label': 'Select visible published chapters',
      onChange: function (ev) {
        var visiblePub = getFilteredChapters().filter(function (c) { return c.is_published; });
        if (ev.target.checked) visiblePub.forEach(function (c) { st.accessListChapterIds.add(c.id); });
        else visiblePub.forEach(function (c) { st.accessListChapterIds.delete(c.id); });
        render();
      }
    });

    function clearRowDetachers() {
      viewState.rowDetachFns = viewState.rowDetachFns || [];
      viewState.rowDetachFns.forEach(function (fn) { try { fn(); } catch (_) {} });
      viewState.rowDetachFns = [];
    }
    viewState.detachFns.push(clearRowDetachers);

    function buildRow(ch) {
      var selected = st.accessListChapterIds.has(ch.id);
      var tier = st.getTier(ch.required_tier_id);
      var tierLabel = tier ? tier.name : 'Free';
      var tierSlug = tier ? tier.slug : 'free';
      var notesCount = noteCounts.get(ch.id) || 0;

      var tierBtn = h('button', {
        type: 'button',
        className: 'tier-badge-btn',
        dataset: { tier: tierSlug },
        title: 'Change required tier'
      }, h('span', { className: 'tier-dot' }), tierLabel, h('span', { html: svg('chevronDown', 11) }));

      var tierMenu = h('div', { className: 'studio-popover', hidden: true });
      tierMenu.appendChild(h('button', {
        type: 'button',
        className: !ch.required_tier_id ? 'is-active' : '',
        onClick: function () { window.StudioUI.closeAllPopovers(); updateChapterTier(ch, null); }
      }, 'Free (Everyone)'));
      selectableTiers.forEach(function (t) {
        tierMenu.appendChild(h('button', {
          type: 'button',
          className: ch.required_tier_id === t.id ? 'is-active' : '',
          onClick: function () { window.StudioUI.closeAllPopovers(); updateChapterTier(ch, t.id); }
        }, t.name));
      });
      document.body.appendChild(tierMenu);
      var detachTier = window.StudioUI.attachPopover(tierBtn, tierMenu, { floating: true, align: 'left' });
      viewState.rowDetachFns.push(function () { detachTier(); tierMenu.remove(); });

      var check = h('input', {
        type: 'checkbox',
        checked: selected,
        disabled: !ch.is_published,
        title: ch.is_published ? 'Select for bulk actions or access list' : 'Only published chapters can be included in access lists',
        'aria-label': 'Select chapter ' + (ch.chapter_order || ''),
        onChange: function (ev) {
          if (ev.target.checked) st.accessListChapterIds.add(ch.id);
          else st.accessListChapterIds.delete(ch.id);
          render();
        }
      });

      var titleBtn = h('button', {
        type: 'button',
        className: 'ch-title-link',
        onClick: function () { window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(ch.id)); }
      }, ch.title || 'Untitled chapter');

      var nsfwBtn = h('button', {
        type: 'button',
        className: 'nsfw-toggle-pill',
        'aria-pressed': String(Boolean(ch.is_nsfw)),
        title: ch.is_nsfw ? 'Click to clear mature flag' : 'Click to mark mature (NSFW)',
        onClick: function () { toggleChapterNsfw(ch); }
      }, ch.is_nsfw ? 'NSFW' : 'SFW');

      var tr = h('tr', { className: (!ch.is_published ? 'is-draft-row ' : '') + (selected ? 'is-selected' : '') },
        h('td', { style: { width: '36px' } }, check),
        h('td', { className: 'col-num', style: { width: '58px' } }, ch.chapter_order != null ? String(ch.chapter_order) : '—'),
        h('td', null,
          h('div', { className: 'ch-title-cell' },
            titleBtn,
            notesCount > 0 ? h('span', { className: 'note-indicator', title: notesCount + ' chapter note' + (notesCount === 1 ? '' : 's') }, h('span', { html: svg('note', 11) }), String(notesCount)) : null
          ),
          h('div', { className: 'mobile-row-meta' },
            h('span', { className: 'status-pill', dataset: { live: String(Boolean(ch.is_published)), status: ch.is_published ? 'published' : 'draft' } }, ch.is_published ? 'Live' : 'Draft'),
            h('span', { className: 'col-num' }, Number(ch.word_count || 0).toLocaleString() + 'w')
          )
        ),
        h('td', null, h('span', { className: 'status-pill', dataset: { live: String(Boolean(ch.is_published)), status: ch.is_published ? 'published' : 'draft' } }, ch.is_published ? 'Live' : 'Draft')),
        h('td', null, tierBtn),
        h('td', null, nsfwBtn),
        h('td', { className: 'col-num col-right' }, Number(ch.word_count || 0).toLocaleString()),
        h('td', { className: 'col-date col-right' }, window.StudioUI.formatRelativeTime(ch.updated_at)),
        h('td', { className: 'col-right', style: { width: '108px' } },
          h('div', { className: 'row-hover-actions' },
            h('button', {
              type: 'button',
              className: 'icon-btn',
              title: 'Copy reader link',
              html: svg('link', 13),
              onClick: async function () {
                var url = window.StudioWriterWorkbench.buildReaderChapterUrl(ch.id);
                var ok = await window.StudioUI.copyToClipboard(url);
                window.StudioUI.toast(ok ? 'Reader link copied.' : 'Clipboard access denied.', ok ? 'success' : 'error');
              }
            }),
            h('button', {
              type: 'button',
              className: 'icon-btn',
              title: 'Open in editor',
              html: svg('editor', 13),
              onClick: function () { window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(ch.id)); }
            }),
            h('button', {
              type: 'button',
              className: 'icon-btn danger',
              title: 'Delete chapter',
              html: svg('trash', 13),
              onClick: function () { deleteChapterRow(ch); }
            })
          )
        )
      );
      return tr;
    }

    function renderTableBodyOnly() {
      clearRowDetachers();
      tbody.innerHTML = '';
      var rows = getFilteredChapters();
      if (!rows.length) {
        tbody.appendChild(h('tr', null, h('td', { colSpan: 9, style: { padding: '32px', textAlign: 'center', color: 'var(--muted)' } },
          chapters.length ? 'No chapters match this filter.' : 'No chapters yet. Click New chapter to start drafting.'
        )));
        return;
      }
      rows.forEach(function (ch) { tbody.appendChild(buildRow(ch)); });
    }

    var table = h('div', { className: 'table-shell' },
      h('table', { className: 'studio-table chapters-table' },
        h('thead', null, h('tr', null,
          h('th', { style: { width: '36px' } }, masterCheck),
          h('th', { style: { width: '58px' } }, 'Ch.'),
          h('th', null, 'Title'),
          h('th', null, 'Status'),
          h('th', null, 'Tier'),
          h('th', null, 'Rating'),
          h('th', { className: 'col-right' }, 'Words'),
          h('th', { className: 'col-right' }, 'Updated'),
          h('th', { className: 'col-right' }, 'Actions')
        )),
        tbody
      )
    );

    renderTableBodyOnly();

    var mainCol = h('div', null, filterBar, table);
    var layout = h('div', { className: 'ws-split-inspector' + (viewState.inspectorOpen ? ' has-inspector' : '') }, mainCol);
    if (viewState.inspectorOpen) layout.appendChild(buildInspector());
    pad.appendChild(layout);
    root.appendChild(pad);

    // Floating Bulk Selection Pill (.studio-bulk)
    var selectedIds = Array.from(st.accessListChapterIds).filter(function (id) { return Boolean(st.getChapter(id)); });
    if (selectedIds.length > 0) {
      var bulkTierTrigger = h('button', { type: 'button', className: 'btn ghost sm popover-trigger' }, 'Set tier', h('span', { html: svg('chevronDown', 12) }));
      var bulkTierMenu = h('div', { className: 'studio-popover', hidden: true });
      bulkTierMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); handleBulkTier(null); } }, 'Free (Everyone)'));
      selectableTiers.forEach(function (t) {
        bulkTierMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); handleBulkTier(t.id); } }, t.name));
      });
      document.body.appendChild(bulkTierMenu);
      var detachBulk = window.StudioUI.attachPopover(bulkTierTrigger, bulkTierMenu, { floating: true, align: 'left' });
      viewState.detachFns.push(function () { detachBulk(); bulkTierMenu.remove(); });

      var bulkPill = h('div', { className: 'studio-bulk is-visible', role: 'region', 'aria-label': 'Bulk chapter actions' },
        h('span', { className: 'bulk-count' }, selectedIds.length + ' selected'),
        h('span', { className: 'bulk-sep' }),
        h('button', {
          type: 'button',
          className: 'btn story sm',
          onClick: function () {
            var chosen = selectedIds.map(function (id) { return st.getChapter(id); }).filter(Boolean);
            window.StudioWriterWorkbench.copyChapterAccessList(chosen, st.tiers, story.mature_code_max_chapter || 0);
          }
        }, h('span', { html: svg('copy', 13) }), 'Copy access list'),
        h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { handleBulkNsfw(true); } }, 'Mark NSFW'),
        h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { handleBulkNsfw(false); } }, 'Clear NSFW'),
        bulkTierTrigger,
        h('button', {
          type: 'button',
          className: 'btn ghost sm',
          onClick: function () { st.accessListChapterIds.clear(); render(); }
        }, 'Clear')
      );
      root.appendChild(bulkPill);
    }
  }

  async function mount(container) {
    viewState.root = container;
    var st = window.StudioState;
    if (!st.activeStoryId && st.stories.length) {
      st.activeStoryId = st.stories[0].id;
    }
    if (st.activeStoryId && !st.chapters.length) {
      container.innerHTML = '<div class="ws-pad"><div class="studio-empty">Loading chapters…</div></div>';
      try {
        await window.StudioWriterWorkbench.loadStoryChaptersAndNotes(st.activeStoryId);
      } catch (err) {
        container.innerHTML = '<div class="ws-pad"><div class="studio-empty">' + window.StudioUI.escapeHtml((err && err.message) || 'Could not load chapters.') + '</div></div>';
        return;
      }
    }
    render();
  }

  function unmount() {
    clearDetachers();
    window.StudioUI.closeAllPopovers();
    viewState.root = null;
  }

  window.StudioRouter.registerView('writer/chapters', {
    mount: mount,
    unmount: unmount
  });
}());

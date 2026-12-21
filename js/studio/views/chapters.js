/* EvilArchives Author Studio — Writer Chapters Command Center (#/writer/chapters)
   Release Overview & Live Tier Tally Strip, Advance +N Modal, Dedicated Rearrange Mode,
   Unified Row Action & Right-Click Context Menu, Issues Tab, Schedule Modal,
   Release History Drawer (Format A/B Copy + Posting Lifecycle + Undo + Discord Controls),
   and Floating Bulk Actions Bar. */
(function () {
  'use strict';

  var viewState = {
    root: null,
    filter: 'all', // all | drafts | published | scheduled | fixed | issues
    tierFilterId: '', // '' | '__public__' | '__pass__' | tier_id
    search: '',
    drawer: '', // '' | 'history' | 'tools'
    historyFormat: 'A', // 'A' | 'B'
    selectedBatchIds: new Set(),
    arrangeMode: false,
    arrangeIds: [],
    arrangeUndo: [],
    arrangeRedo: [],
    arrangeSelectedIds: new Set(),
    arrangeFingerprint: '',
    draggedChapterId: '',
    accessKeys: [],
    keysLoaded: false,
    keysLoading: false,
    keysError: '',
    generatedCode: '',
    graceTimer: 0,
    activeContextMenu: null,
    detachFns: [],
    rowDetachFns: []
  };

  function svg(name, size) {
    return window.StudioIcons ? window.StudioIcons.svg(name, size || 14) : '';
  }

  function h() {
    return window.StudioUI.h.apply(null, arguments);
  }

  function WB() { return window.StudioWriterWorkbench; }
  function DB() { return window.StudioDB; }
  function UI() { return window.StudioUI; }

  function activeStory() {
    return window.StudioState.getActiveStory();
  }

  function clearRowDetachers() {
    viewState.rowDetachFns.forEach(function (fn) { try { fn(); } catch (_) {} });
    viewState.rowDetachFns = [];
  }

  function closeContextMenu() {
    if (viewState.activeContextMenu) {
      viewState.activeContextMenu.close();
      viewState.activeContextMenu = null;
    }
  }

  function clearDetachers() {
    clearRowDetachers();
    closeContextMenu();
    if (viewState.graceTimer) {
      clearInterval(viewState.graceTimer);
      viewState.graceTimer = 0;
    }
    viewState.detachFns.forEach(function (fn) { try { fn(); } catch (_) {} });
    viewState.detachFns = [];
  }

  async function refreshStoryData() {
    var story = activeStory();
    if (!story) return;
    await WB().loadStoryChaptersAndNotes(story.id);
    if (viewState.root) render();
  }

  function sortedCanonicalChapters() {
    return (window.StudioState.chapters || []).slice().sort(function (a, b) {
      var diff = WB().positionOf(a) - WB().positionOf(b);
      if (diff !== 0) return diff;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  function activeScheduleByChapter() {
    var map = new Map();
    (window.StudioState.chapterSchedules || []).forEach(function (s) {
      if (!s || !s.chapter_id) return;
      if (s.status === 'pending' || s.status === 'processing' || s.status === 'needs_review' || s.status === 'failed') {
        var prev = map.get(s.chapter_id);
        if (!prev || s.status === 'pending' || s.status === 'needs_review') {
          map.set(s.chapter_id, s);
        }
      }
    });
    return map;
  }

  function unpostedBatches() {
    return (window.StudioState.releaseBatches || []).filter(function (b) {
      return b && !b.reverted_at && b.batch_type !== 'undo' && b.batch_type !== 'unpublish' && b.patreon_status !== 'posted';
    });
  }

  function computeLiveTally() {
    var st = window.StudioState;
    var chapters = sortedCanonicalChapters();
    var paidTiers = st.getPaidTiers();
    var policyWindows = (st.storyPolicy && st.storyPolicy.rules && Array.isArray(st.storyPolicy.rules.windows))
      ? st.storyPolicy.rules.windows
      : [];
    var targetByTier = new Map();
    policyWindows.forEach(function (w) {
      if (w && w.tier_id) targetByTier.set(w.tier_id, Number(w.count) || 0);
    });

    var published = chapters.filter(function (c) { return c.is_published; });
    var standardPub = published.filter(function (c) { return (c.release_behavior || 'standard') === 'standard'; });
    var bonusCount = published.filter(function (c) { return c.release_behavior === 'fixed_audience'; }).length;
    var draftCount = chapters.length - published.length;
    var passTier = WB().getWebnovelPassTier(st.tiers);

    var publicChapters = standardPub.filter(function (c) { return !c.required_tier_id && !c.is_nsfw; });
    var passChapters = standardPub.filter(function (c) {
      return passTier && c.required_tier_id === passTier.id;
    });

    var cumulative = 0;
    var topPaidId = paidTiers.length ? paidTiers[paidTiers.length - 1].id : null;
    var tierCards = paidTiers.map(function (t) {
      var list = standardPub.filter(function (c) { return c.required_tier_id === t.id; });
      cumulative += list.length;
      var first = list[0];
      var last = list[list.length - 1];
      var range = '';
      if (first && last) {
        var a = WB().displayNumberOf(first) || String(WB().positionOf(first));
        var b = WB().displayNumberOf(last) || String(WB().positionOf(last));
        range = a === b ? ('Ch. ' + a) : ('Ch. ' + a + '–' + b);
      }
      return {
        tier: t,
        count: list.length,
        target: targetByTier.has(t.id) ? targetByTier.get(t.id) : null,
        isSurplus: t.id === topPaidId,
        cumulativeAdvance: cumulative,
        range: range
      };
    });

    var nextSchedule = (st.chapterSchedules || [])
      .filter(function (s) { return s && s.status === 'pending' && Date.parse(s.release_at) > Date.now(); })
      .sort(function (a, b) { return Date.parse(a.release_at) - Date.parse(b.release_at); })[0] || null;

    return {
      total: chapters.length,
      publishedCount: published.length,
      draftCount: draftCount,
      bonusCount: bonusCount,
      publicCount: publicChapters.length,
      passCount: passChapters.length,
      tierCards: tierCards,
      nextSchedule: nextSchedule
    };
  }

  function noteCountByChapter() {
    var map = new Map();
    (window.StudioState.scratchpads || []).forEach(function (n) {
      if (!n.chapter_id) return;
      map.set(n.chapter_id, (map.get(n.chapter_id) || 0) + 1);
    });
    return map;
  }

  function getFilteredChapters(issueMap, schedMap) {
    var st = window.StudioState;
    if (viewState.arrangeMode) {
      var byId = new Map((st.chapters || []).map(function (c) { return [c.id, c]; }));
      return viewState.arrangeIds.map(function (id) { return byId.get(id); }).filter(Boolean);
    }

    var q = viewState.search.trim().toLowerCase();
    var passTier = WB().getWebnovelPassTier(st.tiers);

    var list = (st.chapters || []).filter(function (ch) {
      if (viewState.filter === 'published' && !ch.is_published) return false;
      if (viewState.filter === 'drafts' && ch.is_published) return false;
      if (viewState.filter === 'fixed' && ch.release_behavior !== 'fixed_audience') return false;
      if (viewState.filter === 'scheduled' && !schedMap.has(ch.id)) return false;
      if (viewState.filter === 'issues' && !(issueMap && issueMap.has(ch.id))) return false;

      if (viewState.tierFilterId === '__public__') {
        if (ch.required_tier_id || ch.is_nsfw) return false;
      } else if (viewState.tierFilterId === '__pass__') {
        if (!passTier || ch.required_tier_id !== passTier.id) return false;
      } else if (viewState.tierFilterId) {
        if (ch.required_tier_id !== viewState.tierFilterId) return false;
      }

      if (q) {
        var hay = ('#' + WB().positionOf(ch) + ' chapter ' + WB().displayNumberOf(ch) + ' ' + (ch.title || '')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    var sort = st.dashboardSort || 'chapter-asc';
    list.sort(function (a, b) {
      if (sort === 'chapter-desc') return WB().positionOf(b) - WB().positionOf(a);
      if (sort === 'newest') return Date.parse(b.updated_at || 0) - Date.parse(a.updated_at || 0);
      if (sort === 'oldest') return Date.parse(a.updated_at || 0) - Date.parse(b.updated_at || 0);
      return WB().positionOf(a) - WB().positionOf(b);
    });
    return list;
  }

  // --------------------------------------------------------------------------
  // Chapter Creation, Duplication, Unpublish, Audience Change & Deletion
  // --------------------------------------------------------------------------
  async function createNewChapter() {
    var st = window.StudioState;
    var story = activeStory();
    if (!story) return UI().toast('Select or create a story first.', 'warn');
    if (st.saveOutcomeUncertain) return UI().toast('Save unconfirmed — reload Studio before creating chapters.', 'error');
    if (st.chapterCreateInFlight) return;

    st.chapterCreateInFlight = true;
    render();
    try {
      var chapters = sortedCanonicalChapters();
      var maxPos = chapters.reduce(function (m, c) { return Math.max(m, WB().positionOf(c)); }, 0);
      var maxNum = chapters.reduce(function (m, c) {
        var n = parseInt(WB().displayNumberOf(c), 10);
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, maxPos);
      var nextNum = maxNum + 1;
      var saved = await DB().saveChapter(null, {
        story_id: story.id,
        chapter_order: maxPos + 1,
        display_number: String(nextNum),
        title: 'Chapter ' + nextNum,
        content: '',
        is_published: false,
        is_nsfw: false,
        release_behavior: 'standard',
        required_tier_id: null
      });
      await refreshStoryData();
      UI().toast('Created draft Chapter ' + nextNum + '.', 'success');
      window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(saved.id));
    } catch (err) {
      UI().toast((err && err.message) || 'Could not create chapter.', 'error');
    } finally {
      st.chapterCreateInFlight = false;
      if (viewState.root) render();
    }
  }

  async function duplicateAsDraft(chapter) {
    var st = window.StudioState;
    var story = activeStory();
    if (!story || !chapter) return;
    if (st.saveOutcomeUncertain) return UI().toast('Save unconfirmed — reload Studio first.', 'error');
    if (st.duplicateInFlight) return;
    st.duplicateInFlight = true;
    try {
      var fp = await DB().computeStoryReleaseFingerprint(story.id);
      var res = await DB().insertChapterAtPosition(
        story.id,
        chapter.id,
        'after',
        (chapter.title || 'Untitled') + ' (Copy)',
        fp,
        null,
        {
          content: chapter.content || '',
          is_nsfw: Boolean(chapter.is_nsfw),
          release_behavior: chapter.release_behavior || 'standard',
          required_tier_id: chapter.required_tier_id || null
        }
      );
      if (!res || res.ok === false) throw new Error((res && res.message) || 'Could not duplicate chapter.');
      await refreshStoryData();
      UI().toast('Duplicated as draft at position #' + res.reading_position + '.', 'success');
    } catch (err) {
      UI().toast((err && err.message) || 'Could not duplicate chapter.', 'error');
    } finally {
      st.duplicateInFlight = false;
    }
  }

  async function unpublishChapterIds(chapterIds) {
    var st = window.StudioState;
    var story = activeStory();
    if (!story) return;
    if (st.saveOutcomeUncertain) return UI().toast('Save unconfirmed — reload Studio first.', 'error');
    var pubIds = (chapterIds || []).filter(function (id) {
      var c = st.getChapter(id);
      return c && c.is_published;
    });
    if (!pubIds.length) return UI().toast('No published chapters selected to unpublish.', 'warn');
    var single = pubIds.length === 1 ? st.getChapter(pubIds[0]) : null;
    var ok = await UI().confirm({
      title: single ? 'Unpublish chapter?' : 'Unpublish ' + pubIds.length + ' chapters?',
      message: single
        ? 'Revert "' + WB().formatChapterDisplayTitle(single) + '" to Draft? Readers will see "temporarily unavailable", pending schedules will cancel, unread alerts & queued emails will be withdrawn, and any Discord announcement will be canceled or retracted.'
        : 'Revert ' + pubIds.length + ' published chapters to Draft? Pending schedules, unread alerts, queued emails, and linked Discord announcements will be withdrawn or updated.',
      confirmLabel: 'Unpublish',
      danger: true
    });
    if (!ok) return;
    try {
      var res = await DB().unpublishChapters(story.id, pubIds);
      if (!res || res.ok === false) throw new Error((res && res.message) || 'Unpublish failed.');
      await refreshStoryData();
      var extra = [];
      if (res.canceled_schedules_count) extra.push(res.canceled_schedules_count + ' schedule(s) canceled');
      if (res.flagged_discord_count) extra.push('Discord retract queued');
      if (Array.isArray(res.warnings) && res.warnings.length) extra.push(res.warnings.length + ' draft-gap warning(s)');
      UI().toast('Unpublished ' + (res.unpublished_count || pubIds.length) + ' chapter(s).' + (extra.length ? ' ' + extra.join(' · ') + '.' : ''), 'info', 4800);
    } catch (err) {
      UI().toast((err && err.message) || 'Could not unpublish chapter(s).', 'error');
    }
  }

  async function applyManualChanges(changes, opts) {
    var options = opts || {};
    var st = window.StudioState;
    var story = activeStory();
    if (!story || !Array.isArray(changes) || !changes.length) return null;
    if (st.saveOutcomeUncertain) {
      UI().toast('Save unconfirmed — reload Studio first.', 'error');
      return null;
    }
    if (st.saveInFlight || st.tierUpdateInFlight) {
      UI().toast('Another chapter update is in progress.', 'warn');
      return null;
    }
    st.tierUpdateInFlight = true;
    try {
      var req = {
        mode: 'manual',
        changes: changes,
        announce_discord: Boolean(options.announceDiscord),
        cancel_conflicting_schedules: Boolean(options.cancelConflictingSchedules),
        summary_label: options.summaryLabel || undefined
      };
      var preview = await DB().previewChapterRelease(story.id, req);
      if (!preview || preview.ok === false) {
        var msg = (preview && preview.blocking_conflicts && preview.blocking_conflicts[0] && preview.blocking_conflicts[0].message)
          || 'Change blocked by release rules.';
        UI().toast(msg, 'error', 5200);
        return null;
      }
      if (Array.isArray(preview.conflicting_schedules) && preview.conflicting_schedules.length && !options.cancelConflictingSchedules) {
        var cancelConfirm = await UI().confirm({
          title: 'Conflicting pending schedule',
          message: preview.conflicting_schedules.length + ' pending schedule(s) target the affected chapter(s). Cancel those pending schedule(s) and apply this change now?',
          confirmLabel: 'Apply & cancel schedule(s)',
          cancelLabel: 'Keep schedule (mark needs_review)'
        });
        req.cancel_conflicting_schedules = Boolean(cancelConfirm);
      }
      var res = await DB().applyChapterReleaseBatch(story.id, req, preview.state_fingerprint);
      if (res && res.error === 'stale_preview') {
        UI().toast('Chapter state changed in another tab — refreshed. Please retry.', 'warn', 4500);
        await refreshStoryData();
        return null;
      }
      if (!res || res.ok === false) {
        throw new Error((res && res.message) || 'Could not apply manual change.');
      }
      await refreshStoryData();
      if (options.toast) UI().toast(options.toast, 'success');
      return res;
    } catch (err) {
      UI().toast((err && err.message) || 'Could not update chapter access.', 'error', 4800);
      return null;
    } finally {
      st.tierUpdateInFlight = false;
      if (viewState.root) render();
    }
  }

  function openChangeAudienceModal(chapters) {
    var list = Array.isArray(chapters) ? chapters : [chapters];
    if (!list.length) return;
    var st = window.StudioState;
    var anyNsfw = list.some(function (c) { return Boolean(c.is_nsfw); });
    var allNsfw = list.every(function (c) { return Boolean(c.is_nsfw); });
    var first = list[0];

    var nsfwCheck = h('input', { type: 'checkbox', checked: allNsfw });
    var tierSelect = h('select', { className: 'studio-select' });
    var fixedCheck = h('input', { type: 'checkbox', checked: first.release_behavior === 'fixed_audience' });
    var discordCheck = h('input', { type: 'checkbox', checked: false });
    var nsfwNote = h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '11.5px' } });

    function populateTiers() {
      var enforceNsfw = list.length === 1 ? nsfwCheck.checked : (nsfwCheck.checked || anyNsfw);
      var opts = st.getChapterSelectableTiers(enforceNsfw);
      var currentVal = first.required_tier_id || '';
      tierSelect.innerHTML = '';
      opts.forEach(function (t) {
        var v = t.id || '';
        tierSelect.appendChild(h('option', { value: v, selected: v === currentVal }, t.displayLabel || t.name));
      });
      nsfwNote.textContent = enforceNsfw
        ? 'Mature (18+) floor enforced: Public (Free) is hidden; minimum audience is Mature Access Pass (rank 5).'
        : 'Regular chapters can be set to Public (Free) or any active paid tier.';
    }

    nsfwCheck.addEventListener('change', populateTiers);
    populateTiers();

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12.5px' } },
        list.length === 1
          ? ('Audited manual audience change for "' + WB().formatChapterDisplayTitle(first) + '".')
          : ('Audited manual audience change for ' + list.length + ' selected chapters.')
      ),
      h('label', { className: 'field-label' }, 'Minimum audience', tierSelect),
      list.length === 1
        ? h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, nsfwCheck, 'Mature (18+)')
        : null,
      list.length === 1
        ? h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, fixedCheck, 'Fixed audience (exclude from automatic advancement)')
        : null,
      h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, discordCheck, 'Queue Discord announcement if access opens'),
      nsfwNote
    );

    UI().openModal({
      title: 'Change audience',
      bodyNode: body,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              var tierId = tierSelect.value || null;
              var changes = list.map(function (c) {
                var item = { chapter_id: c.id, required_tier_id: tierId };
                if (list.length === 1) {
                  item.is_nsfw = nsfwCheck.checked;
                  item.release_behavior = fixedCheck.checked ? 'fixed_audience' : 'standard';
                }
                return item;
              });
              finish(true);
              await applyManualChanges(changes, {
                announceDiscord: discordCheck.checked,
                toast: 'Audience updated.'
              });
            }
          }, 'Apply change');
        }
      ]
    });
  }

  async function deleteChapterRow(chapter) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) return UI().toast('Save unconfirmed — reload Studio before deleting chapters.', 'error');
    var ok = await UI().confirm({
      title: 'Delete chapter permanently',
      message: 'Permanently destroy "' + WB().formatChapterDisplayTitle(chapter) + '"? Prose, comments, and schedules will be deleted forever. Use Unpublish instead if you only want to hide it from readers.',
      confirmLabel: 'Delete permanently',
      danger: true
    });
    if (!ok) return;
    try {
      // If published, unpublish first to retract/cancel any active Discord announcement cleanly
      if (chapter.is_published && activeStory()) {
        await DB().unpublishChapters(activeStory().id, [chapter.id]).catch(function () {});
      }
      await DB().deleteChapter(chapter.id);
      st.accessListChapterIds.delete(chapter.id);
      st.openTabIds = st.openTabIds.filter(function (id) { return id !== chapter.id; });
      if (st.activeChapterId === chapter.id) st.activeChapterId = '';
      await refreshStoryData();
      UI().toast('Chapter deleted permanently.', 'info');
    } catch (err) {
      UI().toast((err && err.message) || 'Could not delete chapter.', 'error');
    }
  }

  // --------------------------------------------------------------------------
  // Advance +N Modal (Set-Containment Preview: Reader Gains vs Chapter Movements)
  // --------------------------------------------------------------------------
  function openAdvanceModal() {
    var story = activeStory();
    var st = window.StudioState;
    if (!story) return;
    if (st.saveOutcomeUncertain) return UI().toast('Save unconfirmed — reload Studio first.', 'error');

    var paidTiers = st.getPaidTiers();
    var reqState = {
      mode: 'advance',
      advance_scope: 'all',
      steps: 1,
      shortfall_policy: 'preserve_gaps',
      allow_hierarchy_expansion: false,
      allow_reading_gap: false,
      announce_discord: true,
      cancel_conflicting_schedules: true,
      custom_deltas: { baseline: 1 }
    };
    paidTiers.slice(0, -1).forEach(function (t) { reqState.custom_deltas[t.slug] = 1; });

    var previewTab = 'gains'; // 'gains' | 'movements'
    var previewData = null;
    var previewLoading = false;
    var previewError = '';
    var commitIdemKey = DB().makeUniqueId();
    var previewSeq = 0;

    var controlsWrap = h('div', { className: 'release-controls-grid' });
    var previewSlot = h('div', { className: 'release-preview-slot' });
    var applyBtn = h('button', { type: 'button', className: 'btn story sm', disabled: true }, 'Apply release');

    function buildRequestPayload() {
      var p = {
        mode: 'advance',
        advance_scope: reqState.advance_scope,
        steps: reqState.steps,
        shortfall_policy: reqState.shortfall_policy,
        allow_hierarchy_expansion: reqState.allow_hierarchy_expansion,
        allow_reading_gap: reqState.allow_reading_gap,
        announce_discord: reqState.announce_discord,
        cancel_conflicting_schedules: reqState.cancel_conflicting_schedules
      };
      if (reqState.advance_scope === 'custom') {
        p.custom_deltas = Object.assign({}, reqState.custom_deltas);
      }
      return p;
    }

    async function runPreview() {
      var seq = ++previewSeq;
      commitIdemKey = DB().makeUniqueId();
      previewLoading = true;
      previewError = '';
      renderPreviewArea();
      try {
        var res = await DB().previewChapterRelease(story.id, buildRequestPayload());
        if (seq !== previewSeq) return;
        previewData = res;
      } catch (err) {
        if (seq !== previewSeq) return;
        previewData = null;
        previewError = (err && err.message) || 'Could not preview advancement.';
      } finally {
        if (seq === previewSeq) {
          previewLoading = false;
          renderPreviewArea();
        }
      }
    }

    function renderControls() {
      controlsWrap.innerHTML = '';
      var scopeSeg = h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Advancement scope' },
        [
          ['all', 'All audiences'],
          ['paid_only', 'Paid subscribers only'],
          ['custom', 'Custom']
        ].map(function (item) {
          return h('button', {
            type: 'button',
            className: reqState.advance_scope === item[0] ? 'is-active' : '',
            onClick: function () {
              reqState.advance_scope = item[0];
              reqState.allow_hierarchy_expansion = false;
              renderControls();
              runPreview();
            }
          }, item[1]);
        })
      );

      var stepControl = reqState.advance_scope !== 'custom'
        ? h('div', { className: 'stepper-row' },
            h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, 'Steps'),
            h('button', {
              type: 'button', className: 'btn ghost sm',
              onClick: function () { reqState.steps = Math.max(1, reqState.steps - 1); renderControls(); runPreview(); }
            }, '−'),
            h('span', { className: 'studio-mono', style: { minWidth: '34px', textAlign: 'center', fontWeight: '700', color: 'var(--brand)' } }, '+' + reqState.steps),
            h('button', {
              type: 'button', className: 'btn ghost sm',
              onClick: function () { reqState.steps = Math.min(20, reqState.steps + 1); renderControls(); runPreview(); }
            }, '+')
          )
        : null;

      var customGrid = null;
      if (reqState.advance_scope === 'custom') {
        var rows = [{ key: 'baseline', label: 'Public / Mature Pass (Baseline)' }].concat(
          paidTiers.slice(0, -1).map(function (t) { return { key: t.slug, label: t.name }; })
        );
        customGrid = h('div', { className: 'custom-delta-grid' }, rows.map(function (r) {
          var val = Number(reqState.custom_deltas[r.key] || 0);
          return h('label', { className: 'custom-delta-item' },
            h('span', null, r.label),
            h('input', {
              type: 'number', min: '0', max: '20', className: 'studio-input', value: String(val),
              onChange: function (ev) {
                reqState.custom_deltas[r.key] = Math.max(0, parseInt(ev.target.value, 10) || 0);
                reqState.allow_hierarchy_expansion = false;
                runPreview();
              }
            })
          );
        }));
      }

      var shortfallSelect = h('select', {
        className: 'studio-select',
        style: { width: 'auto', minHeight: '32px', fontSize: '12px' },
        onChange: function (ev) {
          reqState.shortfall_policy = ev.target.value;
          runPreview();
        }
      },
        h('option', { value: 'preserve_gaps', selected: reqState.shortfall_policy === 'preserve_gaps' }, 'Shortfall: Preserve gaps (default)'),
        h('option', { value: 'max_available', selected: reqState.shortfall_policy === 'max_available' }, 'Shortfall: Max available per tier')
      );

      var discordToggle = h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12px', cursor: 'pointer' } },
        h('input', {
          type: 'checkbox', checked: reqState.announce_discord,
          onChange: function (ev) { reqState.announce_discord = ev.target.checked; }
        }),
        'Queue Discord announcement (with grace window)'
      );

      controlsWrap.appendChild(h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } }, scopeSeg, stepControl));
      if (customGrid) controlsWrap.appendChild(customGrid);
      controlsWrap.appendChild(h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } }, shortfallSelect, discordToggle));
    }

    function renderPreviewArea() {
      previewSlot.innerHTML = '';
      if (previewLoading) {
        applyBtn.disabled = true;
        previewSlot.appendChild(h('div', { className: 'studio-empty', style: { padding: '24px' } }, 'Simulating set-containment release…'));
        return;
      }
      if (previewError) {
        applyBtn.disabled = true;
        previewSlot.appendChild(h('div', { className: 'warn-banner' }, previewError));
        return;
      }
      if (!previewData) {
        applyBtn.disabled = true;
        return;
      }

      var blocking = Array.isArray(previewData.blocking_conflicts) ? previewData.blocking_conflicts : [];
      var warnings = Array.isArray(previewData.warnings) ? previewData.warnings : [];
      var gains = Array.isArray(previewData.reader_gains) ? previewData.reader_gains : [];
      var movements = Array.isArray(previewData.chapter_movements) ? previewData.chapter_movements : [];
      var schedConflicts = Array.isArray(previewData.conflicting_schedules) ? previewData.conflicting_schedules : [];

      applyBtn.disabled = !previewData.can_apply;
      applyBtn.textContent = movements.length ? ('Apply release (' + movements.length + ' chapters)') : 'No changes to apply';

      // Blocking conflicts with interactive resolution actions
      blocking.forEach(function (blk) {
        var actionBtn = null;
        if (blk.code === 'hierarchy_inversion') {
          actionBtn = h('button', {
            type: 'button', className: 'btn gold sm',
            onClick: function () { reqState.allow_hierarchy_expansion = true; runPreview(); }
          }, 'Accept expanded higher-tier access');
        } else if (blk.code === 'reading_order_inversion') {
          actionBtn = h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () { reqState.allow_reading_gap = true; runPreview(); }
          }, 'Allow reading-order gap');
        }
        previewSlot.appendChild(h('div', { className: 'release-alert is-blocking' },
          h('div', null, h('strong', null, 'Blocked: '), blk.message || blk.code),
          actionBtn
        ));
      });

      // Warnings (multi-boundary, shortfall, draft gaps, zero-width)
      warnings.forEach(function (w) {
        previewSlot.appendChild(h('div', { className: 'release-alert is-warn' }, w.message || w.code));
      });

      // Conflicting pending schedules banner
      if (schedConflicts.length) {
        previewSlot.appendChild(h('div', { className: 'release-alert is-warn' },
          h('div', null, schedConflicts.length + ' pending schedule(s) target chapters moved in this release.'),
          h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' } },
            h('input', {
              type: 'checkbox', checked: reqState.cancel_conflicting_schedules,
              onChange: function (ev) { reqState.cancel_conflicting_schedules = ev.target.checked; }
            }),
            'Cancel conflicting schedule(s) on apply'
          )
        ));
      }

      // Preview tabs: Reader gains (Format A) vs Chapter movements
      var tabs = h('div', { className: 'studio-seg compact', role: 'tablist' },
        h('button', {
          type: 'button', role: 'tab', className: previewTab === 'gains' ? 'is-active' : '',
          onClick: function () { previewTab = 'gains'; renderPreviewArea(); }
        }, 'Reader gains (' + gains.reduce(function (s, g) { return s + (g.chapter_count || 0); }, 0) + ')'),
        h('button', {
          type: 'button', role: 'tab', className: previewTab === 'movements' ? 'is-active' : '',
          onClick: function () { previewTab = 'movements'; renderPreviewArea(); }
        }, 'Chapter movements (' + movements.length + ')')
      );
      previewSlot.appendChild(tabs);

      if (!movements.length) {
        previewSlot.appendChild(h('div', { className: 'studio-empty', style: { padding: '20px' } }, 'No chapters would move under these settings.'));
        return;
      }

      if (previewTab === 'gains') {
        previewSlot.appendChild(h('div', { className: 'preview-list' }, gains.map(function (g) {
          return h('div', { className: 'preview-group-card' },
            h('div', { className: 'preview-group-head' },
              h('strong', null, g.audience_name),
              h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11.5px' } }, '+' + g.chapter_count + ' new')
            ),
            h('ul', { className: 'preview-group-items' }, (g.chapters || []).map(function (c) {
              var multi = (Number(c.boundaries_crossed) || 0) >= 2;
              return h('li', null,
                h('span', null, (c.display_number ? ('Ch. ' + c.display_number + ' · ') : '') + (c.title || '')),
                h('span', { className: 'preview-item-tags' },
                  c.is_nsfw ? h('span', { className: 'status-pill', dataset: { status: 'revoked' } }, '18+') : null,
                  multi ? h('span', { className: 'boundary-pill' }, c.boundaries_crossed + '× boundaries') : null
                )
              );
            }))
          );
        })));
      } else {
        previewSlot.appendChild(h('div', { className: 'preview-list' }, movements.map(function (m) {
          var multi = (Number(m.boundaries_crossed) || 0) >= 2;
          return h('div', { className: 'preview-move-row' },
            h('div', { style: { minWidth: 0 } },
              h('div', { style: { fontWeight: '600', color: 'var(--text)' } },
                (m.display_number ? ('Ch. ' + m.display_number + ' · ') : ('#' + m.reading_position + ' · ')) + (m.title || '')
              ),
              h('div', { className: 'studio-muted', style: { fontSize: '11.5px' } },
                m.from_tier_name + ' → ' + m.to_tier_name + (m.is_nsfw ? ' · Mature (18+)' : '')
              )
            ),
            multi ? h('span', { className: 'boundary-pill' }, m.boundaries_crossed + '× boundaries') : null
          );
        })));
      }
    }

    var body = h('div', { style: { display: 'grid', gap: '14px' } }, controlsWrap, previewSlot);
    renderControls();
    runPreview();

    UI().openModal({
      title: 'Advance chapter ladder',
      wide: true,
      bodyNode: body,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          applyBtn.addEventListener('click', async function () {
            if (!previewData || !previewData.can_apply) return;
            applyBtn.disabled = true;
            applyBtn.textContent = 'Applying…';
            try {
              var res = await DB().applyChapterReleaseBatch(
                story.id,
                buildRequestPayload(),
                previewData.state_fingerprint,
                commitIdemKey
              );
              if (res && res.error === 'stale_preview') {
                UI().toast('Story chapters changed while this modal was open — preview refreshed. Review and click Apply again.', 'warn', 5200);
                previewData = res.fresh_preview || null;
                commitIdemKey = DB().makeUniqueId();
                renderPreviewArea();
                return;
              }
              if (!res || res.ok === false) {
                throw new Error((res && res.message) || 'Could not apply release batch.');
              }
              finish(true);
              await refreshStoryData();
              WB().showReleaseReceiptModal(res, story, { onRefresh: refreshStoryData });
            } catch (err) {
              UI().toast((err && err.message) || 'Release failed.', 'error', 5200);
              renderPreviewArea();
            }
          });
          return applyBtn;
        }
      ]
    });
  }

  // --------------------------------------------------------------------------
  // Dedicated Rearrange Mode (Drag-Drop, Move Together, Undo/Redo, Renumbering)
  // --------------------------------------------------------------------------
  async function enterArrangeMode() {
    var story = activeStory();
    if (!story) return;
    if (window.StudioState.saveOutcomeUncertain) return UI().toast('Save unconfirmed — reload Studio first.', 'error');
    var ordered = sortedCanonicalChapters();
    viewState.arrangeMode = true;
    window.StudioState.arrangeMode = true;
    viewState.arrangeIds = ordered.map(function (c) { return c.id; });
    viewState.arrangeUndo = [];
    viewState.arrangeRedo = [];
    viewState.arrangeSelectedIds = new Set();
    viewState.arrangeFingerprint = await DB().computeStoryReleaseFingerprint(story.id).catch(function () { return ''; });
    render();
  }

  function arrangeIsDirty() {
    var original = sortedCanonicalChapters().map(function (c) { return c.id; });
    if (original.length !== viewState.arrangeIds.length) return true;
    for (var i = 0; i < original.length; i++) {
      if (original[i] !== viewState.arrangeIds[i]) return true;
    }
    return false;
  }

  function pushArrangeOrder(nextIds) {
    if (!Array.isArray(nextIds) || nextIds.length !== viewState.arrangeIds.length) return;
    var same = true;
    for (var i = 0; i < nextIds.length; i++) {
      if (nextIds[i] !== viewState.arrangeIds[i]) { same = false; break; }
    }
    if (same) return;
    viewState.arrangeUndo.push(viewState.arrangeIds.slice());
    if (viewState.arrangeUndo.length > 50) viewState.arrangeUndo.shift();
    viewState.arrangeRedo = [];
    viewState.arrangeIds = nextIds.slice();
    render();
  }

  function arrangeUndo() {
    if (!viewState.arrangeUndo.length) return;
    viewState.arrangeRedo.push(viewState.arrangeIds.slice());
    viewState.arrangeIds = viewState.arrangeUndo.pop();
    render();
  }

  function arrangeRedo() {
    if (!viewState.arrangeRedo.length) return;
    viewState.arrangeUndo.push(viewState.arrangeIds.slice());
    viewState.arrangeIds = viewState.arrangeRedo.pop();
    render();
  }

  function arrangeMoveStep(chapterId, delta) {
    var idx = viewState.arrangeIds.indexOf(chapterId);
    if (idx < 0) return;
    var target = Math.max(0, Math.min(viewState.arrangeIds.length - 1, idx + delta));
    if (target === idx) return;
    var next = viewState.arrangeIds.slice();
    next.splice(idx, 1);
    next.splice(target, 0, chapterId);
    pushArrangeOrder(next);
  }

  async function cancelArrangeMode() {
    if (arrangeIsDirty()) {
      var ok = await UI().confirm({
        title: 'Discard unsaved order?',
        message: 'You have unsaved chapter arrangement changes. Discard them with zero database writes?',
        confirmLabel: 'Discard changes',
        danger: true
      });
      if (!ok) return;
    }
    viewState.arrangeMode = false;
    window.StudioState.arrangeMode = false;
    viewState.arrangeIds = [];
    viewState.arrangeUndo = [];
    viewState.arrangeRedo = [];
    viewState.arrangeSelectedIds.clear();
    render();
  }

  async function commitReorderIds(orderedIds, renumberMode, options, expectedFp) {
    var story = activeStory();
    if (!story) return null;
    if (window.StudioState.saveOutcomeUncertain) {
      UI().toast('Save unconfirmed — reload Studio first.', 'error');
      return null;
    }
    var fp = expectedFp || await DB().computeStoryReleaseFingerprint(story.id);
    var res = await DB().reorderStoryChapters(story.id, orderedIds, renumberMode || 'preserve', options || {}, fp);
    if (res && res.error === 'stale_preview') {
      UI().toast('Chapter order changed in another tab — reloaded latest order.', 'warn', 5000);
      await refreshStoryData();
      return res;
    }
    if (!res || res.ok === false) {
      throw new Error((res && res.message) || 'Could not save chapter order.');
    }
    await refreshStoryData();
    var notes = [];
    if (res.renumbered_count) notes.push(res.renumbered_count + ' renumbered');
    if (Array.isArray(res.reading_order_gaps) && res.reading_order_gaps.length) {
      notes.push(res.reading_order_gaps.length + ' reading-order gap(s) flagged in Issues');
    }
    if (Array.isArray(res.schedule_warnings) && res.schedule_warnings.length) {
      notes.push(res.schedule_warnings.length + ' schedule(s) marked needs_review');
    }
    UI().toast('Saved order (' + (res.moved_count || 0) + ' moved).' + (notes.length ? ' ' + notes.join(' · ') + '.' : ''), notes.length ? 'warn' : 'success', 5000);
    return res;
  }

  function openSaveOrderModal() {
    var mode = 'preserve';
    var includePublished = false;

    var modeRadios = [
      ['preserve', 'Preserve existing display numbers (Recommended for published chapters)'],
      ['from_first_affected', 'Renumber sequentially from first affected position'],
      ['entire_story', 'Renumber entire story sequentially (1..N)']
    ];
    var includePubCheck = h('input', { type: 'checkbox', checked: false, disabled: true });
    includePubCheck.addEventListener('change', function () { includePublished = includePubCheck.checked; });

    var radioGroup = h('div', { style: { display: 'grid', gap: '8px' } }, modeRadios.map(function (item) {
      var input = h('input', {
        type: 'radio', name: 'renumber-mode', value: item[0], checked: item[0] === mode,
        onChange: function () {
          mode = item[0];
          includePubCheck.disabled = mode === 'preserve';
          if (mode === 'preserve') { includePubCheck.checked = false; includePublished = false; }
        }
      });
      return h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer' } }, input, item[1]);
    }));

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12.5px' } },
        'Saving order updates canonical reading_position atomically with zero changes to chapter access, publication status, notifications, or release history.'
      ),
      radioGroup,
      h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer', paddingTop: '4px' } },
        includePubCheck,
        'Also renumber already-published chapters (unchecked = drafts & blank labels only)'
      ),
      h('div', { className: 'warn-banner', style: { margin: 0 } }, 'Chapter titles are NEVER modified by rearranging or renumbering.')
    );

    UI().openModal({
      title: 'Save chapter order',
      bodyNode: body,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Back'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              var btn = this;
              btn.disabled = true;
              btn.textContent = 'Saving…';
              try {
                var res = await commitReorderIds(viewState.arrangeIds, mode, { include_published: includePublished }, viewState.arrangeFingerprint);
                finish(true);
                if (res && res.ok) {
                  viewState.arrangeMode = false;
                  window.StudioState.arrangeMode = false;
                  viewState.arrangeIds = [];
                  viewState.arrangeUndo = [];
                  viewState.arrangeRedo = [];
                  viewState.arrangeSelectedIds.clear();
                  render();
                } else if (res && res.error === 'stale_preview') {
                  viewState.arrangeIds = sortedCanonicalChapters().map(function (c) { return c.id; });
                  viewState.arrangeFingerprint = res.current_fingerprint || '';
                  render();
                }
              } catch (err) {
                btn.disabled = false;
                btn.textContent = 'Save order';
                UI().toast((err && err.message) || 'Could not save chapter order.', 'error');
              }
            }
          }, 'Save order');
        }
      ]
    });
  }

  // --------------------------------------------------------------------------
  // Unified Chapter Row Action Menu (⋯ Button AND Right-Click Context Menu)
  // --------------------------------------------------------------------------
  function openChapterActionMenu(chapter, posOrAnchor) {
    closeContextMenu();
    UI().closeAllPopovers();
    var story = activeStory();
    var schedMap = activeScheduleByChapter();
    var existingSched = schedMap.get(chapter.id) || null;
    var isFixed = chapter.release_behavior === 'fixed_audience';

    var menu = h('div', { className: 'studio-ctx-menu chapter-ctx-menu', role: 'menu' });

    function item(label, iconName, onClick, opts) {
      var o = opts || {};
      var btn = h('button', {
        type: 'button',
        role: 'menuitem',
        className: o.danger ? 'danger' : '',
        onClick: function (ev) {
          ev.stopPropagation();
          closeContextMenu();
          onClick();
        }
      },
        iconName ? h('span', { html: svg(iconName, 13), style: { display: 'inline-flex' } }) : null,
        h('span', null, label)
      );
      menu.appendChild(btn);
    }
    function sep() { menu.appendChild(h('div', { className: 'ctx-sep' })); }
    function section(label) { menu.appendChild(h('div', { className: 'ctx-section-label' }, label)); }

    // 1. Navigation
    section('Navigation');
    item('Edit chapter', 'editor', function () {
      window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(chapter.id));
    });
    item('Open in reader', 'external', function () {
      window.open(WB().buildReaderChapterUrl(chapter.id), '_blank', 'noopener');
    });
    item('Copy link', 'link', async function () {
      var ok = await UI().copyToClipboard(WB().buildReaderChapterUrl(chapter.id));
      UI().toast(ok ? 'Reader link copied.' : 'Clipboard access denied.', ok ? 'success' : 'error');
    });

    // 2. Arrangement
    sep();
    section('Arrangement');
    item('Insert chapter before', 'plus', function () {
      WB().openInsertChapterModal(story, chapter, 'before', refreshStoryData);
    });
    item('Insert chapter after', 'plus', function () {
      WB().openInsertChapterModal(story, chapter, 'after', refreshStoryData);
    });
    item('Move chapter to…', 'sort', function () {
      WB().openMoveDestinationModal([chapter.id], sortedCanonicalChapters(), async function (nextIds) {
        if (viewState.arrangeMode) {
          pushArrangeOrder(nextIds);
        } else {
          await commitReorderIds(nextIds, 'preserve', {});
        }
      });
    });
    item('Duplicate as draft', 'copy', function () {
      duplicateAsDraft(chapter);
    });

    // 3. Access & Scheduling
    sep();
    section('Access & scheduling');
    item('Change audience…', 'access', function () {
      openChangeAudienceModal([chapter]);
    });
    item(existingSched ? 'Edit scheduled release…' : 'Schedule release…', 'refresh', function () {
      WB().openScheduleModal(story, chapter, existingSched, refreshStoryData);
    });
    item(isFixed ? 'Set standard release' : 'Set fixed audience', 'lock', function () {
      applyManualChanges([{
        chapter_id: chapter.id,
        release_behavior: isFixed ? 'standard' : 'fixed_audience'
      }], {
        toast: isFixed ? 'Set to standard progression.' : 'Marked as fixed audience (bonus).'
      });
    });

    // 4. Publication
    sep();
    if (chapter.is_published) {
      item('Unpublish (revert to draft)', 'eyeOff', function () {
        unpublishChapterIds([chapter.id]);
      });
    } else {
      item('Publish…', 'send', function () {
        window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(chapter.id));
        UI().toast('Review and click Publish in the Editor to choose audience & cascade.', 'info', 3600);
      });
    }

    // 5. Destructive (visually separated)
    sep();
    item('Delete permanently', 'trash', function () {
      deleteChapterRow(chapter);
    }, { danger: true });

    menu.style.visibility = 'hidden';
    menu.hidden = false;
    document.body.appendChild(menu);

    // Measure & clamp within viewport
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var mw = menu.offsetWidth || 236;
    var mh = menu.offsetHeight || 360;
    var left = 8;
    var top = 8;
    if (posOrAnchor && typeof posOrAnchor.x === 'number') {
      left = posOrAnchor.x;
      top = posOrAnchor.y;
    } else if (posOrAnchor && typeof posOrAnchor.getBoundingClientRect === 'function') {
      var rect = posOrAnchor.getBoundingClientRect();
      left = rect.right - mw;
      top = rect.bottom + 4;
      if (top + mh > vh - 8 && rect.top - mh - 4 > 8) top = rect.top - mh - 4;
    }
    if (left + mw > vw - 8) left = Math.max(8, vw - mw - 8);
    if (top + mh > vh - 8) top = Math.max(8, vh - mh - 8);
    menu.style.left = Math.max(8, left) + 'px';
    menu.style.top = Math.max(8, top) + 'px';
    menu.style.visibility = '';

    var triggerEl = (posOrAnchor && typeof posOrAnchor.focus === 'function') ? posOrAnchor : null;
    var onPointerDown = function (ev) {
      if (!menu.contains(ev.target)) closeContextMenu();
    };
    var onKeyDown = function (ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeContextMenu();
        if (triggerEl) try { triggerEl.focus(); } catch (_) {}
      }
    };
    var onScrollOrResize = function () { closeContextMenu(); };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);

    viewState.activeContextMenu = {
      menu: menu,
      close: function () {
        document.removeEventListener('pointerdown', onPointerDown, true);
        document.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('resize', onScrollOrResize);
        window.removeEventListener('scroll', onScrollOrResize, true);
        menu.remove();
      }
    };
  }

  // --------------------------------------------------------------------------
  // Release History Drawer (Multi-Batch Format A/B Copy, Posting Status, Undo, Discord)
  // --------------------------------------------------------------------------
  function buildReleaseHistoryDrawer() {
    var st = window.StudioState;
    var story = activeStory();
    var batches = st.releaseBatches || [];
    var latestUndoable = batches.find(function (b) { return b && !b.reverted_at && b.batch_type !== 'undo'; }) || null;

    var unposted = unpostedBatches();
    var selectedBatches = batches.filter(function (b) { return viewState.selectedBatchIds.has(b.id); });

    var formatSeg = h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Copy access list format' },
      h('button', {
        type: 'button', className: viewState.historyFormat === 'A' ? 'is-active' : '',
        onClick: function () { viewState.historyFormat = 'A'; render(); }
      }, 'Format A · New by audience'),
      h('button', {
        type: 'button', className: viewState.historyFormat === 'B' ? 'is-active' : '',
        onClick: function () { viewState.historyFormat = 'B'; render(); }
      }, 'Format B · Min access')
    );

    var copyBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      disabled: !selectedBatches.length,
      onClick: async function () {
        var result = WB().formatCombinedReleaseAccessList(selectedBatches, st.chapters || [], st.tiers || [], { format: viewState.historyFormat });
        if (!result.text) {
          UI().toast((result.warnings[0] || 'No live audience gains in the selected batch(es).'), 'warn', 4800);
          return;
        }
        var ok = await UI().copyToClipboard(result.text, result.html);
        if (!ok) return UI().toast('Clipboard access denied.', 'error');
        var gainIds = selectedBatches
          .filter(function (b) { return !b.reverted_at && b.batch_type !== 'undo' && b.batch_type !== 'unpublish'; })
          .map(function (b) { return b.id; });
        if (gainIds.length) {
          await DB().updateReleaseBatchPostingStatus(gainIds, 'copied').catch(function () {});
        }
        var warnSuffix = result.warnings.length ? (' · ' + result.warnings.join(' ')) : '';
        UI().toast('Copied Format ' + result.format + ' (' + result.entryCount + ' entries across ' + result.chapterCount + ' chapter' + (result.chapterCount === 1 ? '' : 's') + ').' + warnSuffix, result.warnings.length ? 'warn' : 'success', 5500);
        await refreshStoryData();
      }
    }, h('span', { html: svg('copy', 13) }), 'Copy access list' + (selectedBatches.length ? ' (' + selectedBatches.length + ')' : ''));

    var markPostedBtn = h('button', {
      type: 'button',
      className: 'btn gold sm',
      disabled: !selectedBatches.length,
      onClick: async function () {
        try {
          await DB().updateReleaseBatchPostingStatus(selectedBatches.map(function (b) { return b.id; }), 'posted');
          viewState.selectedBatchIds.clear();
          UI().toast('Marked ' + selectedBatches.length + ' batch(es) as posted.', 'success');
          await refreshStoryData();
        } catch (err) {
          UI().toast((err && err.message) || 'Could not mark posted.', 'error');
        }
      }
    }, 'Mark as posted');

    var selectUnpostedBtn = h('button', {
      type: 'button',
      className: 'btn ghost sm',
      disabled: !unposted.length,
      onClick: function () {
        viewState.selectedBatchIds.clear();
        unposted.forEach(function (b) { viewState.selectedBatchIds.add(b.id); });
        render();
      }
    }, 'Select all unposted (' + unposted.length + ')');

    var hasPendingGrace = false;
    var cards = batches.map(function (batch) {
      var items = Array.isArray(batch.chapter_release_batch_items) ? batch.chapter_release_batch_items : [];
      var anns = Array.isArray(batch.discord_announcements)
        ? batch.discord_announcements
        : (batch.discord_announcements ? [batch.discord_announcements] : []);
      var ann = anns[0] || null;
      var isReverted = Boolean(batch.reverted_at);
      var isGainBatch = !isReverted && batch.batch_type !== 'undo' && batch.batch_type !== 'unpublish';
      var isLatest = latestUndoable && latestUndoable.id === batch.id;
      var checked = viewState.selectedBatchIds.has(batch.id);

      var discordRow = null;
      if (ann) {
        var dStatus = ann.status || 'pending_grace';
        var chipText = 'Discord: ' + dStatus.replace('_', ' ');
        if (dStatus === 'pending_grace') {
          hasPendingGrace = true;
          chipText = 'Sending in ' + WB().formatCountdown(ann.send_after);
        } else if (dStatus === 'sent') {
          chipText = 'Discord: Sent ✓';
        } else if (dStatus === 'failed') {
          chipText = 'Discord: Failed' + (ann.last_error_code ? ' (' + ann.last_error_code + ')' : '');
        }
        var dBtns = [];
        if (dStatus === 'pending_grace' || dStatus === 'paused') {
          dBtns.push(h('button', {
            type: 'button', className: 'btn ghost sm', style: { minHeight: '24px', fontSize: '11px', padding: '0 7px' },
            onClick: function () { WB().triggerDiscordAction(ann.id, 'send_now', refreshStoryData); }
          }, 'Send now'));
          dBtns.push(h('button', {
            type: 'button', className: 'btn danger-ghost sm', style: { minHeight: '24px', fontSize: '11px', padding: '0 7px' },
            onClick: function () { WB().triggerDiscordAction(ann.id, 'cancel', refreshStoryData); }
          }, 'Cancel'));
        } else if (dStatus === 'sent' || dStatus === 'edited') {
          dBtns.push(h('button', {
            type: 'button', className: 'btn danger-ghost sm', style: { minHeight: '24px', fontSize: '11px', padding: '0 7px' },
            onClick: function () { WB().triggerDiscordAction(ann.id, 'retract', refreshStoryData); }
          }, 'Retract'));
        } else if (dStatus === 'failed' || dStatus === 'retry_wait') {
          dBtns.push(h('button', {
            type: 'button', className: 'btn gold sm', style: { minHeight: '24px', fontSize: '11px', padding: '0 7px' },
            onClick: function () { WB().triggerDiscordAction(ann.id, 'retry', refreshStoryData); }
          }, 'Retry'));
          dBtns.push(h('button', {
            type: 'button', className: 'btn ghost sm', style: { minHeight: '24px', fontSize: '11px', padding: '0 7px' },
            onClick: function () { WB().triggerDiscordAction(ann.id, 'cancel', refreshStoryData); }
          }, 'Cancel'));
        }
        discordRow = h('div', { className: 'history-discord-row' },
          h('span', {
            className: 'discord-chip',
            dataset: { state: dStatus, sendAfter: dStatus === 'pending_grace' ? ann.send_after : '' }
          }, chipText),
          h('div', { style: { display: 'inline-flex', gap: '4px' } }, dBtns)
        );
      }

      var undoBtn = isLatest
        ? h('button', {
            type: 'button',
            className: 'btn danger-ghost sm',
            style: { minHeight: '24px', fontSize: '11px', padding: '0 8px' },
            onClick: async function () {
              var ok = await UI().confirm({
                title: 'Undo latest release?',
                message: 'Revert "' + batch.summary_label + '"? Chapters will restore to their previous audience/publish state, alerts & queued emails will be withdrawn, and Discord will be canceled or retracted.',
                confirmLabel: 'Undo latest release',
                danger: true
              });
              if (!ok) return;
              try {
                var undoRes = await DB().undoChapterReleaseBatch(story.id, batch.id);
                if (!undoRes || undoRes.ok === false) {
                  UI().toast((undoRes && undoRes.message) || ('Undo refused: ' + (undoRes && undoRes.error)), 'error', 5500);
                  return;
                }
                UI().toast('Undid release (' + (undoRes.restored_count || 0) + ' chapters restored).', 'info');
                await refreshStoryData();
              } catch (err) {
                UI().toast((err && err.message) || 'Undo failed.', 'error');
              }
            }
          }, 'Undo latest')
        : null;

      return h('div', { className: 'history-batch-card' + (isReverted ? ' is-reverted' : '') + (checked ? ' is-selected' : '') },
        h('div', { className: 'history-batch-top' },
          h('label', { style: { display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer', flex: '1', minWidth: 0 } },
            h('input', {
              type: 'checkbox',
              checked: checked,
              disabled: !isGainBatch,
              onChange: function (ev) {
                if (ev.target.checked) viewState.selectedBatchIds.add(batch.id);
                else viewState.selectedBatchIds.delete(batch.id);
                render();
              }
            }),
            h('div', { style: { display: 'grid', gap: '2px', minWidth: 0 } },
              h('strong', { style: { fontSize: '12.5px', color: 'var(--text)' } }, batch.summary_label || batch.batch_type),
              h('span', { className: 'studio-muted', style: { fontSize: '11px' } },
                UI().formatRelativeTime(batch.created_at) + ' · ' + items.length + ' item' + (items.length === 1 ? '' : 's') + ' · ' + batch.batch_type
              )
            )
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
            isReverted ? h('span', { className: 'status-pill', dataset: { status: 'revoked' } }, 'Undone') : null,
            isGainBatch ? h('span', {
              className: 'status-pill',
              dataset: { status: batch.patreon_status === 'posted' ? 'published' : (batch.patreon_status === 'copied' ? 'active' : 'draft') }
            }, batch.patreon_status === 'posted' ? 'Posted' : (batch.patreon_status === 'copied' ? 'Copied' : 'Not posted')) : null,
            undoBtn
          )
        ),
        discordRow
      );
    });

    if (hasPendingGrace) {
      viewState.graceTimer = setInterval(function () {
        if (!viewState.root) return;
        viewState.root.querySelectorAll('.discord-chip[data-send-after]').forEach(function (el) {
          var target = el.dataset.sendAfter;
          if (!target) return;
          el.textContent = 'Sending in ' + WB().formatCountdown(target);
        });
      }, 1000);
    }

    return h('aside', { className: 'docked-inspector release-history-drawer', 'aria-label': 'Release history' },
      h('div', { className: 'inspector-head' },
        h('h2', null, 'Release history'),
        h('button', {
          type: 'button', className: 'icon-btn', 'aria-label': 'Close release history', html: svg('close', 14),
          onClick: function () { viewState.drawer = ''; render(); }
        })
      ),
      h('div', { className: 'inspector-section' },
        formatSeg,
        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, selectUnpostedBtn, copyBtn, markPostedBtn)
      ),
      h('div', { className: 'history-batch-list' },
        cards.length ? cards : h('div', { className: 'studio-empty', style: { padding: '24px 12px' } }, 'No release batches recorded yet.')
      )
    );
  }

  // --------------------------------------------------------------------------
  // Secondary Tools Drawer (Lifetime Pass Keys, Test Account, Censorship)
  // --------------------------------------------------------------------------
  async function loadAccessKeys() {
    if (viewState.keysLoading) return;
    var passTier = WB().getWebnovelPassTier();
    if (!passTier) {
      viewState.accessKeys = [];
      viewState.keysError = 'The Mature Access Pass tier (webnovel-pass) is not configured.';
      viewState.keysLoaded = true;
      return;
    }
    viewState.keysLoading = true;
    viewState.keysError = '';
    try {
      viewState.accessKeys = await DB().listAccessKeys(passTier.id);
      viewState.keysLoaded = true;
    } catch (err) {
      viewState.keysError = (err && err.message) || 'Could not load access codes.';
    } finally {
      viewState.keysLoading = false;
    }
  }

  function buildToolsDrawer() {
    var st = window.StudioState;
    var maxUsesInput = h('input', { type: 'number', min: '1', className: 'studio-input', value: '1', style: { width: '74px' } });
    var genBtn = h('button', {
      type: 'button', className: 'btn sm gold',
      onClick: async function () {
        if (st.saveOutcomeUncertain) return UI().toast('Save unconfirmed — reload Studio first.', 'error');
        try {
          var created = await WB().generateMaturePassCode({ max_uses: Math.max(1, parseInt(maxUsesInput.value, 10) || 1) });
          viewState.generatedCode = created.code;
          await loadAccessKeys();
          UI().toast('Code generated — copy it now (only the hash is stored).', 'success', 4500);
          render();
        } catch (err) {
          UI().toast((err && err.message) || 'Could not generate access code.', 'error');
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
            type: 'button', className: 'btn sm story',
            onClick: async function () {
              await UI().copyToClipboard(viewState.generatedCode);
              UI().toast('Copied code ' + viewState.generatedCode, 'success');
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
            type: 'button', className: 'btn danger-ghost sm', style: { minHeight: '26px', padding: '2px 8px', fontSize: '11px' },
            onClick: async function () {
              var ok = await UI().confirm({
                title: 'Revoke access code',
                message: 'Revoke code ' + (key.key_prefix || '') + '••••?',
                confirmLabel: 'Revoke', danger: true
              });
              if (!ok) return;
              try {
                await DB().revokeAccessKey(key.id, key.tier_id);
                await loadAccessKeys();
                UI().toast('Code revoked.', 'info');
                render();
              } catch (err) {
                UI().toast((err && err.message) || 'Could not revoke code.', 'error');
              }
            }
          }, 'Revoke') : h('span', { className: 'status-pill', dataset: { status: 'revoked' } }, 'Revoked')
        ));
      });
    }

    return h('aside', { className: 'docked-inspector', 'aria-label': 'Access codes and tools' },
      h('div', { className: 'inspector-head' },
        h('h2', null, 'Pass codes & tools'),
        h('button', {
          type: 'button', className: 'icon-btn', 'aria-label': 'Close panel', html: svg('close', 14),
          onClick: function () { viewState.drawer = ''; render(); }
        })
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Lifetime Mature Access Pass codes'),
        h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '11.5px' } }, 'Single-source audience model active: assign Mature Access Pass directly on mature chapters.'),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, 'Max uses'),
          maxUsesInput, genBtn
        ),
        generatedBox,
        keysList
      ),
      h('div', { className: 'inspector-section' },
        h('h3', null, 'Author tools'),
        h('div', { style: { display: 'grid', gap: '6px' } },
          h('button', {
            type: 'button', className: 'btn ghost sm', style: { justifyContent: 'space-between' },
            onClick: function () { WB().openTestAccountModal(); }
          }, 'Test Account tier override', h('span', { html: svg('external', 13) })),
          h('button', {
            type: 'button', className: 'btn ghost sm', style: { justifyContent: 'space-between' },
            onClick: function () { if (window.StudioWriterEditor) window.StudioWriterEditor.openCensorModal(); }
          }, 'Censorship Dictionary', h('span', { html: svg('shield', 13) }))
        )
      )
    );
  }

  // --------------------------------------------------------------------------
  // Release Overview & Live Tier Tally Strip
  // --------------------------------------------------------------------------
  function buildTallyStrip(tally, story) {
    var st = window.StudioState;
    var cards = [];

    function makeCard(id, title, mainVal, subText, slug, isActive) {
      return h('button', {
        type: 'button',
        className: 'tally-card' + (isActive ? ' is-active' : ''),
        dataset: { tier: slug || '' },
        onClick: function () {
          viewState.tierFilterId = viewState.tierFilterId === id ? '' : id;
          render();
        }
      },
        h('div', { className: 'tally-card-head' },
          h('span', { className: 'tally-tier-name' }, title),
          h('span', { className: 'tally-val studio-mono' }, mainVal)
        ),
        h('div', { className: 'tally-sub' }, subText)
      );
    }

    cards.push(makeCard(
      '__public__', 'Public', String(tally.publicCount),
      'Regular baseline', 'free', viewState.tierFilterId === '__public__'
    ));
    cards.push(makeCard(
      '__pass__', 'Mature Pass', String(tally.passCount),
      '18+ baseline (rank 5)', 'webnovel-pass', viewState.tierFilterId === '__pass__'
    ));

    tally.tierCards.forEach(function (tc) {
      var valText = tc.isSurplus
        ? (tc.count + ' surplus')
        : (tc.target != null ? (tc.count + '/' + tc.target) : String(tc.count));
      var subParts = ['+' + tc.cumulativeAdvance + ' adv'];
      if (tc.range) subParts.push(tc.range);
      cards.push(makeCard(
        tc.tier.id,
        tc.tier.name.replace(/^Resident\s+/i, ''),
        valText,
        subParts.join(' · '),
        tc.tier.slug,
        viewState.tierFilterId === tc.tier.id
      ));
    });

    var metaRow = h('div', { className: 'tally-meta-bar' },
      h('span', null, tally.publishedCount + ' published · ' + tally.draftCount + ' draft' + (tally.bonusCount ? (' · ' + tally.bonusCount + ' fixed bonus') : '')),
      tally.nextSchedule
        ? h('button', {
            type: 'button',
            className: 'tally-next-sched',
            onClick: function () {
              var ch = st.getChapter(tally.nextSchedule.chapter_id);
              WB().openScheduleModal(story, ch, tally.nextSchedule, refreshStoryData);
            }
          },
            'Next scheduled: ',
            h('strong', null, WB().formatChapterDisplayTitle(st.getChapter(tally.nextSchedule.chapter_id) || {})),
            ' · ' + UI().formatRelativeTime(tally.nextSchedule.release_at)
          )
        : h('span', { className: 'studio-muted' }, 'No upcoming scheduled releases')
    );

    return h('section', { className: 'release-tally-strip', 'aria-label': 'Release overview and tier tally' },
      h('div', { className: 'tally-cards-grid' }, cards),
      metaRow
    );
  }

  // --------------------------------------------------------------------------
  // Main Render
  // --------------------------------------------------------------------------
  function render() {
    var root = viewState.root;
    if (!root) return;
    clearDetachers();

    var st = window.StudioState;
    var story = activeStory();
    var chapters = st.chapters || [];
    var schedMap = activeScheduleByChapter();
    var issueReport = WB().detectStoryIssues(chapters, st.tiers || [], st.chapterSchedules || [], st.releaseBatches || []);
    var noteCounts = noteCountByChapter();
    var tally = computeLiveTally();
    var unpostedCount = unpostedBatches().length;
    var scheduledCount = schedMap.size;
    var fixedCount = chapters.filter(function (c) { return c.release_behavior === 'fixed_audience'; }).length;

    root.innerHTML = '';

    // Story selector
    var storySelect = null;
    if (st.stories.length > 0) {
      storySelect = h('select', {
        className: 'studio-select',
        'aria-label': 'Active story',
        style: { width: 'auto', minHeight: '34px', maxWidth: '240px', fontSize: '12.5px', fontWeight: '600' },
        onChange: async function (ev) {
          var nextId = ev.target.value;
          if (!nextId || nextId === st.activeStoryId) return;
          if (st.hasPendingLocks() || st.hasDirtyBuffers() || viewState.arrangeMode) {
            ev.target.value = st.activeStoryId;
            return UI().toast('Finish or cancel active edits before switching stories.', 'warn');
          }
          st.setActiveStoryId(nextId);
          st.accessListChapterIds.clear();
          viewState.selectedBatchIds.clear();
          viewState.tierFilterId = '';
          try {
            await WB().loadStoryChaptersAndNotes(nextId);
          } catch (err) {
            UI().toast((err && err.message) || 'Could not load story chapters.', 'error');
          }
          render();
        }
      }, st.stories.map(function (s) {
        return h('option', { value: s.id, selected: story && s.id === story.id }, s.title || s.slug || 'Untitled story');
      }));
    }

    // Primary Command Center Toolbar
    var header = h('header', { className: 'studio-header' },
      h('div', { className: 'studio-heading' },
        h('h1', null, 'Chapters'),
        storySelect
      ),
      h('div', { className: 'studio-actions' },
        !viewState.arrangeMode ? h('button', {
          type: 'button', className: 'btn gold sm',
          disabled: !story || st.saveOutcomeUncertain,
          onClick: openAdvanceModal
        }, h('span', { html: svg('arrowUp', 13) }), 'Advance +1') : null,
        !viewState.arrangeMode ? h('button', {
          type: 'button', className: 'btn ghost sm',
          disabled: !story || st.saveOutcomeUncertain,
          onClick: function () { WB().openScheduleModal(story, null, null, refreshStoryData); }
        }, h('span', { html: svg('refresh', 13) }), 'Schedule') : null,
        h('button', {
          type: 'button',
          className: 'btn sm ' + (viewState.drawer === 'history' ? 'gold' : 'ghost'),
          disabled: !story,
          onClick: function () {
            viewState.drawer = viewState.drawer === 'history' ? '' : 'history';
            render();
          }
        },
          h('span', { html: svg('chapters', 13) }),
          'Release history' + (unpostedCount > 0 ? ' (' + unpostedCount + ' unposted)' : '')
        ),
        h('button', {
          type: 'button',
          className: 'btn sm ' + (viewState.arrangeMode ? 'gold' : 'ghost'),
          disabled: !story || !chapters.length,
          onClick: function () {
            if (viewState.arrangeMode) cancelArrangeMode();
            else enterArrangeMode();
          }
        }, h('span', { html: svg('grip', 13) }), viewState.arrangeMode ? 'Exit rearrange' : 'Rearrange'),
        h('button', {
          type: 'button',
          className: 'btn sm ' + (viewState.drawer === 'tools' ? 'gold' : 'ghost'),
          title: 'Mature Pass codes & author tools',
          onClick: async function () {
            viewState.drawer = viewState.drawer === 'tools' ? '' : 'tools';
            render();
            if (viewState.drawer === 'tools' && !viewState.keysLoaded) {
              await loadAccessKeys();
              if (viewState.root) render();
            }
          }
        }, h('span', { html: svg('key', 13) })),
        !viewState.arrangeMode ? h('button', {
          type: 'button', className: 'btn story sm',
          disabled: !story || st.chapterCreateInFlight || st.saveOutcomeUncertain,
          onClick: createNewChapter
        }, h('span', { html: svg('plus', 14) }), st.chapterCreateInFlight ? 'Creating…' : 'New chapter') : null
      )
    );
    root.appendChild(header);

    var pad = h('div', { className: 'ws-pad' });
    if (!story) {
      pad.appendChild(h('div', { className: 'studio-empty' }, 'No stories found in Supabase yet. Create one in Admin → Stories before writing chapters.'));
      root.appendChild(pad);
      return;
    }

    // Tally strip (shown in normal mode)
    var tallyEl = !viewState.arrangeMode ? buildTallyStrip(tally, story) : null;

    // Rearrange Mode Control Banner
    var arrangeBanner = null;
    if (viewState.arrangeMode) {
      var dirty = arrangeIsDirty();
      var selArrCount = viewState.arrangeSelectedIds.size;
      arrangeBanner = h('div', { className: 'arrange-mode-banner' },
        h('div', { className: 'arrange-banner-left' },
          h('strong', null, 'Rearrange mode'),
          h('span', { className: 'studio-muted', style: { fontSize: '12px' } },
            'Drag handles, use ↑/↓ buttons, or select multiple rows to Move together. Access tiers, publish state, titles & notifications are untouched.'
          )
        ),
        h('div', { className: 'arrange-banner-actions' },
          h('button', { type: 'button', className: 'btn ghost sm', disabled: !viewState.arrangeUndo.length, onClick: arrangeUndo }, 'Undo'),
          h('button', { type: 'button', className: 'btn ghost sm', disabled: !viewState.arrangeRedo.length, onClick: arrangeRedo }, 'Redo'),
          selArrCount > 0 ? h('button', {
            type: 'button', className: 'btn gold sm',
            onClick: function () {
              var currentOrdered = getFilteredChapters(issueReport.chapterIssueMap, schedMap);
              WB().openMoveDestinationModal(Array.from(viewState.arrangeSelectedIds), currentOrdered, function (nextIds) {
                pushArrangeOrder(nextIds);
              });
            }
          }, 'Move together (' + selArrCount + ')') : null,
          h('button', { type: 'button', className: 'btn ghost sm', onClick: cancelArrangeMode }, 'Cancel'),
          h('button', { type: 'button', className: 'btn story sm', disabled: !dirty, onClick: openSaveOrderModal }, 'Save order')
        )
      );
    }

    // Filter Bar (hidden in arrange mode so full permutation is always visible)
    var filterBar = null;
    if (!viewState.arrangeMode) {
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
        h('option', { value: 'chapter-asc', selected: st.dashboardSort === 'chapter-asc' }, 'Reading order ↑'),
        h('option', { value: 'chapter-desc', selected: st.dashboardSort === 'chapter-desc' }, 'Reading order ↓'),
        h('option', { value: 'newest', selected: st.dashboardSort === 'newest' }, 'Recently updated'),
        h('option', { value: 'oldest', selected: st.dashboardSort === 'oldest' }, 'Oldest updated')
      );

      var issueCount = issueReport.issues.length;
      var filterTabs = [
        ['all', 'All'],
        ['drafts', 'Drafts (' + tally.draftCount + ')'],
        ['published', 'Published'],
        ['scheduled', 'Scheduled' + (scheduledCount ? ' (' + scheduledCount + ')' : '')],
        ['fixed', 'Fixed' + (fixedCount ? ' (' + fixedCount + ')' : '')],
        ['issues', 'Issues' + (issueCount ? ' (' + issueCount + ')' : '')]
      ];
      var filterSeg = h('div', { className: 'studio-seg compact', role: 'tablist', 'aria-label': 'Filter chapters' },
        filterTabs.map(function (item) {
          var isIssueTab = item[0] === 'issues' && issueCount > 0;
          return h('button', {
            type: 'button', role: 'tab',
            className: (viewState.filter === item[0] ? 'is-active ' : '') + (isIssueTab ? 'has-issue-badge' : ''),
            'aria-selected': String(viewState.filter === item[0]),
            onClick: function () { viewState.filter = item[0]; render(); }
          }, item[1]);
        })
      );

      var clearTierChip = viewState.tierFilterId
        ? h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () { viewState.tierFilterId = ''; render(); }
          }, 'Clear tier filter ×')
        : null;

      filterBar = h('div', { className: 'filter-bar' },
        h('div', { className: 'filter-bar-left' }, filterSeg, clearTierChip),
        h('div', { className: 'filter-bar-right' },
          h('div', { className: 'search-input-wrap' }, h('span', { html: svg('search', 14), style: { display: 'contents' } }), searchInput),
          sortSelect
        )
      );
    }

    // Issues Summary Panel (when Issues tab active)
    var issuesPanel = null;
    if (!viewState.arrangeMode && viewState.filter === 'issues') {
      issuesPanel = h('div', { className: 'issues-summary-card' },
        h('div', { className: 'issues-summary-head' },
          h('strong', null, issueReport.issues.length ? (issueReport.issues.length + ' Story Issue(s) Detected') : 'No story issues detected'),
          h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, 'Checks invalid mature tiers, inactive tiers, duplicate display numbers, reading-order gaps, draft gaps, conflicted schedules & failed Discord sends.')
        ),
        issueReport.issues.length
          ? h('div', { className: 'issues-list' }, issueReport.issues.map(function (iss) {
              var fixBtn = null;
              if (iss.scheduleId) {
                var sch = (st.chapterSchedules || []).find(function (s) { return s.id === iss.scheduleId; });
                if (sch) {
                  fixBtn = h('button', {
                    type: 'button', className: 'btn gold sm',
                    onClick: function () { WB().openScheduleModal(story, st.getChapter(sch.chapter_id), sch, refreshStoryData); }
                  }, 'Review schedule');
                }
              } else if (iss.announcementId) {
                fixBtn = h('button', {
                  type: 'button', className: 'btn gold sm',
                  onClick: function () { WB().triggerDiscordAction(iss.announcementId, 'retry', refreshStoryData); }
                }, 'Retry Discord');
              } else if (iss.chapterId) {
                fixBtn = h('button', {
                  type: 'button', className: 'btn ghost sm',
                  onClick: function () { window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(iss.chapterId)); }
                }, 'Inspect in Editor');
              }
              return h('div', { className: 'issue-row', dataset: { severity: iss.severity || 'warning' } },
                h('span', null, iss.message),
                fixBtn
              );
            }))
          : null
      );
    }

    var tbody = h('tbody');
    var masterCheck = h('input', {
      type: 'checkbox',
      'aria-label': 'Select visible chapters',
      onChange: function (ev) {
        var visible = getFilteredChapters(issueReport.chapterIssueMap, schedMap);
        var setRef = viewState.arrangeMode ? viewState.arrangeSelectedIds : st.accessListChapterIds;
        if (ev.target.checked) visible.forEach(function (c) { setRef.add(c.id); });
        else visible.forEach(function (c) { setRef.delete(c.id); });
        render();
      }
    });

    function buildRow(ch, indexInArrange) {
      var selected = viewState.arrangeMode
        ? viewState.arrangeSelectedIds.has(ch.id)
        : st.accessListChapterIds.has(ch.id);
      var tier = ch.required_tier_id ? st.getTier(ch.required_tier_id) : null;
      var tierLabel = tier ? tier.name : 'Public';
      var tierSlug = tier ? tier.slug : 'free';
      var notesCount = noteCounts.get(ch.id) || 0;
      var sched = schedMap.get(ch.id) || null;
      var rowIssues = issueReport.chapterIssueMap.get(ch.id) || [];
      var dispNum = WB().displayNumberOf(ch);
      var origPos = WB().positionOf(ch);

      // Tier badge button (in normal mode opens quick Change Audience popover enforcing NSFW floor!)
      var tierBtn = h('button', {
        type: 'button',
        className: 'tier-badge-btn',
        dataset: { tier: tierSlug },
        disabled: viewState.arrangeMode,
        title: viewState.arrangeMode ? 'Exit rearrange mode to edit audience' : 'Change minimum audience (Release Engine)'
      }, h('span', { className: 'tier-dot' }), tierLabel, !viewState.arrangeMode ? h('span', { html: svg('chevronDown', 11) }) : null);

      if (!viewState.arrangeMode) {
        var tierMenu = h('div', { className: 'studio-popover', hidden: true });
        var allowedTiers = st.getChapterSelectableTiers(Boolean(ch.is_nsfw));
        allowedTiers.forEach(function (t) {
          var isCur = (t.id || null) === (ch.required_tier_id || null);
          tierMenu.appendChild(h('button', {
            type: 'button',
            className: isCur ? 'is-active' : '',
            onClick: function () {
              UI().closeAllPopovers();
              applyManualChanges([{ chapter_id: ch.id, required_tier_id: t.id || null }], { toast: 'Audience set to ' + t.name + '.' });
            }
          }, t.displayLabel || t.name));
        });
        document.body.appendChild(tierMenu);
        var detachTier = UI().attachPopover(tierBtn, tierMenu, { floating: true, align: 'left' });
        viewState.rowDetachFns.push(function () { detachTier(); tierMenu.remove(); });
      }

      var check = h('input', {
        type: 'checkbox',
        checked: selected,
        'aria-label': 'Select chapter ' + (dispNum || origPos),
        onChange: function (ev) {
          var setRef = viewState.arrangeMode ? viewState.arrangeSelectedIds : st.accessListChapterIds;
          if (ev.target.checked) setRef.add(ch.id);
          else setRef.delete(ch.id);
          render();
        }
      });

      var titleBtn = h('button', {
        type: 'button',
        className: 'ch-title-link',
        onClick: function () {
          if (viewState.arrangeMode) return;
          window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(ch.id));
        }
      }, ch.title || 'Untitled chapter');

      var nsfwBtn = h('button', {
        type: 'button',
        className: 'nsfw-toggle-pill',
        'aria-pressed': String(Boolean(ch.is_nsfw)),
        disabled: viewState.arrangeMode,
        title: ch.is_nsfw ? 'Mature (18+) — click to clear' : 'Regular — click to mark Mature (18+)',
        onClick: function () {
          var nextFlag = !ch.is_nsfw;
          applyManualChanges([{ chapter_id: ch.id, is_nsfw: nextFlag }], {
            toast: nextFlag ? 'Marked Mature (18+).' : 'Cleared Mature flag.'
          });
        }
      }, ch.is_nsfw ? '18+' : 'SFW');

      var badges = [];
      if (ch.release_behavior === 'fixed_audience') {
        badges.push(h('span', { className: 'ch-meta-badge is-fixed', title: 'Fixed audience (excluded from automatic advancement)' }, 'Fixed'));
      }
      if (sched) {
        var schedLabel = sched.status === 'needs_review'
          ? 'Schedule conflict'
          : ('Scheduled ' + UI().formatRelativeTime(sched.release_at));
        badges.push(h('button', {
          type: 'button',
          className: 'ch-meta-badge ' + (sched.status === 'needs_review' ? 'is-danger' : 'is-sched'),
          title: sched.conflict_reason || ('Scheduled for ' + new Date(sched.release_at).toLocaleString()),
          onClick: function (ev) {
            ev.stopPropagation();
            WB().openScheduleModal(story, ch, sched, refreshStoryData);
          }
        }, schedLabel));
      }
      if (rowIssues.length) {
        badges.push(h('span', {
          className: 'ch-meta-badge is-danger',
          title: rowIssues.map(function (r) { return r.message; }).join('\n')
        }, rowIssues.length + ' issue' + (rowIssues.length === 1 ? '' : 's')));
      }
      if (notesCount > 0) {
        badges.push(h('span', { className: 'note-indicator', title: notesCount + ' chapter note(s)' }, h('span', { html: svg('note', 11) }), String(notesCount)));
      }

      var posCellContent = viewState.arrangeMode
        ? h('div', { className: 'arrange-pos-cell' },
            h('span', { className: 'drag-handle', title: 'Drag to reorder' }, '⠿'),
            h('span', { className: 'studio-mono' }, '#' + (indexInArrange + 1)),
            origPos !== (indexInArrange + 1) ? h('span', { className: 'pos-delta-chip' }, 'was #' + origPos) : null
          )
        : h('div', { className: 'ch-pos-stack' },
            h('span', { className: 'studio-mono', style: { color: 'var(--text)' } }, dispNum || '—'),
            h('span', { className: 'studio-mono studio-muted', style: { fontSize: '10.5px' }, title: 'Canonical reading position' }, '#' + origPos)
          );

      var actionCell;
      if (viewState.arrangeMode) {
        actionCell = h('div', { className: 'arrange-row-btns' },
          h('button', {
            type: 'button', className: 'icon-btn', title: 'Move up', 'aria-label': 'Move up',
            disabled: indexInArrange === 0, html: svg('arrowUp', 13),
            onClick: function () { arrangeMoveStep(ch.id, -1); }
          }),
          h('button', {
            type: 'button', className: 'icon-btn', title: 'Move down', 'aria-label': 'Move down',
            disabled: indexInArrange === viewState.arrangeIds.length - 1, html: svg('arrowDown', 13),
            onClick: function () { arrangeMoveStep(ch.id, 1); }
          }),
          h('button', {
            type: 'button', className: 'btn ghost sm', style: { minHeight: '26px', padding: '0 8px', fontSize: '11px' },
            onClick: function () {
              var currentOrdered = getFilteredChapters(issueReport.chapterIssueMap, schedMap);
              WB().openMoveDestinationModal([ch.id], currentOrdered, function (nextIds) { pushArrangeOrder(nextIds); });
            }
          }, 'Move to…')
        );
      } else {
        var moreBtn = h('button', {
          type: 'button',
          className: 'icon-btn row-more-btn',
          title: 'Chapter actions (or right-click row)',
          'aria-label': 'Chapter actions',
          'aria-haspopup': 'menu',
          html: svg('more', 15),
          onClick: function (ev) {
            ev.stopPropagation();
            openChapterActionMenu(ch, moreBtn);
          }
        });
        actionCell = h('div', { className: 'row-hover-actions' },
          h('button', {
            type: 'button', className: 'icon-btn', title: 'Open in editor', html: svg('editor', 13),
            onClick: function () { window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(ch.id)); }
          }),
          moreBtn
        );
      }

      var tr = h('tr', {
        className: (!ch.is_published ? 'is-draft-row ' : '') + (selected ? 'is-selected ' : '') + (viewState.arrangeMode ? 'is-arrange-row' : ''),
        draggable: viewState.arrangeMode ? 'true' : null,
        dataset: { chapterId: ch.id }
      },
        h('td', { style: { width: '36px' } }, check),
        h('td', { className: 'col-num', style: { width: viewState.arrangeMode ? '106px' : '68px' } }, posCellContent),
        h('td', null,
          h('div', { className: 'ch-title-cell' }, titleBtn, badges),
          h('div', { className: 'mobile-row-meta' },
            h('span', { className: 'status-pill', dataset: { live: String(Boolean(ch.is_published)), status: ch.is_published ? 'published' : 'draft' } }, ch.is_published ? 'Live' : 'Draft'),
            h('span', { className: 'col-num' }, Number(ch.word_count || 0).toLocaleString() + 'w')
          )
        ),
        h('td', null, h('span', { className: 'status-pill', dataset: { live: String(Boolean(ch.is_published)), status: ch.is_published ? 'published' : 'draft' } }, ch.is_published ? 'Live' : 'Draft')),
        h('td', null, tierBtn),
        h('td', null, nsfwBtn),
        h('td', { className: 'col-num col-right' }, Number(ch.word_count || 0).toLocaleString()),
        h('td', { className: 'col-date col-right' }, UI().formatRelativeTime(ch.updated_at)),
        h('td', { className: 'col-right', style: { width: viewState.arrangeMode ? '138px' : '84px' } }, actionCell)
      );

      // Right-click context menu on chapter rows (exact same menu as ⋯!)
      if (!viewState.arrangeMode) {
        tr.addEventListener('contextmenu', function (ev) {
          ev.preventDefault();
          openChapterActionMenu(ch, { x: ev.clientX, y: ev.clientY });
        });
      } else {
        // Drag-and-drop reordering handlers in Rearrange mode
        tr.addEventListener('dragstart', function (ev) {
          viewState.draggedChapterId = ch.id;
          tr.classList.add('is-dragging');
          if (ev.dataTransfer) {
            ev.dataTransfer.effectAllowed = 'move';
            ev.dataTransfer.setData('text/plain', ch.id);
          }
        });
        tr.addEventListener('dragend', function () {
          viewState.draggedChapterId = '';
          tr.classList.remove('is-dragging');
          tbody.querySelectorAll('tr.is-drop-before, tr.is-drop-after').forEach(function (r) {
            r.classList.remove('is-drop-before', 'is-drop-after');
          });
        });
        tr.addEventListener('dragover', function (ev) {
          if (!viewState.draggedChapterId || viewState.draggedChapterId === ch.id) return;
          ev.preventDefault();
          var rect = tr.getBoundingClientRect();
          var after = (ev.clientY - rect.top) > (rect.height / 2);
          tr.classList.toggle('is-drop-before', !after);
          tr.classList.toggle('is-drop-after', after);
        });
        tr.addEventListener('dragleave', function () {
          tr.classList.remove('is-drop-before', 'is-drop-after');
        });
        tr.addEventListener('drop', function (ev) {
          ev.preventDefault();
          var srcId = viewState.draggedChapterId || (ev.dataTransfer && ev.dataTransfer.getData('text/plain'));
          tr.classList.remove('is-drop-before', 'is-drop-after');
          if (!srcId || srcId === ch.id) return;
          var rect = tr.getBoundingClientRect();
          var after = (ev.clientY - rect.top) > (rect.height / 2);
          var moving = viewState.arrangeSelectedIds.has(srcId) && viewState.arrangeSelectedIds.size > 1
            ? Array.from(viewState.arrangeSelectedIds)
            : [srcId];
          var currentOrdered = getFilteredChapters(issueReport.chapterIssueMap, schedMap);
          var nextIds = WB().computeReorderedIds(currentOrdered, moving, after ? 'after' : 'before', ch.id);
          pushArrangeOrder(nextIds);
        });
      }

      return tr;
    }

    function renderTableBodyOnly() {
      clearRowDetachers();
      tbody.innerHTML = '';
      var rows = getFilteredChapters(issueReport.chapterIssueMap, schedMap);
      if (!rows.length) {
        tbody.appendChild(h('tr', null, h('td', { colSpan: 9, style: { padding: '32px', textAlign: 'center', color: 'var(--muted)' } },
          chapters.length ? 'No chapters match this filter.' : 'No chapters yet. Click New chapter to start drafting.'
        )));
        return;
      }
      rows.forEach(function (ch, idx) { tbody.appendChild(buildRow(ch, idx)); });
    }

    var table = h('div', { className: 'table-shell' },
      h('table', { className: 'studio-table chapters-table' },
        h('thead', null, h('tr', null,
          h('th', { style: { width: '36px' } }, masterCheck),
          h('th', { style: { width: viewState.arrangeMode ? '106px' : '68px' } }, viewState.arrangeMode ? 'Position' : 'Ch. / Pos'),
          h('th', null, 'Title'),
          h('th', null, 'Status'),
          h('th', null, 'Audience'),
          h('th', null, 'Rating'),
          h('th', { className: 'col-right' }, 'Words'),
          h('th', { className: 'col-right' }, 'Updated'),
          h('th', { className: 'col-right' }, 'Actions')
        )),
        tbody
      )
    );

    renderTableBodyOnly();

    var mainCol = h('div', null, tallyEl, arrangeBanner, filterBar, issuesPanel, table);
    var hasDrawer = Boolean(viewState.drawer);
    var layout = h('div', { className: 'ws-split-inspector' + (hasDrawer ? ' has-inspector' : '') }, mainCol);
    if (viewState.drawer === 'history') layout.appendChild(buildReleaseHistoryDrawer());
    else if (viewState.drawer === 'tools') layout.appendChild(buildToolsDrawer());
    pad.appendChild(layout);
    root.appendChild(pad);

    // Floating Bulk Selection Pill (.studio-bulk)
    var activeSelection = viewState.arrangeMode ? viewState.arrangeSelectedIds : st.accessListChapterIds;
    var selectedIds = Array.from(activeSelection).filter(function (id) { return Boolean(st.getChapter(id)); });
    if (selectedIds.length > 0) {
      var selectedChapters = selectedIds.map(function (id) { return st.getChapter(id); }).filter(Boolean);
      var pubSelected = selectedChapters.filter(function (c) { return c.is_published; });

      var bulkPill;
      if (viewState.arrangeMode) {
        bulkPill = h('div', { className: 'studio-bulk is-visible', role: 'region', 'aria-label': 'Bulk arrange actions' },
          h('span', { className: 'bulk-count' }, selectedIds.length + ' selected'),
          h('span', { className: 'bulk-sep' }),
          h('button', {
            type: 'button', className: 'btn story sm',
            onClick: function () {
              var currentOrdered = getFilteredChapters(issueReport.chapterIssueMap, schedMap);
              WB().openMoveDestinationModal(selectedIds, currentOrdered, function (nextIds) { pushArrangeOrder(nextIds); });
            }
          }, 'Move together…'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              var currentOrdered = getFilteredChapters(issueReport.chapterIssueMap, schedMap);
              pushArrangeOrder(WB().computeReorderedIds(currentOrdered, selectedIds, 'start', null));
            }
          }, 'Move to start'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              var currentOrdered = getFilteredChapters(issueReport.chapterIssueMap, schedMap);
              pushArrangeOrder(WB().computeReorderedIds(currentOrdered, selectedIds, 'end', null));
            }
          }, 'Move to end'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () { viewState.arrangeSelectedIds.clear(); render(); }
          }, 'Clear')
        );
      } else {
        bulkPill = h('div', { className: 'studio-bulk is-visible', role: 'region', 'aria-label': 'Bulk chapter actions' },
          h('span', { className: 'bulk-count' }, selectedIds.length + ' selected'),
          h('span', { className: 'bulk-sep' }),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              WB().openMoveDestinationModal(selectedIds, sortedCanonicalChapters(), async function (nextIds) {
                await commitReorderIds(nextIds, 'preserve', {});
              });
            }
          }, 'Move together…'),
          h('button', {
            type: 'button', className: 'btn story sm',
            disabled: !pubSelected.length,
            onClick: function () { WB().copyChapterAccessList(pubSelected, st.tiers); }
          }, h('span', { html: svg('copy', 13) }), 'Copy access list'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              applyManualChanges(selectedIds.map(function (id) { return { chapter_id: id, is_nsfw: true }; }), {
                toast: 'Marked ' + selectedIds.length + ' chapter(s) Mature (18+).'
              });
            }
          }, 'Mark NSFW'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              applyManualChanges(selectedIds.map(function (id) { return { chapter_id: id, is_nsfw: false }; }), {
                toast: 'Cleared Mature flag on ' + selectedIds.length + ' chapter(s).'
              });
            }
          }, 'Clear NSFW'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () { openChangeAudienceModal(selectedChapters); }
          }, 'Change audience'),
          h('button', {
            type: 'button', className: 'btn danger-ghost sm',
            disabled: !pubSelected.length,
            onClick: function () { unpublishChapterIds(pubSelected.map(function (c) { return c.id; })); }
          }, 'Unpublish'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () { st.accessListChapterIds.clear(); render(); }
          }, 'Clear')
        );
      }
      root.appendChild(bulkPill);
    }
  }

  async function mount(container) {
    viewState.root = container;
    var st = window.StudioState;
    if (!st.activeStoryId && st.stories.length) {
      st.activeStoryId = st.stories[0].id;
    }
    if (st.activeStoryId) {
      if (!st.chapters.length) {
        container.innerHTML = '<div class="ws-pad"><div class="studio-empty">Loading chapters…</div></div>';
      }
      try {
        await WB().loadStoryChaptersAndNotes(st.activeStoryId);
      } catch (err) {
        container.innerHTML = '<div class="ws-pad"><div class="studio-empty">' + UI().escapeHtml((err && err.message) || 'Could not load chapters.') + '</div></div>';
        return;
      }
    }
    render();
  }

  function unmount() {
    clearDetachers();
    UI().closeAllPopovers();
    viewState.arrangeMode = false;
    if (window.StudioState) window.StudioState.arrangeMode = false;
    viewState.root = null;
  }

  window.StudioRouter.registerView('writer/chapters', {
    mount: mount,
    unmount: unmount
  });
}());

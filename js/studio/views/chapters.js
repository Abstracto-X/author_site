/* EvilArchives Author Studio — Illuminated Editorial Chapters Workspace (#/writer/chapters)
   3-Level Hierarchy:
     1. Writing Header (Chapters, Story picker, + New chapter)
     2. Chapter Progression Ribbon (Proportional clickable tier lanes, live Advance +1 hover preview,
        Schedule, Release history overlay)
     3. Illuminated Chapter List (Full-row smooth masked ambient hue glow, lightbulb live/draft states,
        morphing hairline-to-pill discrete 5-stop tier slider with inline confirmation, Copy as submenu,
        full multi-select bulk bar, dedicated Rearrange mode, Issues detector, and Pass Codes overlay). */
(function () {
  'use strict';

  var viewState = {
    root: null,
    filter: 'all', // all | drafts | published | scheduled | fixed | issues
    tierFilterId: '', // '' | '__baseline__' | '__public__' | '__pass__' | tier_id
    search: '',
    drawer: '', // '' | 'history' | 'tools'
    historyTab: 'all', // all | unposted | scheduled
    selectedBatchIds: new Set(),
    expandedReversedIds: new Set(),
    arrangeMode: false,
    arrangeIds: [],
    arrangeUndo: [],
    arrangeRedo: [],
    arrangeSelectedIds: new Set(),
    arrangeFingerprint: '',
    draggedChapterId: '',
    hoverAdvancePreview: false,
    dragPreview: null, // { chapterId, tierId, tierSlug }
    justShiftedIds: new Set(),
    accessKeys: [],
    keysLoaded: false,
    keysLoading: false,
    keysError: '',
    generatedCode: '',
    graceTimer: 0,
    activeContextMenu: null,
    activeFloatingEl: null,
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

  function removeRibbonTooltip() {
    var old = document.getElementById('studio-ribbon-tip');
    if (old) old.remove();
  }

  function closeFloatingConfirm(revertPreview) {
    if (viewState.activeFloatingEl) {
      try { viewState.activeFloatingEl.close(); } catch (_) {}
      viewState.activeFloatingEl = null;
    }
    if (revertPreview && viewState.dragPreview) {
      viewState.dragPreview = null;
      if (viewState.root) render();
    }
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
    closeFloatingConfirm(false);
    removeRibbonTooltip();
    if (viewState.graceTimer) {
      clearInterval(viewState.graceTimer);
      viewState.graceTimer = 0;
    }
    viewState.detachFns.forEach(function (fn) { try { fn(); } catch (_) {} });
    viewState.detachFns = [];
  }

  function positionFixedEl(el, x, y) {
    var pad = 10;
    var r = el.getBoundingClientRect();
    var left = x;
    var top = y;
    if (left + r.width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - r.width - pad);
    if (top + r.height > window.innerHeight - pad) top = Math.max(pad, y - r.height - 10);
    el.style.left = Math.max(pad, Math.round(left)) + 'px';
    el.style.top = Math.max(pad, Math.round(top)) + 'px';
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

  function firstNoteSnippetByChapter() {
    var map = new Map();
    (window.StudioState.scratchpads || []).forEach(function (n) {
      if (!n || !n.chapter_id) return;
      var cur = map.get(n.chapter_id) || { count: 0, snippet: '' };
      cur.count += 1;
      if (!cur.snippet) {
        var txt = WB().plainFromHtml(n.content || '').replace(/\s+/g, ' ').trim();
        if (txt) cur.snippet = txt;
      }
      map.set(n.chapter_id, cur);
    });
    return map;
  }

  function findDuplicateDisplayNumbers(chapters) {
    var counts = new Map();
    (chapters || []).forEach(function (c) {
      var k = WB().displayNumberOf(c);
      if (!k) return;
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    var dupes = new Set();
    counts.forEach(function (v, k) { if (v > 1) dupes.add(k); });
    return dupes;
  }

  function effectiveTierIdFor(ch) {
    if (viewState.dragPreview && viewState.dragPreview.chapterId === ch.id) {
      return viewState.dragPreview.tierId;
    }
    return ch.required_tier_id || null;
  }

  function effectiveTierObjFor(ch) {
    var tid = effectiveTierIdFor(ch);
    return tid ? window.StudioState.getTier(tid) : null;
  }

  // Fast client-side +1 set-containment preview for hover highlight on "Advance +1"
  function computeLocalHoverAdvancePreview() {
    var st = window.StudioState;
    var paidTiers = st.getPaidTiers();
    if (!paidTiers.length) return null;
    var passTier = WB().getWebnovelPassTier(st.tiers);
    var eligible = sortedCanonicalChapters().filter(function (c) {
      return c.is_published && (c.release_behavior || 'standard') === 'standard';
    });
    if (!eligible.length) return null;

    var audDefs = [{ key: 'baseline', rank: 5 }].concat(
      paidTiers.slice(0, -1).map(function (t) { return { key: t.id, rank: WB().rankOf(t), tier: t }; })
    );

    var beforeSets = {};
    audDefs.forEach(function (a) {
      var s = new Set();
      eligible.forEach(function (ch, idx) {
        var t = ch.required_tier_id ? st.getTier(ch.required_tier_id) : null;
        var r = t ? WB().rankOf(t) : 0;
        if (r <= a.rank) s.add(idx);
      });
      beforeSets[a.key] = s;
    });

    var topSub = audDefs[audDefs.length - 1];
    var surplusBefore = eligible.length - beforeSets[topSub.key].size;
    if (surplusBefore <= 0) {
      return { movements: [], movementMap: new Map(), surplusBefore: 0, surplusAfter: 0 };
    }

    var afterSets = {};
    audDefs.forEach(function (a) {
      var s = new Set(beforeSets[a.key]);
      for (var i = 0; i < eligible.length; i++) {
        if (!s.has(i)) { s.add(i); break; }
      }
      afterSets[a.key] = s;
    });
    // Set containment closure
    for (var ai = 0; ai < audDefs.length - 1; ai++) {
      afterSets[audDefs[ai].key].forEach(function (idx) {
        afterSets[audDefs[ai + 1].key].add(idx);
      });
    }

    var topPaid = paidTiers[paidTiers.length - 1];
    var movements = [];
    eligible.forEach(function (ch, idx) {
      var destTier = topPaid;
      if (afterSets.baseline.has(idx)) {
        destTier = ch.is_nsfw ? passTier : null;
      } else {
        for (var k = 1; k < audDefs.length; k++) {
          if (afterSets[audDefs[k].key].has(idx)) { destTier = audDefs[k].tier; break; }
        }
      }
      var curId = ch.required_tier_id || null;
      var nextId = destTier ? destTier.id : null;
      if (curId !== nextId) {
        movements.push({
          chapterId: ch.id,
          toTier: destTier,
          toLabel: destTier ? destTier.name : 'Public',
          toVisual: st.getTierVisual(destTier || 'public')
        });
      }
    });

    var surplusAfter = Math.max(0, eligible.length - afterSets[topSub.key].size);
    return {
      movements: movements,
      movementMap: new Map(movements.map(function (m) { return [m.chapterId, m]; })),
      surplusBefore: surplusBefore,
      surplusAfter: surplusAfter
    };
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

    var publicChapters = standardPub.filter(function (c) {
      var tid = effectiveTierIdFor(c);
      return !tid && !c.is_nsfw;
    });
    var passChapters = standardPub.filter(function (c) {
      var tid = effectiveTierIdFor(c);
      return passTier && tid === passTier.id;
    });

    var baselineSorted = publicChapters.concat(passChapters).sort(function (a, b) {
      return WB().positionOf(a) - WB().positionOf(b);
    });
    var throughNum = baselineSorted.length
      ? (WB().displayNumberOf(baselineSorted[baselineSorted.length - 1]) || String(WB().positionOf(baselineSorted[baselineSorted.length - 1])))
      : '—';

    var cumulative = 0;
    var topPaidId = paidTiers.length ? paidTiers[paidTiers.length - 1].id : null;
    var tierLanes = paidTiers.map(function (t) {
      var list = standardPub.filter(function (c) { return effectiveTierIdFor(c) === t.id; });
      cumulative += list.length;
      return {
        tier: t,
        visual: st.getTierVisual(t),
        chapters: list,
        count: list.length,
        target: targetByTier.has(t.id) ? targetByTier.get(t.id) : null,
        isSurplus: t.id === topPaidId,
        cumulativeAdvance: cumulative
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
      throughNum: throughNum,
      tierLanes: tierLanes,
      nextSchedule: nextSchedule
    };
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

      if (viewState.tierFilterId === '__baseline__') {
        var isPub = !ch.required_tier_id && !ch.is_nsfw;
        var isPass = passTier && ch.required_tier_id === passTier.id;
        if (!isPub && !isPass) return false;
      } else if (viewState.tierFilterId === '__public__') {
        if (ch.required_tier_id || ch.is_nsfw) return false;
      } else if (viewState.tierFilterId === '__pass__') {
        if (!passTier || ch.required_tier_id !== passTier.id) return false;
      } else if (viewState.tierFilterId) {
        if (ch.required_tier_id !== viewState.tierFilterId) return false;
      }

      if (q) {
        var tierObj = ch.required_tier_id ? st.getTier(ch.required_tier_id) : null;
        var hay = ('#' + WB().positionOf(ch) + ' chapter ' + WB().displayNumberOf(ch) + ' ' + (ch.title || '') + ' ' + (tierObj ? tierObj.name : 'public')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    var sort = st.dashboardSort || 'chapter-desc';
    list.sort(function (a, b) {
      if (sort === 'chapter-asc') return WB().positionOf(a) - WB().positionOf(b);
      if (sort === 'newest') return Date.parse(b.updated_at || 0) - Date.parse(a.updated_at || 0);
      if (sort === 'oldest') return Date.parse(a.updated_at || 0) - Date.parse(b.updated_at || 0);
      if (sort === 'words-desc') return (Number(b.word_count) || 0) - (Number(a.word_count) || 0);
      return WB().positionOf(b) - WB().positionOf(a);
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
      viewState.justShiftedIds = new Set(changes.map(function (c) { return c.chapter_id; }));
      setTimeout(function () { viewState.justShiftedIds.clear(); }, 750);
      await refreshStoryData();
      if (options.toast) UI().toast(options.toast, options.toastTone || 'success');
      return res;
    } catch (err) {
      UI().toast((err && err.message) || 'Could not update chapter access.', 'error', 4800);
      return null;
    } finally {
      st.tierUpdateInFlight = false;
      viewState.dragPreview = null;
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
        ? 'Mature (18+) floor active: lowest allowed audience is Mature Access Pass.'
        : 'Regular chapters can be set to Public (Free) or any active paid tier.';
    }

    nsfwCheck.addEventListener('change', populateTiers);
    populateTiers();

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12.5px' } },
        list.length === 1
          ? ('Manual audience change for "' + WB().formatChapterDisplayTitle(first) + '".')
          : ('Manual audience change for ' + list.length + ' selected chapters.')
      ),
      h('label', { className: 'field-label' }, 'Minimum audience', tierSelect),
      list.length === 1
        ? h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, nsfwCheck, 'Mature (18+)')
        : null,
      list.length === 1
        ? h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, fixedCheck, 'Fixed audience (exclude from automatic advancement)')
        : null,
      h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } }, discordCheck, 'Announce on Discord if access opens'),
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
  // Outcome-Centered "Advance chapter access" Modal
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
    var applyBtn = h('button', { type: 'button', className: 'btn story sm', disabled: true }, 'Confirm release');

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
        previewError = (err && err.message) || 'Could not preview release.';
      } finally {
        if (seq === previewSeq) {
          previewLoading = false;
          renderPreviewArea();
        }
      }
    }

    function renderControls() {
      controlsWrap.innerHTML = '';
      var scopeSeg = h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Release scope' },
        [
          ['all', 'Everyone'],
          ['paid_only', 'Subscribers only'],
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

      var stepPhrase = reqState.advance_scope !== 'custom'
        ? h('div', { className: 'adv-stepper-phrase' },
            h('span', null, 'Give readers'),
            h('div', { className: 'adv-stepper-box' },
              h('button', {
                type: 'button',
                disabled: reqState.steps <= 1,
                'aria-label': 'Decrease chapters',
                onClick: function () { reqState.steps = Math.max(1, reqState.steps - 1); renderControls(); runPreview(); }
              }, '−'),
              h('span', { className: 'adv-stepper-val' }, String(reqState.steps)),
              h('button', {
                type: 'button',
                disabled: reqState.steps >= 20,
                'aria-label': 'Increase chapters',
                onClick: function () { reqState.steps = Math.min(20, reqState.steps + 1); renderControls(); runPreview(); }
              }, '+')
            ),
            h('span', null, reqState.steps === 1 ? 'additional chapter' : 'additional chapters')
          )
        : h('div', { className: 'adv-stepper-phrase' }, h('strong', null, 'Custom chapters per audience'));

      var customGrid = null;
      if (reqState.advance_scope === 'custom') {
        var rows = paidTiers.slice(0, -1).slice().reverse().map(function (t) {
          return { key: t.slug, label: t.name, color: st.getTierVisual(t).color };
        }).concat([{ key: 'baseline', label: 'Public / Mature Pass', color: st.getTierVisual('public').color }]);
        customGrid = h('div', { className: 'custom-delta-grid' }, rows.map(function (r) {
          var val = Number(reqState.custom_deltas[r.key] || 0);
          return h('label', { className: 'custom-delta-item' },
            h('span', { style: { color: r.color, fontWeight: '600' } }, r.label),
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

      controlsWrap.appendChild(h('div', { className: 'adv-hero-row' }, stepPhrase, scopeSeg));
      if (customGrid) controlsWrap.appendChild(customGrid);
    }

    function renderPreviewArea() {
      previewSlot.innerHTML = '';
      if (previewLoading) {
        applyBtn.disabled = true;
        previewSlot.appendChild(h('div', { className: 'studio-empty', style: { padding: '22px' } }, 'Calculating chapter access…'));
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

      var shortfallWarn = warnings.find(function (w) {
        return w && (/shortfall|surplus|insufficient/i.test(String(w.code || '') + ' ' + String(w.message || '')));
      });
      var otherWarnings = warnings.filter(function (w) { return w !== shortfallWarn; });

      applyBtn.disabled = !previewData.can_apply;
      applyBtn.textContent = movements.length ? 'Confirm release' : 'No chapters changing';

      // Blocking conflicts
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

      // Conditional Shortfall Callout — ONLY rendered when shortfall actually occurs
      if (shortfallWarn && reqState.advance_scope !== 'custom') {
        var tallyNow = computeLiveTally();
        var evilLane = tallyNow.tierLanes[tallyNow.tierLanes.length - 1];
        var surp = evilLane ? evilLane.count : 0;
        previewSlot.appendChild(h('div', { className: 'shortfall-box' },
          h('strong', null, surp === 0
            ? 'No Evil surplus chapters are available.'
            : ('Only ' + surp + ' surplus ' + (surp === 1 ? 'chapter is' : 'chapters are') + ' available.')),
          h('div', { style: { fontSize: '12px', color: 'var(--text-soft)' } },
            shortfallWarn.message || ('You requested +' + reqState.steps + '. Choose how to handle the shortfall:')
          ),
          h('div', { className: 'sched-radio-stack' },
            [
              ['preserve_gaps', surp === 0 ? 'Pause until more surplus is published' : ('Release ' + surp + ' chapter to everyone'), 'Keeps all tier gaps balanced.'],
              ['max_available', 'Release as many as possible to each audience', 'Lower tiers catch up where chapters are available.']
            ].map(function (opt) {
              var sel = reqState.shortfall_policy === opt[0];
              return h('label', { className: 'sched-radio-row' + (sel ? ' is-selected' : '') },
                h('input', {
                  type: 'radio', name: 'adv-sf-policy', value: opt[0], checked: sel,
                  onChange: function () { reqState.shortfall_policy = opt[0]; runPreview(); }
                }),
                h('span', null,
                  h('strong', { style: { display: 'block', fontSize: '12.5px', color: 'var(--text)' } }, opt[1]),
                  h('span', { className: 'studio-muted', style: { fontSize: '11px' } }, opt[2])
                )
              );
            })
          )
        ));
      }

      otherWarnings.forEach(function (w) {
        previewSlot.appendChild(h('div', { className: 'release-alert is-warn' }, w.message || w.code));
      });

      if (schedConflicts.length) {
        previewSlot.appendChild(h('div', { className: 'release-alert is-warn' },
          h('div', null, schedConflicts.length + ' pending schedule(s) target chapters moved in this release.'),
          h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' } },
            h('input', {
              type: 'checkbox', checked: reqState.cancel_conflicting_schedules,
              onChange: function (ev) { reqState.cancel_conflicting_schedules = ev.target.checked; }
            }),
            'Cancel conflicting schedule(s) on release'
          )
        ));
      }

      // Tabs: What readers get vs Access changes
      var liveTally = computeLiveTally();
      var evilLaneNow = liveTally.tierLanes[liveTally.tierLanes.length - 1];
      var surpBefore = evilLaneNow ? evilLaneNow.count : 0;
      var movedOutOfEvil = evilLaneNow
        ? movements.filter(function (m) { return m.from_tier_id === evilLaneNow.tier.id; }).length
        : 0;
      var surpAfter = Math.max(0, surpBefore - movedOutOfEvil);

      previewSlot.appendChild(h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' } },
        h('div', { className: 'studio-seg compact', role: 'tablist' },
          h('button', {
            type: 'button', role: 'tab', className: previewTab === 'gains' ? 'is-active' : '',
            onClick: function () { previewTab = 'gains'; renderPreviewArea(); }
          }, 'What readers get'),
          h('button', {
            type: 'button', role: 'tab', className: previewTab === 'movements' ? 'is-active' : '',
            onClick: function () { previewTab = 'movements'; renderPreviewArea(); }
          }, 'Access changes (' + movements.length + ')')
        ),
        h('span', { className: 'studio-muted', style: { fontSize: '12px' } },
          'Surplus: ',
          h('strong', { style: { color: 'var(--text)' } }, surpBefore + ' → ' + surpAfter)
        )
      ));

      if (!movements.length) {
        previewSlot.appendChild(h('div', { className: 'studio-empty', style: { padding: '20px' } }, 'No chapters would change under these settings.'));
      } else if (previewTab === 'gains') {
        previewSlot.appendChild(h('div', { className: 'outcome-table' },
          h('div', { className: 'outcome-head' },
            h('div', null, 'Audience'),
            h('div', null, 'Newly unlocked'),
            h('div', { className: 'col-right' }, 'New')
          ),
          gains.map(function (g) {
            var vis = st.getTierVisual(g.audience_slug || 'public');
            var chList = Array.isArray(g.chapters) ? g.chapters : [];
            var rangeLabel = chList.length
              ? (chList.length === 1
                ? ('Ch. ' + (chList[0].display_number || chList[0].reading_position))
                : ('Ch. ' + (chList[0].display_number || chList[0].reading_position) + '–' + (chList[chList.length - 1].display_number || chList[chList.length - 1].reading_position)))
              : '—';
            return h('div', { className: 'outcome-row', style: { '--tier-color': vis.color } },
              h('div', { className: 'outcome-row-top' },
                h('div', { className: 'outcome-aud' },
                  h('span', { className: 'dot-inline', style: { background: vis.color } }),
                  h('span', null, g.audience_name)
                ),
                h('div', { className: 'outcome-shift' }, h('strong', null, rangeLabel)),
                h('div', { className: 'outcome-delta' }, '+' + (g.chapter_count || chList.length))
              ),
              h('div', { className: 'outcome-chapters' }, chList.map(function (c) {
                var multi = (Number(c.boundaries_crossed) || 0) >= 2;
                var labelTitle = WB().stripRedundantChapterPrefix(c);
                return h('div', { className: 'outcome-ch-line' },
                  h('span', null, (c.display_number ? (c.display_number + ' · ') : '') + labelTitle),
                  h('span', { className: 'preview-item-tags' },
                    c.is_nsfw ? h('span', { className: 'tag-18' }, '18+') : null,
                    multi ? h('span', { className: 'boundary-pill' }, c.boundaries_crossed + '× tiers') : null
                  )
                );
              }))
            );
          })
        ));
      } else {
        previewSlot.appendChild(h('div', { className: 'outcome-table' },
          h('div', { className: 'outcome-head' },
            h('div', null, 'Chapter'),
            h('div', null, 'Access change'),
            h('div', { className: 'col-right' }, 'Tiers')
          ),
          movements.map(function (m) {
            var fromTierObj = m.from_tier_id ? st.getTier(m.from_tier_id) : null;
            var toTierObj = m.to_tier_id ? st.getTier(m.to_tier_id) : null;
            var fVis = st.getTierVisual(fromTierObj || 'public');
            var tVis = st.getTierVisual(toTierObj || 'public');
            var multi = (Number(m.boundaries_crossed) || 0) >= 2;
            return h('div', { className: 'outcome-row' },
              h('div', { className: 'outcome-row-top' },
                h('div', { className: 'outcome-aud', style: { fontSize: '12.5px' } },
                  'Ch. ' + (m.display_number || m.reading_position) + ' · ' + WB().stripRedundantChapterPrefix(m)
                ),
                h('div', { className: 'outcome-shift' },
                  h('span', { style: { color: fVis.color } }, fVis.short),
                  h('span', { className: 'studio-muted' }, '→'),
                  h('strong', { style: { color: tVis.color } }, tVis.short)
                ),
                h('div', { className: 'outcome-delta', style: { color: multi ? 'var(--brand)' : 'var(--text-soft)' } },
                  (Number(m.boundaries_crossed) || 1) + '×'
                )
              )
            );
          })
        ));
      }

      previewSlot.appendChild(h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', fontSize: '12.5px', color: 'var(--muted)' } },
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', cursor: 'pointer', color: 'var(--text-soft)' } },
          h('input', {
            type: 'checkbox', checked: reqState.announce_discord,
            onChange: function (ev) { reqState.announce_discord = ev.target.checked; }
          }),
          'Announce on Discord in 3 minutes'
        ),
        h('span', null, movements.length + ' ' + (movements.length === 1 ? 'chapter' : 'chapters') + ' changing')
      ));
    }

    var body = h('div', { style: { display: 'grid', gap: '14px' } }, controlsWrap, previewSlot);
    renderControls();
    runPreview();

    UI().openModal({
      title: 'Advance chapter access',
      wide: true,
      bodyNode: body,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          applyBtn.addEventListener('click', async function () {
            if (!previewData || !previewData.can_apply) return;
            applyBtn.disabled = true;
            applyBtn.textContent = 'Releasing…';
            try {
              var res = await DB().applyChapterReleaseBatch(
                story.id,
                buildRequestPayload(),
                previewData.state_fingerprint,
                commitIdemKey
              );
              if (res && res.error === 'stale_preview') {
                UI().toast('Chapters changed while this dialog was open — preview refreshed. Review and confirm again.', 'warn', 5200);
                previewData = res.fresh_preview || null;
                commitIdemKey = DB().makeUniqueId();
                renderPreviewArea();
                return;
              }
              if (!res || res.ok === false) {
                throw new Error((res && res.message) || 'Could not apply release.');
              }
              var movedIds = Array.isArray(previewData.chapter_movements)
                ? previewData.chapter_movements.map(function (m) { return m.chapter_id; })
                : [];
              viewState.justShiftedIds = new Set(movedIds);
              setTimeout(function () { viewState.justShiftedIds.clear(); }, 800);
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
      ['preserve', 'Preserve existing chapter numbers (Recommended for published chapters)'],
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
        'Saving order updates reading sequence atomically with zero changes to chapter access, publication status, notifications, or release history.'
      ),
      radioGroup,
      h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer', paddingTop: '4px' } },
        includePubCheck,
        'Also renumber already-published chapters (unchecked = drafts & blank labels only)'
      ),
      h('div', { className: 'warn-banner', style: { margin: 0 } }, 'Chapter titles are never modified by rearranging or renumbering.')
    );

    UI().openModal({
      title: 'Save chapter arrangement',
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
  // Unified Chapter Row Action Menu (⋯ Button AND Right-Click + Copy as ▸ Submenu)
  // --------------------------------------------------------------------------
  function openChapterActionMenu(chapter, posOrAnchor) {
    closeContextMenu();
    closeFloatingConfirm(true);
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

    // 1. Navigation & Copy as ▸ submenu
    item('Edit chapter', 'editor', function () {
      window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(chapter.id));
    });
    item('Open in reader', 'external', function () {
      window.open(WB().buildReaderChapterUrl(chapter.id), '_blank', 'noopener');
    });

    // Nested "Copy as ▸" submenu (Rich text, Markdown, Plain text, Context export, Reader link)
    var copySubWrap = h('div', { className: 'ctx-sub-wrap' });
    var copyTrigger = h('button', {
      type: 'button',
      role: 'menuitem',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      style: { justifyContent: 'space-between' },
      onClick: function (ev) {
        ev.stopPropagation();
        var open = copySubWrap.classList.toggle('is-open');
        copyTrigger.setAttribute('aria-expanded', String(open));
      }
    },
      h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } },
        h('span', { html: svg('copy', 13), style: { display: 'inline-flex' } }),
        h('span', null, 'Copy as')
      ),
      h('span', { html: svg('chevronRight', 12), style: { display: 'inline-flex', color: 'var(--muted)' } })
    );

    function subItem(title, sub, onClick) {
      return h('button', {
        type: 'button',
        role: 'menuitem',
        onClick: function (ev) {
          ev.stopPropagation();
          closeContextMenu();
          onClick();
        }
      },
        h('span', { style: { display: 'block' } },
          h('strong', { style: { fontWeight: '600', color: 'var(--text)' } }, title),
          sub ? h('span', { className: 'ctx-sub-meta' }, sub) : null
        )
      );
    }

    var copySubmenu = h('div', { className: 'ctx-submenu', role: 'menu', 'aria-label': 'Copy chapter formats' },
      subItem('Rich text', 'Formatted HTML for Patreon / Docs', function () { WB().copyChapterContentAs(chapter, 'rich'); }),
      subItem('Markdown', 'Clean .md without media embeds', function () { WB().copyChapterContentAs(chapter, 'markdown'); }),
      subItem('Plain text', 'Unformatted prose', function () { WB().copyChapterContentAs(chapter, 'text'); }),
      subItem('Context export', 'Structured chapter reference block', function () { WB().copyChapterContentAs(chapter, 'context'); }),
      h('div', { className: 'ctx-sep' }),
      subItem('Copy reader link', null, async function () {
        var ok = await UI().copyToClipboard(WB().buildReaderChapterUrl(chapter.id));
        UI().toast(ok ? 'Reader link copied.' : 'Clipboard access denied.', ok ? 'success' : 'error');
      })
    );
    copySubWrap.appendChild(copyTrigger);
    copySubWrap.appendChild(copySubmenu);
    menu.appendChild(copySubWrap);

    // 2. Arrangement
    sep();
    item('Insert chapter before', 'plus', function () {
      WB().openInsertChapterModal(story, chapter, 'before', refreshStoryData);
    });
    item('Insert chapter after', 'plus', function () {
      WB().openInsertChapterModal(story, chapter, 'after', refreshStoryData);
    });
    item('Move chapter to…', 'sort', function () {
      WB().openMoveDestinationModal([chapter.id], sortedCanonicalChapters(), async function (nextIds) {
        if (viewState.arrangeMode) pushArrangeOrder(nextIds);
        else await commitReorderIds(nextIds, 'preserve', {});
      });
    });
    item('Duplicate as draft', 'copy', function () {
      duplicateAsDraft(chapter);
    });

    // 3. Access & Scheduling
    sep();
    item('Change audience…', 'access', function () {
      openChangeAudienceModal([chapter]);
    });
    item(existingSched ? 'Edit schedule…' : 'Schedule release…', 'clock', function () {
      WB().openScheduleModal(story, chapter, existingSched, refreshStoryData);
    });
    item(isFixed ? 'Return to normal progression' : 'Set fixed audience', 'pin', function () {
      applyManualChanges([{
        chapter_id: chapter.id,
        release_behavior: isFixed ? 'standard' : 'fixed_audience'
      }], {
        toast: isFixed ? 'Returned to normal progression.' : 'Pinned as fixed audience.'
      });
    });
    item(chapter.is_nsfw ? 'Mark as Regular (SFW)' : 'Mark as 18+ Mature', 'shield', function () {
      var nextNsfw = !chapter.is_nsfw;
      var passTier = WB().getWebnovelPassTier(window.StudioState.tiers);
      var patch = { chapter_id: chapter.id, is_nsfw: nextNsfw };
      if (nextNsfw && !chapter.required_tier_id && passTier) {
        patch.required_tier_id = passTier.id;
      } else if (!nextNsfw && passTier && chapter.required_tier_id === passTier.id) {
        patch.required_tier_id = null;
      }
      applyManualChanges([patch], {
        toast: nextNsfw ? 'Marked 18+ Mature.' : 'Marked Regular.'
      });
    });

    // 4. Publication
    sep();
    if (chapter.is_published) {
      item('Unpublish to draft', 'eyeOff', function () {
        unpublishChapterIds([chapter.id]);
      });
    } else {
      item('Publish…', 'send', function () {
        window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(chapter.id));
        UI().toast('Review and click Publish in the Editor to choose audience & cascade.', 'info', 3600);
      });
    }

    // 5. Destructive
    sep();
    item('Delete permanently', 'trash', function () {
      deleteChapterRow(chapter);
    }, { danger: true });

    menu.style.visibility = 'hidden';
    menu.hidden = false;
    document.body.appendChild(menu);

    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var mw = menu.offsetWidth || 236;
    var mh = menu.offsetHeight || 380;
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

    // Flip "Copy as" flyout to the left when menu is near the right viewport edge
    var finalRect = menu.getBoundingClientRect();
    if (finalRect.right + 225 > vw) {
      copySubWrap.classList.add('is-flip-left');
    }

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
  // Morphing Hairline-to-Pill Discrete Tier Slider + Inline Confirm Popover
  // --------------------------------------------------------------------------
  function openSliderConfirmPopover(chapter, targetTier, anchorCell) {
    var st = window.StudioState;
    var targetId = targetTier ? (targetTier.id || null) : null;
    var curId = chapter.required_tier_id || null;
    if (targetId === curId) {
      viewState.dragPreview = null;
      renderProgressionDynamicOnly();
      return;
    }

    // Unpublished drafts save immediately without a live-release confirmation popover
    if (!chapter.is_published) {
      applyManualChanges([{ chapter_id: chapter.id, required_tier_id: targetId }], {
        toast: 'Draft Ch. ' + (WB().displayNumberOf(chapter) || WB().positionOf(chapter)) + ' target set to ' + (targetTier ? targetTier.name : 'Public') + '.'
      });
      return;
    }

    closeFloatingConfirm(false);
    anchorCell.classList.add('is-pending-confirm');
    var fromTier = curId ? st.getTier(curId) : null;
    var fromVis = st.getTierVisual(fromTier || 'public');
    var toVis = st.getTierVisual(targetTier || 'public');
    var fromRank = fromTier ? WB().rankOf(fromTier) : 0;
    var toRank = targetTier ? WB().rankOf(targetTier) : 0;
    var isRestricting = toRank > fromRank;

    var pop = h('div', { className: 'slider-confirm-pop', role: 'dialog', 'aria-label': 'Confirm access change' },
      h('div', { className: 'slider-confirm-title' }, 'Ch. ' + (WB().displayNumberOf(chapter) || WB().positionOf(chapter)) + ' · ' + WB().stripRedundantChapterPrefix(chapter)),
      h('div', { className: 'slider-confirm-flow' },
        h('span', { style: { color: fromVis.color } }, fromVis.short),
        h('span', { className: 'studio-muted', html: svg('arrowRight', 13) }),
        h('span', { style: { color: toVis.color } }, toVis.short)
      ),
      isRestricting
        ? h('p', { className: 'slider-confirm-warn' },
            h('span', { html: svg('warning', 13), style: { flex: 'none', marginTop: '2px' } }),
            h('span', null, (fromTier ? fromTier.name : 'Public') + ' readers will immediately lose access to this live chapter.')
          )
        : h('p', { className: 'slider-confirm-copy' },
            'Unlocks this chapter for ' + (targetTier ? targetTier.name : 'Public') + ' readers right away.'
          ),
      h('div', { className: 'slider-confirm-actions' },
        h('button', {
          type: 'button', className: 'btn ghost sm',
          onClick: function () { closeFloatingConfirm(true); }
        }, 'Cancel'),
        h('button', {
          type: 'button', className: isRestricting ? 'btn danger-ghost sm' : 'btn story sm',
          onClick: function () {
            closeFloatingConfirm(false);
            applyManualChanges([{ chapter_id: chapter.id, required_tier_id: targetId }], {
              toast: 'Ch. ' + (WB().displayNumberOf(chapter) || WB().positionOf(chapter)) + ': ' + fromVis.short + ' → ' + toVis.short + '.',
              toastTone: isRestricting ? 'warn' : 'success'
            });
          }
        }, isRestricting ? 'Restrict access' : 'Apply')
      )
    );

    document.body.appendChild(pop);
    var r = anchorCell.getBoundingClientRect();
    positionFixedEl(pop, r.left - 10, r.bottom + 8);

    var onOutside = function (ev) {
      if (pop.contains(ev.target) || anchorCell.contains(ev.target)) return;
      closeFloatingConfirm(true);
    };
    var onEsc = function (ev) {
      if (ev.key === 'Escape') closeFloatingConfirm(true);
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onEsc, true);

    viewState.activeFloatingEl = {
      close: function () {
        anchorCell.classList.remove('is-pending-confirm');
        document.removeEventListener('pointerdown', onOutside, true);
        document.removeEventListener('keydown', onEsc, true);
        pop.remove();
      }
    };
  }

  function wireDiscreteTierSlider(trackEl, chapter, stops, cellEl, trEl, labelSpan) {
    var st = window.StudioState;
    if (!stops.length || stops.length < 2) return;

    function idxFromClientX(clientX) {
      var r = trackEl.getBoundingClientRect();
      var inset = 11;
      var span = Math.max(1, r.width - inset * 2);
      var ratio = Math.max(0, Math.min(1, (clientX - (r.left + inset)) / span));
      return Math.round(ratio * (stops.length - 1));
    }

    function applyPreviewAt(stopIdx, showTip) {
      var target = stops[stopIdx];
      var vis = st.getTierVisual(target);
      var frac = stopIdx / (stops.length - 1);
      var thumbLeft = 'calc(11px + ' + frac + ' * (100% - 22px))';

      trEl.setAttribute('data-tier-key', vis.key);
      trEl.style.setProperty('--tier-color', vis.color);
      trEl.style.setProperty('--tier-rgb', vis.rgb);
      if (labelSpan) labelSpan.textContent = target.id ? target.name : 'Public';

      trackEl.style.setProperty('--slider-frac', String(frac));
      trackEl.setAttribute('aria-valuenow', String(stopIdx));
      trackEl.setAttribute('aria-valuetext', target.id ? target.name : 'Public');

      trackEl.querySelectorAll('.tier-stop-dot').forEach(function (dot, i) {
        dot.classList.toggle('is-passed', i <= stopIdx);
      });

      var nextId = target.id || null;
      var curId = chapter.required_tier_id || null;
      viewState.dragPreview = nextId === curId ? null : { chapterId: chapter.id, tierId: nextId, tierSlug: target.slug };
      renderProgressionDynamicOnly();

      var tip = cellEl.querySelector('.slider-drag-tip');
      if (showTip) {
        if (!tip) {
          tip = h('div', { className: 'slider-drag-tip' });
          cellEl.appendChild(tip);
        }
        var curTierObj = curId ? st.getTier(curId) : null;
        var origRank = curTierObj ? WB().rankOf(curTierObj) : 0;
        var nextRank = WB().rankOf(target);
        var sub = 'Current access level';
        if (!chapter.is_published && nextRank !== origRank) sub = 'Draft target: ' + vis.short;
        else if (nextRank < origRank) sub = 'Unlocks for ' + vis.short + ' readers';
        else if (nextRank > origRank) sub = 'Restricts lower tiers';
        tip.style.left = thumbLeft;
        tip.innerHTML = '<strong>' + UI().escapeHtml(target.id ? target.name : 'Public') + '</strong><span>' + UI().escapeHtml(sub) + '</span>';
      } else if (tip) {
        tip.remove();
      }
    }

    trackEl.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 || viewState.arrangeMode) return;
      ev.preventDefault();
      closeContextMenu();
      closeFloatingConfirm(false);
      UI().closeAllPopovers();
      cellEl.classList.add('is-dragging');
      try { trackEl.setPointerCapture(ev.pointerId); } catch (_) {}

      var curIdx = idxFromClientX(ev.clientX);
      applyPreviewAt(curIdx, true);

      function onMove(mv) {
        var nextIdx = idxFromClientX(mv.clientX);
        if (nextIdx !== curIdx) {
          curIdx = nextIdx;
          applyPreviewAt(curIdx, true);
        }
      }
      function onUp() {
        trackEl.removeEventListener('pointermove', onMove);
        trackEl.removeEventListener('pointerup', onUp);
        trackEl.removeEventListener('pointercancel', onUp);
        cellEl.classList.remove('is-dragging');
        var tip = cellEl.querySelector('.slider-drag-tip');
        if (tip) tip.remove();
        openSliderConfirmPopover(chapter, stops[curIdx], cellEl);
      }
      trackEl.addEventListener('pointermove', onMove);
      trackEl.addEventListener('pointerup', onUp);
      trackEl.addEventListener('pointercancel', onUp);
    });

    trackEl.addEventListener('keydown', function (ev) {
      if (viewState.arrangeMode) return;
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      var curId = chapter.required_tier_id || null;
      var curIdx = stops.findIndex(function (s) { return (s.id || null) === curId; });
      if (curIdx < 0) curIdx = 0;
      var nextIdx = Math.max(0, Math.min(stops.length - 1, curIdx + (ev.key === 'ArrowRight' ? 1 : -1)));
      if (nextIdx === curIdx) return;
      applyPreviewAt(nextIdx, false);
      openSliderConfirmPopover(chapter, stops[nextIdx], cellEl);
    });
  }

  // --------------------------------------------------------------------------
  // Level 2: Chapter Progression Ribbon (Flicker-free dynamic updates!)
  // --------------------------------------------------------------------------
  function showRibbonTooltip(anchorEl, chapter) {
    removeRibbonTooltip();
    var st = window.StudioState;
    var tObj = effectiveTierObjFor(chapter);
    var schedMap = activeScheduleByChapter();
    var sched = schedMap.get(chapter.id);
    var disp = WB().displayNumberOf(chapter) || String(WB().positionOf(chapter));
    var tip = h('div', { className: 'ribbon-tip', id: 'studio-ribbon-tip' },
      h('strong', null, 'Ch. ' + disp + ' · ' + WB().stripRedundantChapterPrefix(chapter)),
      h('span', null, (tObj ? tObj.name : 'Public') + (chapter.is_nsfw ? ' · 18+' : '') + (sched ? ' · Scheduled' : ''))
    );
    document.body.appendChild(tip);
    var r = anchorEl.getBoundingClientRect();
    var tr = tip.getBoundingClientRect();
    tip.style.left = Math.round(Math.max(10, Math.min(window.innerWidth - tr.width - 10, r.left + r.width / 2 - tr.width / 2))) + 'px';
    tip.style.top = Math.round(Math.max(10, r.top - tr.height - 8)) + 'px';
  }

  function renderProgressionDynamicOnly() {
    var dynHost = viewState.root ? viewState.root.querySelector('#studio-prog-dynamic') : null;
    if (!dynHost) return;
    var story = activeStory();
    var st = window.StudioState;
    var tally = computeLiveTally();
    var preview = viewState.hoverAdvancePreview ? computeLocalHoverAdvancePreview() : null;

    var evilLane = tally.tierLanes[tally.tierLanes.length - 1];
    var evilCount = evilLane ? evilLane.count : 0;

    var surplusEl;
    if (preview && preview.movements.length) {
      surplusEl = h('span', { className: 'prog-preview-callout' },
        'Previewing +1 release: ' + preview.movements.length + ' chapters shifting · Surplus ' + preview.surplusBefore + ' → ' + preview.surplusAfter
      );
    } else if (evilCount === 0) {
      surplusEl = h('span', { className: 'prog-status-call' },
        h('strong', null, 'No surplus remaining'),
        ' · Evil and Nemesis currently have equal access'
      );
    } else {
      surplusEl = h('span', { className: 'prog-status-call' },
        h('strong', null, evilCount + ' surplus ' + (evilCount === 1 ? 'chapter' : 'chapters')),
        ' ahead of Nemesis'
      );
    }

    var schedEl;
    if (tally.nextSchedule) {
      var schCh = st.getChapter(tally.nextSchedule.chapter_id);
      var targetTier = tally.nextSchedule.target_tier_id ? st.getTier(tally.nextSchedule.target_tier_id) : null;
      var schDisp = schCh ? (WB().displayNumberOf(schCh) || WB().positionOf(schCh)) : '?';
      schedEl = h('button', {
        type: 'button',
        className: 'prog-inline-link',
        style: { color: 'var(--text-soft)', fontWeight: '500' },
        onClick: function () { WB().openScheduleModal(story, schCh, tally.nextSchedule, refreshStoryData); }
      },
        'Next unlock: ',
        h('strong', { style: { color: 'var(--text)' } }, 'Ch. ' + schDisp),
        ' → ' + (targetTier ? st.getTierVisual(targetTier).short : 'Public') + ' (' + UI().formatRelativeTime(tally.nextSchedule.release_at) + ')'
      );
    } else {
      schedEl = h('span', null,
        'No releases scheduled · ',
        h('button', {
          type: 'button', className: 'prog-inline-link',
          onClick: function () { WB().openScheduleModal(story, null, null, refreshStoryData); }
        }, 'Schedule next')
      );
    }

    var lanesNodes = tally.tierLanes.map(function (lane) {
      var vis = lane.visual;
      var count = lane.count;
      var isEmpty = count === 0;
      var isActive = viewState.tierFilterId === lane.tier.id;
      var flexWeight = Math.max(count, lane.target ? Math.min(lane.target, 2.2) : 1.5);
      var ratioText = lane.target != null
        ? (count + ' / ' + lane.target)
        : (count === 0 ? 'No surplus' : (count + ' surplus'));
      var isDrift = lane.target != null && count !== lane.target;

      var barChildren;
      if (isEmpty) {
        barChildren = [h('span', null, lane.isSurplus ? '0 surplus' : 'Empty')];
      } else if (count > 12) {
        // Condense huge ranges cleanly instead of cramming 20 tiny segments
        var firstCh = lane.chapters[0];
        var lastCh = lane.chapters[lane.chapters.length - 1];
        barChildren = [h('button', {
          type: 'button', className: 'ribbon-seg',
          onClick: function () {
            viewState.tierFilterId = viewState.tierFilterId === lane.tier.id ? '' : lane.tier.id;
            render();
          }
        }, 'Ch. ' + (WB().displayNumberOf(firstCh) || WB().positionOf(firstCh)) + '–' + (WB().displayNumberOf(lastCh) || WB().positionOf(lastCh)) + ' (' + count + ')')];
      } else {
        barChildren = lane.chapters.map(function (ch) {
          var mv = preview ? preview.movementMap.get(ch.id) : null;
          var disp = WB().displayNumberOf(ch) || String(WB().positionOf(ch));
          var segStyle = mv ? { '--dest-color': mv.toVisual.color, '--dest-rgb': mv.toVisual.rgb } : {};
          var segBtn = h('button', {
            type: 'button',
            className: 'ribbon-seg' + (ch.is_nsfw ? ' is-nsfw' : '') + (mv ? ' is-shifting' : ''),
            style: segStyle,
            onClick: function () {
              removeRibbonTooltip();
              viewState.filter = 'all';
              viewState.tierFilterId = '';
              viewState.search = '';
              render();
              var row = viewState.root && viewState.root.querySelector('.ch-grid-row[data-chapter-id="' + ch.id + '"]');
              if (row) {
                row.scrollIntoView({ behavior: 'smooth', block: 'center' });
                row.classList.add('is-just-shifted');
                setTimeout(function () { row.classList.remove('is-just-shifted'); }, 800);
              }
            }
          }, disp);
          segBtn.addEventListener('mouseenter', function () { showRibbonTooltip(segBtn, ch); });
          segBtn.addEventListener('mouseleave', removeRibbonTooltip);
          return segBtn;
        });
      }

      return h('div', {
        className: 'ribbon-group' + (isEmpty ? ' is-empty' : '') + (isActive ? ' is-filter-active' : ''),
        style: { flex: flexWeight + ' 1 0', '--tier-color': vis.color, '--tier-rgb': vis.rgb }
      },
        h('button', {
          type: 'button',
          className: 'ribbon-group-head',
          title: 'Filter list to ' + lane.tier.name,
          onClick: function () {
            viewState.tierFilterId = viewState.tierFilterId === lane.tier.id ? '' : lane.tier.id;
            render();
          }
        },
          h('span', { className: 'ribbon-group-name' },
            h('span', { className: 'dot-inline', style: { background: vis.color } }),
            vis.short
          ),
          h('span', { className: 'ribbon-group-adv' }, '+' + lane.cumulativeAdvance)
        ),
        h('div', { className: 'ribbon-bar' }, barChildren),
        h('div', { className: 'ribbon-group-foot' },
          h('span', { className: 'ribbon-ratio' + (isDrift ? ' is-drift' : '') }, ratioText),
          h('span', null, lane.target != null ? 'target' : '')
        )
      );
    });

    dynHost.innerHTML = '';
    dynHost.appendChild(h('div', { className: 'ribbon-stage' },
      h('button', {
        type: 'button',
        className: 'ribbon-baseline' + (viewState.tierFilterId === '__baseline__' ? ' is-active' : ''),
        title: 'Filter to Public & Mature Access Pass chapters',
        onClick: function () {
          viewState.tierFilterId = viewState.tierFilterId === '__baseline__' ? '' : '__baseline__';
          render();
        }
      },
        h('span', { className: 'ribbon-baseline-main' }, 'Through Ch. ' + tally.throughNum),
        h('span', { className: 'ribbon-baseline-sub' },
          h('span', null, h('span', { className: 'dot-inline', style: { background: 'var(--tier-public)' } }), tally.publicCount + ' public'),
          h('span', null, h('span', { className: 'dot-inline', style: { background: 'var(--tier-pass)' } }), tally.passCount + ' mature')
        )
      ),
      h('div', { className: 'ribbon-lanes' }, lanesNodes)
    ));
    dynHost.appendChild(h('div', { className: 'prog-foot' },
      h('div', null, surplusEl),
      h('div', null, schedEl)
    ));
  }

  function buildProgressionSection(tally, story, unpostedCount, onHoverChange) {
    var st = window.StudioState;
    var advBtn = h('button', {
      type: 'button',
      className: 'btn gold sm',
      disabled: !story || st.saveOutcomeUncertain || viewState.arrangeMode,
      onClick: function () {
        viewState.hoverAdvancePreview = false;
        openAdvanceModal();
      }
    }, h('span', { html: svg('arrowUp', 13) }), 'Advance +1');

    advBtn.addEventListener('mouseenter', function () {
      if (viewState.arrangeMode || viewState.dragPreview) return;
      viewState.hoverAdvancePreview = true;
      renderProgressionDynamicOnly();
      if (typeof onHoverChange === 'function') onHoverChange();
    });
    advBtn.addEventListener('mouseleave', function () {
      if (!viewState.hoverAdvancePreview) return;
      viewState.hoverAdvancePreview = false;
      renderProgressionDynamicOnly();
      if (typeof onHoverChange === 'function') onHoverChange();
    });

    var sec = h('section', { className: 'progression-section', 'aria-label': 'Release progression' },
      h('div', { className: 'prog-head' },
        h('div', { className: 'prog-head-left' },
          h('h2', { className: 'prog-title' }, 'Release progression'),
          h('span', { className: 'prog-summary' },
            tally.publishedCount + ' published · ' + tally.draftCount + ' ' + (tally.draftCount === 1 ? 'draft' : 'drafts') +
            (tally.bonusCount ? (' · ' + tally.bonusCount + ' fixed bonus') : '')
          )
        ),
        h('div', { className: 'prog-actions' },
          advBtn,
          h('button', {
            type: 'button', className: 'btn ghost sm',
            disabled: !story || st.saveOutcomeUncertain || viewState.arrangeMode,
            onClick: function () { WB().openScheduleModal(story, null, null, refreshStoryData); }
          }, h('span', { html: svg('clock', 13) }), 'Schedule'),
          h('button', {
            type: 'button',
            className: 'btn sm ' + (viewState.drawer === 'history' ? 'gold' : 'ghost'),
            disabled: !story,
            onClick: function () {
              viewState.drawer = viewState.drawer === 'history' ? '' : 'history';
              render();
            }
          },
            h('span', { html: svg('history', 13) }),
            'Release history',
            unpostedCount > 0 ? h('span', { className: 'studio-count-pill' }, String(unpostedCount)) : null
          )
        )
      ),
      h('div', { className: 'prog-dynamic', id: 'studio-prog-dynamic' })
    );
    return sec;
  }

  // --------------------------------------------------------------------------
  // Chronological Overlay Release History Drawer (Never Squeezes Workspace!)
  // --------------------------------------------------------------------------
  function formatDayGroupLabel(isoStr) {
    var d = new Date(isoStr || Date.now());
    if (isNaN(d.getTime())) return 'EARLIER';
    var now = new Date();
    var todayStr = now.toDateString();
    var yest = new Date(now.getTime() - 86400000).toDateString();
    if (d.toDateString() === todayStr) return 'TODAY';
    if (d.toDateString() === yest) return 'YESTERDAY';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
  }

  function formatShortTime(isoStr) {
    var d = new Date(isoStr || Date.now());
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  function buildReleaseHistoryOverlay() {
    var st = window.StudioState;
    var story = activeStory();
    // Collapse standalone 'undo' audit records into their reverted parent batch so history stays clean
    var allBatches = (st.releaseBatches || []).filter(function (b) { return b && b.batch_type !== 'undo'; });
    var latestUndoable = allBatches.find(function (b) { return !b.reverted_at; }) || null;
    var unposted = unpostedBatches();
    var pendingSchedules = (st.chapterSchedules || []).filter(function (s) {
      return s && (s.status === 'pending' || s.status === 'needs_review' || s.status === 'failed');
    });

    var visibleBatches = viewState.historyTab === 'unposted'
      ? unposted
      : allBatches;

    var selectedBatches = allBatches.filter(function (b) {
      return viewState.selectedBatchIds.has(b.id) && !b.reverted_at && b.batch_type !== 'unpublish';
    });

    var hasPendingGrace = false;
    var bodyNodes = [];

    if (viewState.historyTab === 'scheduled') {
      if (!pendingSchedules.length) {
        bodyNodes.push(h('div', { className: 'studio-empty', style: { padding: '28px 12px' } },
          'No releases scheduled · ',
          h('button', {
            type: 'button', className: 'prog-inline-link',
            onClick: function () { viewState.drawer = ''; render(); WB().openScheduleModal(story, null, null, refreshStoryData); }
          }, 'Schedule next')
        ));
      } else {
        bodyNodes.push(h('div', { className: 'timeline-day' },
          h('div', { className: 'timeline-day-label' }, 'UPCOMING'),
          h('div', { className: 'timeline-list' }, pendingSchedules.map(function (sch) {
            var ch = st.getChapter(sch.chapter_id);
            var fromT = ch && ch.required_tier_id ? st.getTier(ch.required_tier_id) : null;
            var toT = sch.target_tier_id ? st.getTier(sch.target_tier_id) : null;
            var fVis = st.getTierVisual(fromT || 'public');
            var tVis = st.getTierVisual(toT || 'public');
            return h('div', { className: 'timeline-entry' },
              h('div', { className: 'timeline-entry-top' },
                h('span', { className: 'timeline-time' }, new Date(sch.release_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })),
                h('span', { className: 'timeline-status' }, sch.status === 'needs_review' ? 'Needs review' : UI().formatRelativeTime(sch.release_at))
              ),
              h('div', { className: 'timeline-title' }, ch ? ('Ch. ' + (WB().displayNumberOf(ch) || WB().positionOf(ch)) + ' · ' + WB().stripRedundantChapterPrefix(ch)) : 'Scheduled chapter'),
              h('div', { className: 'timeline-move-row' },
                h('span', { style: { color: fVis.color } }, ch && !ch.is_published ? 'Draft' : fVis.short),
                h('span', { className: 'studio-muted' }, '→'),
                h('span', { style: { color: tVis.color } }, tVis.short)
              ),
              h('div', { className: 'timeline-foot' },
                h('span', null, sch.advance_mode === 'all' ? 'Also advances everyone' : (sch.advance_mode === 'paid_only' ? 'Also advances paid tiers' : 'This chapter only')),
                h('button', {
                  type: 'button', className: 'prog-inline-link',
                  onClick: function () { viewState.drawer = ''; render(); WB().openScheduleModal(story, ch, sch, refreshStoryData); }
                }, 'Edit')
              )
            );
          }))
        ));
      }
    } else if (!visibleBatches.length) {
      bodyNodes.push(h('div', { className: 'studio-empty', style: { padding: '28px 12px' } },
        viewState.historyTab === 'unposted' ? 'All releases have been marked posted.' : 'No releases recorded yet.'
      ));
    } else {
      var groups = new Map();
      visibleBatches.forEach(function (batch) {
        var gKey = formatDayGroupLabel(batch.created_at);
        if (!groups.has(gKey)) groups.set(gKey, []);
        groups.get(gKey).push(batch);
      });

      groups.forEach(function (itemsList, dayLabel) {
        bodyNodes.push(h('div', { className: 'timeline-day' },
          h('div', { className: 'timeline-day-label' }, dayLabel),
          h('div', { className: 'timeline-list' }, itemsList.map(function (batch) {
            var items = Array.isArray(batch.chapter_release_batch_items) ? batch.chapter_release_batch_items : [];
            var anns = Array.isArray(batch.discord_announcements)
              ? batch.discord_announcements
              : (batch.discord_announcements ? [batch.discord_announcements] : []);
            var ann = anns[0] || null;
            var isReverted = Boolean(batch.reverted_at);
            var isGainBatch = !isReverted && batch.batch_type !== 'unpublish';
            var isLatest = latestUndoable && latestUndoable.id === batch.id;
            var checked = viewState.selectedBatchIds.has(batch.id);
            var isExpanded = viewState.expandedReversedIds.has(batch.id);

            var statusLabel = isReverted
              ? h('span', { className: 'timeline-status is-reversed' }, 'Reversed')
              : (isGainBatch
                ? h('span', { className: 'timeline-status' + (batch.patreon_status === 'posted' ? ' is-posted' : '') },
                    batch.patreon_status === 'posted' ? 'Posted' : (batch.patreon_status === 'copied' ? 'Copied' : 'Not posted')
                  )
                : h('span', { className: 'timeline-status is-reversed' }, 'Unpublished'));

            var movesNode = (!isReverted || isExpanded)
              ? h('div', { className: 'timeline-moves' }, items.slice(0, 8).map(function (it) {
                  var ch = st.getChapter(it.chapter_id);
                  var num = ch ? (WB().displayNumberOf(ch) || String(WB().positionOf(ch))) : (it.display_number || '?');
                  var fromT = it.from_required_tier_id ? st.getTier(it.from_required_tier_id) : null;
                  var toT = it.to_required_tier_id ? st.getTier(it.to_required_tier_id) : null;
                  var fVis = st.getTierVisual(fromT || 'public');
                  var tVis = st.getTierVisual(toT || 'public');
                  return h('div', { className: 'timeline-move-row' },
                    h('span', { style: { minWidth: '30px', color: 'var(--text)' } }, num),
                    h('span', { style: { color: it.from_is_published === false ? 'var(--muted)' : fVis.color } }, it.from_is_published === false ? 'Draft' : fVis.short),
                    h('span', { className: 'studio-muted' }, '→'),
                    h('span', { style: { color: it.to_is_published === false ? 'var(--muted)' : tVis.color } }, it.to_is_published === false ? 'Draft' : tVis.short)
                  );
                }))
              : h('div', { style: { fontSize: '12px', color: 'var(--muted)' } },
                  'Released at ' + formatShortTime(batch.created_at) + ' · Reversed ' + UI().formatRelativeTime(batch.reverted_at)
                );

            // Discord status + inline controls
            var discordText = 'Discord: Skipped';
            var discordControls = [];
            if (ann) {
              var dStatus = ann.status || 'pending_grace';
              if (dStatus === 'pending_grace') {
                hasPendingGrace = true;
                discordText = 'Discord: Sending in ' + WB().formatCountdown(ann.send_after);
                discordControls.push(h('button', { type: 'button', className: 'prog-inline-link', onClick: function () { WB().triggerDiscordAction(ann.id, 'send_now', refreshStoryData); } }, 'Send now'));
                discordControls.push(h('button', { type: 'button', className: 'prog-inline-link', style: { color: 'var(--bad)' }, onClick: function () { WB().triggerDiscordAction(ann.id, 'cancel', refreshStoryData); } }, 'Cancel'));
              } else if (dStatus === 'sent' || dStatus === 'edited') {
                discordText = 'Discord: Sent';
                discordControls.push(h('button', { type: 'button', className: 'prog-inline-link', style: { color: 'var(--bad)' }, onClick: function () { WB().triggerDiscordAction(ann.id, 'retract', refreshStoryData); } }, 'Retract'));
              } else if (dStatus === 'failed' || dStatus === 'retry_wait') {
                discordText = 'Discord: Failed';
                discordControls.push(h('button', { type: 'button', className: 'prog-inline-link', onClick: function () { WB().triggerDiscordAction(ann.id, 'retry', refreshStoryData); } }, 'Retry'));
                discordControls.push(h('button', { type: 'button', className: 'prog-inline-link', onClick: function () { WB().triggerDiscordAction(ann.id, 'cancel', refreshStoryData); } }, 'Cancel'));
              } else {
                discordText = 'Discord: ' + dStatus.replace(/_/g, ' ');
              }
            }

            if (isReverted) {
              discordControls.push(h('button', {
                type: 'button', className: 'prog-inline-link',
                onClick: function () {
                  if (viewState.expandedReversedIds.has(batch.id)) viewState.expandedReversedIds.delete(batch.id);
                  else viewState.expandedReversedIds.add(batch.id);
                  render();
                }
              }, isExpanded ? 'Hide details' : 'View details'));
            } else if (isLatest) {
              discordControls.push(h('button', {
                type: 'button', className: 'prog-inline-link', style: { color: 'var(--bad)' },
                onClick: async function () {
                  var ok = await UI().confirm({
                    title: 'Undo latest release?',
                    message: 'Revert "' + (batch.summary_label || batch.batch_type) + '"? Chapters restore to prior access, alerts & queued emails withdraw, and Discord cancels or retracts.',
                    confirmLabel: 'Undo release',
                    danger: true
                  });
                  if (!ok) return;
                  try {
                    var undoRes = await DB().undoChapterReleaseBatch(story.id, batch.id);
                    if (!undoRes || undoRes.ok === false) {
                      UI().toast((undoRes && undoRes.message) || ('Undo refused: ' + (undoRes && undoRes.error)), 'error', 5500);
                      return;
                    }
                    viewState.selectedBatchIds.delete(batch.id);
                    UI().toast('Reversed release (' + (undoRes.restored_count || 0) + ' chapters restored).', 'info');
                    await refreshStoryData();
                  } catch (err) {
                    UI().toast((err && err.message) || 'Undo failed.', 'error');
                  }
                }
              }, 'Undo'));
            }

            return h('div', { className: 'timeline-entry' + (isReverted ? ' is-reversed' : '') + (checked ? ' is-selected' : '') },
              h('div', { className: 'timeline-entry-top' },
                h('div', { className: 'timeline-entry-left' },
                  isGainBatch ? h('input', {
                    type: 'checkbox',
                    checked: checked,
                    'aria-label': 'Select release',
                    onChange: function (ev) {
                      if (ev.target.checked) viewState.selectedBatchIds.add(batch.id);
                      else viewState.selectedBatchIds.delete(batch.id);
                      render();
                    }
                  }) : null,
                  h('span', { className: 'timeline-time' }, formatShortTime(batch.created_at))
                ),
                statusLabel
              ),
              h('div', { className: 'timeline-title' }, batch.summary_label || batch.batch_type),
              movesNode,
              h('div', { className: 'timeline-foot' },
                h('span', {
                  className: ann && ann.status === 'pending_grace' ? 'discord-grace-live' : '',
                  dataset: { sendAfter: ann && ann.status === 'pending_grace' ? ann.send_after : '' }
                }, discordText),
                h('div', { style: { display: 'inline-flex', gap: '10px', flexWrap: 'wrap' } }, discordControls)
              )
            );
          }))
        ));
      });
    }

    if (hasPendingGrace) {
      viewState.graceTimer = setInterval(function () {
        document.querySelectorAll('.discord-grace-live[data-send-after]').forEach(function (el) {
          var target = el.dataset.sendAfter;
          if (target) el.textContent = 'Discord: Sending in ' + WB().formatCountdown(target);
        });
      }, 1000);
    }

    // Contextual Sticky Bottom Bar (only when 1+ releases selected)
    var stickyBar = null;
    if (selectedBatches.length > 0) {
      var totalMoved = selectedBatches.reduce(function (sum, b) {
        return sum + (Array.isArray(b.chapter_release_batch_items) ? b.chapter_release_batch_items.length : 0);
      }, 0);

      async function runCopyUpdate(formatKey) {
        var result = WB().formatCombinedReleaseAccessList(selectedBatches, st.chapters || [], st.tiers || [], { format: formatKey });
        if (!result.text) {
          UI().toast((result.warnings[0] || 'No live audience gains in the selected release(s).'), 'warn', 4800);
          return;
        }
        var ok = await UI().copyToClipboard(result.text, result.html);
        if (!ok) return UI().toast('Clipboard access denied.', 'error');
        var gainIds = selectedBatches.map(function (b) { return b.id; });
        if (gainIds.length) {
          await DB().updateReleaseBatchPostingStatus(gainIds, 'copied').catch(function () {});
        }
        var label = formatKey === 'B' ? 'By chapter' : 'By audience';
        var warnSuffix = result.warnings.length ? (' · ' + result.warnings.join(' ')) : '';
        UI().toast('Copied update (' + label + ' · ' + result.chapterCount + ' chapter' + (result.chapterCount === 1 ? '' : 's') + ').' + warnSuffix, result.warnings.length ? 'warn' : 'success', 5500);
        await refreshStoryData();
      }

      var copyDropBtn = h('button', {
        type: 'button', className: 'btn story sm'
      }, h('span', { html: svg('copy', 13) }), 'Copy update', h('span', { html: svg('chevronDown', 12) }));

      var copyMenu = h('div', { className: 'studio-popover', hidden: true },
        h('button', {
          type: 'button',
          onClick: function () { UI().closeAllPopovers(); runCopyUpdate('A'); }
        }, h('span', null, h('strong', { style: { display: 'block' } }, 'By audience'), h('span', { className: 'ctx-sub-meta' }, 'What each membership tier received'))),
        h('button', {
          type: 'button',
          onClick: function () { UI().closeAllPopovers(); runCopyUpdate('B'); }
        }, h('span', null, h('strong', { style: { display: 'block' } }, 'By chapter'), h('span', { className: 'ctx-sub-meta' }, 'Minimum access required for each chapter')))
      );
      document.body.appendChild(copyMenu);
      var detachCopy = UI().attachPopover(copyDropBtn, copyMenu, { floating: true, align: 'left' });
      viewState.detachFns.push(function () { detachCopy(); copyMenu.remove(); });

      stickyBar = h('div', { className: 'drawer-sticky-bar' },
        h('div', { className: 'drawer-sticky-top' },
          h('span', null, selectedBatches.length + ' ' + (selectedBatches.length === 1 ? 'release' : 'releases') + ' selected · ' + totalMoved + ' chapters'),
          h('button', {
            type: 'button', className: 'prog-inline-link',
            onClick: function () { viewState.selectedBatchIds.clear(); render(); }
          }, 'Clear')
        ),
        h('div', { className: 'drawer-sticky-actions' },
          copyDropBtn,
          h('button', {
            type: 'button', className: 'btn gold sm',
            onClick: async function () {
              try {
                await DB().updateReleaseBatchPostingStatus(selectedBatches.map(function (b) { return b.id; }), 'posted');
                viewState.selectedBatchIds.clear();
                UI().toast('Marked ' + selectedBatches.length + ' release(s) as posted.', 'success');
                await refreshStoryData();
              } catch (err) {
                UI().toast((err && err.message) || 'Could not mark posted.', 'error');
              }
            }
          }, h('span', { html: svg('check', 13) }), 'Mark posted')
        )
      );
    }

    var backdrop = h('div', {
      className: 'history-overlay-backdrop',
      onClick: function () { viewState.drawer = ''; render(); }
    });

    var drawer = h('aside', { className: 'history-overlay-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Release history' },
      h('div', { className: 'history-drawer-head' },
        h('h2', null, 'Release history'),
        h('button', {
          type: 'button', className: 'icon-btn', 'aria-label': 'Close release history', html: svg('close', 15),
          onClick: function () { viewState.drawer = ''; render(); }
        })
      ),
      h('div', { className: 'history-drawer-tabs' },
        h('div', { className: 'studio-seg compact', role: 'tablist' },
          [
            ['all', 'All releases'],
            ['unposted', 'Unposted' + (unposted.length ? ' (' + unposted.length + ')' : '')],
            ['scheduled', 'Scheduled' + (pendingSchedules.length ? ' (' + pendingSchedules.length + ')' : '')]
          ].map(function (t) {
            return h('button', {
              type: 'button', role: 'tab', className: viewState.historyTab === t[0] ? 'is-active' : '',
              onClick: function () { viewState.historyTab = t[0]; render(); }
            }, t[1]);
          })
        ),
        viewState.historyTab !== 'scheduled' && unposted.length > 0
          ? h('button', {
              type: 'button', className: 'prog-inline-link',
              onClick: function () {
                viewState.selectedBatchIds.clear();
                unposted.forEach(function (b) { viewState.selectedBatchIds.add(b.id); });
                render();
              }
            }, 'Select unposted')
          : null
      ),
      h('div', { className: 'history-drawer-body' }, bodyNodes),
      stickyBar
    );

    return [backdrop, drawer];
  }

  // --------------------------------------------------------------------------
  // Secondary Tools Overlay Drawer (Pass Codes, Test Account, Censorship)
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

  function buildToolsOverlay() {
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

    var backdrop = h('div', {
      className: 'history-overlay-backdrop',
      onClick: function () { viewState.drawer = ''; render(); }
    });

    var drawer = h('aside', { className: 'history-overlay-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Access codes and author tools' },
      h('div', { className: 'history-drawer-head' },
        h('h2', null, 'Pass codes & tools'),
        h('button', {
          type: 'button', className: 'icon-btn', 'aria-label': 'Close panel', html: svg('close', 15),
          onClick: function () { viewState.drawer = ''; render(); }
        })
      ),
      h('div', { className: 'history-drawer-body' },
        h('div', { style: { display: 'grid', gap: '10px' } },
          h('strong', { style: { fontSize: '13.5px' } }, 'Lifetime Mature Access Pass codes'),
          h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12px' } }, 'Generate single-use or multi-use codes granting the pink Mature Access Pass floor.'),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
            h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, 'Max uses'),
            maxUsesInput, genBtn
          ),
          generatedBox,
          keysList
        ),
        h('div', { style: { display: 'grid', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--line)' } },
          h('strong', { style: { fontSize: '13.5px' } }, 'Author utilities'),
          h('button', {
            type: 'button', className: 'btn ghost sm', style: { justifyContent: 'space-between' },
            onClick: function () { viewState.drawer = ''; render(); WB().openTestAccountModal(); }
          }, 'Test Account tier override', h('span', { html: svg('external', 13) })),
          h('button', {
            type: 'button', className: 'btn ghost sm', style: { justifyContent: 'space-between' },
            onClick: function () { viewState.drawer = ''; render(); if (window.StudioWriterEditor) window.StudioWriterEditor.openCensorModal(); }
          }, 'Censorship Dictionary', h('span', { html: svg('shield', 13) }))
        )
      )
    );

    return [backdrop, drawer];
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
    var noteSnippets = firstNoteSnippetByChapter();
    var dupeNums = findDuplicateDisplayNumbers(chapters);
    var tally = computeLiveTally();
    var unpostedCount = unpostedBatches().length;
    var scheduledCount = schedMap.size;
    var fixedCount = chapters.filter(function (c) { return c.release_behavior === 'fixed_audience'; }).length;

    root.innerHTML = '';

    // LEVEL 1: CLEAN WRITING HEADER (Chapters + Story Picker + New Chapter)
    var storySelect = null;
    if (st.stories.length > 0) {
      storySelect = h('select', {
        className: 'studio-select',
        'aria-label': 'Active story',
        style: { width: 'auto', minHeight: '34px', maxWidth: '280px', fontSize: '12.5px', fontWeight: '600' },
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

    var header = h('header', { className: 'studio-header' },
      h('div', { className: 'studio-heading' },
        h('h1', null, 'Chapters'),
        storySelect
      ),
      h('div', { className: 'studio-actions' },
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

    var tbody = h('div', { className: 'ch-grid-body' });

    // LEVEL 2: PUBLISHING / CHAPTER PROGRESSION RIBBON
    var progSection = !viewState.arrangeMode
      ? buildProgressionSection(tally, story, unpostedCount, function () { renderTableBodyOnly(); })
      : null;

    // Rearrange Mode Control Banner
    var arrangeBanner = null;
    if (viewState.arrangeMode) {
      var dirty = arrangeIsDirty();
      var selArrCount = viewState.arrangeSelectedIds.size;
      arrangeBanner = h('div', { className: 'arrange-mode-banner' },
        h('div', { className: 'arrange-banner-left' },
          h('strong', null, 'Arrange chapters'),
          h('span', { className: 'studio-muted', style: { fontSize: '12px' } },
            'Drag handles, use ↑/↓ buttons, or select multiple rows to Move together. Access tiers, publish state, titles & notifications stay untouched.'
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

    // LEVEL 3: MANAGEMENT TOOLBAR (Filters, Search, Sort, Density, Rearrange, More ⋯)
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
        h('option', { value: 'chapter-desc', selected: st.dashboardSort === 'chapter-desc' }, 'Newest order first'),
        h('option', { value: 'chapter-asc', selected: st.dashboardSort === 'chapter-asc' }, 'Reading order (1 → end)'),
        h('option', { value: 'newest', selected: st.dashboardSort === 'newest' }, 'Recently updated'),
        h('option', { value: 'words-desc', selected: st.dashboardSort === 'words-desc' }, 'Word count'),
        h('option', { value: 'oldest', selected: st.dashboardSort === 'oldest' }, 'Oldest updated')
      );

      var densitySeg = h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Row density' },
        h('button', {
          type: 'button', className: st.chapterDensity !== 'compact' ? 'is-active' : '',
          title: 'Comfortable density',
          onClick: function () {
            st.chapterDensity = 'comfortable';
            st.storageSet(st.KEYS.chapterDensity, 'comfortable');
            render();
          }
        }, 'Comf'),
        h('button', {
          type: 'button', className: st.chapterDensity === 'compact' ? 'is-active' : '',
          title: 'Compact density',
          onClick: function () {
            st.chapterDensity = 'compact';
            st.storageSet(st.KEYS.chapterDensity, 'compact');
            render();
          }
        }, 'Dense')
      );

      var moreUtilBtn = h('button', {
        type: 'button', className: 'icon-btn', title: 'Pass codes & story tools', 'aria-label': 'More utilities',
        html: svg('more', 15)
      });
      var moreUtilMenu = h('div', { className: 'studio-popover', hidden: true },
        h('button', {
          type: 'button',
          onClick: async function () {
            UI().closeAllPopovers();
            viewState.drawer = 'tools';
            render();
            if (!viewState.keysLoaded) {
              await loadAccessKeys();
              if (viewState.root) render();
            }
          }
        }, h('span', { html: svg('key', 13) }), 'Mature Pass codes & tools'),
        h('button', {
          type: 'button',
          onClick: function () { UI().closeAllPopovers(); WB().openTestAccountModal(); }
        }, h('span', { html: svg('external', 13) }), 'Test Account tier override'),
        h('button', {
          type: 'button',
          onClick: function () { UI().closeAllPopovers(); if (window.StudioWriterEditor) window.StudioWriterEditor.openCensorModal(); }
        }, h('span', { html: svg('shield', 13) }), 'Censorship Dictionary')
      );
      document.body.appendChild(moreUtilMenu);
      var detachUtil = UI().attachPopover(moreUtilBtn, moreUtilMenu, { floating: true, align: 'right' });
      viewState.detachFns.push(function () { detachUtil(); moreUtilMenu.remove(); });

      var issueCount = issueReport.issues.length;
      var filterTabs = [
        ['all', 'All'],
        ['drafts', 'Drafts' + (tally.draftCount ? ' (' + tally.draftCount + ')' : '')],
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

      var clearTierChip = null;
      if (viewState.tierFilterId) {
        var tierFilterLabel = viewState.tierFilterId === '__baseline__'
          ? 'Public & Pass'
          : (viewState.tierFilterId === '__public__'
            ? 'Public'
            : (viewState.tierFilterId === '__pass__'
              ? 'Mature Pass'
              : ((st.getTier(viewState.tierFilterId) || {}).name || 'Tier')));
        clearTierChip = h('span', { className: 'active-tier-filter-pill' },
          h('span', null, 'Tier: ' + tierFilterLabel),
          h('button', {
            type: 'button', 'aria-label': 'Clear tier filter',
            onClick: function () { viewState.tierFilterId = ''; render(); }
          }, '×')
        );
      }

      filterBar = h('div', { className: 'filter-bar' },
        h('div', { className: 'filter-bar-left' }, filterSeg, clearTierChip),
        h('div', { className: 'filter-bar-right' },
          h('div', { className: 'search-input-wrap' }, h('span', { html: svg('search', 14), style: { display: 'contents' } }), searchInput),
          sortSelect,
          densitySeg,
          h('button', {
            type: 'button', className: 'btn ghost sm',
            disabled: !chapters.length,
            onClick: enterArrangeMode
          }, h('span', { html: svg('grip', 13) }), 'Rearrange'),
          moreUtilBtn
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

    function buildRow(ch, indexInArrange, hoverPreview) {
      var selected = viewState.arrangeMode
        ? viewState.arrangeSelectedIds.has(ch.id)
        : st.accessListChapterIds.has(ch.id);
      var tierObj = effectiveTierObjFor(ch);
      var tierVis = st.getTierVisual(tierObj || 'public');
      var tierLabel = tierObj ? tierObj.name : 'Public';
      var noteInfo = noteSnippets.get(ch.id) || null;
      var sched = schedMap.get(ch.id) || null;
      var rowIssues = issueReport.chapterIssueMap.get(ch.id) || [];
      var dispNum = WB().displayNumberOf(ch);
      var origPos = WB().positionOf(ch);
      var isDupe = dispNum && dupeNums.has(dispNum);
      var showPos = viewState.arrangeMode || viewState.filter === 'issues' || isDupe;
      var hoverMove = hoverPreview ? hoverPreview.movementMap.get(ch.id) : null;
      var isShifted = viewState.justShiftedIds.has(ch.id);

      var rowStyle = {
        '--tier-color': tierVis.color,
        '--tier-rgb': tierVis.rgb
      };
      if (hoverMove) {
        rowStyle['--dest-color'] = hoverMove.toVisual.color;
        rowStyle['--dest-rgb'] = hoverMove.toVisual.rgb;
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

      var col2 = viewState.arrangeMode
        ? h('span', { className: 'drag-handle', title: 'Drag to reorder' }, h('span', { html: svg('grip', 14) }))
        : h('span', {
            className: 'lamp-dot ' + (ch.is_published ? 'is-live' : 'is-draft'),
            title: ch.is_published ? 'Published (illuminated)' : 'Draft (dormant)'
          });

      var posCell = viewState.arrangeMode
        ? h('div', { className: 'arrange-pos-cell' },
            h('span', { className: 'studio-mono' }, dispNum || '—'),
            h('span', { className: 'ch-pos-chip' }, '#' + (indexInArrange + 1)),
            origPos !== (indexInArrange + 1) ? h('span', { className: 'pos-delta-chip' }, 'was #' + origPos) : null
          )
        : h('div', { className: 'ch-num-inline' },
            h('span', null, dispNum || '—'),
            showPos ? h('span', { className: 'ch-pos-chip', title: 'Canonical reading position' }, '#' + origPos) : null
          );

      var displayTitle = WB().stripRedundantChapterPrefix(ch);
      var titleBtn = h('button', {
        type: 'button',
        className: 'ch-title-link',
        title: ch.title || 'Untitled chapter',
        onClick: function () {
          if (viewState.arrangeMode) return;
          window.StudioRouter.navigate('#/writer/editor/' + encodeURIComponent(ch.id));
        }
      }, displayTitle);

      var badges = [];
      if (ch.is_nsfw) badges.push(h('span', { className: 'tag-18' }, '18+'));
      if (ch.release_behavior === 'fixed_audience') {
        badges.push(h('span', { className: 'ch-meta-badge is-fixed', title: 'Fixed audience — excluded from automatic advancement' },
          h('span', { html: svg('pin', 10) }), 'Fixed'
        ));
      }
      if (isDupe) {
        badges.push(h('span', { className: 'ch-meta-badge is-danger', title: 'Another chapter shares display number ' + dispNum }, 'Duplicate #'));
      } else if (rowIssues.length) {
        badges.push(h('span', {
          className: 'ch-meta-badge is-danger',
          title: rowIssues.map(function (r) { return r.message; }).join('\n')
        }, rowIssues.length + ' issue' + (rowIssues.length === 1 ? '' : 's')));
      }

      var subBits = [];
      if (!ch.is_published) {
        subBits.push(h('span', { className: 'ch-sub-draft' }, 'Draft · Ready for ' + tierVis.short));
      }
      if (hoverMove) {
        subBits.push(h('span', { className: 'ch-sub-shift' },
          h('span', { html: svg('arrowRight', 12) }),
          'Moves to ' + hoverMove.toLabel
        ));
      }
      if (sched) {
        var schedTarget = sched.target_tier_id ? st.getTier(sched.target_tier_id) : null;
        var schedLabel = sched.status === 'needs_review'
          ? 'Schedule needs review'
          : ((schedTarget ? st.getTierVisual(schedTarget).short : 'Public') + ' ' + UI().formatRelativeTime(sched.release_at));
        subBits.push(h('button', {
          type: 'button',
          className: 'ch-sub-sched',
          title: sched.conflict_reason || ('Scheduled for ' + new Date(sched.release_at).toLocaleString()),
          onClick: function (ev) {
            ev.stopPropagation();
            WB().openScheduleModal(story, ch, sched, refreshStoryData);
          }
        }, h('span', { html: svg('clock', 11) }), schedLabel));
      }
      if (noteInfo) {
        subBits.push(h('span', { className: 'ch-sub-note', title: noteInfo.snippet || (noteInfo.count + ' chapter note(s)') },
          h('span', { html: svg('note', 11) }),
          noteInfo.snippet || (noteInfo.count + ' note' + (noteInfo.count === 1 ? '' : 's'))
        ));
      }

      // Morphing Hairline-to-Pill Discrete 5-Stop Tier Slider + Classic Tier Picker Fallback
      var stops = st.getChapterSelectableTiers(Boolean(ch.is_nsfw));
      var curTierId = effectiveTierIdFor(ch);
      var stopIdx = stops.findIndex(function (s) { return (s.id || null) === curTierId; });
      if (stopIdx < 0) stopIdx = 0;
      var frac = stops.length > 1 ? (stopIdx / (stops.length - 1)) : 0;

      var labelSpan = h('span', null, tierLabel);
      var tierNameBtn = h('button', {
        type: 'button',
        className: 'tier-name-btn',
        disabled: viewState.arrangeMode,
        title: viewState.arrangeMode ? 'Exit rearrange mode to edit audience' : 'Click to pick from menu, or hover & drag slider'
      }, labelSpan);

      var trackEl = h('div', {
        className: 'tier-track-wrap' + (viewState.arrangeMode ? ' is-disabled' : ''),
        role: 'slider',
        tabIndex: viewState.arrangeMode ? -1 : 0,
        style: { '--slider-frac': String(frac) },
        'aria-label': 'Minimum access for Chapter ' + (dispNum || origPos),
        'aria-valuemin': '0',
        'aria-valuemax': String(Math.max(0, stops.length - 1)),
        'aria-valuenow': String(stopIdx),
        'aria-valuetext': tierLabel
      },
        h('div', { className: 'tier-track-rail' },
          h('div', { className: 'tier-track-fill' }),
          h('div', { className: 'tier-stops' }, stops.map(function (s, idx) {
            return h('span', { className: 'tier-stop-dot' + (idx <= stopIdx ? ' is-passed' : '') });
          })),
          h('div', { className: 'tier-thumb' })
        )
      );

      var sliderCell = h('div', { className: 'tier-slider-cell' },
        h('div', { className: 'tier-slider-head' },
          tierNameBtn,
          ch.is_nsfw ? h('span', { className: 'tier-floor-hint' }, 'Pass floor') : null
        ),
        trackEl
      );

      if (!viewState.arrangeMode) {
        var tierMenu = h('div', { className: 'studio-popover', hidden: true });
        stops.forEach(function (t) {
          var isCur = (t.id || null) === (ch.required_tier_id || null);
          var tVis = st.getTierVisual(t);
          tierMenu.appendChild(h('button', {
            type: 'button',
            className: isCur ? 'is-active' : '',
            onClick: function () {
              UI().closeAllPopovers();
              openSliderConfirmPopover(ch, t, sliderCell);
            }
          },
            h('span', { className: 'dot-inline', style: { background: tVis.color } }),
            h('span', null, t.displayLabel || t.name)
          ));
        });
        document.body.appendChild(tierMenu);
        var detachTier = UI().attachPopover(tierNameBtn, tierMenu, { floating: true, align: 'left' });
        viewState.rowDetachFns.push(function () { detachTier(); tierMenu.remove(); });
      }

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
        actionCell = h('div', { className: 'row-hover-actions' }, moreBtn);
      }

      var rowCls = [
        'ch-grid-row',
        'is-illuminated-row',
        !ch.is_published ? 'is-draft-row' : '',
        selected ? 'is-selected' : '',
        viewState.arrangeMode ? 'is-arrange-row' : '',
        hoverMove ? 'is-advance-preview' : '',
        isShifted ? 'is-just-shifted' : ''
      ].filter(Boolean).join(' ');

      var tr = h('div', {
        className: rowCls,
        style: rowStyle,
        draggable: viewState.arrangeMode ? 'true' : null,
        dataset: { chapterId: ch.id, tierKey: tierVis.key }
      },
        h('div', null, check),
        h('div', { style: { textAlign: 'center' } }, col2),
        h('div', null, posCell),
        h('div', { style: { minWidth: 0 } },
          h('div', { className: 'ch-title-stack' },
            h('div', { className: 'ch-title-cell' }, titleBtn, badges),
            subBits.length ? h('div', { className: 'ch-subline' }, subBits) : null
          )
        ),
        h('div', { className: 'ch-grid-slider-col' }, sliderCell),
        h('div', { className: 'ch-grid-cell-num' }, Number(ch.word_count || 0).toLocaleString()),
        h('div', { className: 'ch-grid-cell-date', title: ch.updated_at ? new Date(ch.updated_at).toLocaleString() : '' }, UI().formatRelativeTime(ch.updated_at)),
        h('div', { className: 'ch-grid-cell-actions' }, actionCell)
      );

      if (!viewState.arrangeMode) {
        wireDiscreteTierSlider(trackEl, ch, stops, sliderCell, tr, labelSpan);
        tr.addEventListener('contextmenu', function (ev) {
          ev.preventDefault();
          openChapterActionMenu(ch, { x: ev.clientX, y: ev.clientY });
        });
      } else {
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
          tbody.querySelectorAll('.ch-grid-row.is-drop-before, .ch-grid-row.is-drop-after').forEach(function (r) {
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
      var hoverPreview = viewState.hoverAdvancePreview ? computeLocalHoverAdvancePreview() : null;
      if (!rows.length) {
        tbody.appendChild(h('div', { style: { padding: '32px', textAlign: 'center', color: 'var(--muted)' } },
          chapters.length ? 'No chapters match this filter.' : 'No chapters yet. Click New chapter to start drafting.'
        ));
        return;
      }
      rows.forEach(function (ch, idx) { tbody.appendChild(buildRow(ch, idx, hoverPreview)); });
    }

    var listCls = 'ch-grid-list' +
      (st.chapterDensity === 'compact' ? ' is-compact' : '') +
      (viewState.arrangeMode ? ' is-arranging' : '');
    var table = h('div', { className: listCls },
      h('div', { className: 'ch-grid-head' },
        h('div', null, masterCheck),
        h('div', null, ''),
        h('div', null, viewState.arrangeMode ? 'Ch. / Pos' : 'Ch.'),
        h('div', null, 'Chapter'),
        h('div', null, 'Minimum access'),
        h('div', { className: 'col-right' }, 'Words'),
        h('div', { className: 'col-right' }, 'Updated'),
        h('div', null, '')
      ),
      tbody
    );

    renderTableBodyOnly();

    pad.appendChild(h('div', null, progSection, arrangeBanner, filterBar, issuesPanel, table));
    root.appendChild(pad);

    // Populate dynamic ribbon content now that DOM is mounted
    if (progSection) renderProgressionDynamicOnly();

    // Overlay drawers (Release history / Pass codes & tools) — NEVER squeeze the workspace
    if (viewState.drawer === 'history') {
      buildReleaseHistoryOverlay().forEach(function (node) { root.appendChild(node); });
    } else if (viewState.drawer === 'tools') {
      buildToolsOverlay().forEach(function (node) { root.appendChild(node); });
    }

    // Floating Multi-Select Bulk Action Pill (.studio-bulk)
    var activeSelection = viewState.arrangeMode ? viewState.arrangeSelectedIds : st.accessListChapterIds;
    var selectedIds = Array.from(activeSelection).filter(function (id) { return Boolean(st.getChapter(id)); });
    if (selectedIds.length > 0) {
      var selectedChapters = selectedIds.map(function (id) { return st.getChapter(id); }).filter(Boolean);
      var pubSelected = selectedChapters.filter(function (c) { return c.is_published; });
      var draftSelected = selectedChapters.filter(function (c) { return !c.is_published; });
      var hasRegular = selectedChapters.some(function (c) { return !c.is_nsfw; });
      var hasMature = selectedChapters.some(function (c) { return c.is_nsfw; });
      var hasUnfixed = selectedChapters.some(function (c) { return c.release_behavior !== 'fixed_audience'; });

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
        var bulkAccessBtn = h('button', { type: 'button', className: 'btn ghost sm' },
          'Access', h('span', { html: svg('chevronDown', 12) })
        );
        var bulkTierMenu = h('div', { className: 'studio-popover', hidden: true });
        var passTierObj = WB().getWebnovelPassTier(st.tiers);
        var bulkChoices = st.getPaidTiers().slice().reverse()
          .concat(passTierObj ? [passTierObj] : [])
          .concat([{ id: null, slug: 'public', name: 'Public (Free)' }]);
        bulkChoices.forEach(function (t) {
          var tVis = st.getTierVisual(t);
          bulkTierMenu.appendChild(h('button', {
            type: 'button',
            onClick: function () {
              UI().closeAllPopovers();
              var clamped = 0;
              var changes = selectedChapters.map(function (c) {
                var targetId = t.id || null;
                if (!targetId && c.is_nsfw && passTierObj) {
                  targetId = passTierObj.id;
                  clamped++;
                } else if (passTierObj && targetId === passTierObj.id && !c.is_nsfw) {
                  targetId = null;
                }
                return { chapter_id: c.id, required_tier_id: targetId };
              });
              applyManualChanges(changes, {
                toast: clamped > 0
                  ? ('Updated ' + changes.length + ' chapters (' + clamped + ' mature kept on Mature Pass floor).')
                  : ('Updated ' + changes.length + ' chapters to ' + t.name + '.')
              });
            }
          },
            h('span', { className: 'dot-inline', style: { background: tVis.color } }),
            h('span', null, t.name)
          ));
        });
        document.body.appendChild(bulkTierMenu);
        var detachBulkTier = UI().attachPopover(bulkAccessBtn, bulkTierMenu, { floating: true, align: 'left' });
        viewState.detachFns.push(function () { detachBulkTier(); bulkTierMenu.remove(); });

        var bulkCopyBtn = h('button', { type: 'button', className: 'btn ghost sm' },
          h('span', { html: svg('copy', 13) }),
          'Copy chapters',
          h('span', { html: svg('chevronDown', 12) })
        );
        var bulkCopyMenu = h('div', { className: 'studio-popover', hidden: true });
        [
          { fmt: 'markdown', label: 'Markdown (no images)' },
          { fmt: 'rich', label: 'Rich text' },
          { fmt: 'text', label: 'Plain text' },
          { fmt: 'context', label: 'Context export' }
        ].forEach(function (opt) {
          bulkCopyMenu.appendChild(h('button', {
            type: 'button',
            onClick: function () {
              UI().closeAllPopovers();
              WB().copyMultipleChaptersContentAs(selectedChapters, opt.fmt);
            }
          }, opt.label));
        });
        document.body.appendChild(bulkCopyMenu);
        var detachBulkCopy = UI().attachPopover(bulkCopyBtn, bulkCopyMenu, { floating: true, align: 'left' });
        viewState.detachFns.push(function () { detachBulkCopy(); bulkCopyMenu.remove(); });

        bulkPill = h('div', { className: 'studio-bulk is-visible', role: 'region', 'aria-label': 'Bulk chapter actions' },
          h('span', { className: 'bulk-count' }, selectedIds.length + ' selected'),
          h('span', { className: 'bulk-sep' }),
          hasRegular ? h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              var passT = WB().getWebnovelPassTier(st.tiers);
              var promoted = 0;
              var changes = selectedChapters.map(function (c) {
                var item = { chapter_id: c.id, is_nsfw: true };
                if (!c.required_tier_id && passT) { item.required_tier_id = passT.id; promoted++; }
                return item;
              });
              applyManualChanges(changes, {
                toast: promoted > 0
                  ? ('Marked ' + changes.length + ' chapters 18+ Mature (' + promoted + ' moved onto Mature Pass floor).')
                  : ('Marked ' + changes.length + ' chapters 18+ Mature.')
              });
            }
          }, 'Set 18+ Mature') : null,
          hasMature ? h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              var passT = WB().getWebnovelPassTier(st.tiers);
              var changes = selectedChapters.map(function (c) {
                var item = { chapter_id: c.id, is_nsfw: false };
                if (passT && c.required_tier_id === passT.id) item.required_tier_id = null;
                return item;
              });
              applyManualChanges(changes, {
                toast: 'Marked ' + changes.length + ' chapters Regular.'
              });
            }
          }, 'Set Regular') : null,
          bulkAccessBtn,
          draftSelected.length ? h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              var changes = draftSelected.map(function (c) {
                return { chapter_id: c.id, is_published: true };
              });
              applyManualChanges(changes, {
                toast: 'Published ' + changes.length + ' chapter(s).'
              });
            }
          }, 'Publish') : null,
          pubSelected.length ? h('button', {
            type: 'button', className: 'btn danger-ghost sm',
            onClick: function () { unpublishChapterIds(pubSelected.map(function (c) { return c.id; })); }
          }, 'Unpublish') : null,
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              var nextBeh = hasUnfixed ? 'fixed_audience' : 'standard';
              var changes = selectedChapters.map(function (c) {
                return { chapter_id: c.id, release_behavior: nextBeh };
              });
              applyManualChanges(changes, {
                toast: hasUnfixed ? ('Pinned ' + changes.length + ' chapters as fixed audience.') : ('Returned ' + changes.length + ' chapters to normal progression.')
              });
            }
          }, hasUnfixed ? 'Pin fixed' : 'Unpin fixed'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () {
              WB().openMoveDestinationModal(selectedIds, sortedCanonicalChapters(), async function (nextIds) {
                await commitReorderIds(nextIds, 'preserve', {});
              });
            }
          }, 'Move together'),
          bulkCopyBtn,
          pubSelected.length ? h('button', {
            type: 'button', className: 'btn story sm',
            onClick: function () { WB().copyChapterAccessList(pubSelected, st.tiers); }
          }, h('span', { html: svg('copy', 13) }), 'Copy list') : null,
          h('span', { className: 'bulk-sep' }),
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

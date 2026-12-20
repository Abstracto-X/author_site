/* EvilArchives Author Studio — 2-Pane Summary Manager (#/writer/summaries)
   Gemma 4 generation via writer-generate-summary Edge Function (120s deadline, Stop/abort),
   Short | Long toggle, exact chapter range selector, style reference selector,
   gap/overlap/stale-source/unsaved-manuscript warnings, and draft -> accepted -> archived lifecycle
   (editing an accepted row creates a new draft). */
(function () {
  'use strict';

  var viewState = {
    root: null,
    storyId: '',
    blocks: [],
    details: new Map(),
    kind: 'short',
    selectedSources: new Set(),
    activeBlockId: '',
    startChapter: 1,
    endChapter: 5,
    title: '',
    modelId: 'gemma-4-26b-a4b-it',
    styleRefId: '',
    supersedesId: '',
    instructions: '',
    outputText: '',
    filter: '',
    generated: null,
    generatedSignature: '',
    abortController: null,
    loading: false,
    error: ''
  };

  function svg(name, size) {
    return window.StudioIcons ? window.StudioIcons.svg(name, size || 14) : '';
  }

  function h() {
    return window.StudioUI.h.apply(null, arguments);
  }

  function detailFor(blockId) {
    return viewState.details.get(blockId) || null;
  }

  function kindForBlock(block) {
    return (block && block.block_type === 'long_summary') ? 'long' : 'short';
  }

  function statusFor(block) {
    if (!block) return '';
    var d = detailFor(block.id);
    return (d && d.status) || 'accepted';
  }

  function acceptedBlocks(kind) {
    return viewState.blocks.filter(function (b) {
      return kindForBlock(b) === (kind || viewState.kind) && statusFor(b) === 'accepted';
    });
  }

  function sortedChapters() {
    return (window.StudioState.chapters || []).slice().sort(function (a, b) {
      return (Number(a.chapter_order) || 0) - (Number(b.chapter_order) || 0);
    });
  }

  function defaultTitle(start, end) {
    return (viewState.kind === 'short' ? 'Short' : 'Long') + ' Summary — Chapters ' + start + '–' + end;
  }

  function preselectRange() {
    var s = Math.max(1, Number(viewState.startChapter) || 1);
    var e = Math.max(s, Number(viewState.endChapter) || s);
    if (viewState.kind === 'short') {
      viewState.selectedSources = new Set(
        sortedChapters()
          .filter(function (ch) { return Number(ch.chapter_order) >= s && Number(ch.chapter_order) <= e; })
          .map(function (ch) { return ch.id; })
      );
    } else {
      viewState.selectedSources = new Set(
        acceptedBlocks('short')
          .filter(function (b) {
            var d = detailFor(b.id);
            return d && d.start_chapter && d.end_chapter && d.end_chapter >= s && d.start_chapter <= e;
          })
          .map(function (b) { return b.id; })
      );
    }
  }

  function sourceItems() {
    if (viewState.kind === 'short') {
      return sortedChapters().map(function (ch) {
        return {
          id: ch.id,
          title: 'Chapter ' + ch.chapter_order + ' — ' + (ch.title || 'Untitled'),
          meta: Number(ch.word_count || 0).toLocaleString() + ' words · ' + window.StudioUI.formatDate(ch.updated_at),
          order: Number(ch.chapter_order) || 0
        };
      });
    }
    return acceptedBlocks('short').map(function (b) {
      var d = detailFor(b.id);
      return {
        id: b.id,
        title: b.title || 'Untitled summary',
        meta: (d && d.start_chapter) ? ('Ch. ' + d.start_chapter + '–' + d.end_chapter) : 'Legacy accepted summary',
        order: Number((d && d.start_chapter) || 0)
      };
    }).sort(function (a, b) { return a.order - b.order; });
  }

  function requestPayload() {
    var items = sourceItems();
    var idxMap = new Map(items.map(function (it, idx) { return [it.id, idx]; }));
    var sourceIds = Array.from(viewState.selectedSources).sort(function (a, b) {
      return (idxMap.has(a) ? idxMap.get(a) : 9999) - (idxMap.has(b) ? idxMap.get(b) : 9999);
    });
    return {
      story_id: viewState.storyId,
      summary_type: viewState.kind,
      start_chapter: Math.max(1, Number(viewState.startChapter) || 1),
      end_chapter: Math.max(Math.max(1, Number(viewState.startChapter) || 1), Number(viewState.endChapter) || 1),
      source_ids: sourceIds,
      style_reference_id: viewState.styleRefId || null,
      instructions: viewState.instructions.trim(),
      model_id: viewState.modelId || 'gemma-4-26b-a4b-it'
    };
  }

  function requestSignature() {
    return JSON.stringify(requestPayload());
  }

  function computeWarnings() {
    var warnings = [];
    var st = window.StudioState;
    var s = Math.max(1, Number(viewState.startChapter) || 1);
    var e = Math.max(s, Number(viewState.endChapter) || s);
    if (st.unsavedChapterChanges) {
      warnings.push('Active manuscript has unsaved changes. Generation uses only saved chapters.');
    }
    if (!viewState.selectedSources.size) {
      warnings.push('Select at least one factual source.');
    }

    if (viewState.kind === 'short') {
      var selected = sortedChapters().filter(function (c) { return viewState.selectedSources.has(c.id); });
      var outside = selected.filter(function (c) { return Number(c.chapter_order) < s || Number(c.chapter_order) > e; });
      if (outside.length) warnings.push(outside.length + ' selected chapter(s) fall outside Ch. ' + s + '–' + e + '.');
      var orders = new Set(selected.map(function (c) { return Number(c.chapter_order); }));
      var gaps = [];
      for (var o = s; o <= e; o++) if (!orders.has(o)) gaps.push(o);
      if (gaps.length) warnings.push('Range gaps: chapter' + (gaps.length === 1 ? '' : 's') + ' ' + gaps.join(', ') + ' missing or unselected.');
    } else {
      var sel = acceptedBlocks('short')
        .filter(function (b) { return viewState.selectedSources.has(b.id); })
        .map(function (b) { return { block: b, detail: detailFor(b.id) }; })
        .sort(function (a, b) { return Number((a.detail && a.detail.start_chapter) || 0) - Number((b.detail && b.detail.start_chapter) || 0); });
      if (sel.some(function (it) { return !(it.detail && it.detail.start_chapter); })) {
        warnings.push('At least one legacy Short Summary lacks structured range metadata.');
      }
      for (var i = 1; i < sel.length; i++) {
        var prev = sel[i - 1].detail;
        var cur = sel[i].detail;
        if (!prev || !cur || !prev.end_chapter || !cur.start_chapter) continue;
        if (cur.start_chapter <= prev.end_chapter) {
          warnings.push('Overlap between "' + sel[i - 1].block.title + '" and "' + sel[i].block.title + '".');
        }
        if (cur.start_chapter > prev.end_chapter + 1) {
          warnings.push('Gap between chapters ' + prev.end_chapter + ' and ' + cur.start_chapter + '.');
        }
      }
    }

    var activeDetail = detailFor(viewState.activeBlockId);
    if (activeDetail && Array.isArray(activeDetail.source_snapshot) && activeDetail.source_snapshot.length) {
      var stale = activeDetail.source_snapshot.filter(function (snap) {
        if (snap.source_type === 'chapter') {
          var ch = st.chapters.find(function (c) { return c.id === snap.id; });
          return !ch || new Date(ch.updated_at).getTime() > new Date(snap.updated_at).getTime();
        }
        var blk = viewState.blocks.find(function (b) { return b.id === snap.id; });
        return !blk || new Date(blk.updated_at).getTime() > new Date(snap.updated_at).getTime();
      });
      if (stale.length) warnings.push(stale.length + ' saved source(s) changed since this summary was generated.');
    }

    if (viewState.generatedSignature && viewState.generatedSignature !== requestSignature()) {
      warnings.push('Sources or generation settings changed after generation. Regenerate before saving.');
    }
    return warnings;
  }

  async function resetToNew(kind, confirmDirty) {
    var st = window.StudioState;
    if (confirmDirty && st.summaryDirty) {
      var ok = await window.StudioUI.confirm({ title: 'Discard summary edits?', message: 'Discard unsaved summary changes?', confirmLabel: 'Discard', danger: true });
      if (!ok) return;
    }
    viewState.kind = kind === 'long' ? 'long' : 'short';
    viewState.activeBlockId = '';
    viewState.generated = null;
    viewState.generatedSignature = '';
    var chs = sortedChapters();
    viewState.startChapter = chs.length ? (Number(chs[0].chapter_order) || 1) : 1;
    viewState.endChapter = chs.length ? (Number(chs[Math.min(chs.length - 1, 4)].chapter_order) || viewState.startChapter) : viewState.startChapter;
    viewState.title = defaultTitle(viewState.startChapter, viewState.endChapter);
    viewState.instructions = '';
    viewState.outputText = '';
    viewState.styleRefId = '';
    viewState.supersedesId = '';
    preselectRange();
    st.summaryDirty = false;
    render();
  }

  async function selectRecord(blockId) {
    var st = window.StudioState;
    if (st.summaryDirty) {
      var ok = await window.StudioUI.confirm({ title: 'Discard summary edits?', message: 'Discard unsaved summary changes?', confirmLabel: 'Discard', danger: true });
      if (!ok) return;
    }
    var block = viewState.blocks.find(function (b) { return b.id === blockId; });
    if (!block) return;
    var detail = detailFor(block.id);
    viewState.activeBlockId = block.id;
    viewState.kind = kindForBlock(block);
    viewState.selectedSources = new Set(viewState.kind === 'short' ? ((detail && detail.source_chapter_ids) || []) : ((detail && detail.source_summary_ids) || []));
    viewState.startChapter = (detail && detail.start_chapter) || 1;
    viewState.endChapter = (detail && detail.end_chapter) || viewState.startChapter;
    viewState.title = block.title || defaultTitle(viewState.startChapter, viewState.endChapter);
    viewState.modelId = (detail && detail.model_id) || 'gemma-4-26b-a4b-it';
    viewState.instructions = (detail && detail.generation_instructions) || '';
    viewState.styleRefId = (detail && detail.style_reference_id) || '';
    viewState.supersedesId = (detail && detail.supersedes_summary_id) || '';
    viewState.outputText = window.StudioWriterWorkbench.plainFromHtml(block.content || '');
    viewState.generated = detail ? {
      provider: detail.provider,
      model_id: detail.model_id,
      prompt_template_version: detail.prompt_template_version,
      generated_at: detail.generated_at,
      source_snapshot: detail.source_snapshot || [],
      generation_meta: detail.generation_meta || {}
    } : null;
    viewState.generatedSignature = detail ? requestSignature() : '';
    st.summaryDirty = false;
    render();
  }

  async function loadWorkspace(storyId) {
    var st = window.StudioState;
    var rev = ++st.summaryLoadRevision;
    viewState.storyId = storyId || '';
    viewState.loading = true;
    viewState.error = '';
    try {
      if (!storyId) { viewState.blocks = []; viewState.details = new Map(); return; }
      if (!st.chapters.length) await window.StudioWriterWorkbench.loadStoryChaptersAndNotes(storyId);
      var res = await window.StudioDB.loadSummaryWorkspace(storyId);
      if (rev !== st.summaryLoadRevision || storyId !== st.activeStoryId) return;
      viewState.blocks = (res.blocks || []).filter(function (b) { return b.block_type === 'chapter_summary' || b.block_type === 'long_summary'; });
      var validIds = new Set(viewState.blocks.map(function (b) { return b.id; }));
      viewState.details = new Map((res.details || []).filter(function (d) { return validIds.has(d.context_block_id); }).map(function (d) { return [d.context_block_id, d]; }));
    } catch (err) {
      if (rev !== st.summaryLoadRevision) return;
      viewState.error = (err && err.message) || 'Summary Manager schema is unavailable.';
    } finally {
      if (rev === st.summaryLoadRevision) viewState.loading = false;
    }
  }

  function cancelGeneration() {
    var st = window.StudioState;
    if (!st.summaryGenerating) return;
    st.summaryGenerationRevision += 1;
    if (viewState.abortController) viewState.abortController.abort();
    viewState.abortController = null;
    st.summaryGenerating = false;
    window.StudioUI.toast('Summary generation stopped.', 'info');
    render();
  }

  async function generate() {
    var st = window.StudioState;
    if (st.summaryGenerating) return;
    var payload = requestPayload();
    if (!payload.source_ids.length) return window.StudioUI.toast('Select at least one factual source.', 'warn');
    var rev = ++st.summaryGenerationRevision;
    var controller = new AbortController();
    viewState.abortController = controller;
    st.summaryGenerating = true;
    render();
    try {
      var result = await window.StudioDB.generateSummary(payload, { signal: controller.signal });
      if (rev !== st.summaryGenerationRevision) return;
      // Editing/regenerating an accepted summary spawns a new draft row
      if (viewState.activeBlockId) {
        var curBlock = viewState.blocks.find(function (b) { return b.id === viewState.activeBlockId; });
        if (curBlock && statusFor(curBlock) === 'accepted') viewState.activeBlockId = '';
      }
      viewState.generated = result;
      viewState.generatedSignature = JSON.stringify(payload);
      viewState.outputText = result.text || '';
      if (!viewState.title.trim()) viewState.title = defaultTitle(payload.start_chapter, payload.end_chapter);
      st.summaryDirty = true;
      window.StudioUI.toast('Draft generated — review before accepting.', 'success');
    } catch (err) {
      if (rev !== st.summaryGenerationRevision) return;
      if (err && err.name !== 'AbortError') {
        window.StudioUI.toast((err && err.message) || 'Summary generation failed.', 'error');
      }
    } finally {
      if (rev === st.summaryGenerationRevision) {
        st.summaryGenerating = false;
        viewState.abortController = null;
        render();
      }
    }
  }

  async function saveDraft(showToast) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) { window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error'); return null; }
    var text = viewState.outputText.trim();
    if (!text) { window.StudioUI.toast('Generate or enter summary text first.', 'warn'); return null; }
    if (viewState.generatedSignature && viewState.generatedSignature !== requestSignature()) {
      window.StudioUI.toast('Regenerate after changing sources or settings.', 'warn');
      return null;
    }

    var existingBlock = viewState.blocks.find(function (b) { return b.id === viewState.activeBlockId; });
    var existingStatus = existingBlock ? statusFor(existingBlock) : '';
    var isUpdatingDraft = Boolean(existingBlock && existingStatus === 'draft');
    var payload = requestPayload();
    var title = viewState.title.trim() || defaultTitle(payload.start_chapter, payload.end_chapter);
    var blockType = viewState.kind === 'short' ? 'chapter_summary' : 'long_summary';

    try {
      var savedBlock = await window.StudioDB.saveContextBlock(isUpdatingDraft ? existingBlock.id : null, {
        story_id: viewState.storyId,
        block_type: blockType,
        title: title,
        content: window.StudioWriterWorkbench.plainToHtml(text),
        sort_order: isUpdatingDraft ? existingBlock.sort_order : viewState.blocks.filter(function (b) { return b.block_type === blockType; }).length
      });
      var gen = viewState.generated || (isUpdatingDraft ? detailFor(existingBlock.id) : null) || {};
      await window.StudioDB.saveSummaryDetails({
        context_block_id: savedBlock.id,
        summary_kind: viewState.kind,
        status: 'draft',
        start_chapter: payload.start_chapter,
        end_chapter: payload.end_chapter,
        source_chapter_ids: viewState.kind === 'short' ? payload.source_ids : [],
        source_summary_ids: viewState.kind === 'long' ? payload.source_ids : [],
        style_reference_id: payload.style_reference_id,
        provider: gen.provider || 'google',
        model_id: gen.model_id || payload.model_id,
        prompt_template_version: gen.prompt_template_version || 'writer-summary-v1',
        generation_instructions: payload.instructions,
        source_snapshot: gen.source_snapshot || [],
        generation_meta: gen.generation_meta || {},
        generated_at: gen.generated_at || new Date().toISOString()
      });
      await loadWorkspace(viewState.storyId);
      viewState.activeBlockId = savedBlock.id;
      st.summaryDirty = false;
      if (showToast !== false) window.StudioUI.toast('Summary draft saved privately.', 'success');
      render();
      return savedBlock.id;
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not save summary draft.', 'error');
      return null;
    }
  }

  async function accept() {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    var blockId = viewState.activeBlockId;
    var block = viewState.blocks.find(function (b) { return b.id === blockId; });
    if (!block || statusFor(block) !== 'draft' || st.summaryDirty) {
      blockId = await saveDraft(false);
    }
    if (!blockId) return;
    var ok = await window.StudioUI.confirm({
      title: 'Accept summary?',
      message: 'Accept this reviewed summary and make it available in Context Manager?',
      confirmLabel: 'Accept summary'
    });
    if (!ok) return;
    var now = new Date().toISOString();
    try {
      if (viewState.supersedesId && viewState.supersedesId !== blockId) {
        var supDetail = detailFor(viewState.supersedesId);
        await window.StudioDB.saveSummaryDetails(Object.assign({}, supDetail || {
          context_block_id: viewState.supersedesId,
          summary_kind: viewState.kind,
          provider: 'legacy',
          model_id: 'legacy-import',
          prompt_template_version: 'legacy'
        }, { status: 'archived', archived_at: now }));
      }
      var targetDetail = detailFor(blockId);
      await window.StudioDB.saveSummaryDetails(Object.assign({}, targetDetail || {
        context_block_id: blockId,
        summary_kind: viewState.kind,
        provider: 'google',
        model_id: viewState.modelId
      }, {
        status: 'accepted',
        accepted_at: now,
        archived_at: null,
        supersedes_summary_id: viewState.supersedesId || null
      }));
      await loadWorkspace(viewState.storyId);
      viewState.activeBlockId = blockId;
      st.summaryDirty = false;
      window.StudioUI.toast('Summary accepted and published to Context.', 'success');
      render();
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not accept summary.', 'error');
    }
  }

  async function archive() {
    var st = window.StudioState;
    var block = viewState.blocks.find(function (b) { return b.id === viewState.activeBlockId; });
    if (!block) return;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    var ok = await window.StudioUI.confirm({
      title: 'Archive summary',
      message: 'Archive "' + (block.title || 'this summary') + '"? It will be hidden from reusable Context.',
      confirmLabel: 'Archive',
      danger: true
    });
    if (!ok) return;
    try {
      var detail = detailFor(block.id);
      await window.StudioDB.saveSummaryDetails(Object.assign({}, detail || {
        context_block_id: block.id,
        summary_kind: kindForBlock(block),
        provider: 'legacy',
        model_id: 'legacy-import',
        prompt_template_version: 'legacy'
      }, { status: 'archived', archived_at: new Date().toISOString() }));
      await loadWorkspace(viewState.storyId);
      window.StudioUI.toast('Summary archived.', 'info');
      render();
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not archive summary.', 'error');
    }
  }

  function render() {
    var root = viewState.root;
    if (!root) return;
    root.innerHTML = '';

    var st = window.StudioState;
    var story = st.getActiveStory();
    var activeBlock = viewState.blocks.find(function (b) { return b.id === viewState.activeBlockId; });
    var curStatus = activeBlock ? statusFor(activeBlock) : '';

    var header = h('header', { className: 'studio-header' },
      h('div', { className: 'studio-heading' },
        h('h1', null, 'Summaries'),
        h('span', { className: 'header-meta-inline' }, story ? (story.title + ' · ' + viewState.blocks.length + ' saved') : 'No story selected')
      ),
      h('div', { className: 'studio-actions' },
        h('div', { className: 'studio-seg compact', role: 'group' },
          ['short', 'long'].map(function (k) {
            return h('button', {
              type: 'button',
              className: viewState.kind === k ? 'is-active' : '',
              onClick: function () { resetToNew(k, true); }
            }, k === 'short' ? 'Short' : 'Long');
          })
        ),
        h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { resetToNew(viewState.kind, true); } }, h('span', { html: svg('plus', 13) }), 'New summary')
      )
    );
    root.appendChild(header);

    if (!story) {
      root.appendChild(h('div', { className: 'ws-pad' }, h('div', { className: 'studio-empty' }, 'Choose a story to manage summaries.')));
      return;
    }
    if (viewState.loading) {
      root.appendChild(h('div', { className: 'ws-pad' }, h('div', { className: 'studio-empty' }, 'Loading summaries…')));
      return;
    }
    if (viewState.error) {
      root.appendChild(h('div', { className: 'ws-pad' }, h('div', { className: 'studio-empty' }, viewState.error)));
      return;
    }

    // Left library pane (270px)
    var filterInput = h('input', {
      type: 'search',
      className: 'studio-input',
      placeholder: 'Filter summaries…',
      value: viewState.filter,
      style: { minHeight: '34px', fontSize: '12.5px' },
      onInput: function (ev) { viewState.filter = ev.target.value; renderList(); }
    });
    var listEl = h('div', { className: 'thread-list' });
    function renderList() {
      listEl.innerHTML = '';
      var q = viewState.filter.trim().toLowerCase();
      var rows = viewState.blocks.filter(function (b) {
        return !q || (b.title || '').toLowerCase().includes(q) || statusFor(b).toLowerCase().includes(q);
      });
      if (!rows.length) {
        listEl.appendChild(h('p', { className: 'studio-muted', style: { padding: '12px 6px', fontSize: '12px' } }, 'No summaries yet.'));
        return;
      }
      rows.forEach(function (b) {
        var d = detailFor(b.id);
        var s = statusFor(b);
        var rangeText = (d && d.start_chapter) ? ('Ch. ' + d.start_chapter + '–' + d.end_chapter) : 'Legacy';
        listEl.appendChild(h('button', {
          type: 'button',
          className: 'thread-row' + (b.id === viewState.activeBlockId ? ' is-active' : ''),
          onClick: function () { selectRecord(b.id); }
        },
          h('span', { style: { fontWeight: '600', fontSize: '12.5px', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, b.title || 'Untitled summary'),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('span', { className: 'status-pill', dataset: { status: s } }, s),
            h('span', { className: 'thread-row-sub' }, (kindForBlock(b) === 'short' ? 'Short' : 'Long') + ' · ' + rangeText)
          )
        ));
      });
    }
    renderList();

    var leftPane = h('aside', { className: 'pane-left', 'aria-label': 'Summary library' }, filterInput, listEl);

    // Right generator/editor pane
    var col = h('div', { className: 'centered-stage-col' });
    var startInput = h('input', {
      type: 'number', min: '1', className: 'studio-input', value: String(viewState.startChapter),
      onChange: function (ev) { viewState.startChapter = Math.max(1, Number(ev.target.value) || 1); if (!viewState.activeBlockId) viewState.title = defaultTitle(viewState.startChapter, viewState.endChapter); preselectRange(); st.summaryDirty = true; render(); }
    });
    var endInput = h('input', {
      type: 'number', min: '1', className: 'studio-input', value: String(viewState.endChapter),
      onChange: function (ev) { viewState.endChapter = Math.max(viewState.startChapter, Number(ev.target.value) || viewState.startChapter); if (!viewState.activeBlockId) viewState.title = defaultTitle(viewState.startChapter, viewState.endChapter); preselectRange(); st.summaryDirty = true; render(); }
    });
    var modelSelect = h('select', {
      className: 'studio-select',
      onChange: function (ev) { viewState.modelId = ev.target.value; st.summaryDirty = true; }
    },
      h('option', { value: 'gemma-4-26b-a4b-it', selected: viewState.modelId === 'gemma-4-26b-a4b-it' }, 'Gemma 4 26B A4B'),
      h('option', { value: 'gemma-4-31b-it', selected: viewState.modelId === 'gemma-4-31b-it' }, 'Gemma 4 31B')
    );

    var refCandidates = acceptedBlocks(viewState.kind).filter(function (b) { return b.id !== viewState.activeBlockId; });
    var styleSelect = h('select', { className: 'studio-select', onChange: function (ev) { viewState.styleRefId = ev.target.value; st.summaryDirty = true; } },
      h('option', { value: '' }, 'No style reference'),
      refCandidates.map(function (b) { return h('option', { value: b.id, selected: viewState.styleRefId === b.id }, b.title); })
    );
    var supSelect = h('select', { className: 'studio-select', onChange: function (ev) { viewState.supersedesId = ev.target.value; st.summaryDirty = true; } },
      h('option', { value: '' }, 'Do not supersede'),
      refCandidates.map(function (b) { return h('option', { value: b.id, selected: viewState.supersedesId === b.id }, b.title); })
    );

    col.appendChild(h('div', { className: 'summary-meta-grid' },
      h('label', { className: 'field-label' }, 'Start chapter', startInput),
      h('label', { className: 'field-label' }, 'End chapter', endInput),
      h('label', { className: 'field-label' }, 'Model', modelSelect)
    ));
    col.appendChild(h('div', { className: 'summary-meta-grid' },
      h('label', { className: 'field-label' }, 'Style reference', styleSelect),
      h('label', { className: 'field-label' }, 'Supersedes on accept', supSelect)
    ));

    // Exact Sources Checkboxes
    var srcList = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '6px', maxHeight: '190px', overflowY: 'auto', padding: '10px', borderRadius: 'var(--r-md)', border: '1px solid var(--line)', background: 'var(--elev-0)' } });
    var srcItems = sourceItems();
    if (!srcItems.length) {
      srcList.appendChild(h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, viewState.kind === 'long' ? 'Accept a Short Summary before creating a Long Summary.' : 'No saved chapters available.'));
    } else {
      srcItems.forEach(function (it) {
        srcList.appendChild(h('label', { style: { display: 'flex', alignItems: 'flex-start', gap: '7px', fontSize: '12px', color: 'var(--text-soft)', cursor: 'pointer' } },
          h('input', {
            type: 'checkbox',
            checked: viewState.selectedSources.has(it.id),
            onChange: function (ev) {
              if (ev.target.checked) viewState.selectedSources.add(it.id);
              else viewState.selectedSources.delete(it.id);
              st.summaryDirty = true;
              render();
            }
          }),
          h('span', { style: { display: 'grid', gap: '1px' } },
            h('strong', { style: { fontWeight: '600', color: 'var(--text)' } }, it.title),
            h('span', { className: 'studio-muted', style: { fontSize: '11px' } }, it.meta)
          )
        ));
      });
    }
    col.appendChild(h('div', { style: { display: 'grid', gap: '6px' } },
      h('span', { style: { fontSize: '11.5px', fontWeight: '600', color: 'var(--muted)' } }, (viewState.kind === 'short' ? 'Exact source chapters' : 'Exact accepted Short Summaries') + ' (' + viewState.selectedSources.size + ' selected)'),
      srcList
    ));

    // Warnings
    var warnings = computeWarnings();
    if (warnings.length) {
      col.appendChild(h('div', { className: 'summary-warning-list' },
        warnings.map(function (w) {
          return h('div', { style: { padding: '8px 12px', borderRadius: 'var(--r-md)', background: 'var(--warn-soft)', border: '1px solid rgba(240,180,76,0.34)', color: 'var(--warn)', fontSize: '12px' } }, w);
        })
      ));
    }

    var titleInput = h('input', {
      type: 'text',
      className: 'studio-input',
      value: viewState.title,
      placeholder: defaultTitle(viewState.startChapter, viewState.endChapter),
      onInput: function (ev) { viewState.title = ev.target.value; st.summaryDirty = true; }
    });
    var instrArea = h('textarea', {
      className: 'studio-textarea',
      rows: 2,
      placeholder: 'Optional generation instructions (tone, focus points, character arcs)…',
      onInput: function (ev) { viewState.instructions = ev.target.value; st.summaryDirty = true; }
    });
    instrArea.value = viewState.instructions;
    var outputArea = h('textarea', {
      className: 'studio-textarea',
      rows: 12,
      placeholder: 'Generated summary appears here. Editing an accepted summary creates a new draft.',
      style: { minHeight: '240px', fontFamily: 'var(--prose)', fontSize: '15px', lineHeight: '1.7' },
      onInput: function (ev) {
        viewState.outputText = ev.target.value;
        st.summaryDirty = true;
        wordCountEl.textContent = window.StudioWriterWorkbench.countWords(viewState.outputText).toLocaleString() + ' words';
      }
    });
    outputArea.value = viewState.outputText;
    var wordCountEl = h('span', { className: 'studio-muted', style: { fontSize: '12px', fontFamily: 'var(--mono)' } }, window.StudioWriterWorkbench.countWords(viewState.outputText).toLocaleString() + ' words');

    col.appendChild(h('label', { className: 'field-label' }, 'Title', titleInput));
    col.appendChild(h('label', { className: 'field-label' }, 'Instructions (optional)', instrArea));
    col.appendChild(h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        st.summaryGenerating
          ? h('button', { type: 'button', className: 'btn danger-ghost sm', onClick: cancelGeneration }, h('span', { html: svg('stop', 12) }), 'Stop generation')
          : h('button', { type: 'button', className: 'btn gold sm', onClick: generate }, h('span', { html: svg('ai', 13) }), 'Generate summary'),
        st.summaryGenerating ? h('span', { className: 'save-pill', dataset: { state: 'saving' } }, 'Generating (up to 120s)…') : null
      ),
      wordCountEl
    ));
    col.appendChild(h('label', { className: 'field-label' }, 'Summary output', outputArea));

    col.appendChild(h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
      h('button', { type: 'button', className: 'btn danger-ghost sm', disabled: !activeBlock || curStatus === 'archived' || st.summaryGenerating, onClick: archive }, 'Archive'),
      h('div', { style: { display: 'flex', gap: '8px' } },
        h('button', { type: 'button', className: 'btn ghost sm', disabled: st.summaryGenerating, onClick: function () { saveDraft(true); } }, 'Save draft'),
        h('button', { type: 'button', className: 'btn story sm', disabled: st.summaryGenerating || curStatus === 'accepted', onClick: accept }, 'Accept summary')
      )
    ));

    root.appendChild(h('div', { className: 'two-pane-shell narrow-left' }, leftPane, h('section', { className: 'pane-right' }, col)));
  }

  async function mount(container) {
    viewState.root = container;
    var st = window.StudioState;
    if (!st.activeStoryId && st.stories.length) st.activeStoryId = st.stories[0].id;
    viewState.loading = true;
    render();
    await loadWorkspace(st.activeStoryId);
    if (!viewState.activeBlockId && !viewState.outputText) {
      await resetToNew(viewState.kind, false);
      return;
    }
    render();
  }

  function unmount() {
    if (window.StudioState.summaryGenerating) cancelGeneration();
    viewState.root = null;
  }

  window.StudioRouter.registerView('writer/summaries', {
    mount: mount,
    unmount: unmount,
    isDirty: function () { return Boolean(window.StudioState.summaryDirty); }
  });
}());

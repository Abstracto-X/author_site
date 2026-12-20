/* EvilArchives Author Studio — 2-Pane Context Manager (#/writer/context)
   6 sections (writing_style, chapter_summary, long_summary, outline, scratchpad, chapter + chapter-linked notes).
   Strictly uses writer_context_blocks.block_type (never "section" on DB writes).
   Atomic save_writer_context_preset RPC, lazy Turndown MD cache stripping .chapter-media-embed,
   32,000 token budget segmented bar, drag-and-drop reorder, and Copy Prompt split-button. */
(function () {
  'use strict';

  var DEFAULT_SECTIONS = ['writing_style', 'long_summary', 'chapter_summary', 'chapter', 'outline', 'scratchpad'];
  var SECTION_LABELS = {
    writing_style: 'Writing Style',
    long_summary: 'Long Summaries',
    chapter_summary: 'Short Summaries',
    chapter: 'Chapters',
    outline: 'Outlines',
    scratchpad: 'Scratchpads'
  };
  var SECTION_COLORS = {
    writing_style: '#e9c66c',
    chapter_summary: '#75e7c7',
    long_summary: '#d98a5f',
    scratchpad: '#d4a373',
    outline: '#c29b61',
    chapter: '#8b9bb4'
  };
  var SEG_CLASSES = {
    writing_style: 'seg-style',
    chapter_summary: 'seg-short',
    long_summary: 'seg-long',
    scratchpad: 'seg-scratch',
    outline: 'seg-outline',
    chapter: 'seg-chapters'
  };

  var viewState = {
    root: null,
    storyId: '',
    blocks: [],
    presets: [],
    presetItems: [],
    selected: new Set(),
    order: [],
    sectionOrder: DEFAULT_SECTIONS.slice(),
    mode: 'simple',
    activeSection: 'writing_style',
    canvasTab: 'preview', // preview | order | edit
    activePresetId: '',
    activeItemKey: '',
    tokenBudget: 32000,
    searchQuery: '',
    showChapterNotes: true,
    loading: false,
    error: '',
    dragKey: '',
    dragOrderIdx: -1,
    searchTimer: 0,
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

  function allItems() {
    var st = window.StudioState;
    var items = [];
    viewState.blocks.forEach(function (b) {
      var type = b.block_type || 'scratchpad';
      items.push({
        key: 'block:' + b.id,
        item_type: 'context_block',
        ref_id: b.id,
        category: type,
        title: b.title || 'Untitled item',
        content: b.content || '',
        sort_order: Number(b.sort_order) || 0,
        updated_at: b.updated_at,
        raw: b
      });
    });
    (st.chapters || []).forEach(function (ch) {
      items.push({
        key: 'chapter:' + ch.id,
        item_type: 'chapter',
        ref_id: ch.id,
        category: 'chapter',
        title: 'Ch. ' + (ch.chapter_order != null ? ch.chapter_order : '?') + (ch.title ? ': ' + ch.title : ''),
        content: ch.content || '',
        sort_order: Number(ch.chapter_order) || 0,
        updated_at: ch.updated_at,
        raw: ch
      });
    });
    if (viewState.showChapterNotes) {
      (st.scratchpads || []).forEach(function (n) {
        var parentCh = st.getChapter(n.chapter_id);
        items.push({
          key: 'note:' + n.id,
          item_type: 'scratchpad',
          ref_id: n.id,
          category: 'scratchpad',
          title: (n.title || 'Chapter note') + (parentCh ? ' (Ch. ' + (parentCh.chapter_order || '?') + ')' : ''),
          content: n.content || '',
          sort_order: 9000,
          updated_at: n.updated_at,
          isChapterNote: true,
          raw: n
        });
      });
    }
    return items;
  }

  function itemByKey(key) {
    return allItems().find(function (i) { return i.key === key; }) || null;
  }

  function itemMarkdown(item) {
    if (!item) return '';
    return window.StudioWriterWorkbench.htmlToMarkdownCached(item.key + ':' + (item.updated_at || ''), item.content || '');
  }

  function itemTokens(item) {
    return window.StudioWriterWorkbench.estimateTokens(itemMarkdown(item));
  }

  function selectedItemsInOrder() {
    var map = new Map(allItems().map(function (i) { return [i.key, i]; }));
    if (viewState.mode === 'advanced') {
      return viewState.order.map(function (k) { return map.get(k); }).filter(Boolean);
    }
    var out = [];
    viewState.sectionOrder.forEach(function (cat) {
      Array.from(viewState.selected)
        .map(function (k) { return map.get(k); })
        .filter(function (i) { return i && i.category === cat; })
        .sort(function (a, b) { return a.sort_order - b.sort_order; })
        .forEach(function (i) { out.push(i); });
    });
    return out;
  }

  function buildMarkdown(items) {
    var list = items || selectedItemsInOrder();
    if (!list.length) return '';
    var parts = [];
    list.forEach(function (item) {
      var body = itemMarkdown(item);
      if (!body) return;
      parts.push('## ' + item.title + '\n\n' + body);
    });
    return parts.join('\n\n---\n\n').trim();
  }

  function outputForFormat(format) {
    var items = selectedItemsInOrder();
    var md = buildMarkdown(items);
    if (!md) return '';
    if (format === 'text') return md.replace(/^#{2,3}\s+/gm, '');
    if (format === 'json') {
      var styleItems = items.filter(function (i) { return i.category === 'writing_style'; });
      var userItems = items.filter(function (i) { return i.category !== 'writing_style'; });
      var messages = [];
      if (styleItems.length) messages.push({ role: 'system', content: buildMarkdown(styleItems) });
      if (userItems.length) messages.push({ role: 'user', content: buildMarkdown(userItems) });
      return JSON.stringify(messages, null, 2);
    }
    return md;
  }

  function persistSnapshot() {
    var st = window.StudioState;
    if (!st.activeStoryId) return;
    st.storageSet(st.KEYS.contextActiveSection, viewState.activeSection);
    st.storageSetJson(st.KEYS.contextDockOrder, viewState.sectionOrder);
    st.storageSetJson(st.KEYS.contextSession(st.activeStoryId), {
      mode: viewState.mode,
      activeSection: viewState.activeSection,
      sectionOrder: viewState.sectionOrder,
      selected: Array.from(viewState.selected),
      order: viewState.order,
      activePresetId: viewState.activePresetId,
      tokenBudget: viewState.tokenBudget,
      searchQuery: viewState.searchQuery,
      showChapterNotes: viewState.showChapterNotes
    });
  }

  function restoreSnapshot(storyId) {
    var st = window.StudioState;
    var saved = st.storageGetJson(st.KEYS.contextSession(storyId), null);
    if (!saved || typeof saved !== 'object') return;
    var validKeys = new Set(allItems().map(function (i) { return i.key; }));
    if (saved.mode === 'simple' || saved.mode === 'advanced') viewState.mode = saved.mode;
    if (DEFAULT_SECTIONS.includes(saved.activeSection)) viewState.activeSection = saved.activeSection;
    if (Array.isArray(saved.sectionOrder) && saved.sectionOrder.length === DEFAULT_SECTIONS.length && DEFAULT_SECTIONS.every(function (s) { return saved.sectionOrder.includes(s); })) {
      viewState.sectionOrder = saved.sectionOrder.slice();
    }
    viewState.selected = new Set((Array.isArray(saved.selected) ? saved.selected : []).filter(function (k) { return validKeys.has(k); }));
    viewState.order = (Array.isArray(saved.order) ? saved.order : []).filter(function (k) { return viewState.selected.has(k); });
    viewState.selected.forEach(function (k) { if (!viewState.order.includes(k)) viewState.order.push(k); });
    viewState.activePresetId = viewState.presets.some(function (p) { return p.id === saved.activePresetId; }) ? saved.activePresetId : '';
    viewState.tokenBudget = Math.max(1000, Math.min(2000000, Number(saved.tokenBudget) || 32000));
    viewState.searchQuery = typeof saved.searchQuery === 'string' ? saved.searchQuery : '';
    viewState.showChapterNotes = saved.showChapterNotes !== false;
  }

  async function loadWorkspaceData(storyId) {
    var st = window.StudioState;
    var rev = ++st.contextLoadRevision;
    viewState.storyId = storyId || '';
    viewState.loading = true;
    viewState.error = '';
    window.StudioWriterWorkbench.clearMarkdownCache();

    if (!storyId) {
      viewState.blocks = [];
      viewState.presets = [];
      viewState.presetItems = [];
      viewState.loading = false;
      return;
    }

    try {
      // Load directly via StudioDB.getClient() + withWriterDeadline so writer_context_preset_items
      // is ordered by its real schema column `position` (not sort_order).
      var sb = window.StudioDB.getClient();
      if (!sb) throw new Error('Database client is not initialized.');

      var res = await window.StudioDB.withWriterDeadline(Promise.all([
        sb.from('writer_context_blocks').select('*').eq('story_id', storyId).order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
        sb.from('writer_context_presets').select('*').eq('story_id', storyId).order('name', { ascending: true }),
        sb.from('writer_summary_details').select('context_block_id,status')
      ]), 20000, 'Context workspace');
      if (rev !== st.contextLoadRevision || storyId !== st.activeStoryId) return;

      if (res[0].error) throw res[0].error;
      if (res[1].error) throw res[1].error;
      if (res[2].error) throw res[2].error;

      var summaryStatus = new Map((res[2].data || []).map(function (d) { return [d.context_block_id, d.status]; }));
      viewState.blocks = (res[0].data || []).filter(function (b) {
        if (b.block_type === 'chapter_summary' || b.block_type === 'long_summary') {
          var status = summaryStatus.get(b.id);
          return !status || status === 'accepted';
        }
        return true;
      });
      viewState.presets = res[1].data || [];

      viewState.presetItems = [];
      if (viewState.presets.length) {
        var piRes = await window.StudioDB.withWriterDeadline(
          sb.from('writer_context_preset_items')
            .select('*')
            .in('preset_id', viewState.presets.map(function (p) { return p.id; }))
            .order('position', { ascending: true }),
          20000, 'Context preset items'
        );
        if (rev !== st.contextLoadRevision || storyId !== st.activeStoryId) return;
        if (piRes.error) throw piRes.error;
        viewState.presetItems = piRes.data || [];
      }

      if (!st.chapters.length) {
        await window.StudioWriterWorkbench.loadStoryChaptersAndNotes(storyId);
      }

      restoreSnapshot(storyId);
    } catch (err) {
      if (rev !== st.contextLoadRevision) return;
      viewState.error = (err && err.message) || 'Could not load Context Workspace.';
    } finally {
      if (rev === st.contextLoadRevision) viewState.loading = false;
    }
  }

  function applyPreset(presetId) {
    var preset = viewState.presets.find(function (p) { return p.id === presetId; });
    if (!preset) return;
    var validKeys = new Set(allItems().map(function (i) { return i.key; }));
    var pItems = viewState.presetItems
      .filter(function (pi) { return pi.preset_id === preset.id; })
      .sort(function (a, b) { return (Number(a.position) || 0) - (Number(b.position) || 0); });

    var keys = [];
    pItems.forEach(function (pi) {
      var k = '';
      if (pi.item_type === 'context_block' && pi.context_block_id) k = 'block:' + pi.context_block_id;
      else if (pi.item_type === 'chapter' && pi.chapter_id) k = 'chapter:' + pi.chapter_id;
      else if (pi.item_type === 'scratchpad' && pi.scratchpad_id) k = 'note:' + pi.scratchpad_id;
      if (k && validKeys.has(k) && !keys.includes(k)) keys.push(k);
    });

    viewState.activePresetId = preset.id;
    viewState.mode = preset.mode === 'advanced' ? 'advanced' : 'simple';
    viewState.tokenBudget = Math.max(1000, Math.min(2000000, Number(preset.token_budget) || 32000));
    if (Array.isArray(preset.section_order) && preset.section_order.length === DEFAULT_SECTIONS.length) {
      viewState.sectionOrder = preset.section_order.slice();
    }
    if (DEFAULT_SECTIONS.includes(preset.active_section)) viewState.activeSection = preset.active_section;
    viewState.selected = new Set(keys);
    viewState.order = keys.slice();
    persistSnapshot();
    render();
    window.StudioUI.toast('Loaded preset "' + preset.name + '".', 'success');
  }

  function buildPresetItemsPayload() {
    return selectedItemsInOrder().map(function (item) {
      if (item.item_type === 'context_block') {
        return { item_type: 'context_block', context_block_id: item.ref_id };
      }
      if (item.item_type === 'chapter') {
        return { item_type: 'chapter', chapter_id: item.ref_id };
      }
      return { item_type: 'scratchpad', scratchpad_id: item.ref_id };
    });
  }

  async function savePreset(asNew, duplicateName) {
    var st = window.StudioState;
    if (!st.activeStoryId) return;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    if (st.presetSaveInFlight) return window.StudioUI.toast('Preset save already running.', 'warn');

    var existing = !asNew ? viewState.presets.find(function (p) { return p.id === viewState.activePresetId; }) : null;
    var name = duplicateName || (existing ? existing.name : '');
    if (asNew || !existing) {
      name = await window.StudioUI.prompt({
        title: asNew ? 'Save preset as' : 'New context preset',
        label: 'Preset name',
        defaultValue: duplicateName || (existing ? existing.name + ' Copy' : ''),
        placeholder: 'e.g. Drafting Ch. 92',
        confirmLabel: 'Save preset'
      });
      if (!name || !name.trim()) return;
    }

    st.presetSaveInFlight = true;
    try {
      var saved = await window.StudioDB.saveWriterContextPreset({
        p_preset_id: existing ? existing.id : null,
        p_story_id: st.activeStoryId,
        p_name: name.trim(),
        p_mode: viewState.mode,
        p_section_order: viewState.sectionOrder,
        p_token_budget: viewState.tokenBudget,
        p_active_section: viewState.activeSection,
        p_items: buildPresetItemsPayload()
      });
      await loadWorkspaceData(st.activeStoryId);
      applyPreset(saved.id);
      window.StudioUI.toast('Preset "' + saved.name + '" saved.', 'success');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not save preset.', 'error');
    } finally {
      st.presetSaveInFlight = false;
    }
  }

  async function renameActivePreset() {
    var st = window.StudioState;
    var preset = viewState.presets.find(function (p) { return p.id === viewState.activePresetId; });
    if (!preset) return;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    var nextName = await window.StudioUI.prompt({
      title: 'Rename preset',
      label: 'New name',
      defaultValue: preset.name,
      confirmLabel: 'Rename'
    });
    if (!nextName || !nextName.trim() || nextName.trim() === preset.name) return;
    try {
      var updated = await window.StudioDB.renameContextPreset(preset.id, nextName.trim());
      var idx = viewState.presets.findIndex(function (p) { return p.id === preset.id; });
      if (idx >= 0) viewState.presets[idx] = updated;
      render();
      window.StudioUI.toast('Preset renamed.', 'success');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not rename preset.', 'error');
    }
  }

  async function deleteActivePreset() {
    var st = window.StudioState;
    var preset = viewState.presets.find(function (p) { return p.id === viewState.activePresetId; });
    if (!preset) return;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    var ok = await window.StudioUI.confirm({
      title: 'Delete preset',
      message: 'Delete preset "' + preset.name + '"? Your underlying blocks and chapters will not be deleted.',
      confirmLabel: 'Delete preset',
      danger: true
    });
    if (!ok) return;
    try {
      await window.StudioDB.deleteContextPreset(preset.id);
      viewState.presets = viewState.presets.filter(function (p) { return p.id !== preset.id; });
      viewState.presetItems = viewState.presetItems.filter(function (pi) { return pi.preset_id !== preset.id; });
      viewState.activePresetId = '';
      persistSnapshot();
      render();
      window.StudioUI.toast('Preset deleted.', 'info');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not delete preset.', 'error');
    }
  }

  async function createNewBlock(blockType) {
    var st = window.StudioState;
    if (!st.activeStoryId) return;
    if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
    var targetType = blockType || (viewState.activeSection === 'chapter' ? 'scratchpad' : viewState.activeSection);
    var title = await window.StudioUI.prompt({
      title: 'New ' + (SECTION_LABELS[targetType] || 'context item'),
      label: 'Title',
      placeholder: 'Enter a concise title…',
      confirmLabel: 'Create item'
    });
    if (!title || !title.trim()) return;
    try {
      var saved = await window.StudioDB.saveContextBlock(null, {
        story_id: st.activeStoryId,
        block_type: targetType,
        title: title.trim(),
        content: '<p></p>',
        sort_order: viewState.blocks.filter(function (b) { return b.block_type === targetType; }).length
      });
      viewState.blocks.push(saved);
      viewState.activeSection = targetType;
      viewState.activeItemKey = 'block:' + saved.id;
      viewState.canvasTab = 'edit';
      viewState.selected.add(viewState.activeItemKey);
      if (!viewState.order.includes(viewState.activeItemKey)) viewState.order.push(viewState.activeItemKey);
      persistSnapshot();
      render();
      window.StudioUI.toast('Context item created.', 'success');
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not create item.', 'error');
    }
  }

  function renderTokenBar() {
    var selected = selectedItemsInOrder();
    var totals = {};
    DEFAULT_SECTIONS.forEach(function (k) { totals[k] = 0; });
    var totalTokens = 0;
    selected.forEach(function (item) {
      var t = itemTokens(item);
      totals[item.category] = (totals[item.category] || 0) + t;
      totalTokens += t;
    });
    var budget = Math.max(1000, viewState.tokenBudget || 32000);
    var over = totalTokens > budget;

    var track = h('div', { className: 'token-track' });
    viewState.sectionOrder.forEach(function (cat) {
      if (!totals[cat]) return;
      var pct = Math.min(100, (totals[cat] / Math.max(budget, totalTokens)) * 100);
      track.appendChild(h('div', {
        className: 'token-seg ' + (over ? 'seg-over' : (SEG_CLASSES[cat] || 'seg-style')),
        style: { width: pct.toFixed(2) + '%' },
        title: (SECTION_LABELS[cat] || cat) + ': ~' + totals[cat].toLocaleString() + ' tok'
      }));
    });

    var legend = h('div', { className: 'token-legend' });
    viewState.sectionOrder.forEach(function (cat) {
      if (!totals[cat]) return;
      legend.appendChild(h('span', { className: 'token-legend-item' },
        h('span', { className: 'cat-dot', style: { background: SECTION_COLORS[cat] || '#999' } }),
        (SECTION_LABELS[cat] || cat) + ' ' + totals[cat].toLocaleString()
      ));
    });

    var budgetInput = h('input', {
      type: 'number',
      min: '1000',
      max: '2000000',
      step: '1000',
      className: 'studio-input',
      style: { width: '96px', minHeight: '28px', padding: '2px 8px', fontSize: '11.5px', fontFamily: 'var(--mono)' },
      value: String(budget),
      'aria-label': 'Token budget',
      onChange: function (ev) {
        viewState.tokenBudget = Math.max(1000, Math.min(2000000, Number(ev.target.value) || 32000));
        persistSnapshot();
        render();
      }
    });

    return h('div', { className: 'context-stage-bar' },
      h('div', { className: 'token-budget-head' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('strong', { style: { color: over ? 'var(--bad)' : 'var(--text)' } }, '~' + totalTokens.toLocaleString() + ' / ' + budget.toLocaleString() + ' tokens'),
          h('span', { className: 'studio-muted' }, selected.length + ' selected' + (over ? ' · Over budget' : ''))
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
          h('span', { className: 'studio-muted', style: { fontSize: '11px' } }, 'Budget'),
          budgetInput
        )
      ),
      track,
      legend
    );
  }

  function renderEditItemTab() {
    var st = window.StudioState;
    var item = itemByKey(viewState.activeItemKey);
    if (!item || item.item_type !== 'context_block') {
      return h('div', { className: 'studio-empty' }, 'Select a context block (Style, Summary, Outline, or Scratchpad) from the left pane to edit.');
    }
    var block = item.raw;
    var titleInput = h('input', { type: 'text', className: 'studio-input', value: block.title || '' });
    var contentArea = h('textarea', {
      className: 'studio-textarea',
      rows: 16,
      style: { minHeight: '340px', fontFamily: 'var(--prose)', fontSize: '15px', lineHeight: '1.7' }
    });
    contentArea.value = window.StudioWriterWorkbench.plainFromHtml(block.content || '');
    var dirtyLabel = h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, st.contextBlockDirty ? 'Unsaved changes' : 'Saved');

    function onEdit() {
      st.contextBlockRevision += 1;
      st.contextBlockDirty = true;
      dirtyLabel.textContent = 'Unsaved changes';
    }
    titleInput.addEventListener('input', onEdit);
    contentArea.addEventListener('input', onEdit);

    var saveBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      onClick: async function () {
        if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
        var rev = st.contextBlockRevision;
        var nextTitle = titleInput.value.trim() || 'Untitled item';
        var nextHtml = window.StudioWriterWorkbench.plainToHtml(contentArea.value);
        try {
          var saved = await window.StudioDB.saveContextBlock(block.id, {
            story_id: block.story_id,
            block_type: block.block_type,
            title: nextTitle,
            content: nextHtml,
            sort_order: block.sort_order
          });
          var idx = viewState.blocks.findIndex(function (b) { return b.id === saved.id; });
          if (idx >= 0) viewState.blocks[idx] = saved;
          var stale = st.contextBlockRevision !== rev;
          st.contextBlockDirty = stale;
          dirtyLabel.textContent = stale ? 'Unsaved newer edits — save again' : 'Saved';
          window.StudioUI.toast(stale ? 'Saved, but newer edits remain unsaved.' : 'Context block saved.', stale ? 'warn' : 'success');
          if (!stale) render();
        } catch (err) {
          window.StudioUI.toast((err && err.message) || 'Could not save context block.', 'error');
        }
      }
    }, 'Save item');

    var delBtn = h('button', {
      type: 'button',
      className: 'btn danger-ghost sm',
      onClick: async function () {
        if (st.saveOutcomeUncertain) return window.StudioUI.toast('Save unconfirmed — reload Studio first.', 'error');
        var ok = await window.StudioUI.confirm({
          title: 'Delete context item',
          message: 'Delete "' + (block.title || 'this item') + '"?',
          confirmLabel: 'Delete',
          danger: true
        });
        if (!ok) return;
        try {
          await window.StudioDB.deleteContextBlock(block.id);
          viewState.blocks = viewState.blocks.filter(function (b) { return b.id !== block.id; });
          viewState.selected.delete('block:' + block.id);
          viewState.order = viewState.order.filter(function (k) { return k !== 'block:' + block.id; });
          viewState.activeItemKey = '';
          viewState.canvasTab = 'preview';
          st.contextBlockDirty = false;
          persistSnapshot();
          render();
          window.StudioUI.toast('Context item deleted.', 'info');
        } catch (err) {
          window.StudioUI.toast((err && err.message) || 'Could not delete item.', 'error');
        }
      }
    }, 'Delete');

    return h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
        h('span', { className: 'status-pill' }, SECTION_LABELS[block.block_type] || block.block_type),
        dirtyLabel
      ),
      h('label', { className: 'field-label' }, 'Title', titleInput),
      h('label', { className: 'field-label' }, 'Content', contentArea),
      h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } },
        delBtn,
        h('div', { style: { display: 'flex', gap: '8px' } },
          h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { viewState.canvasTab = 'preview'; render(); } }, 'Back to preview'),
          saveBtn
        )
      )
    );
  }

  function renderOrderTab() {
    var selected = selectedItemsInOrder();
    if (!selected.length) {
      return h('div', { className: 'studio-empty' }, 'No items selected. Check items in the left library to assemble a prompt.');
    }
    var list = h('div', { className: 'context-item-list', style: { gap: '6px' } });
    selected.forEach(function (item, idx) {
      var row = h('div', {
        className: 'context-card-row',
        draggable: viewState.mode === 'advanced',
        style: { border: '1px solid var(--line)', background: 'var(--elev-2)', padding: '9px 11px' }
      },
        viewState.mode === 'advanced' ? h('span', { html: svg('grip', 13), style: { color: 'var(--muted)', cursor: 'grab' } }) : null,
        h('span', { className: 'cat-dot', style: { background: SECTION_COLORS[item.category] || '#999' } }),
        h('div', { className: 'context-card-body' },
          h('div', { className: 'context-card-title' }, item.title),
          h('div', { className: 'context-card-meta' }, SECTION_LABELS[item.category] || item.category)
        ),
        h('span', { className: 'context-tok-right' }, '~' + itemTokens(item).toLocaleString()),
        h('button', {
          type: 'button',
          className: 'icon-btn danger',
          title: 'Remove from prompt',
          html: svg('close', 13),
          onClick: function () {
            viewState.selected.delete(item.key);
            viewState.order = viewState.order.filter(function (k) { return k !== item.key; });
            persistSnapshot();
            render();
          }
        })
      );
      if (viewState.mode === 'advanced') {
        row.addEventListener('dragstart', function () { viewState.dragOrderIdx = idx; row.classList.add('is-dragging'); });
        row.addEventListener('dragend', function () { viewState.dragOrderIdx = -1; row.classList.remove('is-dragging'); });
        row.addEventListener('dragover', function (ev) { ev.preventDefault(); });
        row.addEventListener('drop', function (ev) {
          ev.preventDefault();
          var from = viewState.dragOrderIdx;
          if (from < 0 || from === idx) return;
          var arr = selected.map(function (s) { return s.key; });
          var moved = arr.splice(from, 1)[0];
          arr.splice(idx, 0, moved);
          viewState.order = arr;
          persistSnapshot();
          render();
        });
      }
      list.appendChild(row);
    });
    return h('div', { style: { display: 'grid', gap: '10px' } },
      viewState.mode === 'simple'
        ? h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, 'Switch to Advanced mode to drag-reorder individual items across sections.')
        : h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, 'Drag rows to set exact prompt assembly order.'),
      list
    );
  }

  function render() {
    var root = viewState.root;
    if (!root) return;
    clearDetachers();
    root.innerHTML = '';
    var st = window.StudioState;
    var story = st.getActiveStory();

    // Header: Active Preset popover, Simple | Advanced, + New item, Copy Prompt split-button
    var activePreset = viewState.presets.find(function (p) { return p.id === viewState.activePresetId; });
    var presetTrigger = h('button', { type: 'button', className: 'btn ghost sm popover-trigger' },
      activePreset ? activePreset.name : 'Active preset',
      h('span', { html: svg('chevronDown', 12) })
    );
    var presetMenu = h('div', { className: 'studio-popover', hidden: true });
    viewState.presets.forEach(function (p) {
      presetMenu.appendChild(h('button', {
        type: 'button',
        className: p.id === viewState.activePresetId ? 'is-active' : '',
        onClick: function () { window.StudioUI.closeAllPopovers(); applyPreset(p.id); }
      }, p.name));
    });
    if (viewState.presets.length) presetMenu.appendChild(h('div', { className: 'studio-popover-sep' }));
    presetMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); savePreset(false); } }, activePreset ? 'Save preset' : 'New preset…'));
    presetMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); savePreset(true); } }, 'Save as…'));
    if (activePreset) {
      presetMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); savePreset(true, activePreset.name + ' Copy'); } }, 'Duplicate'));
      presetMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); renameActivePreset(); } }, 'Rename'));
      presetMenu.appendChild(h('button', { type: 'button', className: 'danger', onClick: function () { window.StudioUI.closeAllPopovers(); deleteActivePreset(); } }, 'Delete'));
    }
    document.body.appendChild(presetMenu);
    var detachPreset = window.StudioUI.attachPopover(presetTrigger, presetMenu, { floating: true, align: 'right' });
    viewState.detachFns.push(function () { detachPreset(); presetMenu.remove(); });

    var copyCaretBtn = h('button', { type: 'button', className: 'btn story sm btn-caret', 'aria-label': 'More copy formats', html: svg('chevronDown', 13) });
    var copyMenu = h('div', { className: 'studio-popover', hidden: true });
    [
      ['Copy Markdown', function () { copyPrompt('markdown'); }],
      ['Copy Plain Text', function () { copyPrompt('text'); }],
      ['Copy ChatGPT JSON', function () { copyPrompt('json'); }],
      'sep',
      ['Download .md', function () { downloadPrompt('markdown', 'md'); }],
      ['Download .txt', function () { downloadPrompt('text', 'txt'); }],
      ['Download .json', function () { downloadPrompt('json', 'json'); }],
      'sep',
      ['Copy & Open AI Chat', async function () {
        var ok = await copyPrompt('markdown');
        if (ok) window.StudioRouter.navigate('#/writer/ai');
      }]
    ].forEach(function (entry) {
      if (entry === 'sep') { copyMenu.appendChild(h('div', { className: 'studio-popover-sep' })); return; }
      copyMenu.appendChild(h('button', { type: 'button', onClick: function () { window.StudioUI.closeAllPopovers(); entry[1](); } }, entry[0]));
    });
    document.body.appendChild(copyMenu);
    var detachCopy = window.StudioUI.attachPopover(copyCaretBtn, copyMenu, { floating: true, align: 'right' });
    viewState.detachFns.push(function () { detachCopy(); copyMenu.remove(); });

    var header = h('header', { className: 'studio-header' },
      h('div', { className: 'studio-heading' },
        h('h1', null, 'Context'),
        h('span', { className: 'header-meta-inline' }, story ? (story.title || '') : 'No story selected')
      ),
      h('div', { className: 'studio-actions' },
        presetTrigger,
        h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Assembly mode' },
          ['simple', 'advanced'].map(function (m) {
            return h('button', {
              type: 'button',
              className: viewState.mode === m ? 'is-active' : '',
              onClick: function () { viewState.mode = m; persistSnapshot(); render(); }
            }, m === 'simple' ? 'Simple' : 'Advanced');
          })
        ),
        h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { createNewBlock(); } }, h('span', { html: svg('plus', 13) }), 'New item'),
        h('div', { className: 'split-btn-group' },
          h('button', { type: 'button', className: 'btn story sm btn-main', onClick: function () { copyPrompt('markdown'); } }, h('span', { html: svg('copy', 13) }), 'Copy prompt'),
          copyCaretBtn
        )
      )
    );
    root.appendChild(header);

    if (!story) {
      root.appendChild(h('div', { className: 'ws-pad' }, h('div', { className: 'studio-empty' }, 'Choose a story first to manage context blocks.')));
      return;
    }
    if (viewState.loading) {
      root.appendChild(h('div', { className: 'ws-pad' }, h('div', { className: 'studio-empty' }, 'Loading Context Workspace…')));
      return;
    }
    if (viewState.error) {
      root.appendChild(h('div', { className: 'ws-pad' }, h('div', { className: 'studio-empty' }, viewState.error)));
      return;
    }

    var items = allItems();
    var q = viewState.searchQuery.trim().toLowerCase();

    // Left Pane (340px)
    var catPills = h('div', { className: 'cat-pills' });
    DEFAULT_SECTIONS.forEach(function (cat) {
      var count = items.filter(function (i) { return i.category === cat; }).length;
      catPills.appendChild(h('button', {
        type: 'button',
        className: 'cat-pill' + (viewState.activeSection === cat ? ' is-active' : ''),
        onClick: function () { viewState.activeSection = cat; persistSnapshot(); render(); }
      },
        h('span', { className: 'cat-pill-main' },
          h('span', { className: 'cat-dot', style: { background: SECTION_COLORS[cat] } }),
          h('span', null, SECTION_LABELS[cat])
        ),
        h('span', { className: 'cat-pill-count' }, String(count))
      ));
    });

    var searchInput = h('input', { type: 'search', className: 'studio-input', placeholder: 'Search context…', value: viewState.searchQuery, style: { minHeight: '34px', fontSize: '12.5px' } });
    searchInput.addEventListener('input', function () {
      viewState.searchQuery = searchInput.value;
      persistSnapshot();
      clearTimeout(viewState.searchTimer);
      viewState.searchTimer = setTimeout(render, 80);
    });

    var visible = items
      .filter(function (i) { return i.category === viewState.activeSection; })
      .filter(function (i) { return !q || i.title.toLowerCase().includes(q); })
      .sort(function (a, b) { return a.sort_order - b.sort_order; });

    var listWrap = h('div', { className: 'context-item-list' });
    if (!visible.length) {
      listWrap.appendChild(h('p', { className: 'studio-muted', style: { padding: '16px 8px', fontSize: '12px' } }, 'No items in this section.'));
    } else {
      visible.forEach(function (item) {
        var checked = viewState.selected.has(item.key);
        var cb = h('input', {
          type: 'checkbox',
          checked: checked,
          onClick: function (ev) { ev.stopPropagation(); },
          onChange: function (ev) {
            if (ev.target.checked) {
              viewState.selected.add(item.key);
              if (!viewState.order.includes(item.key)) viewState.order.push(item.key);
            } else {
              viewState.selected.delete(item.key);
              viewState.order = viewState.order.filter(function (k) { return k !== item.key; });
            }
            persistSnapshot();
            render();
          }
        });
        var row = h('div', {
          className: 'context-card-row' + (viewState.activeItemKey === item.key ? ' is-active' : ''),
          draggable: item.item_type === 'context_block',
          onClick: function () {
            if (item.item_type === 'context_block') {
              viewState.activeItemKey = item.key;
              viewState.canvasTab = 'edit';
              render();
            }
          }
        },
          cb,
          h('div', { className: 'context-card-body' },
            h('div', { className: 'context-card-title' }, item.title),
            h('div', { className: 'context-card-meta' }, item.isChapterNote ? 'Chapter note' : (item.item_type === 'chapter' ? 'Chapter' : 'Block'))
          ),
          h('span', { className: 'context-tok-right' }, '~' + itemTokens(item).toLocaleString())
        );

        if (item.item_type === 'context_block') {
          row.addEventListener('dragstart', function () { viewState.dragKey = item.key; row.classList.add('is-dragging'); });
          row.addEventListener('dragend', function () { viewState.dragKey = ''; row.classList.remove('is-dragging'); });
          row.addEventListener('dragover', function (ev) { ev.preventDefault(); });
          row.addEventListener('drop', async function (ev) {
            ev.preventDefault();
            if (!viewState.dragKey || viewState.dragKey === item.key) return;
            var blockOrder = visible.filter(function (i) { return i.item_type === 'context_block'; }).map(function (i) { return i.ref_id; });
            var fromId = viewState.dragKey.replace(/^block:/, '');
            var toId = item.ref_id;
            var fromIdx = blockOrder.indexOf(fromId);
            var toIdx = blockOrder.indexOf(toId);
            if (fromIdx < 0 || toIdx < 0) return;
            blockOrder.splice(fromIdx, 1);
            blockOrder.splice(toIdx, 0, fromId);
            try {
              await window.StudioDB.reorderContextBlocks(blockOrder);
              blockOrder.forEach(function (bid, pos) {
                var blk = viewState.blocks.find(function (b) { return b.id === bid; });
                if (blk) blk.sort_order = pos;
              });
              render();
              window.StudioUI.toast('Section order updated.', 'success');
            } catch (err) {
              window.StudioUI.toast((err && err.message) || 'Could not reorder items.', 'error');
            }
          });
        }
        listWrap.appendChild(row);
      });
    }

    var notesToggle = viewState.activeSection === 'scratchpad'
      ? h('label', { style: { display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', color: 'var(--text-soft)', cursor: 'pointer', padding: '0 4px' } },
          h('input', { type: 'checkbox', checked: viewState.showChapterNotes, onChange: function (ev) { viewState.showChapterNotes = ev.target.checked; persistSnapshot(); render(); } }),
          'Include chapter-linked notes'
        )
      : null;

    var leftPane = h('aside', { className: 'pane-left', 'aria-label': 'Context library' },
      searchInput,
      catPills,
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' } },
        h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { visible.forEach(function (i) { viewState.selected.add(i.key); if (!viewState.order.includes(i.key)) viewState.order.push(i.key); }); persistSnapshot(); render(); } }, 'Select all'),
        h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { visible.forEach(function (i) { viewState.selected.delete(i.key); }); viewState.order = viewState.order.filter(function (k) { return viewState.selected.has(k); }); persistSnapshot(); render(); } }, 'Clear')
      ),
      notesToggle,
      listWrap
    );

    // Right Pane (1fr)
    var canvasSeg = h('div', { className: 'studio-seg compact', role: 'tablist' },
      [
        ['preview', 'Prompt Preview'],
        ['order', 'Assembly Order'],
        ['edit', 'Edit Item']
      ].map(function (t) {
        return h('button', {
          type: 'button',
          role: 'tab',
          className: viewState.canvasTab === t[0] ? 'is-active' : '',
          onClick: function () { viewState.canvasTab = t[0]; render(); }
        }, t[1]);
      })
    );

    var canvasBody;
    if (viewState.canvasTab === 'order') {
      canvasBody = renderOrderTab();
    } else if (viewState.canvasTab === 'edit') {
      canvasBody = renderEditItemTab();
    } else {
      var mdPreview = buildMarkdown();
      canvasBody = mdPreview
        ? h('pre', { className: 'preview-pre' }, mdPreview)
        : h('div', { className: 'studio-empty' }, 'Check items on the left to assemble your prompt preview.');
    }

    var rightPane = h('section', { className: 'pane-right' },
      h('div', { className: 'centered-stage-col' },
        renderTokenBar(),
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } }, canvasSeg),
        canvasBody
      )
    );

    root.appendChild(h('div', { className: 'two-pane-shell' }, leftPane, rightPane));
  }

  async function copyPrompt(format) {
    var output = outputForFormat(format);
    if (!output) {
      window.StudioUI.toast('Select at least one context item first.', 'warn');
      return false;
    }
    var ok = await window.StudioUI.copyToClipboard(output);
    window.StudioUI.toast(ok ? 'Copied ' + format.toUpperCase() + ' prompt.' : 'Clipboard access denied.', ok ? 'success' : 'error');
    return ok;
  }

  function downloadPrompt(format, ext) {
    var output = outputForFormat(format);
    if (!output) return window.StudioUI.toast('Select at least one context item first.', 'warn');
    var story = window.StudioState.getActiveStory();
    var slug = window.StudioUI.slugify((story && story.title) || 'story') || 'story';
    var mime = ext === 'json' ? 'application/json' : (ext === 'md' ? 'text/markdown' : 'text/plain');
    window.StudioUI.downloadFile(slug + '-context.' + ext, output, mime + ';charset=utf-8');
    window.StudioUI.toast('Downloaded ' + slug + '-context.' + ext, 'success');
  }

  async function mount(container) {
    viewState.root = container;
    var st = window.StudioState;
    if (!st.activeStoryId && st.stories.length) st.activeStoryId = st.stories[0].id;
    viewState.loading = true;
    render();
    await loadWorkspaceData(st.activeStoryId);
    render();
  }

  function unmount() {
    clearTimeout(viewState.searchTimer);
    clearDetachers();
    window.StudioUI.closeAllPopovers();
    viewState.root = null;
  }

  window.StudioRouter.registerView('writer/context', {
    mount: mount,
    unmount: unmount,
    isDirty: function () { return Boolean(window.StudioState.contextBlockDirty); }
  });
}());

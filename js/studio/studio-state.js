/* EvilArchives Author Studio — Central Reactive State, Storage Keys & Safety Locks */
(function () {
  'use strict';

  var listeners = new Map();
  var memoryFallback = new Map();

  function getStore() {
    if (window.SiteStorage && window.SiteStorage.author) return window.SiteStorage.author;
    return {
      getItem: function (k) { return memoryFallback.has(k) ? memoryFallback.get(k) : null; },
      setItem: function (k, v) { memoryFallback.set(k, String(v)); },
      removeItem: function (k) { memoryFallback.delete(k); }
    };
  }

  var KEYS = {
    lastStoryId: 'ea-admin-last-story-id',
    currentView: 'ea-writer-current-view',
    chapterSort: 'ea-writer-chapter-sort',
    chapterDensity: 'ea-writer-chapter-density',
    railCollapsed: 'ea-writer-primary-sidebar-collapsed',
    editorSettingsCollapsed: 'ea-writer-editor-settings-collapsed',
    systemMessageRendering: 'ea-writer-system-message-rendering',
    censorDictionary: 'ea-censor-dictionary',
    censorPresets: 'ea-censor-presets',
    censorActivePreset: 'ea-censor-active-preset',
    contextActiveSection: 'ea-writer-context-active-section',
    contextDockOrder: 'ea-writer-context-dock-order',
    aiDrawerState: 'ea-writer-ai-drawer-state',
    aiOpenRouterModels: 'ea-writer-ai-openrouter-models',
    saveUncertain: 'writer_save_uncertain',
    editorSession: function (storyId) { return 'ea-writer-editor-session:' + (storyId || 'none'); },
    contextSession: function (storyId) { return 'ea-writer-context-session:' + (storyId || 'none'); },
    aiActiveThread: function (storyId) { return 'ea-writer-ai-active-thread:' + (storyId || 'none'); }
  };

  function storageGet(key, fallback) {
    var val = getStore().getItem(key);
    return val == null ? (fallback === undefined ? null : fallback) : val;
  }
  function storageSet(key, value) {
    getStore().setItem(key, String(value));
  }
  function storageRemove(key) {
    getStore().removeItem(key);
  }
  function storageGetJson(key, fallback) {
    var raw = storageGet(key, null);
    if (raw == null || raw === '') return fallback;
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }
  function storageSetJson(key, value) {
    storageSet(key, JSON.stringify(value));
  }

  function on(eventName, handler) {
    if (typeof handler !== 'function') return function () {};
    if (!listeners.has(eventName)) listeners.set(eventName, new Set());
    listeners.get(eventName).add(handler);
    return function () { off(eventName, handler); };
  }
  function off(eventName, handler) {
    var set = listeners.get(eventName);
    if (set) set.delete(handler);
  }
  function emit(eventName, payload) {
    var set = listeners.get(eventName);
    if (!set) return;
    set.forEach(function (fn) {
      try { fn(payload); } catch (err) { console.error('[StudioState]', eventName, err); }
    });
  }

  var state = {
    user: null,
    profile: null,
    activeMode: 'writer',
    route: 'writer/chapters',
    subroute: '',
    stories: [],
    tiers: [],
    activeStoryId: '',
    chapters: [],
    scratchpads: [],
    openTabIds: [],
    activeChapterId: '',
    accessListChapterIds: new Set(),
    storyPolicy: null,
    releaseBatches: [],
    chapterSchedules: [],
    releasePreviewState: null,
    arrangeMode: false,

    // Sticky safety lock (never cleared once tripped until full reload)
    saveOutcomeUncertain: false,
    saveUncertainReason: '',
    saveUncertainAt: '',

    // Preferences hydrated from SiteStorage.author on initFromStorage()
    systemMessageRenderingEnabled: true,
    dashboardSort: 'chapter-desc',
    chapterDensity: 'comfortable',
    primarySidebarCollapsed: false,
    editorSettingsCollapsed: false,
    focusMode: false,
    activeDossierReaderId: '',

    // Revision counters (stale-response & revision-aware ack guards)
    editRevision: 0,
    notesRevision: 0,
    contextBlockRevision: 0,
    storyLoadRevision: 0,
    contextLoadRevision: 0,
    aiLoadRevision: 0,
    aiThreadLoadRevision: 0,
    summaryLoadRevision: 0,
    summaryGenerationRevision: 0,

    // Single-flight & serialized mutation locks
    saveInFlight: null,
    chapterCreateInFlight: false,
    editorTransitionInFlight: false,
    tierUpdateInFlight: false,
    notesSaveInFlight: false,
    presetSaveInFlight: false,
    duplicateInFlight: false,
    imageUploadInFlight: false,
    recalculateInFlight: false,
    patreonRechecksPending: new Set(),

    // Dirty flags mirrored for navigation / beforeunload checks
    unsavedChapterChanges: false,
    notesDirty: false,
    contextBlockDirty: false,
    summaryDirty: false,
    aiStreaming: false,
    summaryGenerating: false
  };

  function updateUncertainBanner() {
    var banner = document.getElementById('studio-uncertain-banner');
    if (!banner) return;
    if (!state.saveOutcomeUncertain) {
      banner.hidden = true;
      return;
    }
    var reason = state.saveUncertainReason || 'A write did not confirm before timing out.';
    banner.innerHTML = '';
    var msg = document.createElement('div');
    var strong = document.createElement('strong');
    strong.textContent = 'Save unconfirmed — writes locked. ';
    msg.appendChild(strong);
    msg.appendChild(document.createTextNode(reason + ' Copy any unsaved work, verify the live record, then reload Studio.'));
    var actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '8px';
    var reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.className = 'btn sm danger-ghost';
    reloadBtn.textContent = 'Reload Studio';
    reloadBtn.addEventListener('click', function () { window.location.reload(); });
    actions.appendChild(reloadBtn);
    banner.appendChild(msg);
    banner.appendChild(actions);
    banner.hidden = false;
  }

  function markSaveUncertain(err) {
    var message = (err && err.message) ? String(err.message) : 'Write outcome could not be confirmed.';
    state.saveOutcomeUncertain = true;
    state.saveUncertainReason = message;
    state.saveUncertainAt = new Date().toISOString();
    // Note: keep persisted marker strictly diagnostic (do not lock fresh reloads forever unless caller checks it).
    storageSet(KEYS.saveUncertain, JSON.stringify({ message: message, at: state.saveUncertainAt }));
    updateUncertainBanner();
    emit('uncertain', { message: message, at: state.saveUncertainAt });
  }

  function clearPersistedUncertainMarker() {
    // Only removes the diagnostic localStorage note; NEVER clears in-memory sticky lock.
    storageRemove(KEYS.saveUncertain);
  }

  function initFromStorage() {
    var compact = false;
    try { compact = window.matchMedia && window.matchMedia('(max-width: 900px)').matches; } catch (_) {}
    state.activeStoryId = storageGet(KEYS.lastStoryId, '') || '';
    state.dashboardSort = storageGet(KEYS.chapterSort, 'chapter-desc') || 'chapter-desc';
    state.chapterDensity = storageGet(KEYS.chapterDensity, 'comfortable') === 'compact' ? 'compact' : 'comfortable';
    state.primarySidebarCollapsed = compact || storageGet(KEYS.railCollapsed, 'false') === 'true';
    state.editorSettingsCollapsed = compact || storageGet(KEYS.editorSettingsCollapsed, 'false') === 'true';
    state.systemMessageRenderingEnabled = storageGet(KEYS.systemMessageRendering, 'true') !== 'false';
    updateUncertainBanner();
  }

  function setActiveStoryId(storyId) {
    state.activeStoryId = storyId || '';
    if (state.activeStoryId) storageSet(KEYS.lastStoryId, state.activeStoryId);
    emit('storyChange', state.activeStoryId);
  }

  function getActiveStory() {
    return state.stories.find(function (s) { return s.id === state.activeStoryId; }) || state.stories[0] || null;
  }

  function getChapter(chapterId) {
    return state.chapters.find(function (c) { return c.id === chapterId; }) || null;
  }

  function getTier(tierId) {
    return state.tiers.find(function (t) { return t.id === tierId; }) || null;
  }

  function getSelectableTiers() {
    return (state.tiers || [])
      .filter(function (t) { return t && t.is_active !== false; })
      .slice()
      .sort(function (a, b) { return (Number(a.tier_rank) || 0) - (Number(b.tier_rank) || 0); });
  }

  function getPaidTiers() {
    return getSelectableTiers().filter(function (t) { return (Number(t.tier_rank) || 0) >= 10; });
  }

  function getChapterSelectableTiers(isNsfw) {
    var active = getSelectableTiers();
    if (isNsfw) {
      return active
        .filter(function (t) { return (Number(t.tier_rank) || 0) >= 5; })
        .map(function (t) {
          return Object.assign({}, t, {
            displayLabel: t.slug === 'webnovel-pass' ? (t.name + ' (NSFW floor)') : t.name
          });
        });
    }
    return [{
      id: null,
      slug: 'public',
      name: 'Public (Free)',
      displayLabel: 'Public (Free)',
      tier_rank: 0,
      is_active: true
    }].concat(
      active
        .filter(function (t) { return (Number(t.tier_rank) || 0) >= 10; })
        .map(function (t) { return Object.assign({}, t, { displayLabel: t.name }); })
    );
  }

  // Permanent slug-based tier color identity (never assigned by array index)
  var TIER_VISUAL_MAP = {
    'public':           { key: 'public',  short: 'Public',  color: '#22c55e', rgb: '34, 197, 94' },
    'free':             { key: 'public',  short: 'Public',  color: '#22c55e', rgb: '34, 197, 94' },
    'webnovel-pass':    { key: 'pass',    short: 'Pass',    color: '#fb6eb8', rgb: '251, 110, 184' },
    'resident-licker':  { key: 'licker',  short: 'Licker',  color: '#facc15', rgb: '250, 204, 21' },
    'resident-tyrant':  { key: 'tyrant',  short: 'Tyrant',  color: '#ef4444', rgb: '239, 68, 68' },
    'resident-nemesis': { key: 'nemesis', short: 'Nemesis', color: '#3b82f6', rgb: '59, 130, 246' },
    'resident-evil':    { key: 'evil',    short: 'Evil',    color: '#a855f7', rgb: '168, 85, 247' }
  };

  function getTierVisual(tierOrSlug) {
    if (!tierOrSlug) return TIER_VISUAL_MAP.public;
    var slug = typeof tierOrSlug === 'string'
      ? tierOrSlug.trim().toLowerCase()
      : String(tierOrSlug.slug || '').trim().toLowerCase();
    if (TIER_VISUAL_MAP[slug]) return TIER_VISUAL_MAP[slug];
    var rank = typeof tierOrSlug === 'object' ? Number(tierOrSlug.tier_rank || tierOrSlug.rank || 0) : 0;
    if (rank === 5) return TIER_VISUAL_MAP['webnovel-pass'];
    if (rank >= 40) return TIER_VISUAL_MAP['resident-evil'];
    if (rank >= 30) return TIER_VISUAL_MAP['resident-nemesis'];
    if (rank >= 20) return TIER_VISUAL_MAP['resident-tyrant'];
    if (rank >= 10) return TIER_VISUAL_MAP['resident-licker'];
    return TIER_VISUAL_MAP.public;
  }

  function set(patch) {
    if (!patch || typeof patch !== 'object') return;
    Object.keys(patch).forEach(function (k) {
      // Sticky invariant: saveOutcomeUncertain can NEVER transition true -> false in-session.
      if (k === 'saveOutcomeUncertain' && state.saveOutcomeUncertain && !patch[k]) return;
      state[k] = patch[k];
    });
    emit('change', patch);
  }

  function hasPendingLocks() {
    return Boolean(
      state.saveInFlight ||
      state.chapterCreateInFlight ||
      state.editorTransitionInFlight ||
      state.tierUpdateInFlight ||
      state.notesSaveInFlight ||
      state.presetSaveInFlight ||
      state.duplicateInFlight ||
      state.imageUploadInFlight ||
      state.recalculateInFlight ||
      state.aiStreaming ||
      state.summaryGenerating
    );
  }

  function hasDirtyBuffers() {
    return Boolean(
      state.unsavedChapterChanges ||
      state.notesDirty ||
      state.contextBlockDirty ||
      state.summaryDirty
    );
  }

  window.StudioState = Object.assign(state, {
    KEYS: KEYS,
    storageGet: storageGet,
    storageSet: storageSet,
    storageRemove: storageRemove,
    storageGetJson: storageGetJson,
    storageSetJson: storageSetJson,
    initFromStorage: initFromStorage,
    setActiveStoryId: setActiveStoryId,
    getActiveStory: getActiveStory,
    getChapter: getChapter,
    getTier: getTier,
    getSelectableTiers: getSelectableTiers,
    getPaidTiers: getPaidTiers,
    getChapterSelectableTiers: getChapterSelectableTiers,
    getTierVisual: getTierVisual,
    set: set,
    on: on,
    off: off,
    emit: emit,
    markSaveUncertain: markSaveUncertain,
    clearPersistedUncertainMarker: clearPersistedUncertainMarker,
    updateUncertainBanner: updateUncertainBanner,
    hasPendingLocks: hasPendingLocks,
    hasDirtyBuffers: hasDirtyBuffers
  });
}());

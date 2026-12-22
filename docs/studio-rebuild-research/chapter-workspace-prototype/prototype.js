/* EvilArchives Studio — Illuminated Editorial Workspace Prototype
 * Plain vanilla JS, zero external dependencies, realistic staging data.
 * Demonstrates:
 *  - Permanent stable tier palette (slug-based, never index-based)
 *  - Chapter Progression Ribbon with live Advance +1 hover preview
 *  - Illuminated vs Dormant chapter rows (Hue + Luminosity + Slider Position)
 *  - Discrete snapping 5-stop tier slider (Public/Pass floor switch, drag preview, inline confirm)
 *  - Outcome-centered Advance modal (hidden shortfall until relevant)
 *  - Intelligent Schedule modal (auto-selects Evil surplus, IST, cascade preview)
 *  - Chronological Release History overlay drawer (collapsed undo pairs, contextual selection bar)
 *  - Dedicated Rearrange mode (drag/keyboard, undo/redo, gap warnings, optional renumbering)
 */

(function () {
  "use strict";

  /* --------------------------------------------------------------------------
     1. PERMANENT STABLE TIER PALETTE & METADATA (Assigned by slug, never index)
     -------------------------------------------------------------------------- */
  const TIERS = {
    public:  { slug: "public",  label: "Public",             short: "Public",  rank: 0,  color: "#22c55e", rgb: "34, 197, 94",   target: null },
    pass:    { slug: "pass",    label: "Mature Access Pass", short: "Pass",    rank: 5,  color: "#fb6eb8", rgb: "251, 110, 184", target: null },
    licker:  { slug: "licker",  label: "Resident Licker",    short: "Licker",  rank: 10, color: "#facc15", rgb: "250, 204, 21",  target: 6 },
    tyrant:  { slug: "tyrant",  label: "Resident Tyrant",    short: "Tyrant",  rank: 20, color: "#ef4444", rgb: "239, 68, 68",   target: 3 },
    nemesis: { slug: "nemesis", label: "Resident Nemesis",   short: "Nemesis", rank: 30, color: "#3b82f6", rgb: "59, 130, 246",  target: 3 },
    evil:    { slug: "evil",    label: "Resident Evil",      short: "Evil",    rank: 40, color: "#a855f7", rgb: "168, 85, 247",  target: null }
  };

  const PAID_SLUGS = ["licker", "tyrant", "nemesis", "evil"];

  function stopsForChapter(ch) {
    return ch.isNsfw
      ? ["pass", "licker", "tyrant", "nemesis", "evil"]
      : ["public", "licker", "tyrant", "nemesis", "evil"];
  }

  function tierBySlug(slug) {
    return TIERS[slug] || TIERS.public;
  }

  function nextLowerAudience(slug, isNsfw) {
    const stops = isNsfw
      ? ["pass", "licker", "tyrant", "nemesis", "evil"]
      : ["public", "licker", "tyrant", "nemesis", "evil"];
    const idx = stops.indexOf(slug);
    return idx > 0 ? stops[idx - 1] : null;
  }

  /* --------------------------------------------------------------------------
     2. INITIAL SYNTHETIC DATASET (Mirrors staging Resident Evil distribution)
     -------------------------------------------------------------------------- */
  function createInitialState() {
    // Earlier baseline chapters summarized in the "Through 94" anchor (not rendered as 80 extra rows)
    const earlierCounts = { public: 57, pass: 20 }; // + rendered rows => 95 published total (60 public, 22 mature incl. Ch 74 fixed)

    // Ordered canonically ascending by `pos` (reading position). List default sort shows newest/highest first.
    const chapters = [
      { id: "ch-31a", pos: 31, displayNum: "31",  title: "The Sewers Below",                   tier: "public",  isPublished: true,  isNsfw: false, isFixed: false, words: 2140, updated: "4mo ago", updatedTs: 100, note: "" },
      { id: "ch-31b", pos: 32, displayNum: "31",  title: "Chapter 31: Precinct Basement",      tier: "public",  isPublished: true,  isNsfw: false, isFixed: false, words: 1920, updated: "4mo ago", updatedTs: 101, note: "Duplicate display number — flagged for review" },
      { id: "ch-74",  pos: 74, displayNum: "74",  title: "Rookie's Adventures (Non-Canon)",    tier: "pass",    isPublished: true,  isNsfw: true,  isFixed: true,  words: 2890, updated: "2mo ago", updatedTs: 102, note: "Fixed Mature Pass bonus — excluded from advancement" },
      { id: "ch-93",  pos: 81, displayNum: "93",  title: "Locker Room Interlude",              tier: "pass",    isPublished: true,  isNsfw: true,  isFixed: false, words: 1640, updated: "23d ago", updatedTs: 103, note: "" },
      { id: "ch-94",  pos: 82, displayNum: "94",  title: "The Last Checkpoint",                tier: "public",  isPublished: true,  isNsfw: false, isFixed: false, words: 2310, updated: "21d ago", updatedTs: 104, note: "" },
      { id: "ch-95",  pos: 83, displayNum: "95",  title: "Chapter 95: Cold Trail",             tier: "licker",  isPublished: true,  isNsfw: false, isFixed: false, words: 1700, updated: "18d ago", updatedTs: 105, note: "" },
      { id: "ch-96",  pos: 84, displayNum: "96",  title: "Emergency Exit",                     tier: "licker",  isPublished: true,  isNsfw: false, isFixed: false, words: 2050, updated: "16d ago", updatedTs: 106, note: "" },
      { id: "ch-97",  pos: 85, displayNum: "97",  title: "Chapter 97: Containment Breach",     tier: "licker",  isPublished: true,  isNsfw: true,  isFixed: false, words: 1790, updated: "14d ago", updatedTs: 107, note: "" },
      { id: "ch-98",  pos: 86, displayNum: "98",  title: "Stalker Protocol",                   tier: "licker",  isPublished: true,  isNsfw: true,  isFixed: false, words: 2240, updated: "12d ago", updatedTs: 108, note: "" },
      { id: "ch-99",  pos: 87, displayNum: "99",  title: "Red Corridor",                       tier: "licker",  isPublished: true,  isNsfw: true,  isFixed: false, words: 1980, updated: "10d ago", updatedTs: 109, note: "" },
      { id: "ch-100", pos: 88, displayNum: "100", title: "Dead Weight",                        tier: "licker",  isPublished: true,  isNsfw: true,  isFixed: false, words: 2120, updated: "8d ago",  updatedTs: 110, note: "" },
      { id: "ch-101", pos: 89, displayNum: "101", title: "Impossible Clearance",               tier: "tyrant",  isPublished: true,  isNsfw: true,  isFixed: false, words: 1800, updated: "6d ago",  updatedTs: 111, note: "" },
      { id: "ch-102", pos: 90, displayNum: "102", title: "Chapter 102: A Valentine's Tale II", tier: "tyrant",  isPublished: true,  isNsfw: true,  isFixed: false, words: 2410, updated: "5d ago",  updatedTs: 112, note: "" },
      { id: "ch-103", pos: 91, displayNum: "103", title: "Post-Nut Clarity",                   tier: "tyrant",  isPublished: true,  isNsfw: false, isFixed: false, words: 1952, updated: "4d ago",  updatedTs: 113, note: "" },
      { id: "ch-104", pos: 92, displayNum: "104", title: "Bathroom Stall Art",                 tier: "nemesis", isPublished: true,  isNsfw: false, isFixed: false, words: 1893, updated: "3d ago",  updatedTs: 114, note: "" },
      { id: "ch-105", pos: 93, displayNum: "105", title: "Bravo Reunion",                      tier: "nemesis", isPublished: true,  isNsfw: false, isFixed: false, words: 2697, updated: "2d ago",  updatedTs: 115, note: "Tighten Rebecca's radio cue before Tyrant drop" },
      { id: "ch-106", pos: 94, displayNum: "106", title: "Rodeo Backup",                       tier: "nemesis", isPublished: true,  isNsfw: false, isFixed: false, words: 3543, updated: "1d ago",  updatedTs: 116, note: "" },
      { id: "ch-107", pos: 95, displayNum: "107", title: "Five Guns and No Kevlar",            tier: "evil",    isPublished: true,  isNsfw: false, isFixed: false, words: 2695, updated: "2m ago",  updatedTs: 117, note: "", schedule: { target: "nemesis", dateLabel: "Tomorrow, 8:00 PM IST", countdown: "1d 4h", cascade: "paid", showCountdown: true, announceDiscord: true } },
      { id: "ch-108", pos: 96, displayNum: "108", title: "Hospital Rooftop Extraction",        tier: "evil",    isPublished: false, isNsfw: false, isFixed: false, words: 1420, updated: "12m ago", updatedTs: 118, note: "Draft — finish final dialogue pass before Evil publish" }
    ];

    const history = [
      {
        id: "rel-3",
        dayGroup: "TODAY",
        time: "8:00 PM",
        title: "Released 1 chapter to everyone",
        posted: false,
        reversed: false,
        discord: "Sent",
        moves: [
          { chId: "ch-106", num: "106", title: "Rodeo Backup",        from: "evil",    to: "nemesis", gainedBy: ["nemesis"] },
          { chId: "ch-103", num: "103", title: "Post-Nut Clarity",    from: "nemesis", to: "tyrant",  gainedBy: ["tyrant"] },
          { chId: "ch-100", num: "100", title: "Dead Weight",         from: "tyrant",  to: "licker",  gainedBy: ["licker"] },
          { chId: "ch-94",  num: "94",  title: "The Last Checkpoint", from: "licker",  to: "public",  gainedBy: ["public"] }
        ]
      },
      {
        id: "rel-2",
        dayGroup: "TODAY",
        time: "3:40 PM",
        title: "Published Chapter 107",
        posted: false,
        reversed: false,
        discord: "Sent",
        moves: [
          { chId: "ch-107", num: "107", title: "Five Guns and No Kevlar", from: null, to: "evil", gainedBy: ["evil"] }
        ]
      },
      {
        id: "rel-1",
        dayGroup: "YESTERDAY",
        time: "9:20 PM",
        title: "Advanced everyone by 2 chapters",
        posted: true,
        reversed: true,
        reversedTime: "9:26 PM",
        reversedNote: "Reversed 6 minutes later",
        discord: "Retracted during grace",
        moves: [
          { chId: "ch-106", num: "106", title: "Rodeo Backup",       from: "evil",    to: "tyrant", gainedBy: ["nemesis", "tyrant"] },
          { chId: "ch-105", num: "105", title: "Bravo Reunion",      from: "nemesis", to: "licker", gainedBy: ["tyrant", "licker"] },
          { chId: "ch-102", num: "102", title: "A Valentine's Tale II", from: "tyrant", to: "pass", gainedBy: ["licker", "pass"] }
        ]
      }
    ];

    return {
      earlierCounts,
      chapters,
      history,
      filter: "all",       // all | drafts | published | scheduled | fixed | issues
      tierFilter: null,    // null | baseline | licker | tyrant | nemesis | evil
      search: "",
      sort: "order_desc",  // order_desc | order_asc | updated_desc | words_desc
      density: "comfortable", // comfortable | compact
      selectedIds: new Set(),
      historyOpen: false,
      historyTab: "all",   // all | unposted | scheduled
      selectedHistoryIds: new Set(),
      expandedReversedIds: new Set(),
      arranging: false,
      arrangeDraft: null,
      arrangeUndoStack: [],
      arrangeRedoStack: [],
      hoverAdvancePreview: false,
      dragPreview: null,   // { chId, targetSlug }
      justShiftedIds: new Set(),
      nextIdSeq: 109
    };
  }

  let state = createInitialState();

  /* --------------------------------------------------------------------------
     3. INLINE SVG ICONS (Zero Unicode/Emoji UI Icons)
     -------------------------------------------------------------------------- */
  const ICONS = {
    search: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    advance: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    history: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>',
    arrange: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>',
    more: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
    note: '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>',
    warn: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    arrowRight: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>',
    chevronDown: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    chevronRight: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    up: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m18 15-6-6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>'
  };

  /* --------------------------------------------------------------------------
     4. UTILITIES & HELPERS
     -------------------------------------------------------------------------- */
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /**
   * Display-only suppression of redundant "Chapter N:" prefix when it matches displayNum.
   * Never mutates authored titles.
   */
  function displayTitleForRow(ch) {
    const num = String(ch.displayNum || "").trim();
    const raw = String(ch.title || "").trim();
    if (!num) return raw;
    const escaped = num.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp("^Chapter\\s+" + escaped + "\\s*[:\\-–—]\\s*", "i");
    const stripped = raw.replace(rx, "").trim();
    return stripped || raw;
  }

  function getActiveChapters() {
    return state.arranging && state.arrangeDraft ? state.arrangeDraft : state.chapters;
  }

  function findDuplicateDisplayNums(chapters) {
    const counts = new Map();
    for (const ch of chapters) {
      const key = String(ch.displayNum || "").trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const dupes = new Set();
    for (const [k, v] of counts.entries()) {
      if (v > 1) dupes.add(k);
    }
    return dupes;
  }

  /**
   * Detects reading-continuity gaps: a lower-rank chapter appearing AFTER a higher-rank
   * chapter among published non-fixed chapters.
   */
  function findContinuityIssues(chapters) {
    const eligible = [...chapters]
      .filter((c) => c.isPublished && !c.isFixed)
      .sort((a, b) => a.pos - b.pos);
    const issueIds = new Set();
    let maxRankSeen = -1;
    let maxChapter = null;
    for (const ch of eligible) {
      const rank = tierBySlug(ch.tier).rank;
      // Ignore pass (5) vs public (0) since pass is 18+ baseline
      const effectiveRank = rank <= 5 ? 0 : rank;
      if (effectiveRank < maxRankSeen && maxChapter) {
        issueIds.add(maxChapter.id);
        issueIds.add(ch.id);
      }
      if (effectiveRank > maxRankSeen) {
        maxRankSeen = effectiveRank;
        maxChapter = ch;
      }
    }
    return issueIds;
  }

  function getIssueChapterIds(chapters) {
    const dupes = findDuplicateDisplayNums(chapters);
    const gaps = findContinuityIssues(chapters);
    const out = new Set(gaps);
    for (const ch of chapters) {
      if (dupes.has(String(ch.displayNum || "").trim())) out.add(ch.id);
    }
    return out;
  }

  function effectiveChapterTier(ch) {
    if (state.dragPreview && state.dragPreview.chId === ch.id) {
      return state.dragPreview.targetSlug;
    }
    return ch.tier;
  }

  function computeDistribution(chapters) {
    const ordered = [...chapters].sort((a, b) => a.pos - b.pos);
    const buckets = { public: [], pass: [], licker: [], tyrant: [], nemesis: [], evil: [] };
    let publishedCount = state.earlierCounts.public + state.earlierCounts.pass;
    let draftCount = 0;
    let fixedCount = 0;
    let scheduledCount = 0;

    for (const ch of ordered) {
      if (ch.schedule) scheduledCount++;
      if (!ch.isPublished) {
        draftCount++;
        continue;
      }
      publishedCount++;
      if (ch.isFixed) {
        fixedCount++;
        buckets[ch.tier].push(ch);
        continue;
      }
      const slug = effectiveChapterTier(ch);
      buckets[slug].push(ch);
    }

    const totalPublic = state.earlierCounts.public + buckets.public.length;
    const totalPass = state.earlierCounts.pass + buckets.pass.length;
    const lickerEligible = buckets.licker.filter((c) => !c.isFixed);
    const tyrantEligible = buckets.tyrant.filter((c) => !c.isFixed);
    const nemesisEligible = buckets.nemesis.filter((c) => !c.isFixed);
    const evilEligible = buckets.evil.filter((c) => !c.isFixed);

    const cumLicker = lickerEligible.length;
    const cumTyrant = cumLicker + tyrantEligible.length;
    const cumNemesis = cumTyrant + nemesisEligible.length;
    const cumEvil = cumNemesis + evilEligible.length;

    // Highest baseline chapter number (sorted by canonical reading position)
    const baselineChs = [...buckets.public, ...buckets.pass]
      .filter((c) => !c.isFixed)
      .sort((a, b) => a.pos - b.pos);
    const throughNum = baselineChs.length ? baselineChs[baselineChs.length - 1].displayNum : "94";

    return {
      buckets,
      totalPublic,
      totalPass,
      publishedCount,
      draftCount,
      fixedCount,
      scheduledCount,
      throughNum,
      paid: [
        { slug: "licker",  chapters: lickerEligible,  cum: cumLicker,  target: 6 },
        { slug: "tyrant",  chapters: tyrantEligible,  cum: cumTyrant,  target: 3 },
        { slug: "nemesis", chapters: nemesisEligible, cum: cumNemesis, target: 3 },
        { slug: "evil",    chapters: evilEligible,    cum: cumEvil,    target: null }
      ]
    };
  }

  /* --------------------------------------------------------------------------
     5. AUDIENCE-FRONTIER ADVANCEMENT ENGINE (Set-containment safe)
     -------------------------------------------------------------------------- */
  function computeAdvancePlan(chapters, opts) {
    const mode = opts.mode || "all"; // all | paid | custom
    const steps = Math.max(1, Number(opts.steps || 1));
    const shortfallPolicy = opts.shortfallPolicy || "preserve_gaps"; // preserve_gaps | drain_max
    const customSteps = opts.customSteps || { baseline: 1, licker: 1, tyrant: 1, nemesis: 1 };

    const eligible = [...chapters]
      .filter((c) => c.isPublished && !c.isFixed)
      .sort((a, b) => a.pos - b.pos);

    const audKeys = ["baseline", "licker", "tyrant", "nemesis"];
    const audRank = { baseline: 5, licker: 10, tyrant: 20, nemesis: 30 };

    // Initial accessible index sets (0..eligible.length-1)
    const beforeSets = {};
    for (const k of audKeys) {
      beforeSets[k] = new Set();
      eligible.forEach((ch, idx) => {
        if (tierBySlug(ch.tier).rank <= audRank[k]) beforeSets[k].add(idx);
      });
    }

    // Desired step per audience
    const desired = {
      baseline: mode === "all" ? steps : (mode === "custom" ? Number(customSteps.baseline || 0) : 0),
      licker:   mode === "custom" ? Number(customSteps.licker || 0) : steps,
      tyrant:   mode === "custom" ? Number(customSteps.tyrant || 0) : steps,
      nemesis:  mode === "custom" ? Number(customSteps.nemesis || 0) : steps
    };

    // Count remaining unavailable chapters per audience
    const availByAud = {};
    for (const k of audKeys) {
      availByAud[k] = eligible.length - beforeSets[k].size;
    }

    const surplusAvailable = availByAud.nemesis;
    const hasShortfall = audKeys.some((k) => desired[k] > availByAud[k]);

    // Determine effective steps
    const effective = { ...desired };
    if (hasShortfall && shortfallPolicy === "preserve_gaps" && mode !== "custom") {
      const capped = Math.max(0, surplusAvailable);
      for (const k of audKeys) {
        if (desired[k] > 0) effective[k] = Math.min(desired[k], capped);
      }
    } else {
      for (const k of audKeys) {
        effective[k] = Math.min(desired[k], availByAud[k]);
      }
    }

    // Advance each audience over its earliest unavailable chapters
    const afterSets = {};
    for (const k of audKeys) {
      afterSets[k] = new Set(beforeSets[k]);
      let toAdd = effective[k];
      for (let i = 0; i < eligible.length && toAdd > 0; i++) {
        if (!afterSets[k].has(i)) {
          afterSets[k].add(i);
          toAdd--;
        }
      }
    }

    // Enforce set-containment hierarchy: baseline ⊆ licker ⊆ tyrant ⊆ nemesis
    for (const i of afterSets.baseline) afterSets.licker.add(i);
    for (const i of afterSets.licker) afterSets.tyrant.add(i);
    for (const i of afterSets.tyrant) afterSets.nemesis.add(i);

    // Derive final minimum tier for each eligible chapter
    const movements = [];
    const gainsByAudience = { nemesis: [], tyrant: [], licker: [], public: [], pass: [] };

    eligible.forEach((ch, idx) => {
      let nextTier = "evil";
      if (afterSets.baseline.has(idx)) nextTier = ch.isNsfw ? "pass" : "public";
      else if (afterSets.licker.has(idx)) nextTier = "licker";
      else if (afterSets.tyrant.has(idx)) nextTier = "tyrant";
      else if (afterSets.nemesis.has(idx)) nextTier = "nemesis";

      const gainedBy = [];
      if (!beforeSets.nemesis.has(idx) && afterSets.nemesis.has(idx)) { gainedBy.push("nemesis"); gainsByAudience.nemesis.push(ch); }
      if (!beforeSets.tyrant.has(idx) && afterSets.tyrant.has(idx))   { gainedBy.push("tyrant");  gainsByAudience.tyrant.push(ch); }
      if (!beforeSets.licker.has(idx) && afterSets.licker.has(idx))   { gainedBy.push("licker");  gainsByAudience.licker.push(ch); }
      if (!beforeSets.baseline.has(idx) && afterSets.baseline.has(idx)) {
        const baseSlug = ch.isNsfw ? "pass" : "public";
        gainedBy.push(baseSlug);
        gainsByAudience[baseSlug].push(ch);
      }

      if (nextTier !== ch.tier) {
        movements.push({
          ch,
          chId: ch.id,
          num: ch.displayNum,
          title: displayTitleForRow(ch),
          from: ch.tier,
          to: nextTier,
          gainedBy
        });
      }
    });

    // Compute current -> after highest chapter label per audience
    function highestChapterNum(idxSet, filterFn) {
      let last = null;
      for (let i = 0; i < eligible.length; i++) {
        if (idxSet.has(i) && (!filterFn || filterFn(eligible[i]))) {
          last = eligible[i].displayNum;
        }
      }
      return last || "94";
    }

    const audienceRows = [
      {
        slug: "nemesis",
        beforeCh: highestChapterNum(beforeSets.nemesis),
        afterCh: highestChapterNum(afterSets.nemesis),
        gained: gainsByAudience.nemesis
      },
      {
        slug: "tyrant",
        beforeCh: highestChapterNum(beforeSets.tyrant),
        afterCh: highestChapterNum(afterSets.tyrant),
        gained: gainsByAudience.tyrant
      },
      {
        slug: "licker",
        beforeCh: highestChapterNum(beforeSets.licker),
        afterCh: highestChapterNum(afterSets.licker),
        gained: gainsByAudience.licker
      },
      {
        slug: "public",
        beforeCh: highestChapterNum(beforeSets.baseline, (c) => !c.isNsfw),
        afterCh: highestChapterNum(afterSets.baseline, (c) => !c.isNsfw),
        gained: gainsByAudience.public
      },
      {
        slug: "pass",
        beforeCh: highestChapterNum(beforeSets.baseline, (c) => c.isNsfw),
        afterCh: highestChapterNum(afterSets.baseline, (c) => c.isNsfw),
        gained: gainsByAudience.pass
      }
    ].filter((r) => r.gained.length > 0 || (r.slug !== "pass" && (mode !== "paid" || r.slug !== "public")));

    const surplusAfter = Math.max(0, eligible.length - afterSets.nemesis.size);

    return {
      mode,
      steps,
      shortfallPolicy,
      hasShortfall,
      surplusBefore: surplusAvailable,
      surplusAfter,
      movements,
      gainsByAudience,
      audienceRows,
      movementMap: new Map(movements.map((m) => [m.chId, m]))
    };
  }

  /* --------------------------------------------------------------------------
     6. TOASTS & FLOATING POPOVER LAYER
     -------------------------------------------------------------------------- */
  function showToast(message, tone) {
    const stack = document.getElementById("toast-stack");
    const el = document.createElement("div");
    el.className = "toast" + (tone ? " is-" + tone : "");
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(4px)";
      el.style.transition = "opacity 180ms ease, transform 180ms ease";
      setTimeout(() => el.remove(), 200);
    }, 3000);
  }

  function clearPopovers() {
    const layer = document.getElementById("popover-layer");
    layer.innerHTML = "";
    document.querySelectorAll(".tier-slider-cell.is-pending-confirm").forEach((el) => {
      el.classList.remove("is-pending-confirm");
    });
  }

  function positionPopover(el, anchorX, anchorY) {
    const pad = 12;
    const rect = el.getBoundingClientRect();
    let left = anchorX;
    let top = anchorY;
    if (left + rect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - pad) {
      top = Math.max(pad, anchorY - rect.height - 10);
    }
    if (left < pad) left = pad;
    if (top < pad) top = pad;
    el.style.left = Math.round(left) + "px";
    el.style.top = Math.round(top) + "px";
  }

  /* --------------------------------------------------------------------------
     7. RENDER: LEVEL 2 — CHAPTER PROGRESSION RIBBON
     -------------------------------------------------------------------------- */
  function renderProgression(onlyDynamic) {
    const host = document.getElementById("progression-section");
    const chapters = getActiveChapters();
    const dist = computeDistribution(chapters);
    const unpostedCount = state.history.filter((h) => !h.posted && !h.reversed).length;
    const nextSchedule = chapters.find((c) => c.schedule);

    // If hovering Advance +1, compute exact +1 preview
    const previewPlan = state.hoverAdvancePreview
      ? computeAdvancePlan(chapters, { mode: "all", steps: 1, shortfallPolicy: "preserve_gaps" })
      : null;

    const evilCount = dist.paid[3].chapters.length;
    let surplusCopy = "";
    if (previewPlan && previewPlan.movements.length) {
      surplusCopy = `<span class="prog-preview-callout">Previewing +1 release: ${previewPlan.movements.length} chapters shifting · Surplus ${previewPlan.surplusBefore} → ${previewPlan.surplusAfter}</span>`;
    } else if (evilCount === 0) {
      surplusCopy = `<span class="prog-status-call"><strong>No surplus remaining</strong> · Evil and Nemesis currently have equal access</span>`;
    } else {
      surplusCopy = `<span class="prog-status-call"><strong>${evilCount} surplus ${evilCount === 1 ? "chapter" : "chapters"}</strong> ahead of Nemesis</span>`;
    }

    const schedCopy = nextSchedule
      ? `<span class="prog-status-call">Next unlock: <strong>Ch. ${esc(nextSchedule.displayNum)}</strong> → ${esc(tierBySlug(nextSchedule.schedule.target).short)} (${esc(nextSchedule.schedule.countdown)})</span>`
      : `<span>No releases scheduled · <button type="button" class="prog-inline-link" id="prog-schedule-next">Schedule next</button></span>`;

    const lanesHtml = dist.paid.map((lane) => {
      const t = tierBySlug(lane.slug);
      const count = lane.chapters.length;
      const isEmpty = count === 0;
      const isActive = state.tierFilter === lane.slug;
      const flexWeight = Math.max(count, lane.target ? Math.min(lane.target, 2.2) : 1.5);
      const ratioText = lane.target
        ? `${count} / ${lane.target}`
        : (count === 0 ? "No surplus" : `${count} surplus`);
      const isDrift = lane.target != null && count !== lane.target;

      let barInner = "";
      if (isEmpty) {
        barInner = `<span>${lane.slug === "evil" ? "0 surplus" : "Empty"}</span>`;
      } else {
        barInner = lane.chapters.map((ch) => {
          const move = previewPlan ? previewPlan.movementMap.get(ch.id) : null;
          const destTier = move ? tierBySlug(move.to) : null;
          const shiftingCls = move ? " is-shifting is-shifting-arrow" : "";
          const nsfwCls = ch.isNsfw ? " is-nsfw" : "";
          const styleAttr = destTier
            ? `style="--dest-color:${destTier.color};--dest-rgb:${destTier.rgb};"`
            : "";
          return `<button type="button" class="ribbon-seg${nsfwCls}${shiftingCls}" data-seg-ch="${esc(ch.id)}" ${styleAttr} aria-label="Chapter ${esc(ch.displayNum)} ${esc(displayTitleForRow(ch))}, ${esc(t.label)}">${esc(ch.displayNum)}</button>`;
        }).join("");
      }

      return `
        <div class="ribbon-group${isEmpty ? " is-empty" : ""}${isActive ? " is-filter-active" : ""}" style="flex:${flexWeight} 1 0;--tier-color:${t.color};--tier-rgb:${t.rgb};">
          <button type="button" class="ribbon-group-head" data-filter-tier="${lane.slug}" title="Filter chapter list to ${esc(t.label)}">
            <span class="ribbon-group-name"><span class="dot-inline" style="background:${t.color};"></span>${esc(t.short)}</span>
            <span class="ribbon-group-adv">+${lane.cum}</span>
          </button>
          <div class="ribbon-bar">${barInner}</div>
          <div class="ribbon-group-foot">
            <span class="ribbon-ratio${isDrift ? " is-drift" : ""}">${ratioText}</span>
            <span>${lane.target ? "target" : ""}</span>
          </div>
        </div>
      `;
    }).join("");

    const dynamicHtml = `
      <div class="ribbon-stage">
        <button type="button" class="ribbon-baseline${state.tierFilter === "baseline" ? " is-active" : ""}" data-filter-tier="baseline" title="Filter to Public & Mature Access Pass chapters">
          <span class="ribbon-baseline-main">Through Ch. ${esc(dist.throughNum)}</span>
          <span class="ribbon-baseline-sub">
            <span class="dot-inline" style="background:var(--tier-public);"></span>${dist.totalPublic} public
            <span class="dot-inline" style="background:var(--tier-pass);"></span>${dist.totalPass} mature
          </span>
        </button>
        <div class="ribbon-lanes">${lanesHtml}</div>
      </div>

      <div class="prog-foot">
        <div class="prog-foot-left">${surplusCopy}</div>
        <div class="prog-foot-right">${schedCopy}</div>
      </div>
    `;

    let dynamicContainer = document.getElementById("prog-dynamic");
    if (!onlyDynamic || !dynamicContainer) {
      host.innerHTML = `
        <div class="prog-head">
          <div class="prog-head-left">
            <h2 class="prog-title">Release progression</h2>
            <span class="prog-summary">${dist.publishedCount} published · ${dist.draftCount} ${dist.draftCount === 1 ? "draft" : "drafts"} · ${dist.fixedCount} fixed bonus</span>
          </div>
          <div class="prog-actions">
            <button type="button" class="btn-secondary btn-advance" id="btn-advance" ${state.arranging ? "disabled" : ""}>
              ${ICONS.advance}
              <span>Advance +1</span>
            </button>
            <button type="button" class="btn-secondary" id="btn-schedule" ${state.arranging ? "disabled" : ""}>
              ${ICONS.clock}
              <span>Schedule</span>
            </button>
            <button type="button" class="btn-ghost" id="btn-history">
              ${ICONS.history}
              <span>Release history</span>
              ${unpostedCount > 0 ? `<span class="count-badge">${unpostedCount}</span>` : ""}
            </button>
          </div>
        </div>
        <div id="prog-dynamic" style="display:grid;gap:14px;"></div>
      `;

      // Wire progression header actions ONCE per full render (never detached on hover!)
      const advBtn = document.getElementById("btn-advance");
      advBtn.addEventListener("click", () => {
        state.hoverAdvancePreview = false;
        renderProgression(true);
        renderChapterList();
        openAdvanceModal();
      });
      advBtn.addEventListener("mouseenter", () => {
        if (state.arranging || state.dragPreview) return;
        state.hoverAdvancePreview = true;
        renderProgression(true);
        renderChapterList();
      });
      advBtn.addEventListener("mouseleave", () => {
        if (!state.hoverAdvancePreview) return;
        state.hoverAdvancePreview = false;
        renderProgression(true);
        renderChapterList();
      });

      document.getElementById("btn-schedule").addEventListener("click", () => openScheduleModal(null));
      document.getElementById("btn-history").addEventListener("click", () => toggleHistoryDrawer(true));
      dynamicContainer = document.getElementById("prog-dynamic");
    }

    dynamicContainer.innerHTML = dynamicHtml;

    const schedNext = document.getElementById("prog-schedule-next");
    if (schedNext) schedNext.addEventListener("click", () => openScheduleModal(null));

    // Tier filter clicks on ribbon headers / baseline
    dynamicContainer.querySelectorAll("[data-filter-tier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slug = btn.getAttribute("data-filter-tier");
        state.tierFilter = state.tierFilter === slug ? null : slug;
        renderAll();
      });
    });

    // Segment hover tooltips & click-to-jump
    dynamicContainer.querySelectorAll("[data-seg-ch]").forEach((seg) => {
      const chId = seg.getAttribute("data-seg-ch");
      seg.addEventListener("mouseenter", () => showRibbonTooltip(seg, chId));
      seg.addEventListener("mouseleave", () => removeRibbonTooltip());
      seg.addEventListener("click", () => {
        removeRibbonTooltip();
        state.filter = "all";
        state.tierFilter = null;
        state.search = "";
        renderAll();
        const row = document.querySelector(`.ch-row[data-ch-id="${chId}"]`);
        if (row) {
          row.scrollIntoView({ behavior: "smooth", block: "center" });
          row.classList.add("is-just-shifted");
          setTimeout(() => row.classList.remove("is-just-shifted"), 800);
        }
      });
    });
  }

  function showRibbonTooltip(anchorEl, chId) {
    removeRibbonTooltip();
    const ch = getActiveChapters().find((c) => c.id === chId);
    if (!ch) return;
    const t = tierBySlug(effectiveChapterTier(ch));
    const tip = document.createElement("div");
    tip.className = "ribbon-tip";
    tip.id = "active-ribbon-tip";
    tip.innerHTML = `
      <strong>Ch. ${esc(ch.displayNum)} · ${esc(displayTitleForRow(ch))}</strong>
      <span>${esc(t.label)}${ch.isNsfw ? " · 18+" : ""}${ch.schedule ? " · Scheduled → " + esc(tierBySlug(ch.schedule.target).short) : ""}</span>
    `;
    document.body.appendChild(tip);
    const r = anchorEl.getBoundingClientRect();
    const tipR = tip.getBoundingClientRect();
    const left = Math.max(10, Math.min(window.innerWidth - tipR.width - 10, r.left + r.width / 2 - tipR.width / 2));
    const top = Math.max(10, r.top - tipR.height - 8);
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
  }

  function removeRibbonTooltip() {
    const old = document.getElementById("active-ribbon-tip");
    if (old) old.remove();
  }

  /* --------------------------------------------------------------------------
     8. RENDER: LEVEL 3 — TOOLBAR & ARRANGE BANNER
     -------------------------------------------------------------------------- */
  function renderToolbar() {
    const host = document.getElementById("list-toolbar");
    const chapters = getActiveChapters();
    const issueIds = getIssueChapterIds(chapters);
    const counts = {
      all: chapters.length,
      drafts: chapters.filter((c) => !c.isPublished).length,
      published: chapters.filter((c) => c.isPublished).length,
      scheduled: chapters.filter((c) => !!c.schedule).length,
      fixed: chapters.filter((c) => c.isFixed).length,
      issues: issueIds.size
    };

    const tabs = [
      { id: "all",       label: "All",       count: null },
      { id: "drafts",    label: "Drafts",    count: counts.drafts },
      { id: "published", label: "Published", count: null },
      { id: "scheduled", label: "Scheduled", count: counts.scheduled },
      { id: "fixed",     label: "Fixed",     count: counts.fixed },
      { id: "issues",    label: "Issues",    count: counts.issues, isIssue: true }
    ];

    const tierFilterPill = state.tierFilter
      ? `<span class="active-tier-filter">
           <span>Tier: ${state.tierFilter === "baseline" ? "Public & Pass" : esc(tierBySlug(state.tierFilter).short)}</span>
           <button type="button" id="clear-tier-filter" aria-label="Clear tier filter">×</button>
         </span>`
      : "";

    host.innerHTML = `
      <div class="filter-tabs" role="tablist" aria-label="Filter chapters">
        ${tabs.map((tab) => `
          <button type="button" role="tab" aria-selected="${state.filter === tab.id}"
            class="filter-tab${state.filter === tab.id ? " is-active" : ""}${tab.isIssue && tab.count > 0 ? " is-issue" : ""}"
            data-filter="${tab.id}">
            <span>${tab.label}</span>
            ${tab.count != null && tab.count > 0 ? `<span class="filter-tab-count">${tab.count}</span>` : ""}
          </button>
        `).join("")}
        ${tierFilterPill}
      </div>

      <div class="toolbar-right">
        <label class="search-box">
          <span class="sr-only">Search chapters</span>
          ${ICONS.search}
          <input type="search" id="search-input" placeholder="Search chapters..." value="${esc(state.search)}">
        </label>

        <select class="compact-select" id="sort-select" aria-label="Sort chapters" ${state.arranging ? "disabled" : ""}>
          <option value="order_desc"${state.sort === "order_desc" ? " selected" : ""}>Newest order first</option>
          <option value="order_asc"${state.sort === "order_asc" ? " selected" : ""}>Reading order (1 → end)</option>
          <option value="updated_desc"${state.sort === "updated_desc" ? " selected" : ""}>Recently updated</option>
          <option value="words_desc"${state.sort === "words_desc" ? " selected" : ""}>Word count</option>
        </select>

        <div class="density-toggle" role="group" aria-label="Row density">
          <button type="button" class="density-btn${state.density === "comfortable" ? " is-active" : ""}" data-density="comfortable" title="Comfortable density">Comf</button>
          <button type="button" class="density-btn${state.density === "compact" ? " is-active" : ""}" data-density="compact" title="Compact density">Dense</button>
        </div>

        <button type="button" class="btn-secondary btn-sm${state.arranging ? " is-active" : ""}" id="btn-rearrange">
          ${ICONS.arrange}
          <span>${state.arranging ? "Arranging" : "Rearrange"}</span>
        </button>

        <button type="button" class="btn-ghost btn-sm" id="btn-more-menu" aria-label="More utilities" title="Access codes & story utilities">
          ${ICONS.more}
        </button>
      </div>
    `;

    host.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.filter = btn.getAttribute("data-filter");
        renderAll();
      });
    });

    const clearTier = document.getElementById("clear-tier-filter");
    if (clearTier) {
      clearTier.addEventListener("click", () => {
        state.tierFilter = null;
        renderAll();
      });
    }

    const searchInput = document.getElementById("search-input");
    searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      renderChapterList();
    });

    document.getElementById("sort-select").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderChapterList();
    });

    host.querySelectorAll("[data-density]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.density = btn.getAttribute("data-density");
        renderToolbar();
        renderChapterList();
      });
    });

    document.getElementById("btn-rearrange").addEventListener("click", () => {
      if (state.arranging) exitArrangeMode(false);
      else enterArrangeMode();
    });

    document.getElementById("btn-more-menu").addEventListener("click", (e) => {
      e.stopPropagation();
      openMoreUtilitiesMenu(e.currentTarget);
    });

    renderArrangeBanner();
  }

  function renderArrangeBanner() {
    const banner = document.getElementById("arrange-banner");
    if (!state.arranging) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    const movesCount = state.arrangeUndoStack.length;
    const gaps = findContinuityIssues(state.arrangeDraft);
    const gapNote = gaps.size > 0
      ? `<span style="color:var(--warn);font-weight:600;display:inline-flex;align-items:center;gap:5px;">${ICONS.warn} Reading continuity gap detected</span>`
      : `<span style="color:var(--muted);">Drag handles or use ↑/↓ arrows. Access stays unchanged.</span>`;

    banner.innerHTML = `
      <div class="arrange-banner-copy">
        <strong>Arrange chapters</strong>
        <span>${movesCount} unsaved ${movesCount === 1 ? "change" : "changes"}</span>
        ${gapNote}
      </div>
      <div class="arrange-banner-actions">
        <button type="button" class="btn-ghost btn-sm" id="arr-undo" ${state.arrangeUndoStack.length === 0 ? "disabled" : ""}>Undo</button>
        <button type="button" class="btn-ghost btn-sm" id="arr-redo" ${state.arrangeRedoStack.length === 0 ? "disabled" : ""}>Redo</button>
        <button type="button" class="btn-secondary btn-sm" id="arr-cancel">Cancel</button>
        <button type="button" class="btn-primary btn-sm" id="arr-save">Save order</button>
      </div>
    `;

    document.getElementById("arr-undo").addEventListener("click", () => {
      if (!state.arrangeUndoStack.length) return;
      state.arrangeRedoStack.push(JSON.parse(JSON.stringify(state.arrangeDraft)));
      state.arrangeDraft = state.arrangeUndoStack.pop();
      renderAll();
    });
    document.getElementById("arr-redo").addEventListener("click", () => {
      if (!state.arrangeRedoStack.length) return;
      state.arrangeUndoStack.push(JSON.parse(JSON.stringify(state.arrangeDraft)));
      state.arrangeDraft = state.arrangeRedoStack.pop();
      renderAll();
    });
    document.getElementById("arr-cancel").addEventListener("click", () => exitArrangeMode(false));
    document.getElementById("arr-save").addEventListener("click", () => openSaveArrangementModal());
  }

  /* --------------------------------------------------------------------------
     9. RENDER: ILLUMINATED CHAPTER LIST + DISCRETE SNAPPING TIER SLIDER
     -------------------------------------------------------------------------- */
  function getVisibleChapters() {
    const all = getActiveChapters();
    const issueIds = getIssueChapterIds(all);
    const q = state.search.trim().toLowerCase();

    let rows = all.filter((ch) => {
      if (state.filter === "drafts" && ch.isPublished) return false;
      if (state.filter === "published" && !ch.isPublished) return false;
      if (state.filter === "scheduled" && !ch.schedule) return false;
      if (state.filter === "fixed" && !ch.isFixed) return false;
      if (state.filter === "issues" && !issueIds.has(ch.id)) return false;

      if (state.tierFilter) {
        if (state.tierFilter === "baseline") {
          if (ch.tier !== "public" && ch.tier !== "pass") return false;
        } else if (ch.tier !== state.tierFilter) {
          return false;
        }
      }

      if (q) {
        const hay = `${ch.displayNum} ${ch.title} ${ch.note || ""} ${tierBySlug(ch.tier).label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.arranging) {
      rows.sort((a, b) => a.pos - b.pos);
    } else if (state.sort === "order_desc") {
      rows.sort((a, b) => b.pos - a.pos);
    } else if (state.sort === "order_asc") {
      rows.sort((a, b) => a.pos - b.pos);
    } else if (state.sort === "updated_desc") {
      rows.sort((a, b) => b.updatedTs - a.updatedTs);
    } else if (state.sort === "words_desc") {
      rows.sort((a, b) => b.words - a.words);
    }
    return rows;
  }

  function renderChapterList() {
    const host = document.getElementById("chapter-list-wrap");
    const all = getActiveChapters();
    const dupes = findDuplicateDisplayNums(all);
    const gaps = findContinuityIssues(all);
    const rows = getVisibleChapters();

    const previewPlan = state.hoverAdvancePreview
      ? computeAdvancePlan(all, { mode: "all", steps: 1, shortfallPolicy: "preserve_gaps" })
      : null;

    const allChecked = rows.length > 0 && rows.every((r) => state.selectedIds.has(r.id));

    if (!rows.length) {
      host.innerHTML = `
        <div class="chapter-list" style="padding:36px 20px;text-align:center;color:var(--muted);">
          <div style="font-size:14px;color:var(--text-soft);font-weight:600;margin-bottom:6px;">No chapters match this filter</div>
          <button type="button" class="prog-inline-link" id="reset-filters-inline">Clear filters</button>
        </div>
      `;
      const btn = document.getElementById("reset-filters-inline");
      if (btn) {
        btn.addEventListener("click", () => {
          state.filter = "all";
          state.tierFilter = null;
          state.search = "";
          renderAll();
        });
      }
      renderBulkPill();
      return;
    }

    const listClasses = [
      "chapter-list",
      state.density === "compact" ? "is-compact" : "",
      state.arranging ? "is-arranging" : ""
    ].filter(Boolean).join(" ");

    const rowsHtml = rows.map((ch, rowIndex) => {
      const slug = effectiveChapterTier(ch);
      const t = tierBySlug(slug);
      const stops = stopsForChapter(ch);
      const stopIdx = Math.max(0, stops.indexOf(slug));
      const frac = stopIdx / (stops.length - 1);
      const thumbLeft = `calc(11px + ${frac} * (100% - 22px))`;
      const fillWidth = `calc(22px + ${frac} * (100% - 22px))`;
      const isDupe = dupes.has(String(ch.displayNum || "").trim());
      const isGap = gaps.has(ch.id);
      const showPos = state.arranging || state.filter === "issues" || isDupe;
      const isSelected = state.selectedIds.has(ch.id);
      const isShifted = state.justShiftedIds.has(ch.id);
      const previewMove = previewPlan ? previewPlan.movementMap.get(ch.id) : null;
      const destTier = previewMove ? tierBySlug(previewMove.to) : null;

      const rowCls = [
        "ch-row",
        ch.isPublished ? "" : "is-draft",
        isSelected ? "is-selected" : "",
        isShifted ? "is-just-shifted" : "",
        previewMove ? "is-advance-preview" : ""
      ].filter(Boolean).join(" ");

      const rowStyle = `--tier-color:${t.color};--tier-rgb:${t.rgb};` +
        (destTier ? `--dest-color:${destTier.color};--dest-rgb:${destTier.rgb};` : "");

      const displayTitle = displayTitleForRow(ch);
      const subBits = [];
      if (!ch.isPublished) subBits.push(`<span class="ch-sub-draft">Draft · Ready for ${esc(t.short)}</span>`);
      if (previewMove && destTier) {
        subBits.push(`<span class="ch-sub-shift">${ICONS.arrowRight} Moves to ${esc(destTier.label)}</span>`);
      }
      if (ch.schedule) {
        subBits.push(`<span class="ch-sub-sched">${ICONS.clock} ${esc(tierBySlug(ch.schedule.target).short)} in ${esc(ch.schedule.countdown)}</span>`);
      }
      if (ch.note) {
        subBits.push(`<span class="ch-sub-note" title="${esc(ch.note)}">${ICONS.note} ${esc(ch.note)}</span>`);
      }

      const badges = [
        ch.isNsfw ? `<span class="tag-18">18+</span>` : "",
        ch.isFixed ? `<span class="tag-pin" title="Fixed audience — excluded from automatic advancement">${ICONS.pin} Fixed</span>` : "",
        isDupe ? `<span class="tag-issue" title="Another chapter shares display number ${esc(ch.displayNum)}">Duplicate #</span>` : "",
        isGap ? `<span class="tag-issue" title="Higher-tier chapter placed before lower-tier chapters">Order gap</span>` : ""
      ].filter(Boolean).join("");

      const col2 = state.arranging
        ? `<span class="drag-handle" title="Drag to reorder" aria-hidden="true">${ICONS.arrange}</span>`
        : `<span class="lamp-dot ${ch.isPublished ? "is-live" : "is-draft"}" title="${ch.isPublished ? "Published (illuminated)" : "Draft (dormant)"}"></span>`;

      const stopDots = stops.map((s, idx) =>
        `<span class="tier-stop-dot${idx <= stopIdx ? " is-passed" : ""}" data-stop-idx="${idx}"></span>`
      ).join("");

      const actionsCell = state.arranging
        ? `<div class="ch-actions">
             <button type="button" class="icon-btn" data-arr-up="${esc(ch.id)}" ${rowIndex === 0 ? "disabled" : ""} title="Move earlier">${ICONS.up}</button>
             <button type="button" class="icon-btn" data-arr-down="${esc(ch.id)}" ${rowIndex === rows.length - 1 ? "disabled" : ""} title="Move later">${ICONS.down}</button>
           </div>`
        : `<div class="ch-actions">
             <button type="button" class="icon-btn" data-row-menu="${esc(ch.id)}" aria-label="Chapter actions" title="Chapter actions">${ICONS.more}</button>
           </div>`;

      return `
        <div class="${rowCls}" data-ch-id="${esc(ch.id)}" data-tier="${esc(slug)}" style="${rowStyle}" ${state.arranging ? 'draggable="true"' : ""}>
          <div>
            <input type="checkbox" class="ch-check" data-row-check="${esc(ch.id)}" ${isSelected ? "checked" : ""} aria-label="Select Chapter ${esc(ch.displayNum)}">
          </div>
          <div>${col2}</div>
          <div class="ch-num-cell">
            <span>${esc(ch.displayNum)}</span>
            ${showPos ? `<span class="ch-pos-chip" title="Canonical reading position">#${ch.pos}</span>` : ""}
          </div>
          <div class="ch-main">
            <div class="ch-title-line">
              <button type="button" class="ch-title-btn" data-open-editor="${esc(ch.id)}" title="${esc(ch.title)}">
                <span class="ch-title-text">${esc(displayTitle)}</span>
              </button>
              ${badges}
            </div>
            ${subBits.length ? `<div class="ch-subline">${subBits.join("")}</div>` : ""}
          </div>
          <div class="tier-slider-cell" data-slider-cell="${esc(ch.id)}">
            <div class="tier-slider-head">
              <button type="button" class="tier-name-btn" data-tier-picker="${esc(ch.id)}" title="Click to choose from tier menu, or drag slider">
                <span>${esc(t.label)}</span>
              </button>
              ${ch.isNsfw ? `<span class="tier-floor-hint">Pass floor</span>` : ""}
            </div>
            <div class="tier-track-wrap"
                 role="slider"
                 tabindex="0"
                 aria-label="Minimum access for Chapter ${esc(ch.displayNum)}"
                 aria-valuemin="0"
                 aria-valuemax="${stops.length - 1}"
                 aria-valuenow="${stopIdx}"
                 aria-valuetext="${esc(t.label)}"
                 data-slider-track="${esc(ch.id)}">
              <div class="tier-track-rail">
                <div class="tier-track-fill" style="width:${fillWidth};"></div>
                <div class="tier-stops">${stopDots}</div>
                <div class="tier-thumb" style="left:${thumbLeft};"></div>
              </div>
            </div>
          </div>
          <div class="ch-meta-num">${ch.words.toLocaleString()}</div>
          <div class="ch-meta-time" title="Last edited ${esc(ch.updated)}">${esc(ch.updated)}</div>
          ${actionsCell}
        </div>
      `;
    }).join("");

    host.innerHTML = `
      <div class="${listClasses}" id="chapter-list">
        <div class="chapter-list-head">
          <div><input type="checkbox" class="ch-check" id="check-all-rows" ${allChecked ? "checked" : ""} aria-label="Select all visible chapters"></div>
          <div></div>
          <div>${state.arranging ? "Ch. / Pos" : "Ch."}</div>
          <div>Chapter</div>
          <div>Minimum access</div>
          <div class="col-right">Words</div>
          <div class="col-right">Updated</div>
          <div></div>
        </div>
        ${rowsHtml}
      </div>
    `;

    wireChapterListEvents(host);
    renderBulkPill();
  }

  function wireChapterListEvents(host) {
    const checkAll = document.getElementById("check-all-rows");
    if (checkAll) {
      checkAll.addEventListener("change", () => {
        const visible = getVisibleChapters();
        if (checkAll.checked) visible.forEach((c) => state.selectedIds.add(c.id));
        else visible.forEach((c) => state.selectedIds.delete(c.id));
        renderChapterList();
      });
    }

    host.querySelectorAll("[data-row-check]").forEach((cb) => {
      cb.addEventListener("change", (e) => {
        const id = cb.getAttribute("data-row-check");
        if (cb.checked) state.selectedIds.add(id);
        else state.selectedIds.delete(id);
        e.stopPropagation();
        renderChapterList();
      });
    });

    host.querySelectorAll("[data-open-editor]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ch = getActiveChapters().find((c) => c.id === btn.getAttribute("data-open-editor"));
        if (ch) showToast(`Opening Chapter ${ch.displayNum} ("${displayTitleForRow(ch)}") in Editor.`);
      });
    });

    host.querySelectorAll("[data-tier-picker]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openTierPickerMenu(btn.getAttribute("data-tier-picker"), btn);
      });
    });

    host.querySelectorAll("[data-row-menu]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const r = btn.getBoundingClientRect();
        openChapterContextMenu(btn.getAttribute("data-row-menu"), r.right - 210, r.bottom + 6);
      });
    });

    // Right-click context menu on every chapter row
    host.querySelectorAll(".ch-row").forEach((row) => {
      row.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openChapterContextMenu(row.getAttribute("data-ch-id"), e.clientX, e.clientY);
      });
    });

    // Discrete Snapping Tier Sliders (Pointer drag + click + keyboard)
    host.querySelectorAll("[data-slider-track]").forEach((track) => {
      const chId = track.getAttribute("data-slider-track");
      wireDiscreteSlider(track, chId);
    });

    // Arrange mode drag-and-drop & up/down buttons
    if (state.arranging) {
      wireArrangeInteractions(host);
    }
  }

  /* --------------------------------------------------------------------------
     10. DISCRETE SNAPPING TIER SLIDER INTERACTION
     -------------------------------------------------------------------------- */
  function wireDiscreteSlider(track, chId) {
    function indexFromClientX(clientX) {
      const ch = getActiveChapters().find((c) => c.id === chId);
      if (!ch) return 0;
      const stops = stopsForChapter(ch);
      const r = track.getBoundingClientRect();
      const inset = 11;
      const span = Math.max(1, r.width - inset * 2);
      const ratio = Math.max(0, Math.min(1, (clientX - (r.left + inset)) / span));
      return Math.round(ratio * (stops.length - 1));
    }

    function applyVisualSliderPreview(ch, targetSlug, stopIdx, showDragTip) {
      const stops = stopsForChapter(ch);
      const frac = stopIdx / (stops.length - 1);
      const thumbLeft = `calc(11px + ${frac} * (100% - 22px))`;
      const fillWidth = `calc(22px + ${frac} * (100% - 22px))`;
      const t = tierBySlug(targetSlug);
      const row = track.closest(".ch-row");
      const cell = track.closest(".tier-slider-cell");
      if (!row || !cell) return;

      row.setAttribute("data-tier", targetSlug);
      row.style.setProperty("--tier-color", t.color);
      row.style.setProperty("--tier-rgb", t.rgb);

      const labelSpan = cell.querySelector(".tier-name-btn span");
      if (labelSpan) labelSpan.textContent = t.label;

      const fill = track.querySelector(".tier-track-fill");
      const thumb = track.querySelector(".tier-thumb");
      if (fill) fill.style.width = fillWidth;
      if (thumb) thumb.style.left = thumbLeft;

      track.querySelectorAll(".tier-stop-dot").forEach((dot, idx) => {
        dot.classList.toggle("is-passed", idx <= stopIdx);
      });

      track.setAttribute("aria-valuenow", String(stopIdx));
      track.setAttribute("aria-valuetext", t.label);

      // Update live ribbon preview
      state.dragPreview = targetSlug === ch.tier ? null : { chId: ch.id, targetSlug };
      renderProgression(true);

      // Drag tooltip
      let tip = cell.querySelector(".slider-drag-tip");
      if (showDragTip) {
        if (!tip) {
          tip = document.createElement("div");
          tip.className = "slider-drag-tip";
          cell.appendChild(tip);
        }
        const origRank = tierBySlug(ch.tier).rank;
        const nextRank = t.rank;
        let sub = "Current access level";
        if (!ch.isPublished && nextRank !== origRank) sub = `Draft target: ${t.short}`;
        else if (nextRank < origRank) sub = `Unlocks for ${t.short} readers`;
        else if (nextRank > origRank) sub = `Restricts lower tiers`;
        tip.style.left = thumbLeft;
        tip.innerHTML = `<strong>${esc(t.label)}</strong><span>${esc(sub)}</span>`;
      } else if (tip) {
        tip.remove();
      }
    }

    track.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || state.arranging) return;
      e.preventDefault();
      clearPopovers();
      const ch = getActiveChapters().find((c) => c.id === chId);
      if (!ch) return;
      const stops = stopsForChapter(ch);
      const cell = track.closest(".tier-slider-cell");
      cell.classList.add("is-dragging");
      track.setPointerCapture(e.pointerId);

      let currentIdx = indexFromClientX(e.clientX);
      let currentSlug = stops[currentIdx];
      applyVisualSliderPreview(ch, currentSlug, currentIdx, true);

      function onMove(ev) {
        const nextIdx = indexFromClientX(ev.clientX);
        if (nextIdx !== currentIdx) {
          currentIdx = nextIdx;
          currentSlug = stops[currentIdx];
          applyVisualSliderPreview(ch, currentSlug, currentIdx, true);
        }
      }

      function onUp() {
        track.removeEventListener("pointermove", onMove);
        track.removeEventListener("pointerup", onUp);
        track.removeEventListener("pointercancel", onUp);
        cell.classList.remove("is-dragging");
        const tip = cell.querySelector(".slider-drag-tip");
        if (tip) tip.remove();

        if (currentSlug === ch.tier) {
          state.dragPreview = null;
          renderProgression();
          return;
        }
        handleSliderChangeCommitOrConfirm(ch, currentSlug, cell);
      }

      track.addEventListener("pointermove", onMove);
      track.addEventListener("pointerup", onUp);
      track.addEventListener("pointercancel", onUp);
    });

    // Keyboard ArrowLeft / ArrowRight precision support
    track.addEventListener("keydown", (e) => {
      if (state.arranging) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const ch = getActiveChapters().find((c) => c.id === chId);
      if (!ch) return;
      const stops = stopsForChapter(ch);
      const curIdx = stops.indexOf(ch.tier);
      const nextIdx = Math.max(0, Math.min(stops.length - 1, curIdx + (e.key === "ArrowRight" ? 1 : -1)));
      if (nextIdx === curIdx) return;
      const nextSlug = stops[nextIdx];
      const cell = track.closest(".tier-slider-cell");
      applyVisualSliderPreview(ch, nextSlug, nextIdx, false);
      handleSliderChangeCommitOrConfirm(ch, nextSlug, cell);
    });
  }

  function handleSliderChangeCommitOrConfirm(ch, targetSlug, anchorCell) {
    // Drafts update immediately without a release confirmation dialog
    if (!ch.isPublished) {
      ch.tier = targetSlug;
      ch.updated = "just now";
      ch.updatedTs = Date.now();
      state.dragPreview = null;
      showToast(`Draft Chapter ${ch.displayNum} target set to ${tierBySlug(targetSlug).label}.`, "good");
      renderAll();
      return;
    }

    // Live chapters: lightweight anchored confirmation popover
    clearPopovers();
    anchorCell.classList.add("is-pending-confirm");
    const fromT = tierBySlug(ch.tier);
    const toT = tierBySlug(targetSlug);
    const isRestricting = toT.rank > fromT.rank;

    const pop = document.createElement("div");
    pop.className = "confirm-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Confirm chapter access change");
    pop.innerHTML = `
      <div class="confirm-pop-title">Chapter ${esc(ch.displayNum)} · ${esc(displayTitleForRow(ch))}</div>
      <div class="confirm-pop-flow">
        <span style="color:${fromT.color};">${esc(fromT.short)}</span>
        <span style="color:var(--muted);">${ICONS.arrowRight}</span>
        <span style="color:${toT.color};">${esc(toT.short)}</span>
      </div>
      ${isRestricting
        ? `<p class="confirm-pop-warn">${ICONS.warn}<span>${esc(fromT.label)} readers will immediately lose access to this live chapter.</span></p>`
        : `<p class="confirm-pop-copy">Unlocks this chapter for ${esc(toT.label)} readers right away.</p>`}
      <div class="confirm-pop-actions">
        <button type="button" class="btn-ghost btn-sm" id="slider-confirm-cancel">Cancel</button>
        <button type="button" class="${isRestricting ? "btn-danger" : "btn-primary"} btn-sm" id="slider-confirm-apply">
          ${isRestricting ? "Restrict access" : "Apply"}
        </button>
      </div>
    `;

    document.getElementById("popover-layer").appendChild(pop);
    const rect = anchorCell.getBoundingClientRect();
    positionPopover(pop, rect.left - 10, rect.bottom + 8);

    document.getElementById("slider-confirm-cancel").addEventListener("click", () => {
      state.dragPreview = null;
      clearPopovers();
      renderAll();
    });

    document.getElementById("slider-confirm-apply").addEventListener("click", () => {
      const prevSlug = ch.tier;
      ch.tier = targetSlug;
      ch.updated = "just now";
      ch.updatedTs = Date.now();
      if (ch.schedule && tierBySlug(ch.schedule.target).rank >= toT.rank) {
        ch.schedule = null;
      }
      state.dragPreview = null;
      state.justShiftedIds = new Set([ch.id]);
      setTimeout(() => { state.justShiftedIds.clear(); }, 700);

      // Log history entry for unlocks
      if (!isRestricting) {
        state.history.unshift({
          id: "rel-" + Date.now(),
          dayGroup: "TODAY",
          time: "Just now",
          title: `Unlocked Ch. ${ch.displayNum} for ${toT.short}`,
          posted: false,
          reversed: false,
          discord: "Pending (3m grace)",
          moves: [{
            chId: ch.id,
            num: ch.displayNum,
            title: displayTitleForRow(ch),
            from: prevSlug,
            to: targetSlug,
            gainedBy: [targetSlug]
          }]
        });
      }

      clearPopovers();
      showToast(`Chapter ${ch.displayNum}: ${fromT.short} → ${toT.short}.`, isRestricting ? "warn" : "good");
      renderAll();
    });
  }

  /* --------------------------------------------------------------------------
     11. CONTEXT MENUS & TIER PICKER FALLBACK
     -------------------------------------------------------------------------- */
  function openTierPickerMenu(chId, anchorEl) {
    clearPopovers();
    const ch = getActiveChapters().find((c) => c.id === chId);
    if (!ch) return;
    const stops = stopsForChapter(ch);
    const menu = document.createElement("div");
    menu.className = "floating-menu";
    menu.innerHTML = stops.map((slug) => {
      const t = tierBySlug(slug);
      const isCur = ch.tier === slug;
      return `
        <button type="button" class="menu-item${isCur ? " is-active" : ""}" data-pick-tier="${slug}">
          <span class="menu-item-left">
            <span class="dot-inline" style="background:${t.color};width:8px;height:8px;"></span>
            <span>${esc(t.label)}</span>
          </span>
          ${isCur ? ICONS.check : ""}
        </button>
      `;
    }).join("");

    document.getElementById("popover-layer").appendChild(menu);
    const r = anchorEl.getBoundingClientRect();
    positionPopover(menu, r.left, r.bottom + 6);

    menu.querySelectorAll("[data-pick-tier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextSlug = btn.getAttribute("data-pick-tier");
        clearPopovers();
        if (nextSlug === ch.tier) return;
        const cell = document.querySelector(`[data-slider-cell="${ch.id}"]`);
        if (cell) handleSliderChangeCommitOrConfirm(ch, nextSlug, cell);
      });
    });
  }

  function openChapterContextMenu(chId, x, y) {
    clearPopovers();
    const ch = getActiveChapters().find((c) => c.id === chId);
    if (!ch) return;

    const menu = document.createElement("div");
    menu.className = "floating-menu";
    menu.innerHTML = `
      <button type="button" class="menu-item" data-act="edit">Edit chapter</button>
      <button type="button" class="menu-item" data-act="reader">Open in reader</button>
      <div class="menu-sub-wrap" id="ctx-copy-wrap">
        <button type="button" class="menu-item" id="ctx-copy-trigger" aria-haspopup="true" aria-expanded="false">
          <span>Copy as</span>
          <span class="menu-chevron">${ICONS.chevronRight}</span>
        </button>
        <div class="menu-submenu" role="menu" aria-label="Copy chapter formats">
          <button type="button" class="menu-item" data-act="copy-rich">
            <span><strong>Rich text</strong><span class="menu-sub">Formatted HTML for Patreon / Docs</span></span>
          </button>
          <button type="button" class="menu-item" data-act="copy-md">
            <span><strong>Markdown</strong><span class="menu-sub">Clean .md without media embeds</span></span>
          </button>
          <button type="button" class="menu-item" data-act="copy-plain">
            <span><strong>Plain text</strong><span class="menu-sub">Unformatted prose</span></span>
          </button>
          <button type="button" class="menu-item" data-act="copy-context">
            <span><strong>Context export</strong><span class="menu-sub">Structured chapter reference block</span></span>
          </button>
          <div class="menu-sep"></div>
          <button type="button" class="menu-item" data-act="link">Copy reader link</button>
        </div>
      </div>
      <div class="menu-sep"></div>
      <button type="button" class="menu-item" data-act="insert-before">Insert chapter before</button>
      <button type="button" class="menu-item" data-act="insert-after">Insert chapter after</button>
      <button type="button" class="menu-item" data-act="move-to">Move chapter to…</button>
      <button type="button" class="menu-item" data-act="duplicate">Duplicate as draft</button>
      <div class="menu-sep"></div>
      <button type="button" class="menu-item" data-act="schedule">${ch.schedule ? "Edit schedule" : "Schedule release"}</button>
      <button type="button" class="menu-item" data-act="toggle-fixed">${ch.isFixed ? "Return to normal progression" : "Set fixed audience"}</button>
      <button type="button" class="menu-item" data-act="toggle-nsfw">${ch.isNsfw ? "Mark as Regular" : "Mark as 18+ Mature"}</button>
      <div class="menu-sep"></div>
      <button type="button" class="menu-item" data-act="toggle-pub">${ch.isPublished ? "Unpublish to draft" : "Publish now"}</button>
      <button type="button" class="menu-item is-danger" data-act="delete">Delete chapter</button>
    `;

    document.getElementById("popover-layer").appendChild(menu);
    positionPopover(menu, x, y);

    // Flip submenu to left if menu is near the right viewport edge (e.g., clicking ⋯)
    const menuRect = menu.getBoundingClientRect();
    const copyWrap = menu.querySelector("#ctx-copy-wrap");
    if (copyWrap && menuRect.right + 220 > window.innerWidth) {
      copyWrap.classList.add("is-flip-left");
    }

    const copyTrigger = menu.querySelector("#ctx-copy-trigger");
    if (copyTrigger && copyWrap) {
      copyTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = copyWrap.classList.toggle("is-open");
        copyTrigger.setAttribute("aria-expanded", String(open));
      });
    }

    menu.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.getAttribute("data-act");
        clearPopovers();
        executeChapterAction(ch, act);
      });
    });
  }

  function copyChapterFormat(ch, format) {
    const cleanTitle = `Chapter ${ch.displayNum}: ${displayTitleForRow(ch)}`;
    let payload = "";
    let label = "";
    if (format === "rich") {
      payload = `<h1>${cleanTitle}</h1><p>[Rich formatted chapter prose — ${ch.words.toLocaleString()} words]</p>`;
      label = "Rich text";
    } else if (format === "md") {
      payload = `# ${cleanTitle}\n\n[Clean Markdown prose — ${ch.words.toLocaleString()} words, embeds stripped]`;
      label = "Markdown";
    } else if (format === "plain") {
      payload = `${cleanTitle}\n\n[Plain text prose — ${ch.words.toLocaleString()} words]`;
      label = "Plain text";
    } else {
      payload = `[CHAPTER ${ch.displayNum} | ${displayTitleForRow(ch)} | ${tierBySlug(ch.tier).label}${ch.isNsfw ? " | 18+" : ""}]\nWords: ${ch.words}`;
      label = "Context export";
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).catch(() => {});
    }
    showToast(`Copied Chapter ${ch.displayNum} as ${label}.`, "good");
  }

  function executeChapterAction(ch, act) {
    if (act === "edit") {
      showToast(`Opening Chapter ${ch.displayNum} in Editor.`);
    } else if (act === "reader") {
      showToast(`Opening Chapter ${ch.displayNum} in Reader preview.`);
    } else if (act === "copy-rich") {
      copyChapterFormat(ch, "rich");
    } else if (act === "copy-md") {
      copyChapterFormat(ch, "md");
    } else if (act === "copy-plain") {
      copyChapterFormat(ch, "plain");
    } else if (act === "copy-context") {
      copyChapterFormat(ch, "context");
    } else if (act === "link") {
      showToast(`Copied reader link for Chapter ${ch.displayNum}.`, "good");
    } else if (act === "insert-before" || act === "insert-after") {
      const delta = act === "insert-before" ? -0.5 : 0.5;
      const newNum = act === "insert-after" ? `${ch.displayNum}.5` : `${ch.displayNum}a`;
      const newCh = {
        id: "ch-new-" + (state.nextIdSeq++),
        pos: ch.pos + delta,
        displayNum: newNum,
        title: "Untitled Interlude",
        tier: ch.tier,
        isPublished: false,
        isNsfw: ch.isNsfw,
        isFixed: false,
        words: 0,
        updated: "just now",
        updatedTs: Date.now(),
        note: `Inserted ${act === "insert-before" ? "before" : "after"} Ch. ${ch.displayNum}`
      };
      state.chapters.push(newCh);
      renormalizePositions(state.chapters);
      showToast(`Inserted draft Chapter ${newNum} ${act === "insert-before" ? "before" : "after"} Ch. ${ch.displayNum}.`, "good");
      renderAll();
    } else if (act === "move-to") {
      openMoveToModal([ch]);
    } else if (act === "duplicate") {
      const copy = {
        ...JSON.parse(JSON.stringify(ch)),
        id: "ch-dup-" + (state.nextIdSeq++),
        pos: ch.pos + 0.5,
        title: displayTitleForRow(ch) + " (Copy)",
        isPublished: false,
        schedule: null,
        updated: "just now",
        updatedTs: Date.now()
      };
      state.chapters.push(copy);
      renormalizePositions(state.chapters);
      showToast(`Duplicated Chapter ${ch.displayNum} as draft.`, "good");
      renderAll();
    } else if (act === "schedule") {
      openScheduleModal(ch.id);
    } else if (act === "toggle-fixed") {
      ch.isFixed = !ch.isFixed;
      ch.updated = "just now";
      ch.updatedTs = Date.now();
      showToast(ch.isFixed
        ? `Chapter ${ch.displayNum} pinned as fixed audience (${tierBySlug(ch.tier).short}).`
        : `Chapter ${ch.displayNum} returned to normal release progression.`, "good");
      renderAll();
    } else if (act === "toggle-nsfw") {
      ch.isNsfw = !ch.isNsfw;
      if (ch.isNsfw && ch.tier === "public") ch.tier = "pass";
      if (!ch.isNsfw && ch.tier === "pass") ch.tier = "public";
      ch.updated = "just now";
      ch.updatedTs = Date.now();
      showToast(`Chapter ${ch.displayNum} marked ${ch.isNsfw ? "18+ Mature (Pass floor)" : "Regular (Public floor)"}.`, "good");
      renderAll();
    } else if (act === "toggle-pub") {
      ch.isPublished = !ch.isPublished;
      ch.updated = "just now";
      ch.updatedTs = Date.now();
      if (!ch.isPublished) ch.schedule = null;
      showToast(ch.isPublished
        ? `Published Chapter ${ch.displayNum} to ${tierBySlug(ch.tier).label}.`
        : `Unpublished Chapter ${ch.displayNum} — moved to dormant draft.`, ch.isPublished ? "good" : "warn");
      renderAll();
    } else if (act === "delete") {
      state.chapters = state.chapters.filter((c) => c.id !== ch.id);
      state.selectedIds.delete(ch.id);
      showToast(`Deleted Chapter ${ch.displayNum}.`, "warn");
      renderAll();
    }
  }

  function openMoreUtilitiesMenu(anchorEl) {
    clearPopovers();
    const menu = document.createElement("div");
    menu.className = "floating-menu";
    menu.innerHTML = `
      <button type="button" class="menu-item" data-util="keys">
        <span>Access codes<span class="menu-sub">Manage story-wide access keys</span></span>
      </button>
      <button type="button" class="menu-item" data-util="targets">
        <span>Tier targets (6 / 3 / 3)<span class="menu-sub">Configure Licker, Tyrant, Nemesis widths</span></span>
      </button>
      <div class="menu-sep"></div>
      <button type="button" class="menu-item" data-util="reset">
        <span>Reset prototype data<span class="menu-sub">Restore initial staging distribution</span></span>
      </button>
    `;
    document.getElementById("popover-layer").appendChild(menu);
    const r = anchorEl.getBoundingClientRect();
    positionPopover(menu, r.right - 230, r.bottom + 6);

    menu.querySelectorAll("[data-util]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const u = btn.getAttribute("data-util");
        clearPopovers();
        if (u === "keys") showToast("Access codes modal stays intact — moved out of the primary writing header.");
        else if (u === "targets") showToast("Story tier targets: Licker 6 · Tyrant 3 · Nemesis 3 · Evil surplus.");
        else if (u === "reset") {
          state = createInitialState();
          showToast("Prototype reset to initial staging state.", "good");
          renderAll();
        }
      });
    });
  }

  function renormalizePositions(chapters) {
    chapters.sort((a, b) => a.pos - b.pos);
    // Keep realistic base positions for earlier rows while keeping strict ascending order
    let cursor = 31;
    chapters.forEach((c, idx) => {
      if (idx === 0) c.pos = 31;
      else if (idx === 1) c.pos = 32;
      else if (idx === 2) c.pos = 74;
      else c.pos = 78 + idx;
      cursor = c.pos;
    });
    return cursor;
  }

  /* --------------------------------------------------------------------------
     12. FLOATING BULK ACTION BAR (Multi-Select Rating, Access, Publish, Move)
     -------------------------------------------------------------------------- */
  function renderBulkPill() {
    const pill = document.getElementById("bulk-pill");
    const count = state.selectedIds.size;
    if (count === 0 || state.arranging) {
      pill.hidden = true;
      return;
    }
    const chosen = state.chapters.filter((c) => state.selectedIds.has(c.id));
    const hasRegular = chosen.some((c) => !c.isNsfw);
    const hasMature = chosen.some((c) => c.isNsfw);
    const hasDraft = chosen.some((c) => !c.isPublished);
    const hasLive = chosen.some((c) => c.isPublished);
    const hasUnfixed = chosen.some((c) => !c.isFixed);

    pill.hidden = false;
    pill.innerHTML = `
      <span class="bulk-count">${count} selected</span>
      <span class="bulk-sep"></span>
      ${hasRegular ? `<button type="button" class="btn-ghost btn-sm" id="bulk-set-mature">Set 18+ Mature</button>` : ""}
      ${hasMature ? `<button type="button" class="btn-ghost btn-sm" id="bulk-set-regular">Set Regular</button>` : ""}
      <button type="button" class="btn-ghost btn-sm" id="bulk-tier">Access ${ICONS.chevronDown}</button>
      ${hasDraft ? `<button type="button" class="btn-ghost btn-sm" id="bulk-pub">Publish</button>` : ""}
      ${hasLive ? `<button type="button" class="btn-ghost btn-sm" id="bulk-unpub">Unpublish</button>` : ""}
      <button type="button" class="btn-ghost btn-sm" id="bulk-fixed">${hasUnfixed ? "Pin fixed" : "Unpin fixed"}</button>
      <button type="button" class="btn-ghost btn-sm" id="bulk-move">Move together</button>
      <span class="bulk-sep"></span>
      <button type="button" class="btn-ghost btn-sm" id="bulk-clear">Clear</button>
    `;

    const setMat = document.getElementById("bulk-set-mature");
    if (setMat) {
      setMat.addEventListener("click", () => {
        let promoted = 0;
        chosen.forEach((c) => {
          c.isNsfw = true;
          if (c.tier === "public") {
            c.tier = "pass";
            promoted++;
          }
          c.updated = "just now";
        });
        showToast(
          promoted > 0
            ? `Marked ${chosen.length} chapters 18+ Mature (${promoted} moved from Public to Mature Pass).`
            : `Marked ${chosen.length} chapters 18+ Mature.`,
          "good"
        );
        renderAll();
      });
    }

    const setReg = document.getElementById("bulk-set-regular");
    if (setReg) {
      setReg.addEventListener("click", () => {
        chosen.forEach((c) => {
          c.isNsfw = false;
          if (c.tier === "pass") c.tier = "public";
          c.updated = "just now";
        });
        showToast(`Marked ${chosen.length} chapters Regular.`, "good");
        renderAll();
      });
    }

    document.getElementById("bulk-tier").addEventListener("click", (e) => {
      e.stopPropagation();
      clearPopovers();
      const menu = document.createElement("div");
      menu.className = "floating-menu";
      const allSlugs = ["evil", "nemesis", "tyrant", "licker", "pass", "public"];
      menu.innerHTML = allSlugs.map((slug) => {
        const t = tierBySlug(slug);
        return `
          <button type="button" class="menu-item" data-bulk-set-tier="${slug}">
            <span class="menu-item-left">
              <span class="dot-inline" style="background:${t.color};width:8px;height:8px;"></span>
              <span>${esc(t.label)}</span>
            </span>
          </button>
        `;
      }).join("");
      document.getElementById("popover-layer").appendChild(menu);
      const r = e.currentTarget.getBoundingClientRect();
      positionPopover(menu, r.left, r.top - 220);
      menu.querySelectorAll("[data-bulk-set-tier]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const targetSlug = btn.getAttribute("data-bulk-set-tier");
          clearPopovers();
          let clamped = 0;
          chosen.forEach((c) => {
            if (targetSlug === "public" && c.isNsfw) {
              c.tier = "pass";
              clamped++;
            } else if (targetSlug === "pass" && !c.isNsfw) {
              c.tier = "public";
            } else {
              c.tier = targetSlug;
            }
            c.updated = "just now";
          });
          showToast(
            clamped > 0
              ? `Updated ${chosen.length} chapters (${clamped} mature kept on Mature Pass floor).`
              : `Updated ${chosen.length} chapters to ${tierBySlug(targetSlug).label}.`,
            "good"
          );
          renderAll();
        });
      });
    });

    const pubBtn = document.getElementById("bulk-pub");
    if (pubBtn) {
      pubBtn.addEventListener("click", () => {
        let publishedNow = 0;
        chosen.forEach((c) => {
          if (!c.isPublished) { c.isPublished = true; c.updated = "just now"; publishedNow++; }
        });
        showToast(`Published ${publishedNow} ${publishedNow === 1 ? "chapter" : "chapters"}.`, "good");
        renderAll();
      });
    }

    const unpubBtn = document.getElementById("bulk-unpub");
    if (unpubBtn) {
      unpubBtn.addEventListener("click", () => {
        let countUnpub = 0;
        chosen.forEach((c) => {
          if (c.isPublished) { c.isPublished = false; c.schedule = null; c.updated = "just now"; countUnpub++; }
        });
        state.selectedIds.clear();
        showToast(`Unpublished ${countUnpub} ${countUnpub === 1 ? "chapter" : "chapters"}.`, "warn");
        renderAll();
      });
    }

    document.getElementById("bulk-fixed").addEventListener("click", () => {
      const nextFixed = hasUnfixed;
      chosen.forEach((c) => { c.isFixed = nextFixed; c.updated = "just now"; });
      showToast(nextFixed ? `Pinned ${chosen.length} chapters as fixed audience.` : `Returned ${chosen.length} chapters to normal progression.`, "good");
      renderAll();
    });

    document.getElementById("bulk-move").addEventListener("click", () => {
      openMoveToModal(chosen);
    });

    document.getElementById("bulk-clear").addEventListener("click", () => {
      state.selectedIds.clear();
      renderChapterList();
    });
  }

  /* --------------------------------------------------------------------------
     13. MODAL INFRASTRUCTURE
     -------------------------------------------------------------------------- */
  function openModal(html, narrow) {
    clearPopovers();
    const bd = document.getElementById("modal-backdrop");
    bd.hidden = false;
    bd.innerHTML = `<div class="modal-card${narrow ? " is-narrow" : ""}" role="dialog" aria-modal="true">${html}</div>`;
    bd.onclick = (e) => {
      if (e.target === bd) closeModal();
    };
  }

  function closeModal() {
    const bd = document.getElementById("modal-backdrop");
    bd.hidden = true;
    bd.innerHTML = "";
  }

  /* --------------------------------------------------------------------------
     14. OUTCOME-CENTERED "ADVANCE CHAPTER ACCESS" MODAL
     -------------------------------------------------------------------------- */
  function openAdvanceModal() {
    const advState = {
      mode: "all",
      steps: 1,
      shortfallPolicy: "preserve_gaps",
      viewTab: "gains", // gains | moves
      announceDiscord: true,
      customSteps: { baseline: 1, licker: 1, tyrant: 1, nemesis: 1 }
    };

    function render() {
      const plan = computeAdvancePlan(state.chapters, advState);
      const stepLabel = advState.steps === 1 ? "additional chapter" : "additional chapters";

      const customControls = advState.mode === "custom"
        ? `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:10px 12px;border-radius:var(--r-sm);background:var(--elev-1);border:1px solid var(--line);">
            ${[
              { k: "nemesis", label: "Nemesis", color: TIERS.nemesis.color },
              { k: "tyrant",  label: "Tyrant",  color: TIERS.tyrant.color },
              { k: "licker",  label: "Licker",  color: TIERS.licker.color },
              { k: "baseline",label: "Public",  color: TIERS.public.color }
            ].map((item) => `
              <label style="display:grid;gap:4px;font-size:11.5px;color:${item.color};font-weight:600;">
                <span>${item.label}</span>
                <input type="number" min="0" max="6" value="${advState.customSteps[item.k]}" data-custom-step="${item.k}" class="text-input" style="height:30px;padding:0 8px;">
              </label>
            `).join("")}
          </div>`
        : "";

      // Shortfall UI is ONLY rendered when shortfall actually happens
      const shortfallHtml = plan.hasShortfall
        ? `<div class="shortfall-box">
            <strong>${plan.surplusBefore === 0
              ? "No Evil surplus chapters are available."
              : `Only ${plan.surplusBefore} surplus ${plan.surplusBefore === 1 ? "chapter is" : "chapters are"} available.`}</strong>
            <div style="font-size:12px;color:var(--text-soft);">You requested +${advState.steps} ${advState.mode === "all" ? "for everyone" : "for subscribers"}. Choose how to handle the shortfall:</div>
            <div class="radio-stack">
              <label class="radio-row${advState.shortfallPolicy === "preserve_gaps" ? " is-selected" : ""}">
                <input type="radio" name="sf" value="preserve_gaps" ${advState.shortfallPolicy === "preserve_gaps" ? "checked" : ""}>
                <span><strong>${plan.surplusBefore === 0 ? "Pause until more surplus is published" : `Release ${plan.surplusBefore} chapter to everyone`}</strong><span class="menu-sub">Keeps all tier gaps balanced.</span></span>
              </label>
              <label class="radio-row${advState.shortfallPolicy === "drain_max" ? " is-selected" : ""}">
                <input type="radio" name="sf" value="drain_max" ${advState.shortfallPolicy === "drain_max" ? "checked" : ""}>
                <span><strong>Release as many as possible to each audience</strong><span class="menu-sub">Lower tiers catch up where chapters are available.</span></span>
              </label>
            </div>
          </div>`
        : "";

      let bodyTable = "";
      if (advState.viewTab === "gains") {
        bodyTable = `
          <div class="outcome-table">
            <div class="outcome-head">
              <div>Audience</div>
              <div>Current → After</div>
              <div class="col-right">New</div>
            </div>
            ${plan.audienceRows.map((row) => {
              const t = tierBySlug(row.slug);
              const delta = row.gained.length;
              return `
                <div class="outcome-row" style="--tier-color:${t.color};">
                  <div class="outcome-row-top">
                    <div class="outcome-aud">
                      <span class="dot-inline" style="background:${t.color};width:8px;height:8px;"></span>
                      <span>${esc(t.label)}</span>
                    </div>
                    <div class="outcome-shift">
                      <span>Ch. ${esc(row.beforeCh)}</span>
                      <span style="color:var(--muted);">→</span>
                      <strong>Ch. ${esc(row.afterCh)}</strong>
                    </div>
                    <div class="outcome-delta">${delta > 0 ? `+${delta}` : "—"}</div>
                  </div>
                  ${delta > 0 ? `<div class="outcome-chapters">
                    ${row.gained.map((ch) => {
                      const mv = plan.movementMap.get(ch.id);
                      const multi = mv && mv.gainedBy.length > 1;
                      return `<div class="outcome-ch-line">
                        <span>${esc(ch.displayNum)} · ${esc(displayTitleForRow(ch))}${ch.isNsfw ? ' <span class="tag-18" style="margin-left:4px;">18+</span>' : ""}</span>
                        ${multi ? `<span class="outcome-overlap-tag">Shared release</span>` : ""}
                      </div>`;
                    }).join("")}
                  </div>` : ""}
                </div>
              `;
            }).join("")}
          </div>
        `;
      } else {
        bodyTable = `
          <div class="outcome-table">
            <div class="outcome-head">
              <div>Chapter</div>
              <div>Access change</div>
              <div class="col-right">Readers</div>
            </div>
            ${plan.movements.length ? plan.movements.map((m) => {
              const fT = tierBySlug(m.from);
              const tT = tierBySlug(m.to);
              return `
                <div class="outcome-row">
                  <div class="outcome-row-top">
                    <div class="outcome-aud" style="font-size:13px;">Ch. ${esc(m.num)} · ${esc(m.title)}</div>
                    <div class="outcome-shift">
                      <span style="color:${fT.color};">${esc(fT.short)}</span>
                      <span style="color:var(--muted);">→</span>
                      <strong style="color:${tT.color};">${esc(tT.short)}</strong>
                    </div>
                    <div class="outcome-delta" style="color:var(--text-soft);">+${m.gainedBy.length}</div>
                  </div>
                </div>
              `;
            }).join("") : `<div style="padding:16px 4px;color:var(--muted);font-size:13px;">No chapters would move under the current selection.</div>`}
          </div>
        `;
      }

      openModal(`
        <div class="modal-head">
          <h2>Advance chapter access</h2>
          <button type="button" class="icon-btn" id="modal-close" aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="adv-hero-row">
            ${advState.mode !== "custom" ? `
              <div class="adv-stepper-phrase">
                <span>Give readers</span>
                <div class="stepper">
                  <button type="button" id="adv-dec" ${advState.steps <= 1 ? "disabled" : ""} aria-label="Decrease chapters">−</button>
                  <span class="stepper-val">${advState.steps}</span>
                  <button type="button" id="adv-inc" ${advState.steps >= 6 ? "disabled" : ""} aria-label="Increase chapters">+</button>
                </div>
                <span>${stepLabel}</span>
              </div>
            ` : `<div class="adv-stepper-phrase"><strong>Custom chapter count per tier</strong></div>`}

            <div class="seg-pills" role="group" aria-label="Release scope">
              <button type="button" class="seg-pill${advState.mode === "all" ? " is-active" : ""}" data-adv-mode="all">Everyone</button>
              <button type="button" class="seg-pill${advState.mode === "paid" ? " is-active" : ""}" data-adv-mode="paid">Subscribers only</button>
              <button type="button" class="seg-pill${advState.mode === "custom" ? " is-active" : ""}" data-adv-mode="custom">Custom</button>
            </div>
          </div>

          ${customControls}
          ${shortfallHtml}

          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <div class="seg-pills">
              <button type="button" class="seg-pill${advState.viewTab === "gains" ? " is-active" : ""}" data-adv-tab="gains">What readers get</button>
              <button type="button" class="seg-pill${advState.viewTab === "moves" ? " is-active" : ""}" data-adv-tab="moves">Access changes (${plan.movements.length})</button>
            </div>
            <span style="font-size:12px;color:var(--muted);">Surplus: <strong style="color:var(--text);">${plan.surplusBefore} → ${plan.surplusAfter}</strong></span>
          </div>

          ${bodyTable}

          <div class="adv-meta-strip">
            <label class="check-line">
              <input type="checkbox" id="adv-discord" ${advState.announceDiscord ? "checked" : ""}>
              <span>Announce on Discord in 3 minutes</span>
            </label>
            <span>${plan.movements.length} ${plan.movements.length === 1 ? "chapter" : "chapters"} changing</span>
          </div>
        </div>
        <div class="modal-foot">
          <div class="modal-foot-right">
            <button type="button" class="btn-ghost" id="adv-cancel">Cancel</button>
            <button type="button" class="btn-primary" id="adv-confirm" ${plan.movements.length === 0 ? "disabled" : ""}>Confirm release</button>
          </div>
        </div>
      `);

      document.getElementById("modal-close").addEventListener("click", closeModal);
      document.getElementById("adv-cancel").addEventListener("click", closeModal);

      const dec = document.getElementById("adv-dec");
      const inc = document.getElementById("adv-inc");
      if (dec) dec.addEventListener("click", () => { advState.steps = Math.max(1, advState.steps - 1); render(); });
      if (inc) inc.addEventListener("click", () => { advState.steps = Math.min(6, advState.steps + 1); render(); });

      document.querySelectorAll("[data-adv-mode]").forEach((b) => {
        b.addEventListener("click", () => { advState.mode = b.getAttribute("data-adv-mode"); render(); });
      });
      document.querySelectorAll("[data-adv-tab]").forEach((b) => {
        b.addEventListener("click", () => { advState.viewTab = b.getAttribute("data-adv-tab"); render(); });
      });
      document.querySelectorAll("[data-custom-step]").forEach((inp) => {
        inp.addEventListener("input", () => {
          advState.customSteps[inp.getAttribute("data-custom-step")] = Math.max(0, Number(inp.value || 0));
          render();
        });
      });
      document.querySelectorAll('input[name="sf"]').forEach((r) => {
        r.addEventListener("change", () => { advState.shortfallPolicy = r.value; render(); });
      });
      document.getElementById("adv-discord").addEventListener("change", (e) => {
        advState.announceDiscord = e.target.checked;
      });

      document.getElementById("adv-confirm").addEventListener("click", () => {
        commitAdvancePlan(plan, advState.announceDiscord);
      });
    }

    render();
  }

  function commitAdvancePlan(plan, announceDiscord) {
    const shifted = new Set();
    for (const m of plan.movements) {
      const ch = state.chapters.find((c) => c.id === m.chId);
      if (!ch) continue;
      ch.tier = m.to;
      ch.updated = "just now";
      ch.updatedTs = Date.now();
      if (ch.schedule && tierBySlug(ch.schedule.target).rank >= tierBySlug(m.to).rank) {
        ch.schedule = null;
      }
      shifted.add(ch.id);
    }

    const scopeWords = plan.mode === "all"
      ? `Released ${plan.steps} ${plan.steps === 1 ? "chapter" : "chapters"} to everyone`
      : plan.mode === "paid"
        ? `Released ${plan.steps} ${plan.steps === 1 ? "chapter" : "chapters"} to subscribers`
        : `Custom release (${plan.movements.length} chapters)`;

    const entry = {
      id: "rel-" + Date.now(),
      dayGroup: "TODAY",
      time: "Just now",
      title: scopeWords,
      posted: false,
      reversed: false,
      discord: announceDiscord ? "Sending in 3m" : "Skipped",
      moves: plan.movements.map((m) => ({
        chId: m.chId,
        num: m.num,
        title: m.title,
        from: m.from,
        to: m.to,
        gainedBy: m.gainedBy
      }))
    };

    state.history.unshift(entry);
    state.justShiftedIds = shifted;
    setTimeout(() => { state.justShiftedIds.clear(); }, 750);

    closeModal();
    renderAll();
    openReleaseReceiptModal(entry);
  }

  function openReleaseReceiptModal(entry) {
    const grouped = buildAudienceGainMap([entry]);
    const rowsHtml = Object.entries(grouped).map(([slug, chList]) => {
      const t = tierBySlug(slug);
      return `
        <div class="outcome-row-top" style="padding:8px 0;border-bottom:1px solid var(--line);grid-template-columns:150px minmax(0,1fr);">
          <span class="outcome-aud" style="font-size:13px;"><span class="dot-inline" style="background:${t.color};width:8px;height:8px;"></span>${esc(t.label)}</span>
          <span style="text-align:right;font-size:12.5px;color:var(--text-soft);overflow-wrap:anywhere;">+${chList.length} (${chList.map((n) => "Ch. " + n).join(", ")})</span>
        </div>
      `;
    }).join("");

    openModal(`
      <div class="modal-head">
        <h2>Release saved</h2>
        <button type="button" class="icon-btn" id="rcpt-close" aria-label="Close">${ICONS.close}</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <strong style="font-size:14.5px;">${esc(entry.title)}</strong>
          <span style="font-size:12px;color:var(--good);font-weight:600;">${entry.moves.length} chapters updated · Discord: ${esc(entry.discord)}</span>
        </div>
        <div style="border-top:1px solid var(--line);">${rowsHtml}</div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn-danger btn-sm" id="rcpt-undo">${ICONS.undo} Undo</button>
        <div class="modal-foot-right">
          <button type="button" class="btn-ghost btn-sm" id="rcpt-discord">${entry.discord.startsWith("Sending") ? "Send Discord now" : "Open history"}</button>
          <button type="button" class="btn-secondary btn-sm" id="rcpt-copy">${ICONS.copy} Copy update</button>
          <button type="button" class="btn-primary btn-sm" id="rcpt-done">Done</button>
        </div>
      </div>
    `);

    document.getElementById("rcpt-close").addEventListener("click", closeModal);
    document.getElementById("rcpt-done").addEventListener("click", closeModal);
    document.getElementById("rcpt-copy").addEventListener("click", () => {
      copyCombinedUpdate([entry], "audience");
    });
    document.getElementById("rcpt-discord").addEventListener("click", () => {
      if (entry.discord.startsWith("Sending")) {
        entry.discord = "Sent";
        showToast("Discord announcement dispatched immediately.", "good");
        closeModal();
        renderAll();
      } else {
        closeModal();
        toggleHistoryDrawer(true);
      }
    });
    document.getElementById("rcpt-undo").addEventListener("click", () => {
      reverseReleaseEntry(entry.id);
      closeModal();
    });
  }

  /* --------------------------------------------------------------------------
     15. INTELLIGENT "SCHEDULE A RELEASE" MODAL
     -------------------------------------------------------------------------- */
  function openScheduleModal(preselectedChapterId) {
    // Prioritize eligible Evil surplus chapters when opened globally
    const unlockable = state.chapters
      .filter((c) => c.isPublished && !c.isFixed && nextLowerAudience(c.tier, c.isNsfw))
      .sort((a, b) => tierBySlug(b.tier).rank - tierBySlug(a.tier).rank || a.pos - b.pos);
    const drafts = state.chapters.filter((c) => !c.isPublished);

    let initialMode = "unlock";
    let initialCh = null;
    if (preselectedChapterId) {
      const target = state.chapters.find((c) => c.id === preselectedChapterId);
      if (target && !target.isPublished) {
        initialMode = "publish";
        initialCh = target;
      } else if (target) {
        initialCh = target;
      }
    } else {
      initialCh = unlockable[0] || drafts[0] || null;
      if (initialCh && !initialCh.isPublished) initialMode = "publish";
    }

    const schedState = {
      mode: initialMode, // unlock | publish
      chId: initialCh ? initialCh.id : "",
      targetTier: initialCh
        ? (initialMode === "publish" ? initialCh.tier : (initialCh.schedule ? initialCh.schedule.target : nextLowerAudience(initialCh.tier, initialCh.isNsfw)))
        : null,
      preset: "tomorrow",
      date: "2026-12-23",
      time: "20:00",
      cascade: initialCh && initialCh.schedule ? initialCh.schedule.cascade : "paid", // single | paid | all
      showCountdown: true,
      announceDiscord: true
    };

    const presetDates = {
      tomorrow: { label: "Tomorrow",  date: "2026-12-23", countdown: "1d 4h", rel: "In 21 hours" },
      plus2:    { label: "+2 days",   date: "2026-12-24", countdown: "2d 4h", rel: "In 2 days" },
      plus3:    { label: "+3 days",   date: "2026-12-25", countdown: "3d 4h", rel: "In 3 days" },
      nextweek: { label: "Next week", date: "2026-12-29", countdown: "7d 4h", rel: "In 7 days" }
    };

    function render() {
      const pool = schedState.mode === "unlock" ? unlockable : drafts;
      let ch = pool.find((c) => c.id === schedState.chId) || pool[0] || null;
      schedState.chId = ch ? ch.id : "";

      let targetOptions = [];
      if (ch) {
        const stops = stopsForChapter(ch);
        if (schedState.mode === "unlock") {
          const curIdx = stops.indexOf(ch.tier);
          targetOptions = stops.slice(0, curIdx).reverse();
        } else {
          targetOptions = [...stops].reverse();
        }
        if (!targetOptions.includes(schedState.targetTier)) {
          schedState.targetTier = targetOptions[0] || null;
        }
      }

      const canSubmit = Boolean(ch && schedState.targetTier);
      const fromT = ch ? tierBySlug(ch.tier) : TIERS.evil;
      const toT = schedState.targetTier ? tierBySlug(schedState.targetTier) : null;

      // Preview cascade count if unlocking Evil -> Nemesis
      const cascadePreview = (ch && schedState.mode === "unlock" && schedState.cascade !== "single")
        ? computeAdvancePlan(state.chapters, { mode: schedState.cascade === "all" ? "all" : "paid", steps: 1 })
        : null;

      openModal(`
        <div class="modal-head">
          <h2>Schedule a release</h2>
          <button type="button" class="icon-btn" id="modal-close" aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="modal-body">
          <div class="seg-pills" style="justify-self:start;">
            <button type="button" class="seg-pill${schedState.mode === "unlock" ? " is-active" : ""}" data-sc-mode="unlock">Unlock an existing chapter</button>
            <button type="button" class="seg-pill${schedState.mode === "publish" ? " is-active" : ""}" data-sc-mode="publish">Publish a draft (${drafts.length})</button>
          </div>

          ${!ch ? `
            <div style="padding:18px;border-radius:var(--r-md);background:var(--elev-1);border:1px solid var(--line);color:var(--muted);font-size:13px;">
              ${schedState.mode === "unlock"
                ? "No published chapters have a lower audience left to unlock."
                : "There are no unpublished drafts ready to schedule."}
            </div>
          ` : `
            <div class="field-group">
              <label class="field-label" for="sc-chapter">Chapter</label>
              <select id="sc-chapter" class="text-input">
                ${pool.map((item) => `
                  <option value="${esc(item.id)}"${item.id === ch.id ? " selected" : ""}>
                    Ch. ${esc(item.displayNum)} · ${esc(displayTitleForRow(item))} (${esc(tierBySlug(item.tier).short)})
                  </option>
                `).join("")}
              </select>
            </div>

            <div class="sched-flow">
              <div class="sched-flow-node">
                <span style="font-size:11px;color:var(--muted);">${schedState.mode === "publish" ? "Current state" : "Current access"}</span>
                <span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;color:${fromT.color};">
                  <span class="dot-inline" style="background:${fromT.color};width:8px;height:8px;"></span>
                  ${schedState.mode === "publish" ? "Draft" : esc(fromT.label)}
                </span>
              </div>
              <div class="sched-flow-arrow">${ICONS.arrowRight}</div>
              <div class="sched-flow-node">
                <span style="font-size:11px;color:var(--muted);">Make available to</span>
                <select id="sc-target" class="compact-select" style="color:${toT ? toT.color : "var(--text)"};font-weight:700;">
                  ${targetOptions.map((slug) => `<option value="${slug}"${slug === schedState.targetTier ? " selected" : ""}>${esc(tierBySlug(slug).label)}</option>`).join("")}
                </select>
              </div>
            </div>

            <div class="field-group">
              <div class="field-grid-2">
                <div class="field-group">
                  <label class="field-label" for="sc-date">Release date</label>
                  <input type="date" id="sc-date" class="text-input" value="${esc(schedState.date)}">
                </div>
                <div class="field-group">
                  <label class="field-label" for="sc-time">Time</label>
                  <input type="time" id="sc-time" class="text-input" value="${esc(schedState.time)}">
                </div>
              </div>
              <div class="preset-row">
                ${Object.entries(presetDates).map(([k, p]) => `
                  <button type="button" class="preset-chip${schedState.preset === k ? " is-active" : ""}" data-sc-preset="${k}">${p.label}</button>
                `).join("")}
              </div>
              <span class="tz-note">India Standard Time · ${presetDates[schedState.preset] ? presetDates[schedState.preset].rel : "Custom schedule"}</span>
            </div>

            ${schedState.mode === "unlock" ? `
              <div class="field-group">
                <span class="field-label">Also advance</span>
                <div class="radio-stack">
                  <label class="radio-row${schedState.cascade === "single" ? " is-selected" : ""}">
                    <input type="radio" name="sc-cas" value="single" ${schedState.cascade === "single" ? "checked" : ""}>
                    <span>This chapter only</span>
                  </label>
                  <label class="radio-row${schedState.cascade === "paid" ? " is-selected" : ""}">
                    <input type="radio" name="sc-cas" value="paid" ${schedState.cascade === "paid" ? "checked" : ""}>
                    <span>All lower paid tiers <span class="menu-sub">Keeps Tyrant and Licker moving in step</span></span>
                  </label>
                  <label class="radio-row${schedState.cascade === "all" ? " is-selected" : ""}">
                    <input type="radio" name="sc-cas" value="all" ${schedState.cascade === "all" ? "checked" : ""}>
                    <span>Everyone, including free readers</span>
                  </label>
                </div>
                ${cascadePreview && cascadePreview.movements.length > 1
                  ? `<span class="tz-note" style="color:var(--text-soft);">Would move ${cascadePreview.movements.length} chapters together: ${cascadePreview.movements.map((m) => `Ch. ${m.num} → ${tierBySlug(m.to).short}`).join(" · ")}</span>`
                  : ""}
              </div>
            ` : ""}

            <div style="display:grid;gap:8px;">
              <label class="check-line">
                <input type="checkbox" id="sc-cd" ${schedState.showCountdown ? "checked" : ""}>
                <span>Show readers an unlock countdown</span>
              </label>
              <label class="check-line">
                <input type="checkbox" id="sc-dc" ${schedState.announceDiscord ? "checked" : ""}>
                <span>Announce on Discord when released</span>
              </label>
            </div>
          `}
        </div>
        <div class="modal-foot">
          ${ch && ch.schedule ? `<button type="button" class="btn-danger btn-sm" id="sc-remove">Remove schedule</button>` : `<span></span>`}
          <div class="modal-foot-right">
            <button type="button" class="btn-ghost" id="sc-cancel">Cancel</button>
            <button type="button" class="btn-primary" id="sc-save" ${canSubmit ? "" : "disabled"}>Schedule release</button>
          </div>
        </div>
      `);

      document.getElementById("modal-close").addEventListener("click", closeModal);
      document.getElementById("sc-cancel").addEventListener("click", closeModal);
      document.querySelectorAll("[data-sc-mode]").forEach((b) => {
        b.addEventListener("click", () => {
          schedState.mode = b.getAttribute("data-sc-mode");
          schedState.chId = "";
          schedState.targetTier = null;
          render();
        });
      });

      const chSel = document.getElementById("sc-chapter");
      if (chSel) chSel.addEventListener("change", () => { schedState.chId = chSel.value; schedState.targetTier = null; render(); });
      const tSel = document.getElementById("sc-target");
      if (tSel) tSel.addEventListener("change", () => { schedState.targetTier = tSel.value; render(); });
      document.querySelectorAll("[data-sc-preset]").forEach((p) => {
        p.addEventListener("click", () => {
          const k = p.getAttribute("data-sc-preset");
          schedState.preset = k;
          schedState.date = presetDates[k].date;
          render();
        });
      });
      document.querySelectorAll('input[name="sc-cas"]').forEach((r) => {
        r.addEventListener("change", () => { schedState.cascade = r.value; render(); });
      });

      const rem = document.getElementById("sc-remove");
      if (rem && ch) {
        rem.addEventListener("click", () => {
          ch.schedule = null;
          closeModal();
          showToast(`Removed schedule for Chapter ${ch.displayNum}.`, "warn");
          renderAll();
        });
      }

      document.getElementById("sc-save").addEventListener("click", () => {
        if (!ch || !schedState.targetTier) return;
        const p = presetDates[schedState.preset] || { label: schedState.date, countdown: "2d" };
        ch.schedule = {
          target: schedState.targetTier,
          dateLabel: `${p.label}, ${schedState.time} IST`,
          countdown: p.countdown,
          cascade: schedState.cascade,
          showCountdown: document.getElementById("sc-cd").checked,
          announceDiscord: document.getElementById("sc-dc").checked
        };
        closeModal();
        showToast(`Scheduled Chapter ${ch.displayNum} → ${tierBySlug(schedState.targetTier).label} (${p.label}).`, "good");
        renderAll();
      });
    }

    render();
  }

  /* --------------------------------------------------------------------------
     16. CHRONOLOGICAL OVERLAY "RELEASE HISTORY" TIMELINE DRAWER
     -------------------------------------------------------------------------- */
  function toggleHistoryDrawer(open) {
    state.historyOpen = open;
    const bd = document.getElementById("history-backdrop");
    const dr = document.getElementById("history-drawer");
    bd.hidden = !open;
    dr.hidden = !open;
    if (open) renderHistoryDrawer();
  }

  function buildAudienceGainMap(entries) {
    // Combines gains per individually selected event (handles non-consecutive selections cleanly!)
    const order = ["evil", "nemesis", "tyrant", "licker", "pass", "public"];
    const map = {};
    for (const slug of order) map[slug] = [];
    for (const entry of entries) {
      if (entry.reversed) continue;
      for (const mv of entry.moves) {
        for (const aud of mv.gainedBy) {
          if (!map[aud]) map[aud] = [];
          if (!map[aud].includes(mv.num)) map[aud].push(mv.num);
        }
      }
    }
    const clean = {};
    for (const slug of order) {
      if (map[slug].length) clean[slug] = map[slug];
    }
    return clean;
  }

  function copyCombinedUpdate(entries, mode) {
    let lines = [];
    if (mode === "audience") {
      const grouped = buildAudienceGainMap(entries);
      lines.push("Chapter Release Update:");
      for (const [slug, nums] of Object.entries(grouped)) {
        lines.push(`• ${tierBySlug(slug).label}: ${nums.map((n) => "Ch. " + n).join(", ")}`);
      }
    } else {
      const seen = new Map();
      for (const entry of entries) {
        if (entry.reversed) continue;
        for (const mv of entry.moves) {
          seen.set(mv.num, mv);
        }
      }
      lines.push("Chapters Updated:");
      for (const mv of seen.values()) {
        lines.push(`• Ch. ${mv.num} (${mv.title}) — ${tierBySlug(mv.to).label}`);
      }
    }
    const text = lines.join("\n");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    showToast(`Copied update (${mode === "audience" ? "By audience" : "By chapter"}) to clipboard.`, "good");
  }

  function reverseReleaseEntry(entryId) {
    const entry = state.history.find((h) => h.id === entryId);
    if (!entry || entry.reversed) return;
    for (const mv of entry.moves) {
      const ch = state.chapters.find((c) => c.id === mv.chId);
      if (!ch) continue;
      if (mv.from === null) ch.isPublished = false;
      else ch.tier = mv.from;
      ch.updated = "just now";
    }
    entry.reversed = true;
    entry.reversedTime = "Just now";
    entry.reversedNote = "Reversed just now";
    entry.discord = "Retracted";
    state.selectedHistoryIds.delete(entry.id);
    showToast(`Reversed "${entry.title}" and restored prior chapter access.`, "warn");
    renderAll();
    if (state.historyOpen) renderHistoryDrawer();
  }

  function renderHistoryDrawer() {
    const dr = document.getElementById("history-drawer");
    const unposted = state.history.filter((h) => !h.posted && !h.reversed);
    const scheduled = state.chapters.filter((c) => !!c.schedule);

    const visibleEntries = state.historyTab === "unposted"
      ? unposted
      : state.history;

    // Group by dayGroup
    const groups = new Map();
    for (const entry of visibleEntries) {
      if (!groups.has(entry.dayGroup)) groups.set(entry.dayGroup, []);
      groups.get(entry.dayGroup).push(entry);
    }

    const latestActiveId = (state.history.find((h) => !h.reversed) || {}).id;

    let bodyHtml = "";
    if (state.historyTab === "scheduled") {
      bodyHtml = scheduled.length
        ? `<div class="timeline-day">
            <div class="timeline-day-label">Upcoming</div>
            <div class="timeline-list">
              ${scheduled.map((ch) => {
                const toT = tierBySlug(ch.schedule.target);
                return `
                  <div class="timeline-entry">
                    <div class="timeline-entry-top">
                      <span class="timeline-time">${esc(ch.schedule.dateLabel)}</span>
                      <span class="timeline-status">In ${esc(ch.schedule.countdown)}</span>
                    </div>
                    <div class="timeline-title">Ch. ${esc(ch.displayNum)} · ${esc(displayTitleForRow(ch))}</div>
                    <div class="timeline-move-row">
                      <span style="color:${tierBySlug(ch.tier).color};">${esc(tierBySlug(ch.tier).short)}</span>
                      <span>→</span>
                      <span style="color:${toT.color};">${esc(toT.short)}</span>
                    </div>
                    <div class="timeline-foot">
                      <span>${ch.schedule.cascade === "single" ? "This chapter only" : ch.schedule.cascade === "paid" ? "Also advances paid tiers" : "Also advances everyone"}</span>
                      <button type="button" class="prog-inline-link" data-edit-sched="${esc(ch.id)}">Edit</button>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>`
        : `<div style="padding:28px 8px;text-align:center;color:var(--muted);font-size:13px;">No releases scheduled · <button type="button" class="prog-inline-link" id="hist-sched-new">Schedule next</button></div>`;
    } else {
      bodyHtml = [...groups.entries()].map(([day, items]) => `
        <div class="timeline-day">
          <div class="timeline-day-label">${esc(day)}</div>
          <div class="timeline-list">
            ${items.map((entry) => {
              const isSel = state.selectedHistoryIds.has(entry.id);
              const isExpanded = state.expandedReversedIds.has(entry.id);
              const statusEl = entry.reversed
                ? `<span class="timeline-status is-reversed">Reversed</span>`
                : entry.posted
                  ? `<span class="timeline-status is-posted">Posted</span>`
                  : `<span class="timeline-status">Not posted</span>`;

              const movesHtml = (!entry.reversed || isExpanded)
                ? `<div class="timeline-moves">
                    ${entry.moves.map((m) => `
                      <div class="timeline-move-row">
                        <span style="min-width:28px;color:var(--text);">${esc(m.num)}</span>
                        <span style="color:${m.from ? tierBySlug(m.from).color : "var(--muted)"};">${m.from ? esc(tierBySlug(m.from).short) : "Draft"}</span>
                        <span style="color:var(--muted);">→</span>
                        <span style="color:${tierBySlug(m.to).color};">${esc(tierBySlug(m.to).short)}</span>
                      </div>
                    `).join("")}
                  </div>`
                : `<div style="font-size:12px;color:var(--muted);">Released at ${esc(entry.time)} · ${esc(entry.reversedNote || "Reversed")}</div>`;

              return `
                <div class="timeline-entry${entry.reversed ? " is-reversed" : ""}${isSel ? " is-selected" : ""}">
                  <div class="timeline-entry-top">
                    <div class="timeline-entry-left">
                      ${!entry.reversed ? `<input type="checkbox" class="ch-check" data-hist-check="${esc(entry.id)}" ${isSel ? "checked" : ""} aria-label="Select release">` : ""}
                      <span class="timeline-time">${esc(entry.time)}</span>
                    </div>
                    ${statusEl}
                  </div>
                  <div class="timeline-title">${esc(entry.title)}</div>
                  ${movesHtml}
                  <div class="timeline-foot">
                    <span>Discord: ${esc(entry.discord)}</span>
                    <div style="display:flex;gap:10px;">
                      ${entry.reversed
                        ? `<button type="button" class="prog-inline-link" data-hist-expand="${esc(entry.id)}">${isExpanded ? "Hide details" : "View details"}</button>`
                        : (entry.id === latestActiveId ? `<button type="button" class="prog-inline-link" style="color:#fda4af;" data-hist-undo="${esc(entry.id)}">Undo</button>` : "")}
                    </div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `).join("");
    }

    const selEntries = state.history.filter((h) => state.selectedHistoryIds.has(h.id) && !h.reversed);
    const totalMoved = selEntries.reduce((sum, e) => sum + e.moves.length, 0);

    dr.innerHTML = `
      <div class="drawer-head">
        <h2>Release history</h2>
        <button type="button" class="icon-btn" id="drawer-close" aria-label="Close release history">${ICONS.close}</button>
      </div>
      <div class="drawer-tabs">
        <div class="seg-pills">
          <button type="button" class="seg-pill${state.historyTab === "all" ? " is-active" : ""}" data-htab="all">All releases</button>
          <button type="button" class="seg-pill${state.historyTab === "unposted" ? " is-active" : ""}" data-htab="unposted">Unposted${unposted.length ? ` (${unposted.length})` : ""}</button>
          <button type="button" class="seg-pill${state.historyTab === "scheduled" ? " is-active" : ""}" data-htab="scheduled">Scheduled${scheduled.length ? ` (${scheduled.length})` : ""}</button>
        </div>
        ${state.historyTab !== "scheduled" && unposted.length ? `<button type="button" class="prog-inline-link" id="hist-sel-unposted">Select unposted</button>` : ""}
      </div>
      <div class="drawer-body">${bodyHtml}</div>
      <div class="drawer-sticky-bar" ${selEntries.length === 0 ? "hidden" : ""}>
        <div class="drawer-sticky-top">
          <span>${selEntries.length} ${selEntries.length === 1 ? "release" : "releases"} selected · ${totalMoved} chapters</span>
          <button type="button" class="prog-inline-link" id="hist-clear-sel">Clear</button>
        </div>
        <div class="drawer-sticky-actions">
          <button type="button" class="btn-primary btn-sm" id="hist-copy-menu">${ICONS.copy} Copy update ${ICONS.chevronDown}</button>
          <button type="button" class="btn-secondary btn-sm" id="hist-mark-posted">${ICONS.check} Mark posted</button>
        </div>
      </div>
    `;

    document.getElementById("drawer-close").addEventListener("click", () => toggleHistoryDrawer(false));
    dr.querySelectorAll("[data-htab]").forEach((b) => {
      b.addEventListener("click", () => { state.historyTab = b.getAttribute("data-htab"); renderHistoryDrawer(); });
    });

    const selUnp = document.getElementById("hist-sel-unposted");
    if (selUnp) {
      selUnp.addEventListener("click", () => {
        unposted.forEach((h) => state.selectedHistoryIds.add(h.id));
        renderHistoryDrawer();
      });
    }

    dr.querySelectorAll("[data-hist-check]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = cb.getAttribute("data-hist-check");
        if (cb.checked) state.selectedHistoryIds.add(id);
        else state.selectedHistoryIds.delete(id);
        renderHistoryDrawer();
      });
    });

    dr.querySelectorAll("[data-hist-expand]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-hist-expand");
        if (state.expandedReversedIds.has(id)) state.expandedReversedIds.delete(id);
        else state.expandedReversedIds.add(id);
        renderHistoryDrawer();
      });
    });

    dr.querySelectorAll("[data-hist-undo]").forEach((btn) => {
      btn.addEventListener("click", () => reverseReleaseEntry(btn.getAttribute("data-hist-undo")));
    });

    dr.querySelectorAll("[data-edit-sched]").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleHistoryDrawer(false);
        openScheduleModal(btn.getAttribute("data-edit-sched"));
      });
    });

    const newSched = document.getElementById("hist-sched-new");
    if (newSched) {
      newSched.addEventListener("click", () => { toggleHistoryDrawer(false); openScheduleModal(null); });
    }

    const clearSel = document.getElementById("hist-clear-sel");
    if (clearSel) clearSel.addEventListener("click", () => { state.selectedHistoryIds.clear(); renderHistoryDrawer(); });

    const markPosted = document.getElementById("hist-mark-posted");
    if (markPosted) {
      markPosted.addEventListener("click", () => {
        selEntries.forEach((e) => { e.posted = true; });
        state.selectedHistoryIds.clear();
        showToast(`Marked ${selEntries.length} ${selEntries.length === 1 ? "release" : "releases"} as posted.`, "good");
        renderProgression();
        renderHistoryDrawer();
      });
    }

    const copyBtn = document.getElementById("hist-copy-menu");
    if (copyBtn) {
      copyBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        clearPopovers();
        const menu = document.createElement("div");
        menu.className = "floating-menu";
        menu.innerHTML = `
          <button type="button" class="menu-item" data-copy-fmt="audience">
            <span><strong>By audience</strong><span class="menu-sub">What each membership tier received</span></span>
          </button>
          <button type="button" class="menu-item" data-copy-fmt="chapter">
            <span><strong>By chapter</strong><span class="menu-sub">Minimum access required for each chapter</span></span>
          </button>
        `;
        document.getElementById("popover-layer").appendChild(menu);
        const r = copyBtn.getBoundingClientRect();
        positionPopover(menu, r.left, r.top - 104);
        menu.querySelectorAll("[data-copy-fmt]").forEach((b) => {
          b.addEventListener("click", () => {
            clearPopovers();
            copyCombinedUpdate(selEntries, b.getAttribute("data-copy-fmt"));
          });
        });
      });
    }
  }

  /* --------------------------------------------------------------------------
     17. REARRANGE MODE & "MOVE CHAPTER TO…" MODAL
     -------------------------------------------------------------------------- */
  function enterArrangeMode() {
    state.arranging = true;
    state.filter = "all";
    state.tierFilter = null;
    state.search = "";
    state.arrangeDraft = JSON.parse(JSON.stringify(state.chapters)).sort((a, b) => a.pos - b.pos);
    state.arrangeUndoStack = [];
    state.arrangeRedoStack = [];
    renderAll();
  }

  function exitArrangeMode(commit) {
    if (commit && state.arrangeDraft) {
      state.chapters = state.arrangeDraft;
    }
    state.arranging = false;
    state.arrangeDraft = null;
    state.arrangeUndoStack = [];
    state.arrangeRedoStack = [];
    renderAll();
  }

  function pushArrangeSnapshot() {
    state.arrangeUndoStack.push(JSON.parse(JSON.stringify(state.arrangeDraft)));
    state.arrangeRedoStack = [];
  }

  function wireArrangeInteractions(host) {
    let draggedId = null;
    host.querySelectorAll(".ch-row").forEach((row) => {
      const id = row.getAttribute("data-ch-id");
      row.addEventListener("dragstart", () => {
        draggedId = id;
        row.classList.add("is-dragging");
      });
      row.addEventListener("dragend", () => {
        draggedId = null;
        host.querySelectorAll(".ch-row").forEach((r) => r.classList.remove("is-dragging", "is-drop-above", "is-drop-below"));
      });
      row.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (!draggedId || draggedId === id) return;
        const rect = row.getBoundingClientRect();
        const above = e.clientY < rect.top + rect.height / 2;
        row.classList.toggle("is-drop-above", above);
        row.classList.toggle("is-drop-below", !above);
      });
      row.addEventListener("dragleave", () => {
        row.classList.remove("is-drop-above", "is-drop-below");
      });
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        if (!draggedId || draggedId === id) return;
        const rect = row.getBoundingClientRect();
        const above = e.clientY < rect.top + rect.height / 2;
        pushArrangeSnapshot();
        const list = state.arrangeDraft;
        const fromIdx = list.findIndex((c) => c.id === draggedId);
        const [moved] = list.splice(fromIdx, 1);
        let toIdx = list.findIndex((c) => c.id === id);
        if (!above) toIdx += 1;
        list.splice(toIdx, 0, moved);
        renormalizePositions(list);
        renderAll();
      });
    });

    host.querySelectorAll("[data-arr-up]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-arr-up");
        const list = state.arrangeDraft;
        const idx = list.findIndex((c) => c.id === id);
        if (idx <= 0) return;
        pushArrangeSnapshot();
        [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
        renormalizePositions(list);
        renderAll();
      });
    });
    host.querySelectorAll("[data-arr-down]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-arr-down");
        const list = state.arrangeDraft;
        const idx = list.findIndex((c) => c.id === id);
        if (idx < 0 || idx >= list.length - 1) return;
        pushArrangeSnapshot();
        [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
        renormalizePositions(list);
        renderAll();
      });
    });
  }

  function openSaveArrangementModal() {
    let numbering = "preserve";
    openModal(`
      <div class="modal-head">
        <h2>Save chapter arrangement</h2>
        <button type="button" class="icon-btn" id="modal-close" aria-label="Close">${ICONS.close}</button>
      </div>
      <div class="modal-body">
        <div style="font-size:13px;color:var(--text-soft);">
          ${state.arrangeUndoStack.length} ${state.arrangeUndoStack.length === 1 ? "move" : "moves"} staged. Chapter access, comments, links, and authored titles remain untouched.
        </div>
        <div class="radio-stack">
          <label class="radio-row is-selected" data-num-opt="preserve">
            <input type="radio" name="arr-num" value="preserve" checked>
            <span><strong>Preserve existing chapter numbers</strong><span class="menu-sub">Only updates reading sequence (recommended for published chapters).</span></span>
          </label>
          <label class="radio-row" data-num-opt="renumber">
            <input type="radio" name="arr-num" value="renumber">
            <span><strong>Renumber displayed chapter numbers sequentially</strong><span class="menu-sub">Updates display numbers from Ch. 93 onward without rewriting titles.</span></span>
          </label>
        </div>
      </div>
      <div class="modal-foot">
        <div class="modal-foot-right">
          <button type="button" class="btn-ghost" id="arr-m-cancel">Cancel</button>
          <button type="button" class="btn-primary" id="arr-m-save">Save order</button>
        </div>
      </div>
    `, true);

    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.getElementById("arr-m-cancel").addEventListener("click", closeModal);
    document.querySelectorAll('input[name="arr-num"]').forEach((r) => {
      r.addEventListener("change", () => {
        numbering = r.value;
        document.querySelectorAll("[data-num-opt]").forEach((row) => {
          row.classList.toggle("is-selected", row.getAttribute("data-num-opt") === numbering);
        });
      });
    });
    document.getElementById("arr-m-save").addEventListener("click", () => {
      if (numbering === "renumber" && state.arrangeDraft) {
        let seq = 93;
        state.arrangeDraft.forEach((c) => {
          if (c.pos >= 81) c.displayNum = String(seq++);
        });
      }
      closeModal();
      exitArrangeMode(true);
      showToast("Chapter arrangement saved without changing access.", "good");
    });
  }

  function openMoveToModal(movingList) {
    const movingIds = new Set(movingList.map((c) => c.id));
    const targets = state.chapters
      .filter((c) => !movingIds.has(c.id))
      .sort((a, b) => b.pos - a.pos);

    const heading = movingList.length === 1
      ? `Move Chapter ${movingList[0].displayNum}`
      : `Move ${movingList.length} chapters together`;

    openModal(`
      <div class="modal-head">
        <h2>${esc(heading)}</h2>
        <button type="button" class="icon-btn" id="modal-close" aria-label="Close">${ICONS.close}</button>
      </div>
      <div class="modal-body">
        <div class="radio-stack">
          <label class="radio-row is-selected"><input type="radio" name="mv-pos" value="before" checked><span>Before destination chapter</span></label>
          <label class="radio-row"><input type="radio" name="mv-pos" value="after"><span>After destination chapter</span></label>
        </div>
        <div class="field-group">
          <label class="field-label" for="mv-dest">Destination chapter</label>
          <select id="mv-dest" class="text-input">
            ${targets.map((t) => `<option value="${esc(t.id)}">Ch. ${esc(t.displayNum)} · ${esc(displayTitleForRow(t))}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="modal-foot">
        <div class="modal-foot-right">
          <button type="button" class="btn-ghost" id="mv-cancel">Cancel</button>
          <button type="button" class="btn-primary" id="mv-apply">Move</button>
        </div>
      </div>
    `, true);

    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.getElementById("mv-cancel").addEventListener("click", closeModal);
    document.getElementById("mv-apply").addEventListener("click", () => {
      const mode = document.querySelector('input[name="mv-pos"]:checked').value;
      const destId = document.getElementById("mv-dest").value;
      const remaining = state.chapters.filter((c) => !movingIds.has(c.id)).sort((a, b) => a.pos - b.pos);
      const movingSorted = [...movingList].sort((a, b) => a.pos - b.pos);
      let idx = remaining.findIndex((c) => c.id === destId);
      if (mode === "after") idx += 1;
      remaining.splice(idx, 0, ...movingSorted);
      renormalizePositions(remaining);
      state.chapters = remaining;
      state.selectedIds.clear();
      closeModal();
      showToast(`Moved ${movingList.length} ${movingList.length === 1 ? "chapter" : "chapters"} (access unchanged).`, "good");
      renderAll();
    });
  }

  /* --------------------------------------------------------------------------
     18. GLOBAL BOOTSTRAP & EVENT WIRING
     -------------------------------------------------------------------------- */
  function renderAll() {
    renderProgression();
    renderToolbar();
    renderChapterList();
  }

  document.getElementById("btn-new-chapter").addEventListener("click", () => {
    const maxPos = Math.max(...state.chapters.map((c) => c.pos));
    const num = String(state.nextIdSeq++);
    state.chapters.push({
      id: "ch-draft-" + num,
      pos: maxPos + 1,
      displayNum: num,
      title: "Untitled chapter",
      tier: "evil",
      isPublished: false,
      isNsfw: false,
      isFixed: false,
      words: 0,
      updated: "just now",
      updatedTs: Date.now(),
      note: "New draft — starts dormant until published"
    });
    showToast(`Created dormant draft Chapter ${num} (Resident Evil).`, "good");
    renderAll();
  });

  document.getElementById("proto-reset-btn").addEventListener("click", () => {
    state = createInitialState();
    clearPopovers();
    closeModal();
    toggleHistoryDrawer(false);
    showToast("Prototype reset to initial staging distribution.", "good");
    renderAll();
  });

  document.getElementById("history-backdrop").addEventListener("click", () => toggleHistoryDrawer(false));

  document.querySelectorAll("[data-demo-toast]").forEach((btn) => {
    btn.addEventListener("click", () => showToast(btn.getAttribute("data-demo-toast")));
  });

  document.addEventListener("click", (e) => {
    const layer = document.getElementById("popover-layer");
    if (!layer.children.length) return;
    if (layer.contains(e.target)) return;
    if (e.target.closest(".tier-slider-cell.is-pending-confirm")) return;
    if (state.dragPreview) {
      state.dragPreview = null;
      renderAll();
    }
    clearPopovers();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!document.getElementById("modal-backdrop").hidden) closeModal();
      else if (state.historyOpen) toggleHistoryDrawer(false);
      else if (document.getElementById("popover-layer").children.length) {
        if (state.dragPreview) {
          state.dragPreview = null;
          renderAll();
        }
        clearPopovers();
      }
    }
  });

  renderAll();
})();

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../js/subscription/utils.js"), "utf8");
const accessCode = source.slice(source.indexOf("function chapterResolved("), source.indexOf("/* ============ icons ============ */"));
const authSource = fs.readFileSync(path.join(__dirname, "../js/subscription/auth.js"), "utf8");
const entitlementCode = authSource.slice(authSource.indexOf("function activeEntitlements("), authSource.indexOf("function entitlementLevel("));

function resolved(ch, persona) {
  const context = { persona: () => persona, store: { grantedKey:false }, PERSONA_ACCESS:{}, D:{ KEY_REASONS:{} } };
  vm.createContext(context);
  vm.runInContext(`${accessCode}\nresult = chapterResolved(chapter);`, Object.assign(context, { chapter:ch }));
  return context.result;
}

test("a lower-tier member cannot see a higher-tier backend chapter as unlocked", () => {
  const result = resolved({ backend:true, can_read_backend:false, access_state_backend:"locked_tier", state:"locked", tier:"Resident Nemesis" }, { signedIn:true, level:10, tierRank:10 });
  assert.equal(result.state, "locked");
});

test("backend catalog grants, free access, and previews remain accurate", () => {
  assert.equal(resolved({ backend:true, can_read_backend:true, access_state_backend:"unlocked", state:"unlocked" }, { level:30 }).state, "unlocked");
  assert.equal(resolved({ backend:true, can_read_backend:true, access_state_backend:"free", state:"free" }, { level:0 }).state, "free");
  assert.equal(resolved({ backend:true, can_read_backend:false, access_state_backend:"early_access", state:"preview" }, { level:10 }).state, "preview");
});

test("expired status-active entitlement is not treated as current access", () => {
  const context = { authState:{ entitlements:[
    { status:"active", is_active:false, valid_until:"2026-10-12T04:57:29Z" },
    { status:"active", valid_until:"2020-01-01T00:00:00Z" },
    { status:"active", is_active:true, valid_until:"2999-01-01T00:00:00Z" }
  ] } };
  vm.createContext(context);
  vm.runInContext(`${entitlementCode}\nresult = activeEntitlements();`, context);
  assert.equal(context.result.length, 1);
});

const backendSource = fs.readFileSync(path.join(__dirname, "../js/subscription/backend.js"), "utf8");
const storyReaderSource = fs.readFileSync(path.join(__dirname, "../js/subscription/views/story-reader.js"), "utf8");
const accountAccessSource = fs.readFileSync(path.join(__dirname, "../js/subscription/views/account-access.js"), "utf8");

function loadUtilsHelpers(extra = {}) {
  const smallHelpers = source.slice(
    source.indexOf("/* ============ small helpers ============ */"),
    source.indexOf("function setStoryAccent(")
  );
  const ctx = Object.assign({
    esc: s => String(s ?? ""),
    I: { clock: "<svg/>" },
    persona: () => ({ level: 0, tierRank: 0, signedIn: false }),
    store: { grantedKey: false },
    D: { KEY_REASONS: {} },
    providerAccessStatus: () => null,
  }, extra);
  vm.createContext(ctx);
  vm.runInContext(`${accessCode}\n${smallHelpers}`, ctx);
  return ctx;
}

test("daysUntil uses real Date.now() instead of hardcoded 2026-06-24", () => {
  assert.equal(source.includes("2026-06-24"), false, "hardcoded 2026-06-24 date bug must be removed");
  const ctx = loadUtilsHelpers();
  const threeDaysFromNow = new Date(Date.now() + 3 * 86400000).toISOString();
  const days = ctx.daysUntil(threeDaysFromNow);
  assert.equal(days, 3);
  const past = new Date(Date.now() - 5 * 86400000).toISOString();
  assert.equal(ctx.daysUntil(past), 0);
});

test("personalized chapterUnlockCountdown distinguishes Evil, Nemesis, Tyrant, Licker, Mature Pass, and Guest", () => {
  const ctx = loadUtilsHelpers();
  const nowMs = Date.UTC(2026, 11, 21, 12, 0, 0);
  const in2d4h = new Date(nowMs + (2 * 24 + 4) * 3600 * 1000).toISOString();
  const in42m = new Date(nowMs + (42 * 60 + 15) * 1000).toISOString();
  const past = new Date(nowMs - 60000).toISOString();

  // Evil (40) chapter scheduled to drop to Resident Nemesis (30)
  const evilToNemesis = {
    id: "ch-108",
    is_nsfw: false,
    can_read_backend: false,
    required_tier_rank: 40,
    next_unlock_at: in2d4h,
    next_unlock_tier_id: "tier-nemesis",
    next_unlock_tier_name: "Resident Nemesis",
    next_unlock_tier_rank: 30,
  };

  // Evil (40) already has access -> null
  assert.equal(ctx.chapterUnlockCountdown(evilToNemesis, 40, nowMs), null);
  assert.equal(ctx.chapterUnlockCountdown({ ...evilToNemesis, can_read_backend: true }, 30, nowMs), null);

  // Nemesis (30) gets personalized countdown!
  const nemesisCd = ctx.chapterUnlockCountdown(evilToNemesis, 30, nowMs);
  assert.equal(nemesisCd.personal, true);
  assert.equal(nemesisCd.underOneHour, false);
  assert.equal(nemesisCd.label, "Unlocks for you in 2d 4h");

  // Nemesis with < 1h remaining shows minutes & seconds + underOneHour = true
  const nemesisSoon = ctx.chapterUnlockCountdown({ ...evilToNemesis, next_unlock_at: in42m }, 30, nowMs);
  assert.equal(nemesisSoon.personal, true);
  assert.equal(nemesisSoon.underOneHour, true);
  assert.equal(nemesisSoon.label, "Unlocks for you in 42m 15s");

  // Tyrant (20), Licker (10), Guest (0) get informational-only label (NEVER "Unlocks for you")
  for (const rank of [20, 10, 5, 0]) {
    const cd = ctx.chapterUnlockCountdown(evilToNemesis, rank, nowMs);
    assert.equal(cd.personal, false);
    assert.ok(cd.label.startsWith("Drops to Resident Nemesis · "), `unexpected label for rank ${rank}: ${cd.label}`);
    assert.ok(!cd.label.includes("Unlocks for you"));
  }

  // Regular Licker -> Public (rank 0) drop is personal for Guest (0)
  const lickerToPublic = {
    id: "ch-96",
    is_nsfw: false,
    can_read_backend: false,
    required_tier_rank: 10,
    next_unlock_at: in2d4h,
    next_unlock_tier_id: null,
    next_unlock_tier_name: "Public",
    next_unlock_tier_rank: 0,
  };
  assert.equal(ctx.chapterUnlockCountdown(lickerToPublic, 0, nowMs).personal, true);
  assert.equal(ctx.chapterUnlockCountdown(lickerToPublic, 10, nowMs), null);

  // Mature Licker -> Mature Access Pass (rank 5) is personal for Pass (5), informational for Guest (0)
  const matureToPass = {
    id: "ch-94",
    is_nsfw: true,
    can_read_backend: false,
    required_tier_rank: 10,
    next_unlock_at: in2d4h,
    next_unlock_tier_id: "tier-pass",
    next_unlock_tier_name: "Mature Access Pass",
    next_unlock_tier_rank: 5,
  };
  assert.equal(ctx.chapterUnlockCountdown(matureToPass, 5, nowMs).personal, true);
  assert.equal(ctx.chapterUnlockCountdown(matureToPass, 0, nowMs).personal, false);
  assert.ok(ctx.chapterUnlockCountdown(matureToPass, 0, nowMs).label.startsWith("Drops to Mature Access Pass · "));

  // Past unlock timestamp -> null
  assert.equal(ctx.chapterUnlockCountdown({ ...evilToNemesis, next_unlock_at: past }, 30, nowMs), null);
});

test("temporarily_unavailable state is handled cleanly without misleading membership errors", async () => {
  const ctx = loadUtilsHelpers();
  const withdrawnCh = {
    backend: true,
    can_read_backend: false,
    access_state_backend: "temporarily_unavailable",
    state: "temporarily_unavailable",
  };
  const resolvedState = ctx.chapterResolved(withdrawnCh);
  assert.equal(resolvedState.state, "temporarily_unavailable");
  assert.equal(ctx.isReadable(resolvedState), false);
  assert.equal(ctx.reasonFor(withdrawnCh, resolvedState), "This chapter is temporarily unavailable.");

  // Verify loadReaderChapterFromBackend handles temporarily_unavailable without refreshing providers
  let providerRefreshes = 0;
  const chapter = { id: "ch-withdrawn", backend: true, state: "unlocked", can_read_backend: true, content: null };
  const loaderCtx = {
    store: {},
    authState: { user: { id: "reader-1" }, entitlements: [] },
    byId: () => ({ ch: chapter }),
    getSupabase: () => ({ rpc() {} }),
    runBackendRequest: async () => [{ id: "ch-withdrawn", access_state: "temporarily_unavailable", can_read: false, title: null, content: null }],
    refreshConnectedProviderAccess: async () => { providerRefreshes += 1; return true; },
    backendStateToAether: row => row.access_state,
    textToBlocks: x => [x],
    backendFriendlyError: e => e,
  };
  vm.createContext(loaderCtx);
  const start = backendSource.indexOf("async function loadReaderChapterFromBackend(");
  const end = backendSource.indexOf("async function incrementChapterViews", start);
  vm.runInContext(backendSource.slice(start, end), loaderCtx);

  const ok = await loaderCtx.loadReaderChapterFromBackend("ch-withdrawn");
  assert.equal(ok, false);
  assert.equal(providerRefreshes, 0, "withdrawn chapter must not trigger provider refresh");
  assert.equal(chapter.state, "temporarily_unavailable");
  assert.equal(chapter.access_state_backend, "temporarily_unavailable");
  assert.equal(chapter.contentError, "This chapter is temporarily unavailable.");
  assert.equal(chapter.contentErrorCode, "temporarily_unavailable");
});

test("zero mature_code_max_chapter coupling and concrete tier labels in backend.js & story-reader.js", () => {
  assert.equal(backendSource.includes("mature_code_max_chapter"), false, "backend.js must not reference mature_code_max_chapter");
  assert.equal(storyReaderSource.includes("mature_code_max_chapter"), false, "story-reader.js must not reference mature_code_max_chapter");

  const start = backendSource.indexOf("function backendStateToAether(");
  const end = backendSource.indexOf("function relativeTime(", start);
  const ctx = {
    estimateReadTime: () => 5,
    textToBlocks: () => [],
    fmtDate: s => s,
    esc: s => s,
  };
  vm.createContext(ctx);
  vm.runInContext(backendSource.slice(start, end), ctx);

  const story = { id: "story-1", slug: "re", arc: "", chapters: [] };
  const maturePassCh = ctx.normalizeBackendChapter({
    id: "ch-93",
    story_id: "story-1",
    title: "Chapter 93",
    chapter_order: 93,
    reading_position: 82,
    display_number: "93",
    release_behavior: "standard",
    is_nsfw: true,
    required_tier_id: "tier-pass",
    required_tier_name: "Mature Access Pass",
    required_tier_slug: "webnovel-pass",
    required_tier_rank: 5,
    access_state: "unlocked",
    can_read: true,
    next_unlock_at: "2026-12-25T12:00:00Z",
    next_unlock_tier_id: "tier-pass",
    next_unlock_tier_name: "Mature Access Pass",
    next_unlock_tier_rank: 5,
  }, story);

  assert.equal(maturePassCh.maturePassWindow, true);
  assert.equal(maturePassCh.reading_position, 82);
  assert.equal(maturePassCh.display_number, "93");
  assert.equal(maturePassCh.release_behavior, "standard");
  assert.equal(maturePassCh.required_tier_slug, "webnovel-pass");
  assert.equal(maturePassCh.required_tier_rank, 5);
  assert.equal(maturePassCh.next_unlock_at, "2026-12-25T12:00:00Z");
  assert.equal(maturePassCh.next_unlock_tier_name, "Mature Access Pass");
  assert.equal(maturePassCh.next_unlock_tier_rank, 5);

  const tyrantLockedCh = ctx.normalizeBackendChapter({
    id: "ch-102",
    story_id: "story-1",
    title: "Chapter 102",
    chapter_order: 102,
    reading_position: 90,
    display_number: "102",
    is_nsfw: false,
    required_tier_id: "tier-tyrant",
    required_tier_name: "Resident Tyrant",
    required_tier_slug: "resident-tyrant",
    required_tier_rank: 20,
    access_state: "locked_tier",
    can_read: false,
  }, story);

  const publicCh = ctx.normalizeBackendChapter({
    id: "ch-1",
    story_id: "story-1",
    title: "Chapter 1",
    chapter_order: 1,
    reading_position: 1,
    display_number: "1",
    is_nsfw: false,
    required_tier_id: null,
    access_state: "free",
    can_read: true,
  }, story);

  story.chapters = [publicCh, maturePassCh, tyrantLockedCh];
  const updates = ctx.buildBackendUpdates([story]);
  const tyrantUpdate = updates.find(u => u.chapter === "ch-102");
  const publicUpdate = updates.find(u => u.chapter === "ch-1");
  assert.equal(tyrantUpdate.note, "Requires Resident Tyrant or higher.");
  assert.equal(publicUpdate.note, "Public — open to all readers.");
  assert.ok(!updates.some(u => /Member access required/i.test(u.note)));
});

test("VIEWS.calendar renders real committed upcoming schedules and honest empty state", () => {
  const calCode = accountAccessSource.slice(
    accountAccessSource.indexOf("VIEWS.calendar ="),
    accountAccessSource.indexOf("/* ============ COLLECTIONS ============ */")
  );
  const futureIso = new Date(Date.now() + 2 * 86400000).toISOString();
  const baseCtx = {
    VIEWS: {},
    D: { STORIES: [] },
    I: { chevR: "", feed: "", play: "", lock: "", clock: "" },
    esc: s => String(s ?? ""),
    fmtDate: () => "Dec 23",
    storyAccentVars: () => "",
    chapterResolved: ch => ({ state: ch.can_read_backend ? "unlocked" : "locked" }),
    isReadable: r => r.state === "unlocked" || r.state === "free",
    formatChapterHeading: ch => ch.title,
    renderUnlockCountdownPill: ch => `<span data-unlock-countdown="1">Drops to ${ch.next_unlock_tier_name}</span>`,
    readerPageHeading: (t, s) => `<h1>${t}</h1><p>${s}</p>`,
    readerEmptyState: (ic, t, d) => `<div class="empty"><h3>${t}</h3><p>${d}</p></div>`,
  };
  vm.createContext(baseCtx);
  vm.runInContext(calCode, baseCtx);

  // Honest empty state when 0 schedules exist
  const emptyHtml = baseCtx.VIEWS.calendar();
  assert.ok(emptyHtml.includes("No upcoming scheduled releases"));

  // Populated calendar when committed future schedules exist
  baseCtx.D.STORIES = [{
    id: "story-1",
    slug: "re",
    title: "Resident Evil",
    chapters: [{
      id: "ch-108",
      title: "Chapter 108",
      reading_position: 96,
      can_read_backend: false,
      is_nsfw: false,
      next_unlock_at: futureIso,
      next_unlock_tier_name: "Resident Nemesis",
      next_unlock_tier_rank: 30,
    }],
  }];
  const populatedHtml = baseCtx.VIEWS.calendar();
  assert.ok(populatedHtml.includes("calendar-schedule-list"));
  assert.ok(populatedHtml.includes("Chapter 108"));
  assert.ok(populatedHtml.includes("Drops to Resident Nemesis"));
});

/* Extracted from js/subscription/aether-app.js. Classic browser script; keep script order in index.html. */
"use strict";

/* ============ ACTIONS ============ */
function toggleFollow(id){ const i=store.followed.indexOf(id); if(i>=0) store.followed.splice(i,1); else store.followed.push(id); saveStore(); toast(store.followed.includes(id)?"Following":"Unfollowed", null, {icon: store.followed.includes(id)?'checkCirc':'bell'}); render({ preserveScroll:true }); }
async function setReaction(chId,k){
  if (!authState.user){ openSheet(sheetPersona); toast("Sign in to react", "Reactions are synced to your reader profile.", {icon:"user", ms:3500}); return; }
  try {
    await saveChapterReaction(chId, k);
    renderReaderOnly();
  } catch (err) {
    toast("Reaction not saved", err.message || "Please try again.", {icon:"alert", kind:"bad"});
  }
}
function toggleBookmark(){ const f=currentChapter; if(!f) return; const id=f.ch.id; const i=store.bookmarks.findIndex(b=>b.chapterId===id); if(i>=0){ store.bookmarks.splice(i,1); toast("Bookmark removed"); } else { store.bookmarks.unshift({chapterId:id, storyId:f.story.id, label:"A passage in "+f.ch.title, when:"just now"}); toast("Bookmarked", f.ch.title, {icon:'bookmarkFill'}); } saveStore(); updateReaderBar(); }
function toggleMarkRead(){ const f=currentChapter; if(!f) return; const id=f.ch.id; store.readMarked[id]=!store.readMarked[id]; saveStore(); if(store.readMarked[id]){ const exists=store.history.find(h=>h.chapterId===id&&h.kind==='completed'); if(!exists) store.history.unshift({chapterId:id, storyId:f.story.id, title:f.ch.title, when:"just now", kind:"completed"}); saveStore(); toast("Marked as read"); } updateReaderBar(); }
function saveQuote(){ const sel=window.getSelection(); const text=sel?sel.toString().trim():""; if(text.length<4){ toast("Select some text first","Highlight a line in the chapter, then save.",{kind:"bad",icon:"quote",ms:3000}); return; } const f=currentChapter; store.quotes.unshift({id:"q"+now(), chapterId:f.ch.id, story:f.story.id, text, when:"just now"}); saveStore(); sel.removeAllRanges(); toast("Quote saved", text.slice(0,50)+(text.length>50?"…":""), {icon:"quoteFill" in I?"quote":"quote"}); }
function rememberReturn(chapterId){
  const targetId = chapterId || currentChapter?.ch?.id || "";
  if(targetId) store.pendingReturn = targetId;
  saveStore();
}
let chapterAccessAttempt = 0;
async function openChapterAccess(chapterId){
  const attempt = ++chapterAccessAttempt;
  const hash = window.location.hash;
  const userId = authState.user?.id;
  const found = byId(chapterId);
  let checkingSheet = null;
  if (found?.ch?.backend && userId && (providerIsConnected("patreon") || providerIsConnected("boosty_discord"))) {
    openSheet(() => `<button class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><div class="reader-loading" role="status"><div class="reader-spinner"></div><h2>Checking your membership</h2><p>We will open the chapter automatically if your current access includes it.</p></div>`);
    checkingSheet = currentSheet;
    try {
      await refreshConnectedProviderAccess({ force:true });
      await refreshBackendChapterAccess();
    } catch (err) { console.warn("Chapter membership check unavailable", err.code || "reader_request_failed"); }
  }
  if (attempt !== chapterAccessAttempt || hash !== window.location.hash || userId !== authState.user?.id) {
    if (checkingSheet && currentSheet === checkingSheet) closeSheet();
    return;
  }
  if (checkingSheet && currentSheet !== checkingSheet) return;
  const current = byId(chapterId);
  if (current && isReadable(chapterResolved(current.ch))) { closeSheet(); nav("/read/" + chapterId); return; }
  rememberReturn(chapterId);
  openSheet(() => sheetLock(chapterId));
}
async function repairReaderAssets(){
  toast("Repairing reader", "Clearing site asset caches and loading a fresh copy. Your sign-in and preferences are preserved.", {icon:"sync", ms:5000});
  try {
    const appBase = new URL(".", window.location.href);
    if ("caches" in window) {
      const names = await window.caches.keys();
      await Promise.all(names.map(async name => {
        const cache = await window.caches.open(name);
        const requests = await cache.keys();
        await Promise.all(requests.map(request => {
          const requestUrl = new URL(request.url);
          return requestUrl.origin === appBase.origin && requestUrl.pathname.startsWith(appBase.pathname)
            ? cache.delete(request)
            : Promise.resolve(false);
        }));
      }));
    }
    if (navigator.serviceWorker?.getRegistrations) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(registration => {
        const scope = new URL(registration.scope);
        return scope.origin === appBase.origin && scope.pathname.startsWith(appBase.pathname)
          ? registration.unregister()
          : Promise.resolve(false);
      }));
    }
  } catch (error) {
    console.warn("Reader asset cache cleanup was only partially available.", error);
  }
  const url = new URL(window.location.href);
  url.searchParams.set("reader_refresh", String(Date.now()));
  window.location.replace(url.toString());
}
async function connectPatreonGo(){
  if (!authState.user){ if (googleEnabled()) await signInWithGoogle("connect-patreon"); else openSheet(sheetPersona); return; }
  try {
    toast("Opening Patreon", "We'll bring you back after checking your membership.", {icon:"sync", ms:3000});
    store.providerPending = true;
    if (currentSheet?.builder === sheetMembershipJourney) store.membershipJourneyPending = true;
    saveStore();
    await requestPatreonOAuth();
  } catch (err) {
    store.providerPending = false;
    store.membershipJourneyPending = false;
    saveStore();
    toast("Could not open Patreon", "Please try again in a moment.", {icon:"alert", kind:"bad", ms:6500});
    render();
  }
}
async function connectBoostyDiscordGo(){
  if (!authState.user){ if (googleEnabled()) await signInWithGoogle("connect-boosty-discord"); else openSheet(sheetPersona); return; }
  try {
    toast("Connecting Discord", "We'll check the subscriber role linked to your Boosty membership.", {icon:"sync", ms:3500});
    store.providerPending = true;
    if (currentSheet?.builder === sheetMembershipJourney) store.membershipJourneyPending = true;
    saveStore();
    await requestBoostyDiscordOAuth();
  } catch (err) {
    store.providerPending = false;
    store.membershipJourneyPending = false;
    saveStore();
    toast("Could not open Discord", "Please try again in a moment.", {icon:"alert", kind:"bad", ms:7000});
    render();
  }
}
// One tab, one guest sign-in, and no plaintext keys in storage.
function resumeChapterRedemption(){
  if (!authState.user || authState.passwordRecovery || !accessKeysEnabled()) return;
  let request;
  try {
    const key = "redeem-chapter:" + CONFIG.siteKey;
    request = JSON.parse(sessionStorage.getItem(key));
    if (request?.id && Date.now() <= request.until && !byId(request.id)) return;
    sessionStorage.removeItem(key);
  } catch { return; }
  if (!request?.id || Date.now() > request.until || !byId(request.id)) return;
  rememberReturn(request.id);
  openSheet(sheetRedeem);
  return true;
}
async function redeemKey(code){
  if (!accessKeysEnabled()) return false;
  code=(code||"").replace(/\s+/g,"").toUpperCase();
  const err=document.getElementById("key-error");
  if(!code){ if(err)err.textContent="Enter your access code."; return false; }
  if(!authState.user){ if(err){err.style.color="var(--bad)";err.textContent="Sign in before redeeming a key.";} openMembershipJourney(); return false; }
  const client = getSupabase();
  if (client) {
    try {
      if(err){err.style.color="var(--text-dim)";err.textContent="Checking your code...";}
      const { error } = await client.rpc("redeem_access_key", { submitted_code: code });
      if (error) throw error;
      await refreshEntitlements();
      if (typeof refreshBackendChapterAccess === "function") {
        await refreshBackendChapterAccess().catch(err => console.warn("Chapter access refresh after key redeem skipped", err));
      }
      if (typeof window !== "undefined" && window.ChapterMediaEmbed && typeof window.ChapterMediaEmbed.clearCache === "function") {
        window.ChapterMediaEmbed.clearCache();
      }
      if (typeof loadMediaPostsFeed === "function" && typeof setMediaFeedRows === "function") {
        const mediaRows = await loadMediaPostsFeed(null, 40, 0).catch(() => null);
        if (Array.isArray(mediaRows)) setMediaFeedRows(mediaRows);
      }
      closeSheet();
      toast("Access code redeemed", "Your reading access has been updated.", {icon:"key", ms:5500});
      const returnChapterId = store.pendingReturn || (route.name === "read" ? route.params?.id : "");
      if (returnChapterId && byId(returnChapterId) && isReadable(chapterResolved(byId(returnChapterId).ch))) {
        store.pendingReturn = "";
        saveStore();
        if (route.name === "read" && route.params?.id === returnChapterId) render();
        else nav("/read/" + returnChapterId);
        return true;
      }
      render();
      return true;
    } catch (rpcErr) {
      console.warn("Access key redemption failed", rpcErr);
      if(err){err.style.color="var(--warn)";err.textContent="This code could not be redeemed. Check it and try again.";}
      return false;
    }
  }
  if(err){err.style.color="var(--bad)";err.textContent="Supabase is unavailable; key redemption cannot run.";}
  return false;
}
async function copyText(text){
  try {
    if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const area=document.createElement("textarea"); area.value=text; document.body.appendChild(area); area.select();
      let copied=false;
      try { copied=document.execCommand("copy"); } finally { area.remove(); }
      if(!copied) throw new Error("Clipboard unavailable");
    }
    toast("Copied to clipboard");
  } catch(error){ toast("Could not copy", "Select and copy the text manually.", {kind:"bad",icon:"alert"}); }
}

function chapterDirectUrl(chapterId){
  return window.SiteSettings.readerUrl(CONFIG.publicBaseUrl, window.location.href, String(chapterId));
}
function openReaderNotification(id, chapterId, notificationUrl){
  const item=(store.notifs||[]).find(n=>String(n.id)===String(id));
  if (item) item.read=true;
  saveStore();
  if (id) markReaderNotificationsRead([id]).catch(err=>console.warn("Unable to mark notification read",err));
  if (chapterId) nav("/read/"+chapterId);
  else if (notificationUrl && notificationUrl.startsWith("#/")) nav(notificationUrl.slice(1));
  else render();
}

async function shareChapterLink(chapterId){
  if (!chapterId) {
    toast("Chapter link unavailable", "Open a chapter and try again.", {icon:"alert", kind:"bad"});
    return;
  }
  const found = byId(chapterId);
  const title = found ? `${found.ch.title} — ${found.story.title}` : "Chapter";
  const url = chapterDirectUrl(chapterId);
  if (navigator.share) {
    try {
      await navigator.share({ title, text:`Read ${title}`, url });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
  } catch (_) {
    try {
      const ta=document.createElement("textarea"); ta.value=url; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    } catch (error) {
      toast("Could not copy chapter link", url, {icon:"alert", kind:"bad", ms:6000});
      return;
    }
  }
  toast("Chapter link copied", "Anyone opening it will land directly on this chapter; normal access rules still apply.", {icon:"copy", ms:4200});
}

/* ============ reader-only re-render (keep scroll) ============ */
function renderReaderOnly(){ if(route.name!=="read"||!currentChapter) return;
  const v=VIEWS.read(); const tmp=document.createElement("div"); tmp.innerHTML=v;
  const newReader=tmp.querySelector("#reader"); const cur=document.getElementById("reader");
  if(newReader&&cur){ cur.className=newReader.className; cur.style.cssText=newReader.style.cssText; }
  const newStage=tmp.querySelector("#rstage"); const stage=document.getElementById("rstage");
  if(newStage&&stage) stage.innerHTML=newStage.innerHTML;
  const prog=document.getElementById("rprog"); if(prog) prog.style.display=store.settings.showProgress?"":"none";
  updateReaderBar();
  if (window.ChapterMediaEmbed && typeof window.ChapterMediaEmbed.mountAll === "function") window.ChapterMediaEmbed.mountAll();
}
function applyReaderPreferences(){
  const reader=document.getElementById("reader");
  if(!reader) return;
  ["theme-dark","theme-light","theme-parchment","theme-custom"].forEach(c=>reader.classList.remove(c));
  reader.classList.add("theme-"+normalizeReaderTheme(store.settings.readerTheme));
  reader.classList.toggle("dyslexia-mode",!!store.settings.dyslexiaMode);
  reader.style.cssText=`--fs:${(0.9*store.settings.fontScale).toFixed(3)}rem;--lh:${store.settings.lineHeight};${readerThemeStyle(store.settings)}`;
  const panel=document.querySelector(".reader-preferences");
  if(panel) panel.style.cssText=readerThemeStyle(store.settings);
  const drawer=document.querySelector(".reader-chapters-drawer");
  if(drawer) drawer.style.cssText=readerThemeStyle(store.settings);
  document.documentElement.style.setProperty("--reader-w",(store.settings.readerWidth||46)+"rem");
}
function updateSiteThemeControls(){
  const theme=effectiveSiteTheme();
  document.querySelectorAll('[data-act="toggle-site-theme"]').forEach(btn=>{
    btn.innerHTML=theme==="evil"?I.evil:theme==="light"?I.moon:I.sun;
    btn.setAttribute("aria-label",`Switch site theme (current: ${theme==="evil"?"Member theme":theme==="light"?"light":"dark"})`);
  });
}
function updateReaderBar(){
  if (typeof refreshReaderPreferences === "function") refreshReaderPreferences();
  const bar=document.getElementById("rbar");
  if(!bar || !currentChapter) return;
  const chapters = currentChapter.story?.chapters || [];
  const idx = chapters.indexOf(currentChapter.ch);
  const prevBtn = bar.querySelector('[data-act="reader-prev"]');
  const nextBtn = bar.querySelector('[data-act="reader-next"]');
  if (prevBtn) prevBtn.disabled = idx <= 0;
  if (nextBtn) nextBtn.disabled = idx < 0 || idx >= chapters.length - 1;
}

/* ============ live unlock countdown ticks ============ */
let unlockCountdownTimer = null;
let unlockCountdownVisibilityBound = false;
let unlockCountdownRefreshCooldownUntil = 0;
let unlockCountdownRefreshInFlight = false;
function stopUnlockCountdowns(){
  if (unlockCountdownTimer) {
    clearTimeout(unlockCountdownTimer);
    unlockCountdownTimer = null;
  }
}
function tickUnlockCountdowns(){
  stopUnlockCountdowns();
  if (typeof document === "undefined") return;
  const nodes = [...document.querySelectorAll("[data-unlock-countdown][data-unlock-at]")];
  if (!nodes.length) return;
  const nowMs = Date.now();
  let anyUnderOneHour = false;
  let anyExpired = false;

  nodes.forEach(el => {
    const targetMs = Date.parse(el.dataset.unlockAt || "");
    if (!Number.isFinite(targetMs)) return;
    const remainingMs = targetMs - nowMs;
    const labelEl = el.querySelector("[data-unlock-label]") || el;
    if (remainingMs <= 0) {
      el.classList.add("is-processing");
      el.dataset.unlockProcessing = "1";
      labelEl.textContent = "Release processing…";
      anyExpired = true;
      return;
    }
    if (remainingMs < 3600000) anyUnderOneHour = true;
    const personal = el.dataset.unlockPersonal === "1";
    const compact = el.dataset.unlockCompact === "1";
    if (personal && typeof formatUnlockDuration === "function") {
      const dur = formatUnlockDuration(remainingMs);
      labelEl.textContent = compact ? `Unlocks in ${dur}` : `Unlocks for you in ${dur}`;
    }
  });

  if (anyExpired && !unlockCountdownRefreshInFlight && nowMs >= unlockCountdownRefreshCooldownUntil) {
    unlockCountdownRefreshInFlight = true;
    unlockCountdownRefreshCooldownUntil = nowMs + 20000;
    const refreshWork = typeof refreshBackendChapterAccess === "function"
      ? refreshBackendChapterAccess().catch(() => false)
      : Promise.resolve(false);
    refreshWork.finally(() => {
      unlockCountdownRefreshInFlight = false;
      if (typeof render === "function") render({ preserveScroll: true, noTransition: true });
    });
    return;
  }

  if (document.visibilityState === "hidden") return;
  const delayMs = anyUnderOneHour ? 1000 : 60000;
  unlockCountdownTimer = setTimeout(tickUnlockCountdowns, delayMs);
}
function setupUnlockCountdowns(){
  if (!unlockCountdownVisibilityBound && typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") tickUnlockCountdowns();
      else stopUnlockCountdowns();
    });
    unlockCountdownVisibilityBound = true;
  }
  tickUnlockCountdowns();
}

/* ============ after-render hooks ============ */
let lastScroll=0;
function afterRender(){
  const isReader = route.name==="read";
  reconcileSiteThemeAccess();
  if (typeof profileHasEvilTheme === "function" && profileHasEvilTheme() && !store.evilThemeAutoApplied) {
    store.evilThemeAutoApplied = true;
    setTheme("evil");
    updateSiteThemeControls();
  }
  if (typeof updateMembershipWidget === "function") updateMembershipWidget();
  if (typeof applyBgSettings === "function") applyBgSettings();
  if (!isReader){
    if (route.name === "home" && typeof sizeHomeGalleryTiles === "function") sizeHomeGalleryTiles();
  }
  if (typeof setupHomeArchive === "function") setupHomeArchive();
  if (route.name === "media" && typeof setupMediaStream === "function") setupMediaStream();
  if (typeof scheduleMediaFeedRefresh === "function") scheduleMediaFeedRefresh();
  setupUnlockCountdowns();
  if (isReader){ setupReader(); if (window.ChapterMediaEmbed && typeof window.ChapterMediaEmbed.mountAll === "function") window.ChapterMediaEmbed.mountAll(); }
  if (window.ReaderGuides && typeof window.ReaderGuides.afterRender === "function") window.ReaderGuides.afterRender();
  maybeShowWhatsNew();
}
function teardownReader(){
  if (readerScrollHandler) {
    window.removeEventListener("scroll", readerScrollHandler);
    readerScrollHandler = null;
  }
  lastScroll = 0;
  ensureQuoteFab(false);
  document.getElementById("quote-fab")?.remove();
}
function setupReader(){
  const stage=document.getElementById("rstage");
  const top=document.getElementById("rtop");
  const bar=document.getElementById("rbar");
  const prog=document.getElementById("rprog");
  const settings=store.settings;
  lastScroll = 0;
  if(!settings.showProgress && prog) prog.style.display="none";
  // record read/preview open in history only when chapter is genuinely readable (or has real preview)
  if (currentChapter?.ch) {
    const ch = currentChapter.ch;
    const r = chapterResolved(ch);
    const canRecordRead = isReadable(r) && !ch.contentError;
    const canRecordPreview = r.state === "preview" && !ch.contentError && Array.isArray(ch.preview) && ch.preview.length > 0;
    if (canRecordRead || canRecordPreview) {
      const id = ch.id;
      const kind = canRecordRead ? "read" : "preview";
      const exists = store.history.find(h => h.chapterId === id && h.kind === kind);
      if (!exists) {
        store.history.unshift({ chapterId:id, storyId:currentChapter.story.id, title:ch.title, when:"just now", kind });
        store.history = store.history.slice(0, 12);
        saveStore();
      }
    }
  }
  function setChromeHidden(hidden){
    if (hidden && ((typeof readerPreferencesOpen !== "undefined" && readerPreferencesOpen) || (typeof chapterDrawerOpen !== "undefined" && chapterDrawerOpen))) return;
    if (top) top.classList.toggle("hidden", hidden);
    if (bar) bar.classList.toggle("hidden", hidden);
  }
  // progress + synced autohide for top bar and bottom dock
  function onScroll(){
    if (route.name !== "read") { teardownReader(); return; }
    const sc=window.scrollY; const max=document.body.scrollHeight-window.innerHeight; const pct=max>0?Math.min(100,sc/max*100):0;
    if(prog) prog.style.width=pct+"%";
    if (sc <= 40 || (max > 0 && sc >= max - 80)) {
      setChromeHidden(false);
    } else if (sc > lastScroll + 8 && sc > 120) {
      setChromeHidden(true);
    } else if (sc < lastScroll - 8) {
      setChromeHidden(false);
    }
    lastScroll=sc;
    // save progress at ~ every change of 5% (only for readable chapters without errors)
    if (currentChapter?.ch && isReadable(chapterResolved(currentChapter.ch)) && !currentChapter.ch.contentError && Math.abs(pct-(store.progress[currentChapter.ch.id]?.pct||0))>4) {
      store.progress[currentChapter.ch.id]={pct:Math.round(pct), scene: currentChapter.ch.title, storyId:currentChapter.story.id, updatedAt:now()};
      saveStore();
    }
  }
  if (readerScrollHandler) window.removeEventListener("scroll", readerScrollHandler);
  readerScrollHandler=onScroll;
  window.addEventListener("scroll", onScroll, {passive:true});
  onScroll();
  // tap center reading area to toggle both bars in sync
  if(stage && !stage.dataset.wired){ stage.dataset.wired="1"; stage.addEventListener("click",(e)=>{
    if(e.target.closest("button,a,figure,.pchip,.react,input,textarea,.cmt-form,.chapter-media-embed")) return;
    if(window.getSelection && window.getSelection().toString().trim()) return;
    if(settings.focusMode){ document.getElementById("reader").classList.toggle("ui-on"); return; }
    const isHidden = top ? top.classList.contains("hidden") : (bar ? bar.classList.contains("hidden") : false);
    setChromeHidden(!isHidden);
  }); }
}
let readerScrollHandler=null;
function goReaderChapter(dir){
  if(!currentChapter) return; const f=currentChapter; const idx=f.story.chapters.indexOf(f.ch); const nxt=f.story.chapters[idx+dir]; if(!nxt){ toast(dir>0?"You're at the latest chapter":"You're at the first chapter",null,{kind:"bad",icon:"alert",ms:2200}); return; }
  const r=chapterResolved(nxt);
  if(isReadable(r)){ nav("/read/"+nxt.id); } else if(r.state==="preview"){ nav("/read/"+nxt.id); } else { rememberReturn(); openSheet(()=>sheetLock(nxt.id)); }
}

/* ============ global listeners ============ */
function handleAttr(el, name, val){
  // returns true if handled
}
let profileFrameResizeRaf = 0;
let tocSearchTimer = null;
let gallerySearchTimer = null;
function delegate(){
  window.addEventListener("resize",()=>{
    if (profileFrameResizeRaf) return;
    profileFrameResizeRaf = requestAnimationFrame(() => {
      profileFrameResizeRaf = 0;
      const canvas = document.querySelector(".sheet.open .reader-profile-frame-art");
      if (canvas && typeof renderProfileFrame === "function") {
        renderProfileFrame(canvas, canvas.closest("[data-frame]")?.dataset.frame);
      }
    });
  });
  window.addEventListener("offline",()=>toast("Connection lost", "Reconnect to continue loading library and chapter data.", {icon:"alert", kind:"bad", ms:5000}));
  window.addEventListener("online",()=>{
    toast("Back online", "Retrying reader data now.", {icon:"sync", ms:3000});
    if (!backendState.loaded || (backendState.error && !(D.STORIES || []).length)) {
      backendState.loaded = false;
      loadBackendLibrary({ force:true }).then(()=>render());
      return;
    }
    if (route.name === "read" && currentChapter?.ch?.contentErrorCode === "reader_offline") {
      currentChapter.ch.contentError = null;
      currentChapter.ch.contentErrorCode = null;
      renderReaderOnly();
    }
  });
  document.addEventListener("click",(e)=>{
    const t=e.target.closest("[data-nav],[data-read],[data-preview],[data-lock],[data-sheet],[data-reader-preferences],[data-reader-chapters],[data-reader-pref-tab],[data-step-font],[data-set-line-height],[data-step-brightness],[data-set-reader-theme],[data-follow],[data-react],[data-persona],[data-toggle],[data-filter],[data-act],[data-toast-action],[data-dismiss],[data-fig],[data-para],[data-copy],[data-set-theme],[data-set-preset],[data-set-reader-font],[data-shelf-view],[data-chapter-sort],[data-site-theme],[data-studio-state],[data-set-bg-mode],[data-set-bg-url],[data-set-width]");
    if(!t) { if (typeof handleMediaStreamClick === "function") handleMediaStreamClick(e); return; }
    if (t.dataset.siteTheme!=null){ setTheme(t.dataset.siteTheme); openSheet(currentSheet?currentSheet.builder:sheetSettings, currentSheet?currentSheet.opts:null); toast("Theme: "+(THEMES.find(x=>x.id===t.dataset.siteTheme)?.name), null, {icon:"palette"}); render(); return; }

    if (t.dataset.studioState!=null){ const p=t.closest(".state-pills"); if(p) p.querySelectorAll(".state-pill").forEach(b=>b.classList.remove("active")); t.classList.add("active"); toast("Access state set", "Chapter will be "+t.textContent.trim()+" on publish.", {icon:"lock"}); return; }
    if (t.dataset.nav!=null){ e.preventDefault(); nav(t.dataset.nav); return; }
    if (t.dataset.read!=null){ e.preventDefault(); nav("/read/"+t.dataset.read); return; }
    if (t.dataset.preview!=null){ e.preventDefault(); nav("/read/"+t.dataset.preview); return; }
    if (t.dataset.lock!=null){ e.preventDefault(); openChapterAccess(t.dataset.lock); return; }
    if (t.dataset.readerPreferences!=null){ e.preventDefault(); toggleReaderPreferences(); return; }
    if (t.dataset.readerChapters!=null){ e.preventDefault(); toggleChapterDrawer(); return; }
    if (t.dataset.readerPrefTab!=null){ e.preventDefault(); readerPreferencesTab = t.dataset.readerPrefTab; refreshReaderPreferences(); return; }
    if (t.dataset.stepFont!=null){
      e.preventDefault();
      const raw = t.dataset.stepFont;
      const next = raw === "reset" ? 1 : Math.round(((Number(store.settings.fontScale) || 1) + parseFloat(raw)) * 100) / 100;
      store.settings.fontScale = Math.min(1.6, Math.max(0.8, next));
      saveStore(); applyReaderPreferences(); refreshReaderPreferences(); return;
    }
    if (t.dataset.setLineHeight!=null){
      e.preventDefault();
      const lh = parseFloat(t.dataset.setLineHeight);
      if (Number.isFinite(lh)) { store.settings.lineHeight = lh; saveStore(); applyReaderPreferences(); refreshReaderPreferences(); }
      return;
    }
    if (t.dataset.stepBrightness!=null){
      e.preventDefault();
      const raw = t.dataset.stepBrightness;
      const next = raw === "reset" ? 100 : (Number(store.settings.readerBrightness) || 100) + parseFloat(raw);
      store.settings.readerBrightness = Math.min(125, Math.max(50, Math.round(next)));
      saveStore(); applyReaderPreferences(); refreshReaderPreferences(); return;
    }
    if (t.dataset.sheet!=null){ e.preventDefault(); const sh=t.dataset.sheet; const builders={navigation:sheetNavigation,settings:sheetSettings,"notification-settings":sheetNotificationSettings,persona:authState.user?sheetProfile:sheetMembershipJourney,profile:sheetProfile,"whats-new":sheetWhatsNew,signup:sheetSignup,"forgot-password":sheetForgotPassword,"update-password":sheetUpdatePassword,redeem:sheetRedeem,"connect-provider":sheetConnectProvider,"connect-patreon":sheetConnectPatreon,"connect-boosty":sheetConnectBoosty,context:sheetContext}; if(sh==="context"&&!currentChapter){ toast("Open a chapter first",null,{kind:"bad",icon:"alert"}); return; } if(sh==="persona"&&(!authState.ready||authState.authPending)){ toast("Checking your account", "Please try again in a moment.", {icon:"user"}); return; } if(sh==="persona"&&!authState.user){ openMembershipJourney(); return; } openSheet(builders[sh]||sheetSettings); return; }
    if (t.dataset.follow!=null){ toggleFollow(t.dataset.follow); return; }
    if (t.dataset.react!=null){ if(currentChapter) setReaction(currentChapter.ch.id, t.dataset.react); return; }
    if (t.dataset.persona!=null){ store.personaId=t.dataset.persona; saveStore(); closeSheet(); toast("Viewing as "+(D.PERSONAS.find(p=>p.id===t.dataset.persona)?.label),null,{icon:"user"}); render(); return; }
    if (t.dataset.filter!=null){ const k=t.dataset.filter; const i=store.filters.chips.indexOf(k); if(i>=0) store.filters.chips.splice(i,1); else store.filters.chips.push(k); saveStore(); renderHeaderless(); return; }
    if (t.dataset.toggle!=null){ store.settings[t.dataset.toggle]=!store.settings[t.dataset.toggle]; saveStore(); if(t.dataset.toggle==="appBackground" && typeof applyAppBackground==="function") applyAppBackground(); if(typeof applyBgSettings==="function") applyBgSettings(); if(currentSheet){ openSheet(currentSheet.builder, currentSheet.opts); } else { t.classList.toggle("on", !!store.settings[t.dataset.toggle]); t.setAttribute("aria-checked", String(!!store.settings[t.dataset.toggle])); } if(t.dataset.toggle==="dyslexiaMode"){ applyReaderPreferences(); refreshReaderPreferences(); } return; }
    if (t.dataset.shelfView!=null){ store.filters.shelfView=t.dataset.shelfView; saveStore(); render({preserveScroll:true}); return; }
    if (t.dataset.chapterSort!=null){
      store.filters.chapterSort=t.dataset.chapterSort; saveStore();
      const host = document.getElementById("toc-grid-host");
      const story = typeof bySlug === "function" ? (bySlug(route.params?.slug) || D.STORIES?.[0]) : null;
      if (host && story && typeof renderTocGridMarkup === "function") {
        host.innerHTML = renderTocGridMarkup(story, { animate: true });
        document.querySelectorAll("[data-chapter-sort]").forEach(btn => {
          const on = btn.dataset.chapterSort === store.filters.chapterSort;
          btn.classList.toggle("story", on);
          btn.classList.toggle("ghost", !on);
          btn.setAttribute("aria-pressed", String(on));
        });
        if (typeof setupUnlockCountdowns === "function") setupUnlockCountdowns();
      } else {
        render({preserveScroll:true});
      }
      return;
    }
    if (t.dataset.setTheme!=null){ setTheme(t.dataset.setTheme); if(currentSheet) openSheet(currentSheet.builder,currentSheet.opts); if(route.name==="read") renderReaderOnly(); return; }
    if (t.dataset.setPreset!=null){ store.settings.preset=t.dataset.setPreset; if(t.dataset.setPreset==="dyslexia"){/*keep*/} saveStore(); openSheet(currentSheet.builder,currentSheet.opts); renderReaderOnly(); return; }
    if (t.dataset.setReaderFont!=null){ store.settings.readerFont=t.dataset.setReaderFont === "sans" ? "sans" : "serif"; saveStore(); if(currentSheet) openSheet(currentSheet.builder,currentSheet.opts); renderReaderOnly(); return; }
    if (t.dataset.setBgMode!=null){ store.settings.bgMode=t.dataset.setBgMode; saveStore(); if(typeof applyBgSettings==="function") applyBgSettings(); if(currentSheet){ openSheet(currentSheet.builder, currentSheet.opts); } if(route.name==="read") renderReaderOnly(); return; }
    if (t.dataset.setBgUrl!=null){ store.settings.bgImageUrl=t.dataset.setBgUrl; saveStore(); if(typeof applyBgSettings==="function") applyBgSettings(); if(currentSheet){ openSheet(currentSheet.builder, currentSheet.opts); } if(route.name==="read") renderReaderOnly(); return; }
    if (t.dataset.setReaderTheme!=null){ store.settings.readerTheme=normalizeReaderTheme(t.dataset.setReaderTheme); saveStore(); applyReaderPreferences(); refreshReaderPreferences(); return; }
    if (t.dataset.setWidth!=null){ store.settings.readerWidth=parseInt(t.dataset.setWidth); saveStore(); applyReaderPreferences(); refreshReaderPreferences(); return; }
    if (t.dataset.fig!=null){ openSheet(()=>sheetImage(t.dataset.fig, t.closest("figure")?.querySelector("figcaption")?.textContent)); return; }
    if (t.dataset.para!=null && currentChapter){ openSheet(()=>sheetParaComments(currentChapter.ch.id, parseInt(t.dataset.para))); return; }
    if (t.dataset.copy!=null){ copyText(t.dataset.copy); return; }
    if (t.dataset.dismiss!=null){ dismissReaderNotification(t.dataset.dismiss).finally(()=>render()); return; }
    if (t.dataset.toastAction!=null){ const a=t.dataset.toastAction; if(a.startsWith("return:")){ store.pendingReturn=null; saveStore(); nav("/read/"+a.split(":")[1]); } return; }
    if (t.dataset.act!=null){ e.preventDefault(); e.stopPropagation(); handleAct(t.dataset.act, t); return; }
  });
  document.addEventListener("input",(e)=>{
    const t=e.target;
    if(t.id==="lib-search"){ store.filters.q=t.value; renderHeaderless(); return; }
    if(t.id==="toc-search-input"){
      State.tocSearch = t.value;
      clearTimeout(tocSearchTimer);
      tocSearchTimer = setTimeout(() => {
        const host = document.getElementById("toc-grid-host");
        if (host && typeof renderTocGridMarkup === "function") {
          const story = typeof bySlug === "function" ? (bySlug(route.params?.slug) || D.STORIES?.[0]) : null;
          const result = renderTocGridMarkup(story, { animate: true });
          if (typeof result === "string") {
            host.innerHTML = result;
            const countEl = document.querySelector(".toc-count-label");
            if (countEl) {
              const countAttr = host.firstElementChild?.getAttribute?.("data-toc-count");
              const count = countAttr != null
                ? Number(countAttr)
                : (typeof getFilteredTocChapters === "function" && story ? getFilteredTocChapters(story).length : host.querySelectorAll(".toc-row").length);
              if (Number.isFinite(count)) {
                countEl.textContent = `${count} chapter${count === 1 ? "" : "s"}`;
              }
            }
          } else if (result && typeof result === "object") {
            if (typeof result.html === "string") host.innerHTML = result.html;
            const countEl = document.querySelector(".toc-count-label");
            if (countEl) {
              if (result.countLabel != null) countEl.textContent = result.countLabel;
              else if (result.count != null) countEl.textContent = `${result.count} chapter${result.count === 1 ? "" : "s"}`;
            }
          }
          if (typeof setupUnlockCountdowns === "function") setupUnlockCountdowns();
        } else {
          render({ preserveScroll:true });
        }
      }, 80);
      return;
    }
    if(t.id==="gallery-search-input"){
      State.gallerySearch=t.value;
      State.galleryLimit=24;
      clearTimeout(gallerySearchTimer);
      gallerySearchTimer = setTimeout(() => {
        if (typeof refreshGalleryResults === "function") refreshGalleryResults();
      }, 120);
      return;
    }
    if(t.dataset && t.dataset.setRange){ store.settings[t.dataset.setRange]=parseFloat(t.value); saveStore(); const lbl=t.closest(".set-group")?.querySelector("label .setting-value, label .faint"); if(lbl){ lbl.textContent = t.dataset.setRange==="fontScale"? Math.round(t.value*100)+"%" : parseFloat(t.value).toFixed(2); } applyReaderPreferences(); return; }
    if(t.dataset && t.dataset.readerBrightness!=null){ store.settings.readerBrightness=Math.min(125,Math.max(50,parseFloat(t.value)||100)); saveStore(); const lbl=t.closest(".set-group")?.querySelector(".setting-value"); if(lbl) lbl.textContent=Math.round(store.settings.readerBrightness)+"%"; applyReaderPreferences(); return; }
    if(t.dataset && t.dataset.readerCustomColor!=null){ if(/^#[0-9a-f]{6}$/i.test(t.value)){ store.settings.readerCustomBg=t.value; saveStore(); const out=t.parentElement?.querySelector("output"); if(out) out.textContent=t.value.toUpperCase(); applyReaderPreferences(); } return; }
  });
  document.addEventListener("change",(e)=>{
    const t=e.target;
    if(t.dataset?.profileAvatarInput!=null){
      const file=t.files?.[0];
      if(!file) return;
      const userId=authState.user?.id;
      const status=t.closest(".reader-profile-identity")?.querySelector("[data-profile-status]");
      t.disabled=true;
      if(status){ status.style.color="var(--text-dim)"; status.textContent="Updating photo…"; }
      updateReaderProfile({ avatarFile:file }).then(()=>{
        if(currentSheet?.builder===sheetProfile && authState.user?.id===userId) openSheet(sheetProfile);
        render({preserveScroll:true});
        toast("Photo updated",null,{icon:"checkCirc"});
      }).catch(err=>{
        if(status){ status.style.color="var(--bad)"; status.textContent=err.message || "Photo could not be updated."; }
      }).finally(()=>{ if(t.isConnected){ t.disabled=false; t.value=""; } });
      return;
    }
    if(t.id==="gallery-sort-select"){ if(t.value==="shuffle") shuffleGalleryArtwork(true); else { State.gallerySort=t.value; State.galleryLimit=24; refreshGalleryResults(); } return; }
    if(t.dataset && t.dataset.readerCustomColor!=null){ refreshReaderPreferences(); return; }
  });
  document.addEventListener("keydown",(e)=>{
    if(currentSheet && e.key==="Escape"){ e.preventDefault(); closeSheet(); return; }
    if(currentSheet && e.key==="Tab"){
      const sheet=document.querySelector(".sheet");
      const focusable=[...sheet.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(node=>node.getClientRects().length);
      const first=focusable[0], last=focusable[focusable.length-1];
      if(!first){ e.preventDefault(); sheet.focus(); }
      else if(e.shiftKey && (document.activeElement===first || !focusable.includes(document.activeElement))){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && (document.activeElement===last || !focusable.includes(document.activeElement))){ e.preventDefault(); first.focus(); }
      return;
    }
    if(e.key==="Escape" && readerPreferencesOpen){ e.preventDefault(); closeReaderPreferences(); return; }
    if(e.key==="Escape" && chapterDrawerOpen){ e.preventDefault(); closeChapterDrawer(); return; }
    if(chapterDrawerOpen && e.key==="Tab"){
      const drawer=document.querySelector(".reader-chapters-drawer");
      if(drawer){
        const focusable=[...drawer.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(node=>node.getClientRects().length);
        const first=focusable[0], last=focusable[focusable.length-1];
        if(!first){ e.preventDefault(); drawer.focus(); }
        else if(e.shiftKey && (document.activeElement===first || !focusable.includes(document.activeElement))){ e.preventDefault(); last.focus(); }
        else if(!e.shiftKey && (document.activeElement===last || !focusable.includes(document.activeElement))){ e.preventDefault(); first.focus(); }
        return;
      }
    }
    if(e.key==="Escape" && route.name === "media"){
      if (document.getElementById("mp-fs-modal")?.classList.contains("open")) { closeMediaFullscreen(); return; }
      if (document.getElementById("mp-comment-drawer")?.classList.contains("open")) { closeMediaComments(); return; }
    }
    if(State.lightboxIndex >= 0){
      if(e.key==="Escape"){ e.preventDefault(); closeGalleryLightbox(); }
      else if(e.key==="ArrowLeft"){ e.preventDefault(); openGalleryLightbox(Math.max(0, State.lightboxIndex - 1)); }
      else if(e.key==="ArrowRight"){ e.preventDefault(); openGalleryLightbox(State.lightboxIndex + 1); }
      return;
    }
    if((e.key==="Enter" || e.key===" ") && !e.defaultPrevented){
      const mpCard = e.target?.closest?.('.mp-card[role="button"]');
      if (mpCard && mpCard === e.target) {
        e.preventDefault();
        mpCard.click();
        return;
      }
    }
  });

  document.addEventListener("submit", async (e)=>{
    const f=e.target;
    if(f.dataset.cmtForm!=null){
      e.preventDefault();
      if(!authState.user){ openSheet(sheetPersona); return; }
      const text=f.querySelector("[name=text]").value.trim();
      if(!text) return;
      const chId=f.dataset.cmtForm;
      try { await postChapterComment(chId, text, null); renderReaderOnly(); toast("Note posted",null,{icon:"msg"}); }
      catch(err){ toast("Note not posted", err.message || "Please try again.", {icon:"alert", kind:"bad"}); }
      return;
    }
    if(f.dataset.paraForm!=null){
      e.preventDefault();
      if(!authState.user){ closeSheet(); openSheet(sheetPersona); return; }
      const text=f.querySelector("[name=text]").value.trim();
      if(!text) return;
      const chId=f.dataset.paraForm; const p=parseInt(f.dataset.paraIndex);
      try { await postChapterComment(chId, text, p); closeSheet(); renderReaderOnly(); toast("Paragraph note added",null,{icon:"msg"}); }
      catch(err){ toast("Note not posted", err.message || "Please try again.", {icon:"alert", kind:"bad"}); }
      return;
    }
    if(f.dataset.redeemForm!=null){
      e.preventDefault();
      const submit = f.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      try { await redeemKey(f.querySelector("[name=key]").value); }
      finally { submit.disabled = false; }
      return;
    }
    if(f.id==="mp-comment-form"){
      e.preventDefault();
      const submit=f.querySelector('[type="submit"]');
      if(submit?.disabled || f.dataset.submitting==="1") return;
      const inp=f.querySelector("#mp-comment-input");
      const text=inp?.value?.trim();
      if(!text) return;
      f.dataset.submitting="1";
      if(submit) submit.disabled=true;
      try {
        await submitMediaComment(text);
        if(inp) inp.value="";
      } catch(err){
        toast("Comment not posted", err.message || "Please try again.", {icon:"alert", kind:"bad"});
      } finally {
        delete f.dataset.submitting;
        if(submit?.isConnected) submit.disabled=false;
      }
      return;
    }

    if(f.dataset.profileNameForm!=null){
      e.preventDefault();
      const userId=authState.user?.id;
      const status=f.closest(".reader-profile-person")?.querySelector("[data-profile-status]");
      const submit=f.querySelector('[type="submit"]');
      if(submit) submit.disabled=true;
      try {
        if(status){ status.style.color="var(--text-dim)"; status.textContent="Saving name…"; }
        await updateReaderProfile({ displayName:f.querySelector('[name="display_name"]')?.value || "" });
        if(currentSheet?.builder===sheetProfile && authState.user?.id===userId) openSheet(sheetProfile);
        render({preserveScroll:true});
        toast("Name updated",null,{icon:"checkCirc"});
      } catch (err) {
        if(status){ status.style.color="var(--bad)"; status.textContent=err.message || "Name could not be updated."; }
      } finally {
        if(submit?.isConnected) submit.disabled=false;
      }
      return;
    }

    if(f.dataset.notificationForm!=null){
      e.preventDefault();
      if(!authState.user){ openSheet(sheetPersona); return; }
      try {
        await saveNotificationPreferences({
          browser_enabled: !!store.settings.browserNotifications,
          email_enabled: !!store.settings.emailNotifications,
          new_chapters_enabled: store.settings.chapterNotifications !== false,
          minimum_tier_rank: 0
        });
        toast("Notification preferences saved", "New chapter alerts now follow these settings.", {icon:"bell"});
        openSheet(currentSheet?.builder || sheetNotificationSettings);
      } catch (err) {
        toast("Preferences not saved", err.message || "Try again.", {icon:"alert", kind:"bad"});
      }
      return;
    }

    if(f.dataset.authForm!=null){
      e.preventDefault();
      const inMembershipJourney = !!f.closest(".membership-journey");
      const status=f.querySelector("[data-auth-status]");
      const email=(f.querySelector("[name=email]")?.value||"").trim();
      const password=f.querySelector("[name=password]")?.value||"";
      if(f.dataset.authForm==="recover" && !email){ if(status){ status.style.color="var(--bad)"; status.textContent="Email is required."; } return; }
      if(f.dataset.authForm==="update" && !password){ if(status){ status.style.color="var(--bad)"; status.textContent="New password is required."; } return; }
      if(f.dataset.authForm!=="recover" && f.dataset.authForm!=="update" && (!email || !password)){ if(status){ status.style.color="var(--bad)"; status.textContent="Email and password are required."; } return; }
      try {
        if(status){
          status.style.color="var(--text-dim)";
          status.textContent=f.dataset.authForm==="signup"?"Creating account...":f.dataset.authForm==="recover"?"Sending reset link...":f.dataset.authForm==="update"?"Updating password...":"Signing in...";
        }
        let signupData = null;
        if(f.dataset.authForm==="signup") signupData = await signUpWithPassword(email, password);
        else if(f.dataset.authForm==="recover") {
          await sendPasswordReset(email);
          if(status){ status.style.color="var(--good)"; status.textContent="Reset email sent. Check your inbox."; }
          toast("Reset email sent", "Check your inbox for the secure password link.", {icon:"mail", ms:5500});
          return;
        } else if(f.dataset.authForm==="update") {
          await updateReaderPassword(password);
          if(status){ status.style.color="var(--good)"; status.textContent="Password updated. You can continue reading."; }
          toast("Password updated", "You can continue reading.", {icon:"checkCirc", ms:4500});
          setTimeout(()=>{ closeSheet(); render(); }, 1200);
          return;
        } else await signInWithPassword(email, password);
        if (f.dataset.authForm==="signup" && !signupData?.session) {
          store.membershipJourneyPending = true; saveStore();
          if(status){ status.style.color="var(--good)"; status.textContent="Check your email to confirm your account, then return here to sign in."; }
          toast("Check your email", "Confirm your account before signing in.", {icon:"mail", ms:5500});
          return;
        }
        if (signupData?.session) await refreshReaderAccountState();
        if (inMembershipJourney) refreshMembershipJourney();
        else if (currentSheet?.builder !== sheetRedeem) closeSheet();
        resumeChapterRedemption();
        toast(f.dataset.authForm==="signup"?"Account created":"Signed in", "Your reader account is ready.", {icon:"checkCirc", ms:4500});
        render();
      } catch (err) {
        if(status){ status.style.color="var(--bad)"; status.textContent=err.message || "Authentication failed."; }
      }
      return;
    }
  });
  // selection for quote saving
  document.addEventListener("mouseup",()=>{ if(route.name!=="read") return; const sel=window.getSelection(); const text=sel?sel.toString().trim():""; const prose=document.getElementById("prose"); if(text.length>3 && prose && sel?.anchorNode && prose.contains(sel.anchorNode)){ ensureQuoteFab(true); } else { ensureQuoteFab(false); } });
  document.addEventListener("touchend",()=>{ if(route.name!=="read") return; setTimeout(()=>{ if(route.name!=="read"){ ensureQuoteFab(false); return; } const sel=window.getSelection(); const text=sel?sel.toString().trim():""; const prose=document.getElementById("prose"); ensureQuoteFab(text.length>3 && !!prose && !!sel?.anchorNode && prose.contains(sel.anchorNode)); },250); });
}
function renderHeaderless(){ // re-render only main for library search without losing focus
  const main=document.getElementById("main"); const view=VIEWS[route.name]||VIEWS.home; const html=view(); const inp=document.activeElement; const caret=inp&&inp.id==="lib-search"? inp.selectionStart : null; main.innerHTML=`<div class="vt">${html}</div>`; afterRender(); const newInp=document.getElementById("lib-search"); if(newInp&&caret!=null){ newInp.focus(); newInp.setSelectionRange(caret,caret); } }
let quoteFab=null;
function ensureQuoteFab(show){ if(show){ if(quoteFab) return; quoteFab=document.createElement("button"); quoteFab.id="quote-fab"; quoteFab.className="btn story sm"; quoteFab.style.cssText="position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--nav-h)+70px + env(safe-area-inset-bottom));z-index:75;box-shadow:var(--shadow-lg)"; quoteFab.innerHTML=I.quote+"Save quote"; quoteFab.onclick=()=>{ saveQuote(); ensureQuoteFab(false); }; document.body.appendChild(quoteFab); requestAnimationFrame(()=>quoteFab.style.opacity="1"); } else if(quoteFab){ quoteFab.remove(); quoteFab=null; } }

function handleAct(act, el){
  switch(act){
    case "profile-frame-prev":
    case "profile-frame-next": {
      const frame = shiftProfileFrame(act === "profile-frame-prev" ? -1 : 1);
      const profile = el.closest(".reader-profile");
      if (frame && profile) {
        const avatar = profile.querySelector(".reader-profile-avatar-wrap");
        if (avatar) avatar.dataset.frame = frame.id;
        renderProfileFrame(avatar?.querySelector(".reader-profile-frame-art"), frame.id);
        const label = profile.querySelector("[data-profile-frame-label]");
        if (label) label.textContent = frame.label;
      }
      break;
    }
    case "profile-pick-avatar": el.closest(".reader-profile-avatar-wrap")?.querySelector("[data-profile-avatar-input]")?.click(); break;
    case "profile-edit-name": {
      const person=el.closest(".reader-profile-person");
      person?.querySelector(".reader-profile-name-row")?.setAttribute("hidden","");
      const form=person?.querySelector("[data-profile-name-form]");
      if(form){ form.hidden=false; form.querySelector("input")?.focus(); }
      break;
    }
    case "profile-cancel-name": {
      const person=el.closest(".reader-profile-person");
      const form=person?.querySelector("[data-profile-name-form]");
      if(form){ form.reset(); form.hidden=true; }
      const row=person?.querySelector(".reader-profile-name-row");
      if(row){ row.hidden=false; row.querySelector("button")?.focus(); }
      const status=person?.querySelector("[data-profile-status]");
      if(status) status.textContent="";
      break;
    }
    case "open-membership": openMembershipJourney(); break;
    case "redeem-access-code": {
      rememberReturn(el.dataset.chapterId || "");
      if (!authState.user) {
        try {
          sessionStorage.setItem("redeem-chapter:" + CONFIG.siteKey, JSON.stringify({id:el.dataset.chapterId, until:Date.now()+600000}));
        } catch {}
        toast("Sign in required", "Sign in first to redeem your access code.", {icon:"key", ms:4500});
        openMembershipJourney();
      } else {
        openSheet(sheetRedeem);
      }
      break;
    }
    case "membership-email-mode": membershipEmailMode = (el.dataset.mode === "signup" && (typeof emailSignUpEnabled !== "function" || emailSignUpEnabled())) ? "signup" : "signin"; refreshMembershipJourney(); break;
    case "membership-google": store.membershipJourneyPending=true; saveStore(); signInWithGoogle().catch(err=>{store.membershipJourneyPending=false;saveStore();toast("Google sign-in failed",err.message||"Please try again.",{icon:"alert",kind:"bad"});}); break;
    case "membership-patreon": connectPatreonGo(); break;
    case "membership-boosty": connectBoostyDiscordGo(); break;
    case "membership-guest": showMembershipGuestNotice(); break;
    case "membership-guest-done": closeSheet(); break;
    case "membership-subscribe": openMembershipSubscribe(); break;
    case "membership-open-patreon": if(PATREON_URL) window.open(PATREON_URL, "_blank", "noopener"); break;
    case "membership-open-boosty": if(BOOSTY_URL) window.open(BOOSTY_URL, "_blank", "noopener"); break;
    case "membership-continue": {
      const chapterId = store.pendingReturn;
      closeSheet();
      if(chapterId && byId(chapterId) && isReadable(chapterResolved(byId(chapterId).ch))) { store.pendingReturn=""; saveStore(); nav("/read/"+chapterId); }
      else nav("/library");
      break;
    }
    case "skip-to-content": document.getElementById("main")?.focus(); break;
    case "close-sheet": closeSheet(); break;
    case "close-reader-preferences": closeReaderPreferences(); break;
    case "close-chapter-drawer": closeChapterDrawer(); break;
    case "reader-chapters-sort": chapterDrawerSort = chapterDrawerSort === "desc" ? "asc" : "desc"; refreshChapterDrawer(); break;
    case "reader-nav-toggle":
      store.readerNavCollapsed = !store.readerNavCollapsed; saveStore(); ensureChrome();
      document.querySelector('[data-act="reader-nav-toggle"]')?.focus({preventScroll:true});
      if(typeof setupHomeArchive==="function") setupHomeArchive(); break;
    case "choose-site-theme":
      if (el.dataset.theme==="evil" && !canUseEvilSiteTheme()) { toast("Member theme", "An eligible active membership is needed to use this theme.", {icon:"lock"}); break; }
      setTheme(el.dataset.theme); render({preserveScroll:true});
      document.querySelector(`[data-act="choose-site-theme"][data-theme="${store.theme}"]`)?.focus({preventScroll:true}); break;
    case "toggle-site-theme": toggleSiteTheme(); updateSiteThemeControls(); if(route.name==="settings") render({preserveScroll:true}); break;
    case "retry-library":
      if (backendState.loading) break;
      backendState.loaded = false;
      backendState.error = null;
      render();
      loadBackendLibrary({ force:true }).then(()=>render());
      break;
    case "reload-reader": window.location.reload(); break;
    case "repair-reader": repairReaderAssets(); break;
    case "retry-chapter":
      if (!currentChapter || currentChapter.ch.contentLoading) break;
      currentChapter.ch.contentError = null;
      currentChapter.ch.contentErrorCode = null;
      renderReaderOnly();
      loadReaderChapterFromBackend(currentChapter.ch.id).then(()=>renderReaderOnly());
      break;
    case "home-feed-filter":
      store.filters.homeFeed = el.dataset.feedFilter || "all";
      store.homeFeedLimit = 10;
      saveStore();
      render({preserveScroll:true});
      break;
    case "home-feed-load-more":
      store.homeFeedLimit = (Number(store.homeFeedLimit || 10)) + 10;
      render({preserveScroll:true});
      break;
    case "home-gallery-load-more":
      State.homeGalleryLimit = (Number(State.homeGalleryLimit || 18)) + 12;
      render({preserveScroll:true});
      break;
    case "home-media-load-more":
      State.homeMediaPostLimit = (Number(State.homeMediaPostLimit || 4)) + 4;
      render({preserveScroll:true});
      break;
    case "open-media-post":
      if (typeof openMediaStreamFromCard === "function") openMediaStreamFromCard(el.dataset.postId, el);
      break;
    case "expand-media-stream":
      if (typeof openMediaStreamFromCard === "function") openMediaStreamFromCard(null, document.getElementById("home-gallery-panel"));
      break;
    case "media-back-home":
      if (typeof backFromMediaStream === "function") backFromMediaStream();
      break;
    case "media-filter":
      if (window.MediaStreamState) {
        MediaStreamState.filter = el.dataset.mpFilter || "all";
        MediaStreamState.visibleCount = 8;
        render({preserveScroll:false});
      }
      break;
    case "media-load-more":
      if (window.MediaStreamState) {
        MediaStreamState.visibleCount += 8;
        render({preserveScroll:true});
      }
      break;
    case "media-like": {
      const pid = el.dataset.mpPost;
      const post = window.MediaStreamState?.posts?.find(p => p.id === pid);
      const ui = typeof getMediaPostUI === "function" ? getMediaPostUI(pid) : null;
      if (post && ui) {
        if (post.isBackend) {
          el.disabled = true;
          toggleMediaPostLikeBackend(pid).then(res => {
            ui.liked = !!res?.liked;
            post.likes = Number(res?.like_count ?? post.likes);
            el.classList.toggle("liked", ui.liked);
            const cnt = el.querySelector(`[data-mp-like-count="${CSS.escape(pid)}"]`);
            if (cnt) cnt.textContent = String(post.likes);
            if (ui.liked) {
              el.classList.remove("popping");
              void el.offsetWidth;
              el.classList.add("popping");
            }
          }).catch(err => {
            toast("Like not saved", err.message || "Try again.", { icon:"alert", kind:"bad" });
          }).finally(() => { el.disabled = false; });
        } else {
          ui.liked = !ui.liked;
          el.classList.toggle("liked", ui.liked);
          const cnt = el.querySelector(`[data-mp-like-count="${CSS.escape(pid)}"]`);
          if (cnt) cnt.textContent = String(post.likes + (ui.liked ? 1 : 0));
          if (ui.liked) {
            el.classList.remove("popping");
            void el.offsetWidth;
            el.classList.add("popping");
            toast("Like noted locally", "Auto-grouped gallery sets do not sync likes yet.", { icon:"heart", ms:2200 });
          }
        }
      }
      break;
    }
    case "media-comments":
      if (typeof openMediaComments === "function") openMediaComments(el.dataset.mpPost);
      break;
    case "media-close-comments":
      if (typeof closeMediaComments === "function") closeMediaComments();
      break;
    case "media-inspect":
      if (typeof openMediaFullscreen === "function") openMediaFullscreen(el.dataset.mpPost, Number(el.dataset.mpIdx || 0));
      break;
    case "media-inspect-active": {
      const pid = el.dataset.mpPost;
      const ui = typeof getMediaPostUI === "function" ? getMediaPostUI(pid) : null;
      if (typeof openMediaFullscreen === "function") openMediaFullscreen(pid, Math.max(0, ui ? ui.activeIndex : 0));
      break;
    }
    case "media-close-fs":
      if (typeof closeMediaFullscreen === "function") closeMediaFullscreen();
      break;
    case "home-layout":
      store.homeLayout = el.dataset.homeLayout === "traditional" ? "traditional" : "multigrid";
      saveStore();
      render({preserveScroll:true});
      break;
    case "home-mobile-tab":
      State.homeMobileTab = el.dataset.homeTab === "gallery" ? "gallery" : "chapters";
      render({preserveScroll:true}); break;
    case "home-tier":
      store.filters.homeTier = el.dataset.homeTier || "all";
      store.homeFeedLimit = 8;
      saveStore(); render({preserveScroll:true}); break;
    case "open-home-gallery":
      openSheet(
        () => homeGalleryImageSheet(el.dataset.galleryUrl, el.dataset.galleryCaption, el.dataset.galleryCharacter, el.dataset.galleryNsfw === "true"),
        { wide:true }
      );
      break;
    case "clear-filters": store.filters={q:"",chips:[]}; saveStore(); render(); break;
    case "toggle": { /* handled by data-toggle */ break; }
    case "connect-patreon-go": connectPatreonGo(); break;
    case "connect-boosty-go": connectBoostyDiscordGo(); break;
    case "google-signin": signInWithGoogle().catch(err=>toast("Google sign-in failed", err.message || "Unable to start Google OAuth.", {icon:"alert", kind:"bad"})); break;
    case "google-then-patreon": signInWithGoogle("connect-patreon").catch(err=>toast("Google sign-in failed", err.message || "Unable to start Google OAuth.", {icon:"alert", kind:"bad"})); break;
    case "google-then-boosty": signInWithGoogle("connect-boosty-discord").catch(err=>toast("Google sign-in failed", err.message || "Unable to start Google OAuth.", {icon:"alert", kind:"bad"})); break;
    case "show-signup": openSheet(sheetSignup); break;
    case "show-forgot-password": openSheet(sheetForgotPassword); break;
    case "reader-signout": signOutReader().then(()=>{ closeSheet(); toast("Signed out", null, {icon:"user"}); render(); }).catch(err=>toast("Sign out failed", err.message, {icon:"alert", kind:"bad"})); break;
    case "request-browser-notifications":
      requestBrowserNotifications().then(()=>{
        toast("Browser permission granted", "Save your notification preferences to apply them to your account.", {icon:"bell"});
        if(currentSheet) openSheet(currentSheet.builder);
        else if(route.name==="settings") render({preserveScroll:true});
      }).catch(err=>toast("Notifications blocked",err.message||"Permission was not granted.",{icon:"alert",kind:"bad"})); break;
    case "resync": syncProviderEntitlements().then((data)=>{ const grants = Number(data?.grants || 0); toast("Sync complete", grants ? `${grants} Patreon entitlement${grants===1?"":"s"} active.` : "Patreon linked, but no mapped tier was found.", {icon:"checkCirc", ms:4000}); render(); }).catch(err=>toast("Sync failed", err.message || "Unable to refresh provider entitlements.", {icon:"alert", kind:"bad"})); break;
    case "resync-boosty": syncProviderEntitlements("boosty_discord").then((data)=>{ const grants = Number(data?.grants || 0); const detail = data?.status === "not_in_server" ? "Join the Discord server, then try again." : grants ? "Your Boosty Discord role is active." : "No mapped Boosty subscriber role was found."; toast("Boosty sync complete", detail, {icon:grants?"checkCirc":"info", ms:5000}); render(); }).catch(err=>toast("Boosty sync failed", err.message || "Unable to verify Discord roles.", {icon:"alert", kind:"bad"})); break;
    case "expected-access": rememberReturn(); nav("/support/check-access"); break;
    case "remove-bookmark": {
      const chId = el.dataset.chapterId;
      if (!chId) break;
      store.bookmarks = (store.bookmarks || []).filter(b => String(b.chapterId) !== String(chId));
      saveStore();
      toast("Bookmark removed");
      render({ preserveScroll:true });
      break;
    }
    case "remove-quote": {
      const qId = el.dataset.quoteId;
      if (!qId) break;
      store.quotes = (store.quotes || []).filter(q => String(q.id) !== String(qId));
      saveStore();
      toast("Quote removed");
      render({ preserveScroll:true });
      break;
    }
    case "reader-prev": goReaderChapter(-1); break;
    case "reader-next": goReaderChapter(1); break;
    case "reader-bookmark": toggleBookmark(); break;
    case "reader-markread": toggleMarkRead(); break;
    case "reader-savequote": saveQuote(); break;
    case "reader-comments": { if (readerPreferencesOpen) closeReaderPreferences(); const c=document.getElementById("cmtblock"); if(c){ c.scrollIntoView({behavior:"smooth"}); } break; }
    case "share-chapter": shareChapterLink(el.dataset.chapterId || currentChapter?.ch.id); break;
    case "toc-tier": {
      const nextKey = el.dataset.tierKey || "all";
      State.tocTierFilter = (State.tocTierFilter === nextKey && nextKey !== "all") ? "all" : nextKey;
      const host = document.getElementById("toc-grid-host");
      const story = typeof bySlug === "function" ? (bySlug(route.params?.slug) || D.STORIES?.[0]) : null;
      if (host && story && typeof renderTocGridMarkup === "function") {
        host.innerHTML = renderTocGridMarkup(story, { animate: true });
        const countEl = document.querySelector(".toc-count-label");
        if (countEl) {
          const countAttr = host.firstElementChild?.getAttribute?.("data-toc-count");
          const count = countAttr != null ? Number(countAttr) : host.querySelectorAll(".toc-row").length;
          if (Number.isFinite(count)) countEl.textContent = `${count} chapter${count === 1 ? "" : "s"}`;
        }
        document.querySelectorAll('[data-act="toc-tier"].toc-filter-chip').forEach(btn => {
          const on = (btn.dataset.tierKey || "all") === State.tocTierFilter;
          btn.classList.toggle("active", on);
          btn.setAttribute("aria-pressed", String(on));
        });
        if (typeof setupUnlockCountdowns === "function") setupUnlockCountdowns();
      } else {
        render({ preserveScroll: true, noTransition: true });
      }
      break;
    }
    case "open-notification": openReaderNotification(el.dataset.notificationId, el.dataset.chapterId, el.dataset.notificationUrl); break;
    case "refresh-notifications": refreshReaderNotifications({browser:false}).then(()=>toast("Notifications refreshed",null,{icon:"bell"})).catch(err=>toast("Refresh failed",err.message||"Unable to load alerts.",{icon:"alert",kind:"bad"})); break;
    case "toggle-media-r18":
      if (!window.mediaPostCanViewMature?.()) { openSheet(matureArtworkAccessSheet); break; }
      State.showR18 = !State.showR18; render({preserveScroll:true}); break;
    case "toggle-r18":
      if (!homeCanViewMatureGallery()) { openSheet(matureArtworkAccessSheet); break; }
      State.showR18 = !State.showR18; render({preserveScroll:true}); break;
    case "nav-gallery": nav('/gallery/' + (el.dataset.slug || '')); break;
    case "nav-gallery-char": nav('/gallery/' + (el.dataset.slug || '') + '/' + (el.dataset.charId || '')); break;
    case "select-gallery-character":
      State.galleryLimit=24; State.filterTag="All";
      nav('/gallery/'+(el.dataset.slug || '')+(el.dataset.charId?'/'+el.dataset.charId:'')); break;
    case "filter-gallery-tag": State.filterTag = el.dataset.tag || 'All'; State.galleryLimit=24; render({preserveScroll:true}); break;
    case "toggle-viewmode": State.galleryViewMode = State.galleryViewMode === 'deck' ? 'grid' : 'deck'; render({preserveScroll:true}); break;
    case "shuffle-gallery": shuffleGalleryArtwork(); break;
    case "gallery-load-more": State.galleryLimit=Number(State.galleryLimit || 24)+12; refreshGalleryResults(); break;
    case "archive-to-top": window.scrollTo({top:0,behavior:prefersReducedMotion()?"auto":"smooth"}); break;
    case "open-lightbox": openGalleryLightbox(Number(el.dataset.imgIndex || 0)); break;
    case "close-lightbox": closeGalleryLightbox(); break;
    case "lightbox-prev": openGalleryLightbox(Math.max(0, State.lightboxIndex - 1)); break;
    case "lightbox-next": openGalleryLightbox(State.lightboxIndex + 1); break;
    case "vote-image": {
      const imgId = el.dataset.imgId;
      const val = Number(el.dataset.val || 1);
      voteGalleryArtwork(imgId,val);
      break;
    }

    case "main-archive": if (mainArchiveEnabled()) window.open(MAIN_ARCHIVE_URL, "_blank", "noopener"); break;
    case "open-boosty": if (BOOSTY_URL) window.open(BOOSTY_URL, "_blank", "noopener"); else toast("Boosty link unavailable", "No Boosty page is configured for this site.", {icon:"alert", kind:"bad"}); break;
    case "external-discord": toast("Community link unavailable","No community link is configured for this site.",{icon:"msg"}); break;
    case "mark-all-read": { const ids=store.notifs.filter(n=>!n.read).map(n=>n.id).filter(Boolean); store.notifs.forEach(n=>n.read=true); saveStore(); markReaderNotificationsRead(ids).catch(()=>{}); render(); break; }
    case "notif-prefs": openSheet(sheetNotificationSettings); break;
    case "dismiss-whats-new": dismissWhatsNew(); closeSheet(); break;
    case "studio-publish": toast("Published","Chapter is live for readers with access.",{icon:"checkCirc",ms:4000}); break;
    case "studio-save-draft": toast("Draft saved","Auto-saved to your drafts.",{icon:"book"}); break;
    case "studio-schedule": toast("Scheduled","Post queued for its release time.",{icon:"calendar"}); break;
    case "studio-new-chapter": case "studio-new-post": case "studio-new-campaign": case "studio-upload": toast("Open Admin CMS","Use the admin CMS for production publishing.",{icon:"plus"}); break;
    case "studio-edit": toast("Open Admin CMS","Use the admin CMS to edit production content.",{icon:"cog"}); break;
    case "studio-preview": toast("Preview","Showing how readers will see this chapter.",{icon:"eye"}); break;
    case "studio-grant": toast("Manual grant","Access granted to this reader.",{icon:"gift"}); break;
    case "studio-approve": toast("Comment approved","Now visible to readers.",{icon:"check"}); render(); break;
    case "studio-hide": toast("Comment hidden","Removed from reader view.",{icon:"x",kind:"bad"}); render(); break;
    case "studio-media-open": toast("Open Admin CMS","Manage media in the admin CMS.",{icon:"spark"}); break;
    case "studio-post": toast("Post unavailable","No reader post is linked here.",{icon:"msg"}); break;
    default: break;
  }
}
const WHATS_NEW_VERSION = "2026-07-07-reader-notifications-profile-background";
let whatsNewShownThisRender = false;
function whatsNewKey(){ return `ea-whats-new:${WHATS_NEW_VERSION}:${authState.user?.id || "anon"}`; }
function maybeShowWhatsNew(){
  if (whatsNewShownThisRender || !authState.user || currentSheet) return;
  if (LS.getItem(whatsNewKey()) === "seen") return;
  whatsNewShownThisRender = true;
  setTimeout(()=>{ if(authState.user && !currentSheet) openSheet(sheetWhatsNew); }, 500);
}
function dismissWhatsNew(){ LS.setItem(whatsNewKey(), "seen"); }

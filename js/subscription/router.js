/* Extracted from js/subscription/aether-app.js. Classic browser script; keep script order in index.html. */
"use strict";

/* ============ router ============ */
let route = { name:"home", params:{} };
function parseHash(){
  const raw = location.hash.replace(/^#\/?/, "");
  const p = raw.split("/").filter(Boolean);

  const r = { name:"home", params:{} };
  if (!p.length) return r;
  if (p[0]==="library") r.name="library";
  else if (p[0]==="updates") r.name="updates";
  else if (p[0]==="calendar") r.name="calendar";
  else if (p[0]==="collections"){ r.name = p[1]?"collection":"collections"; r.params.slug=p[1]; }
  else if (p[0]==="settings") r.name="settings";
  else if (p[0]==="vault") r.name="vault";
  else if (p[0]==="access") r.name="vault";
  else if (p[0]==="my-shelf") r.name="shelf";
  else if (p[0]==="bookmarks") r.name="bookmarks";
  else if (p[0]==="quotes") r.name="quotes";
  else if (p[0]==="history") r.name="history";
  else if (p[0]==="notifications") r.name="notifications";
  else if (p[0]==="benefits") r.name="benefits";
  else if (p[0]==="onboarding") r.name="onboarding";
  else if (p[0]==="help") r.name="help";
  else if (p[0]==="media") r.name="media";
  else if (p[0]==="support"){ r.name = { "check-access":"checkAccess","wrong-account":"wrongAccount","contact":"contact" }[p[1]] || "help"; }
  else if (p[0]==="gallery"){
    if (p.length >= 3) { r.name = "galleryChar"; r.params.slug = p[1]; r.params.charId = p[2]; }
    else if (p.length === 2) {
      const isChar = D.CHARACTERS.some(c => c.id === p[1]);
      if (isChar) { r.name = "galleryChar"; r.params.charId = p[1]; }
      else { r.name = "gallery"; r.params.slug = p[1]; }
    } else { r.name = "gallery"; r.params.slug = D.PRIMARY_SLUG || (D.STORIES[0]?.slug || ""); }
  }
  else if (p[0]==="story"){ r.params.slug=p[1]; r.name = { chapters:"chapters", recap:"recap", extras:"extras", updates:"storyUpdates" }[p[2]] || "story"; }
  else if (p[0]==="read"){ r.params.id=p[1]; r.name="read"; }
  else if (p[0]==="studio"){
    window.location.href = p[1] === "write" ? "writer.html" : (p[1] === "chapters" ? "admin.html?view=chapters" : "admin.html");
    r.name = "home";
  }
  return r;
}

function nav(path){ if (typeof closeSheet === "function") closeSheet(); if(path===location.hash||( "#"+path)===location.hash){ render(); } else { location.hash = path; } }


function backendSetupRequired(){ return !backendState.loaded || (!!backendState.error && !(D.STORIES || []).length); }
function backendSetupView(){
  const msg = backendState.error?.message || authState.error?.message || "Loading the subscription catalog from Supabase.";
  const configured = configuredSupabase();
  if ((backendState.loading || !authState.ready) && configured) return `<div class="reader-loading"><div class="reader-spinner"></div><h3>Loading member library</h3><p>Fetching stories, chapter catalog, and access state from Supabase.</p></div>`;
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return `<div class="empty reader-recovery" style="padding-top:90px"><div class="em">${I.alert}</div><h3>${offline ? "You're offline" : "Library temporarily unavailable"}</h3><p>${offline ? "Reconnect to the internet and the reader will try again automatically." : "The library did not load this time. Retry first, or use Repair & reload to bypass stale site files without deleting your sign-in or reader preferences."}</p><div class="reader-recovery-actions"><button class="btn story" data-act="retry-library">${I.sync}Try again</button><button class="btn ghost" data-act="repair-reader">Repair &amp; reload</button><button class="btn ghost" data-nav="/help">${I.help}Reader help</button></div>${isAdmin()?`<div class="card" style="text-align:left;max-width:640px;margin:16px auto"><div style="font-weight:700;margin-bottom:8px">Admin diagnostic</div><p class="faint" style="font-size:.78rem;margin:0">${esc(msg)}</p></div>`:""}</div>`;
}
function render(options = {}){
  const scrollY = window.scrollY || 0;
  const focused = options.preserveScroll ? document.activeElement : null;
  const focusedId = focused && ["toc-search-input", "lib-search", "gallery-search-input"].includes(focused.id) ? focused.id : "";
  const focusedSelection = focusedId && typeof focused.selectionStart === "number" ? [focused.selectionStart, focused.selectionEnd] : null;
  const focusKeys = ["act", "homeLayout", "homeTab", "homeTier", "tag", "chapterSort", "feedFilter", "follow", "mpFilter"];
  const focusData = focused?.dataset ? Object.entries(focused.dataset).filter(([key])=>focusKeys.includes(key)) : [];
  if (typeof closeGalleryLightbox === "function" && document.getElementById("gallery-lightbox")) closeGalleryLightbox();
  const prevRouteName = route.name; route = parseHash(); if (!options.preserveScroll) { if (route.name === "home") State.homeGalleryShuffleContext = ""; if ((route.name === "gallery" || route.name === "galleryChar") && prevRouteName !== route.name) State.galleryShuffleContext = ""; }
  const main = document.getElementById("main");
  const inReader = route.name === "read";
  const inStudio = /^studio/.test(route.name);
  if (typeof closeReaderPreferences === "function") closeReaderPreferences();
  if (typeof closeChapterDrawer === "function") closeChapterDrawer(true);
  if (!inReader && typeof teardownReader === "function") teardownReader();
  if (route.name !== "media" && typeof window !== "undefined" && typeof window.teardownMediaStream === "function") window.teardownMediaStream();
  if (!inReader && window.ChapterMediaEmbed && typeof window.ChapterMediaEmbed.unmount === "function") window.ChapterMediaEmbed.unmount();
  document.body.classList.toggle("in-reader", inReader);
  document.body.classList.toggle("in-studio", inStudio);
  document.body.classList.toggle("in-gallery", route.name === "gallery" || route.name === "galleryChar");
  const view = VIEWS[route.name] || VIEWS.home;
  const catalogIndependent = ["help","checkAccess","wrongAccount","contact","settings"].includes(route.name);
  const html = (!inStudio && !catalogIndependent && backendSetupRequired()) ? backendSetupView() : (inStudio && !isAdmin()) ? adminGate() : view();
  const apply = ()=>{
    if (inReader){
      main.innerHTML = html;
    } else if (inStudio){
      main.innerHTML = `<div class="vt studio-body">${html}</div>`;
    } else {
      const useVtClass = !options.preserveScroll && !options.noTransition && !(typeof document.startViewTransition === "function" && !prefersReducedMotion());
      main.innerHTML = `<div class="${useVtClass ? "vt" : ""}">${html}</div>`;
    }
    if (inStudio && isAdmin()){ ensureStudioChrome(); }
    else if (inReader){ removeAppChrome(); }
    else { ensureChrome(); }
    afterRender();
    if (options.preserveScroll) {
      if (focusedId) {
        const input = document.getElementById(focusedId);
        if (input && typeof input.focus === "function") {
          input.focus({ preventScroll:true });
          if (focusedSelection && typeof input.setSelectionRange === "function") {
            try { input.setSelectionRange(focusedSelection[0], focusedSelection[1]); } catch (_) {}
          }
        }
      } else if (focusData.length) {
        const match = [...main.querySelectorAll("[data-act],[data-chapter-sort],[data-follow]")].find(el=>focusData.every(([key,value])=>el.dataset[key]===value));
        if (match && typeof match.focus === "function") match.focus({ preventScroll:true });
      }
    } else if (prevRouteName !== route.name && !inReader && !window._mediaSkipScrollReset && typeof main?.focus === "function") {
      if (typeof main.hasAttribute === "function" && !main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
      main.focus({ preventScroll:true });
    }
    if (window.scrollTo && !window._mediaSkipScrollReset) { try { window.scrollTo(0,options.preserveScroll ? scrollY : 0); } catch(e){} }
    window._mediaSkipScrollReset = false;
  };
  if (typeof document.startViewTransition === "function" && !prefersReducedMotion() && !inReader && !inStudio && !options.noTransition && !options.preserveScroll) {
    try {
      const vt = document.startViewTransition(apply);
      vt.finished.finally(() => {
        document.querySelectorAll('[style*="mp-active-hero"]').forEach(el => { el.style.viewTransitionName = ""; });
      });
    } catch (_) {
      apply();
    }
  } else {
    apply();
  }
}
function adminGate(){
  return `<div class="empty" style="padding-top:90px"><div class="em">${I.shield}</div><h3>Admin access required</h3><p>The author studio is only visible to profiles with the <code>admin</code> role. Use the main admin CMS for production access controls.</p>${authState.user?`<a class="btn story" href="admin.html">${I.external}Open admin CMS</a>`:`<button class="btn story" data-sheet="persona">${I.user}Sign in</button>`}<button class="btn ghost" data-nav="/">Back to reader</button></div>`;
}
function prefersReducedMotion(){ return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }

let chromeBuilt = false;
let lastTopbarHtml = "";
let lastBottomnavHtml = "";
let lastSidenavHtml = "";
function refreshTopbarChrome(){
  const app = document.getElementById("app");
  if (!app || route?.name === "read") return;
  const nextTopbarHtml = topbar();
  let topEl = document.querySelector(".topbar");
  if (topEl && nextTopbarHtml === lastTopbarHtml) return;
  if (!topEl){ topEl = document.createElement("header"); app.insertBefore(topEl, document.getElementById("main")); }
  topEl.outerHTML = nextTopbarHtml;
  lastTopbarHtml = nextTopbarHtml;
}
function ensureChrome(){
  const app = document.getElementById("app");
  document.body.classList.toggle("reader-nav-collapsed", store.readerNavCollapsed === true);
  // remove studio chrome if present (leaving studio)
  const studioTopEl = document.querySelector(".studio-top");
  if (studioTopEl) studioTopEl.remove();
  document.body.classList.remove("in-studio");
  const nextTopbarHtml = topbar();
  let topEl = document.querySelector(".topbar");
  if (!topEl || nextTopbarHtml !== lastTopbarHtml) {
    if (!topEl){ topEl=document.createElement("header"); app.insertBefore(topEl, document.getElementById("main")); }
    topEl.outerHTML = nextTopbarHtml;
    lastTopbarHtml = nextTopbarHtml;
  }
  const active = {home:"home",media:"home",library:"library",story:"library",chapters:"library",recap:"library",extras:"library",storyUpdates:"library",collections:"library",collection:"library",gallery:"gallery",galleryChar:"gallery",updates:"feed",calendar:"feed",shelf:"shelf",bookmarks:"shelf",quotes:"shelf",history:"shelf",vault:"vault",benefits:"vault",settings:"cog",help:"help",checkAccess:"help",wrongAccount:"help",contact:"help"}[route.name] || "";
  const nextBottomnavHtml = bottomnav(active);
  let navEl = document.querySelector(".bottomnav");
  if (!navEl || nextBottomnavHtml !== lastBottomnavHtml) {
    if (!navEl){ navEl=document.createElement("nav"); app.appendChild(navEl); }
    navEl.outerHTML = nextBottomnavHtml;
    lastBottomnavHtml = nextBottomnavHtml;
  }
  const nextSidenavHtml = sidenav(active);
  let sideEl = document.querySelector(".sidenav");
  if (!sideEl || nextSidenavHtml !== lastSidenavHtml) {
    if (!sideEl){ sideEl=document.createElement("nav"); app.appendChild(sideEl); }
    sideEl.outerHTML = nextSidenavHtml;
    lastSidenavHtml = nextSidenavHtml;
  }
  chromeBuilt = true;
}
function removeAppChrome(){
  const tb=document.querySelector(".topbar"); if(tb) tb.remove();
  const nv=document.querySelector(".bottomnav"); if(nv) nv.remove();
  const sn=document.querySelector(".sidenav"); if(sn) sn.remove();
  const st=document.querySelector(".studio-top"); if(st) st.remove();
  lastTopbarHtml = "";
  lastBottomnavHtml = "";
  lastSidenavHtml = "";
}
function ensureStudioChrome(){
  const app = document.getElementById("app");
  removeAppChrome();
  let st = document.querySelector(".studio-top");
  if(!st){ st=document.createElement("header"); st.className="studio-top"; app.insertBefore(st, document.getElementById("main")); }
  st.outerHTML = studioTop();
}
function studioTop(){
  const active = { studioOverview:"", studioChapters:"chapters", studioAccess:"access", studioAnnouncements:"announcements", studioMedia:"media", studioAnalytics:"analytics", studioSettings:"settings" }[route.name];
  const nav=[
    ["","Overview","overview"],["chapters","Chapters","book"],["access","Access","vault"],
    ["announcements","Posts","msg"],["media","Media","spark"],["analytics","Stats","grid"],["settings","Settings","cog"]
  ];
  return `<div class="studio-top">
    <div class="st-row">
      <a class="brand" href="#/studio" data-nav="/studio">${brandMark()}<span class="btxt"><span class="serif">Aether Studio</span><small>Author CMS</small></span></a>
      <span class="exit"><button class="btn sm ghost" data-nav="/">${I.chevL}Exit to reader</button></span>
    </div>
    <nav class="studio-nav">${nav.map(([p,l,ic])=>`<a href="#/studio${p?'/'+p:''}" data-nav="/studio${p?'/'+p:''}" class="${active===p?'active':''}">${I[ic]}<span>${l}</span></a>`).join("")}</nav>
  </div>`;
}

/* ============ views registry ============ */
const VIEWS = {};

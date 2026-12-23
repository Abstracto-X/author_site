/* Extracted from js/subscription/aether-app.js. Classic browser script; keep script order in index.html. */
"use strict";

/* ============ sheets ============ */
let currentSheet = null;
let sheetReturnFocus = null;
function openSheet(builder, opts){
  opts = opts||{};
  if (readerPreferencesOpen) closeReaderPreferences();
  if (chapterDrawerOpen) closeChapterDrawer(true);
  const opener = currentSheet ? sheetReturnFocus : document.activeElement;
  closeSheet(true);
  sheetReturnFocus = opener;
  const scrim = document.querySelector(".scrim") || (()=>{const d=document.createElement("div");d.className="scrim";document.body.appendChild(d);return d;})();
  const sheet = document.querySelector(".sheet") || (()=>{const d=document.createElement("div");d.className="sheet";document.body.appendChild(d);return d;})();
  sheet.classList.remove("membership-sheet", "profile-evil-sheet");
  sheet.innerHTML = `<span class="grip"></span>${builder()}`;
  sheet.classList.toggle("profile-evil-sheet", !!sheet.querySelector(".reader-profile--evil"));
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-label", sheet.querySelector("h2")?.textContent || "Reader dialog");
  sheet.setAttribute("tabindex", "-1");
  sheet.inert = false;
  const app = document.getElementById("app");
  if (app) app.inert = true;
  document.body.classList.add("has-sheet");
  const openedSheet = { builder, opts };
  currentSheet = openedSheet;
  if (typeof updateMembershipWidget === "function") updateMembershipWidget();
  requestAnimationFrame(()=>{
    if(currentSheet !== openedSheet) return;
    scrim.classList.add("open"); sheet.classList.add("open"); sheet.focus({preventScroll:true});
    const profileFrame = sheet.querySelector(".reader-profile-frame-art");
    if (profileFrame && typeof renderProfileFrame === "function") renderProfileFrame(profileFrame, profileFrame.closest("[data-frame]")?.dataset.frame);
    if (typeof setupUnlockCountdowns === "function") setupUnlockCountdowns();
    if (opts.onMount) opts.onMount(sheet);
  });
}
function closeSheet(silent){
  const scrim = document.querySelector(".scrim"), sheet = document.querySelector(".sheet");
  if (scrim) scrim.classList.remove("open");
  if (sheet) { sheet.classList.remove("open"); sheet.inert = true; }
  const app = document.getElementById("app");
  if (app) app.inert = false;
  document.body.classList.remove("has-sheet");
  document.body.classList.remove("has-membership-sheet");
  currentSheet = null;
  if (typeof updateMembershipWidget === "function") updateMembershipWidget();
  if (!silent && sheetReturnFocus?.isConnected) sheetReturnFocus.focus({preventScroll:true});
  sheetReturnFocus = null;
}

let readerPreferencesOpen = false;
let readerPreferencesTab = "text";
function readerPreferencesPanel(){
  const st=store.settings;
  const tab = ["text","theme","tools"].includes(readerPreferencesTab) ? readerPreferencesTab : "text";
  const themes=[["dark","Dark"],["light","Light"],["parchment","Parchment"],["custom","Custom"]];
  const lineHeights=[[1.55,"Tight"],[1.78,"Normal"],[1.95,"Relaxed"],[2.1,"Airy"]];
  const closestLh = lineHeights.reduce((best,[v])=>Math.abs(v-st.lineHeight)<Math.abs(best-st.lineHeight)?v:best, lineHeights[1][0]);
  const fontPct = Math.round((Number(st.fontScale) || 1) * 100);
  const brightPct = Math.round(Number(st.readerBrightness) || 100);
  const f = currentChapter;
  const ch = f?.ch;
  const bk = ch ? !!store.bookmarks.find(b=>b.chapterId===ch.id) : false;
  const marked = ch ? !!store.readMarked[ch.id] : false;
  const cmt = ch ? commentCount(ch.id) : 0;

  let bodyHtml = "";
  if (tab === "text") {
    bodyHtml = `<div class="rp-panel" role="tabpanel">
      <div class="rp-stepper-row">
        <div class="rp-stepper-label"><span>Text size</span>${fontPct !== 100 ? `<button type="button" class="rp-reset" data-step-font="reset">Reset</button>` : ""}</div>
        <div class="rp-stepper">
          <button type="button" data-step-font="-0.05" aria-label="Decrease text size" ${fontPct <= 80 ? "disabled" : ""}>A&minus;</button>
          <output class="rp-val">${fontPct}%</output>
          <button type="button" data-step-font="0.05" aria-label="Increase text size" ${fontPct >= 160 ? "disabled" : ""}>A+</button>
        </div>
      </div>
      <div class="set-group rp-group"><label>Line spacing</label><div class="seg">${lineHeights.map(([v,l])=>`<button type="button" class="${closestLh===v?'active':''}" data-set-line-height="${v}">${l}</button>`).join("")}</div></div>
      <div class="set-group rp-group"><label>Text width</label><div class="seg">${[[38,"Compact"],[46,"Medium"],[54,"Wide"],[62,"X-Wide"]].map(([k,l])=>`<button type="button" class="${st.readerWidth===k?'active':''}" data-set-width="${k}">${l}</button>`).join("")}</div></div>
      <div class="rp-toggle-wrap">${toggleRow("dyslexiaMode","Dyslexia mode","Clearer sans-serif face with roomier spacing",st.dyslexiaMode)}</div>
    </div>`;
  } else if (tab === "theme") {
    bodyHtml = `<div class="rp-panel" role="tabpanel">
      <div class="set-group rp-group"><label>Page color</label><div class="reader-theme-choices">${themes.map(([k,l])=>`<button type="button" class="reader-theme-choice ${normalizeReaderTheme(st.readerTheme)===k?'active':''}" data-set-reader-theme="${k}" aria-pressed="${normalizeReaderTheme(st.readerTheme)===k}"><span class="reader-theme-dot theme-${k}" ${k==='custom'?`style="background:${esc(st.readerCustomBg)}"`:''}></span>${l}</button>`).join("")}</div></div>
      ${normalizeReaderTheme(st.readerTheme)==="custom"?`<div class="set-group rp-group reader-color-field"><label for="reader-custom-color">Custom background</label><div><input id="reader-custom-color" type="color" value="${esc(st.readerCustomBg)}" data-reader-custom-color><output>${esc(st.readerCustomBg.toUpperCase())}</output></div></div>`:""}
      <div class="rp-stepper-row">
        <div class="rp-stepper-label"><span>Page brightness</span>${brightPct !== 100 ? `<button type="button" class="rp-reset" data-step-brightness="reset">Reset</button>` : ""}</div>
        <div class="rp-stepper">
          <button type="button" data-step-brightness="-10" aria-label="Decrease brightness" ${brightPct <= 50 ? "disabled" : ""}>&minus;</button>
          <output class="rp-val">${brightPct}%</output>
          <button type="button" data-step-brightness="10" aria-label="Increase brightness" ${brightPct >= 125 ? "disabled" : ""}>+</button>
        </div>
      </div>
    </div>`;
  } else {
    bodyHtml = `<div class="rp-panel" role="tabpanel">
      ${ch ? `<div class="reader-misc-grid">
        <button type="button" class="reader-misc-btn ${bk?'active':''}" data-act="reader-bookmark">${bk?I.bookmarkFill:I.bookmark}<span>${bk?'Bookmarked':'Bookmark'}</span></button>
        <button type="button" class="reader-misc-btn ${marked?'active':''}" data-act="reader-markread">${I.check}<span>${marked?'Marked read':'Mark read'}</span></button>
        <button type="button" class="reader-misc-btn" data-act="reader-savequote">${I.quote}<span>Save quote</span></button>
        <button type="button" class="reader-misc-btn" data-act="reader-comments">${I.msg}<span>Notes${cmt?` (${cmt})`:''}</span></button>
        <button type="button" class="reader-misc-btn" data-act="share-chapter" data-chapter-id="${esc(ch.id)}">${I.share}<span>Share link</span></button>
        <a class="reader-misc-btn" href="#/settings" data-nav="/settings">${I.cog}<span>Site settings</span></a>
      </div>` : `<a class="reader-misc-btn" href="#/settings" data-nav="/settings">${I.cog}<span>Site settings</span></a>`}
    </div>`;
  }

  return `<div class="reader-preferences-head"><h2>Reader settings</h2><button type="button" class="close-x" data-act="close-reader-preferences" aria-label="Close reader settings">${I.x}</button></div>
  <div class="rp-tabs" role="tablist" aria-label="Reader settings sections">
    <button type="button" role="tab" aria-selected="${tab==='text'}" class="${tab==='text'?'active':''}" data-reader-pref-tab="text">Text</button>
    <button type="button" role="tab" aria-selected="${tab==='theme'}" class="${tab==='theme'?'active':''}" data-reader-pref-tab="theme">Theme</button>
    <button type="button" role="tab" aria-selected="${tab==='tools'}" class="${tab==='tools'?'active':''}" data-reader-pref-tab="tools">Tools</button>
  </div>
  ${bodyHtml}`;
}
function openReaderPreferences(){
  if(route?.name!=="read") return;
  closeSheet(true);
  closeChapterDrawer();
  const panel=document.querySelector(".reader-preferences")||(()=>{const d=document.createElement("aside");d.className="reader-preferences";d.setAttribute("aria-label","Reader settings");document.body.appendChild(d);return d;})();
  panel.innerHTML=readerPreferencesPanel();
  panel.style.cssText=readerThemeStyle(store.settings);
  readerPreferencesOpen=true;
  document.body.classList.add("has-reader-preferences");
  requestAnimationFrame(()=>panel.classList.add("open"));
}
function refreshReaderPreferences(){
  const panel=document.querySelector(".reader-preferences");
  if(panel&&readerPreferencesOpen) panel.innerHTML=readerPreferencesPanel();
}
function closeReaderPreferences(){
  const panel=document.querySelector(".reader-preferences");
  if(panel) panel.classList.remove("open");
  readerPreferencesOpen=false;
  document.body.classList.remove("has-reader-preferences");
}
function toggleReaderPreferences(){ readerPreferencesOpen?closeReaderPreferences():openReaderPreferences(); }

let chapterDrawerOpen = false;
let chapterDrawerSort = "asc";
let chapterDrawerReturnFocus = null;
function scrollChapterDrawerToCurrent(drawer){
  const list = drawer?.querySelector(".rcd-list");
  const activeRow = list?.querySelector(".rcd-row.is-current");
  if (!list || !activeRow) return;
  const targetTop = Math.max(0, activeRow.offsetTop - Math.max(0, (list.clientHeight - activeRow.offsetHeight) / 2));
  list.scrollTop = targetTop;
}
function chapterDrawerPanel(){
  const f = currentChapter;
  if (!f || !f.story) return "";
  const { story, ch: activeCh } = f;
  const chapters = Array.isArray(story.chapters) ? story.chapters : [];
  const ordered = chapterDrawerSort === "desc" ? chapters.slice().reverse() : chapters;
  const rowsHtml = ordered.map(ch => {
    const r = chapterResolved(ch);
    const readable = isReadable(r);
    const locked = !readable && r.state !== "preview";
    const isCurrent = activeCh && String(ch.id) === String(activeCh.id);
    const prog = store.progress[ch.id];
    const read = store.readMarked[ch.id] || (prog && prog.pct >= 100);
    const act = readable ? `data-read="${esc(ch.id)}"` : (r.state === "preview" ? `data-preview="${esc(ch.id)}"` : `data-lock="${esc(ch.id)}"`);
    const tierVisual = typeof chapterTierVisual === "function" ? chapterTierVisual(ch) : null;
    const statusIcon = isCurrent
      ? `<span class="rcd-dot rcd-dot--current" aria-hidden="true"></span>`
      : (read
        ? `<span class="rcd-ic rcd-ic--read" aria-hidden="true">${I.check}</span>`
        : (locked
          ? `<span class="rcd-ic rcd-ic--locked" aria-hidden="true" style="color:${typeof getLockColor === 'function' ? getLockColor(ch) : 'var(--read-dim)'}">${I.lock}</span>`
          : `<span class="rcd-dot" aria-hidden="true"></span>`));
    const showTier = locked && tierVisual && tierVisual.label && tierVisual.label !== "Public" && tierVisual.label !== "Free";
    const heading = typeof formatChapterHeading === "function" ? formatChapterHeading(ch) : ch.title;
    return `<button type="button" class="rcd-row ${isCurrent?'is-current':''} ${read?'is-read':''} ${locked?'is-locked':''}" ${act} ${isCurrent?'aria-current="true"':''}>
      <span class="rcd-status">${statusIcon}</span>
      <span class="rcd-main">
        <span class="rcd-title">${esc(heading)}</span>
        <span class="rcd-meta">
          ${ch.is_nsfw ? `<span class="rcd-badge rcd-badge--mature">18+</span>` : ""}
          ${showTier ? `<span class="rcd-badge">${esc(tierVisual.label)}</span>` : ""}
          ${r.state === "preview" ? `<span class="rcd-badge">Preview</span>` : ""}
          ${isCurrent ? `<span class="rcd-current-label">Reading now</span>` : ""}
        </span>
      </span>
    </button>`;
  }).join("");
  return `<span class="rcd-grip" aria-hidden="true"></span>
    <div class="rcd-head">
      <div class="rcd-head-txt">
        <div class="sheet-kicker">${esc(story.title)}</div>
        <h2>Chapters <span class="rcd-count">${chapters.length}</span></h2>
      </div>
      <div class="rcd-head-actions">
        <button type="button" class="rcd-sort-btn" data-act="reader-chapters-sort" aria-label="Reverse chapter order" title="Reverse chapter order">${chapterDrawerSort === "desc" ? "Newest first" : "Oldest first"}</button>
        <button type="button" class="close-x" data-act="close-chapter-drawer" aria-label="Close chapter list">${I.x}</button>
      </div>
    </div>
    <div class="rcd-list" role="list">${rowsHtml || `<p class="rcd-empty">No chapters available.</p>`}</div>`;
}
function openChapterDrawer(){
  if (route?.name !== "read" || !currentChapter) return;
  const opener = chapterDrawerOpen ? chapterDrawerReturnFocus : document.activeElement;
  closeSheet(true);
  closeReaderPreferences();
  chapterDrawerReturnFocus = opener;
  const scrim = document.querySelector(".reader-chapters-scrim") || (()=>{const d=document.createElement("div");d.className="reader-chapters-scrim";d.dataset.act="close-chapter-drawer";document.body.appendChild(d);return d;})();
  const drawer = document.querySelector(".reader-chapters-drawer") || (()=>{const d=document.createElement("aside");d.className="reader-chapters-drawer";d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.setAttribute("aria-label","Chapter list");d.setAttribute("tabindex","-1");document.body.appendChild(d);return d;})();
  drawer.innerHTML = chapterDrawerPanel();
  drawer.style.cssText = readerThemeStyle(store.settings);
  drawer.setAttribute("tabindex", "-1");
  drawer.inert = false;
  const app = document.getElementById("app");
  if (app) app.inert = true;
  chapterDrawerOpen = true;
  document.body.classList.add("has-chapter-drawer");
  requestAnimationFrame(()=>{
    if (!chapterDrawerOpen) return;
    scrim.classList.add("open");
    drawer.classList.add("open");
    scrollChapterDrawerToCurrent(drawer);
    const focusTarget = drawer.querySelector(".rcd-row.is-current") || drawer.querySelector(".close-x") || drawer;
    if (focusTarget && typeof focusTarget.focus === "function") focusTarget.focus({ preventScroll:true });
  });
}
function refreshChapterDrawer(){
  const drawer = document.querySelector(".reader-chapters-drawer");
  if (drawer && chapterDrawerOpen) {
    drawer.innerHTML = chapterDrawerPanel();
    drawer.style.cssText = readerThemeStyle(store.settings);
    scrollChapterDrawerToCurrent(drawer);
  }
}
function closeChapterDrawer(silent){
  const scrim = document.querySelector(".reader-chapters-scrim");
  const drawer = document.querySelector(".reader-chapters-drawer");
  if (scrim) scrim.classList.remove("open");
  if (drawer) { drawer.classList.remove("open"); drawer.inert = true; }
  const app = document.getElementById("app");
  if (app && !currentSheet) app.inert = false;
  chapterDrawerOpen = false;
  document.body.classList.remove("has-chapter-drawer");
  if (!silent && chapterDrawerReturnFocus?.isConnected && typeof chapterDrawerReturnFocus.focus === "function") {
    chapterDrawerReturnFocus.focus({ preventScroll:true });
  }
  chapterDrawerReturnFocus = null;
}
function toggleChapterDrawer(){ chapterDrawerOpen ? closeChapterDrawer() : openChapterDrawer(); }

/* ============ SHEETS (builders) ============ */
function wallpaperSwatches(story) {
  if (!story) return "";
  const wallpapers = story.wallpapers || [];
  const activeWp = store.settings.bgImageUrl || "default";
  const defaultCoverUrl = story.cover_image_url || "";
  
  let html = `<div class="wp-swatches" style="display:flex;gap:12px;margin-top:10px;overflow-x:auto;padding-bottom:6px">`;
  
  // 1. Default Cover
  html += `
    <button class="wp-swatch ${activeWp === 'default' ? 'active' : ''}" data-set-bg-url="default" aria-label="Story Cover" style="position:relative;flex:0 0 auto;width:72px;text-align:center;">
      <div class="wp-thumb" style="width:72px;height:96px;border-radius:8px;background-image:url('${defaultCoverUrl}');background-size:cover;background-position:center;border:2px solid ${activeWp === 'default' ? 'var(--accent)' : 'var(--border)'}"></div>
      <span class="nm" style="font-size:0.72rem;display:block;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${activeWp === 'default' ? 'var(--accent)' : 'var(--text-dim)'}">Cover</span>
    </button>
  `;
  
  // 2. Wallpapers
  wallpapers.forEach((wp, idx) => {
    html += `
      <button class="wp-swatch ${activeWp === wp.image_url ? 'active' : ''}" data-set-bg-url="${wp.image_url}" aria-label="${wp.name || 'Wallpaper ' + (idx + 1)}" style="position:relative;flex:0 0 auto;width:72px;text-align:center;">
        <div class="wp-thumb" style="width:72px;height:96px;border-radius:8px;background-image:url('${wp.image_url}');background-size:cover;background-position:center;border:2px solid ${activeWp === wp.image_url ? 'var(--accent)' : 'var(--border)'}"></div>
        <span class="nm" style="font-size:0.72rem;display:block;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${activeWp === wp.image_url ? 'var(--accent)' : 'var(--text-dim)'}">${wp.name || 'Wallpaper ' + (idx + 1)}</span>
      </button>
    `;
  });
  
  html += `</div>`;
  return html;
}

function sheetReaderSettings(){
  return readerPreferencesPanel();
}

function notificationPreferencesForm(){
  const st=store.settings;
  const browserState=("Notification" in window)?Notification.permission:"unsupported";
  return `<form data-notification-form class="notification-preferences-form">
    ${toggleRow("chapterNotifications","New chapter alerts","Show in-app alerts for chapters you can access",st.chapterNotifications)}
    ${toggleRow("browserNotifications","Browser popups","Show alerts while this site is open",st.browserNotifications)}
    <p class="reader-note">Browser permission: ${esc(browserState)}. ${authState.user?'Save to apply notification preferences to your account.':'Sign in to save notification preferences.'}</p>
    <div class="settings-actions">${browserState!=='unsupported'&&browserState!=='granted'?`<button class="btn sm ghost" type="button" data-act="request-browser-notifications">${I.bell}Enable browser permission</button>`:''}<button class="btn sm story" type="submit">${I.check}Save preferences</button></div>
  </form>`;
}
function sheetNotificationSettings(){
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Notification settings</h2><p class="sheet-sub">Choose how new chapter alerts reach you.</p>${notificationPreferencesForm()}`;
}
function sheetNavigation(){
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close navigation">${I.x}</button><h2>Your archive</h2><nav class="reader-more-links" aria-label="All reader pages">${readerNavItems().map(([ic,path,label])=>readerNavLink(ic,path,label,"")).join("")}<a href="#/bookmarks" data-nav="/bookmarks">${I.bookmark}<span>Bookmarks</span></a><a href="#/quotes" data-nav="/quotes">${I.quote}<span>Saved quotes</span></a><a href="#/history" data-nav="/history">${I.clock}<span>Reading history</span></a></nav>`;
}

function sheetSiteSettings(){
  const st=store.settings;
  const story = getActiveStory();
  const storySurface = ["story","chapters","recap","extras","storyUpdates"].includes(route?.name);
  const browserState = ("Notification" in window) ? Notification.permission : "unsupported";
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><div class="sheet-kicker">Site</div><h2>Settings</h2><p class="sheet-sub">Site appearance and notification delivery. Chapter typography lives under Settings (gear icon) while reading.</p>
  <div class="set-group"><label>Site chrome</label>${toggleRow("appBackground","Background artwork","Use the configured site art behind library pages",st.appBackground)}</div>
  ${storySurface && story ? `<div class="set-group"><label>Story backdrop</label>
    <div class="seg">${[["story","Artwork"],["gradient","Ambient"],["solid","Solid"]].map(([k,l])=>`<button class="${st.bgMode===k?'active':''}" data-set-bg-mode="${k}">${l}</button>`).join("")}</div>
    ${st.bgMode === "story" ? wallpaperSwatches(story) : ""}
    ${st.bgMode === "story" ? toggleRow("bgBlur","Soften artwork","Blur the story backdrop behind the page",st.bgBlur) : ""}
  </div>` : ""}
  ${notificationPreferencesForm()}`;
}

function sheetSettings(){
  return sheetSiteSettings();
}
function toggleRow(key,title,sub,on){ return `<div class="toggle-row"><div class="lbl">${title}<small>${sub}</small></div><button type="button" class="switch ${on?'on':''}" role="switch" aria-checked="${!!on}" data-toggle="${key}" aria-label="${title}"></button></div>`; }

function sheetPersona(){
  const P=persona();
  const active = activeEntitlements();
  const signedIn = !!authState.user;
  const avatar = profileAvatar();
  const status = P.admin ? "Admin reader override active" : signedIn ? (active.length ? `${active.length} active entitlement${active.length===1?"":"s"}` : "Signed in, no active member entitlement") : "Guest reader";
  const canEmailSignUp = typeof emailSignUpEnabled === "function" ? emailSignUpEnabled() : true;
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Account</h2>
  <div class="card tinted" style="margin-bottom:14px;display:flex;gap:12px;align-items:center"><span class="profile-avatar">${avatar?`<img src="${esc(avatar)}" alt="" style="width:100%;height:100%;object-fit:cover">`:I.user}</span><div style="flex:1;min-width:0"><div style="font-weight:600;overflow:hidden;text-overflow:ellipsis">${esc(accountLabel())}</div><div class="faint" style="font-size:.76rem">${esc(P.tier || status)}</div></div>${signedIn?`<button class="btn sm ghost" data-sheet="profile">Edit</button><button class="btn sm ghost" data-act="reader-signout">Sign out</button>`:""}</div>
  <div class="quicklinks" style="margin-bottom:16px"><a data-nav="/vault">${I.vault}<span>Vault</span><small>Manage access</small></a><a data-nav="/notifications">${I.bell}<span>Notifications</span><small>Chapter alerts</small></a><a data-nav="/my-shelf">${I.shelf}<span>My Shelf</span><small>Your library</small></a><a href="#/settings" data-nav="/settings">${I.cog}<span>Settings</span><small>Site &amp; notifications</small></a>${isAdmin()?`<a href="writer.html"><span>${I.book}</span><span>Writer</span><small>Draft chapters</small></a><a href="media-studio.html"><span>${I.spark}</span><span>Media Studio</span><small>Media posts</small></a><a href="admin.html"><span>${I.shield}</span><span>Admin CMS</span><small>Production controls</small></a>`:""}</div>
  ${signedIn?`<div class="card" style="margin-bottom:14px"><div class="eyebrow" style="margin-bottom:7px">Entitlements</div>${P.admin?`<div class="between" style="gap:10px;padding:6px 0"><span style="font-weight:600;font-size:.86rem">Admin reader override</span><span class="badge free">active</span></div><p class="faint" style="font-size:.78rem;margin:4px 0 0">This is not a paid/member entitlement; it is attached to your admin profile role.</p>`:active.length?active.map(e=>`<div class="between" style="gap:10px;padding:6px 0"><span style="font-weight:600;font-size:.86rem">${esc(e.tier_name || e.name || e.tier || "Reader access")}</span><span class="badge free">active</span></div>`).join(""):`<p class="faint" style="font-size:.8rem;margin:0">No active entitlement returned yet. Connect provider or redeem an access key.</p>`}</div>`:`<div class="card" style="margin-bottom:14px"><div class="eyebrow" style="margin-bottom:8px">Continue</div><div class="col-flex"><button class="btn story block" type="button" data-act="google-signin">${I.external}Continue with Google</button><div class="faint" style="font-size:.74rem;text-align:center">${canEmailSignUp?"or use email":"New accounts use Google Sign-In. Existing email accounts can sign in below."}</div><form data-auth-form="signin"><div class="col-flex"><input class="pill-input" name="email" type="email" autocomplete="email" placeholder="reader@example.com" style="text-align:left"><input class="pill-input" name="password" type="password" autocomplete="current-password" placeholder="Password" style="text-align:left"><div class="faint" data-auth-status style="font-size:.76rem;min-height:1em"></div><button class="btn ghost block" type="submit">${I.user}Sign in with email</button>${canEmailSignUp?`<button class="btn ghost block" type="button" data-act="show-signup">Create email account</button>`:""}<button class="btn ghost block" type="button" data-act="show-forgot-password">Forgot password?</button></div></form></div></div>`}
  <div class="card" style="margin-top:8px"><div style="font-weight:600;font-size:.86rem">Need help?</div><div class="faint" style="font-size:.74rem;margin-top:4px">Open the Vault to manage access, reconnect a membership provider, or redeem an access key.</div></div>`;
}
function sheetProfile(){
  if (!authState.user) return sheetPersona();
  const avatar = profileAvatar();
  const frames = availableProfileFrames();
  const frame = selectedProfileFrame(frames);
  const evilTheme = profileHasEvilTheme();
  return `<div class="reader-profile${evilTheme?" reader-profile--evil":""}"><button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><span class="reader-profile-kicker">Your account</span><h2>Profile</h2>
    <div class="reader-profile-identity"><div class="reader-profile-avatar-wrap ${frame?"has-frame":""}" data-frame="${frame?.id || "none"}"><button type="button" class="reader-profile-avatar-button" data-act="profile-pick-avatar" aria-label="Change profile photo" title="Change profile photo"><span class="profile-avatar">${avatar?`<img src="${esc(avatar)}" alt="">`:I.user}</span>${frame?`<canvas class="reader-profile-frame-art" aria-hidden="true"></canvas>`:""}<span class="reader-profile-avatar-edit" aria-hidden="true">${I.camera}</span></button><input data-profile-avatar-input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden></div><div class="reader-profile-person"><div class="reader-profile-name-row"><strong>${esc(accountLabel())}</strong><button type="button" data-act="profile-edit-name" aria-label="Change display name" title="Change display name">${I.pen}</button></div><form data-profile-name-form class="reader-profile-name-form" hidden><label for="reader-profile-name">Display name</label><input id="reader-profile-name" name="display_name" value="${esc(authState.profile?.display_name || "")}" maxlength="60" autocomplete="name" required placeholder="Your display name"><button type="submit" aria-label="Save display name" title="Save">${I.check}</button><button type="button" data-act="profile-cancel-name" aria-label="Cancel name change" title="Cancel">${I.x}</button></form><small>${esc(authState.user.email || "")}</small><span data-profile-status role="status" aria-live="polite"></span>${frame?`<div class="reader-profile-frame-picker" aria-label="Profile frame"><span>Profile frame</span><div>${frames.length>1?`<button type="button" data-act="profile-frame-prev" aria-label="Previous profile frame">${I.chevL}</button>`:""}<strong data-profile-frame-label>${esc(frame.label)}</strong>${frames.length>1?`<button type="button" data-act="profile-frame-next" aria-label="Next profile frame">${I.chevR}</button>`:""}</div></div>`:""}</div></div>
    ${membershipProfileBanner()}
    <nav class="reader-profile-links" aria-label="Account shortcuts"><a href="#/vault" data-nav="/vault">${I.vault}<span>Vault</span>${I.chevR}</a><a href="#/notifications" data-nav="/notifications">${I.bell}<span>Notifications</span>${I.chevR}</a><a href="#/my-shelf" data-nav="/my-shelf">${I.shelf}<span>My Shelf</span>${I.chevR}</a><a href="#/settings" data-nav="/settings">${I.cog}<span>Settings</span>${I.chevR}</a>${isAdmin()?`<a href="writer.html">${I.book}<span>Writer</span>${I.chevR}</a><a href="media-studio.html">${I.spark}<span>Media Studio</span>${I.chevR}</a><a href="admin.html">${I.shield}<span>Admin CMS</span>${I.chevR}</a>`:""}</nav>
    <div class="reader-profile-footer"><button type="button" data-act="reader-signout">Sign out</button></div></div>`;
}
function sheetWhatsNew(){
  return `<button type="button" class="close-x" data-act="dismiss-whats-new" aria-label="Close">${I.x}</button><h2>What's new</h2><p class="sheet-sub">Reader upgrades are live on your account.</p>
  <div class="whats-new-list">
    <div class="whats-new-item"><span class="icn">${I.bell}</span><div><b>Chapter notifications</b><p class="faint" style="font-size:.78rem;margin:.2rem 0 0">New chapters now create relevant in-app alerts and browser popups when enabled for your access tier.</p><button class="btn sm ghost" data-sheet="notification-settings">Open notification settings</button></div></div>
    <div class="whats-new-item"><span class="icn">${I.user}</span><div><b>Profile customization</b><p class="faint" style="font-size:.78rem;margin:.2rem 0 0">Choose the name and photo shown with your comments.</p><button class="btn sm ghost" data-sheet="profile">Edit profile</button></div></div>
    <div class="whats-new-item"><span class="icn">${I.spark}</span><div><b>Site background art</b><p class="faint" style="font-size:.78rem;margin:.2rem 0 0">The app shell can now use the configured reader background image.</p><a class="btn sm ghost" href="#/settings" data-nav="/settings">Open settings</a></div></div>
  </div>
  <button class="btn story block" data-act="dismiss-whats-new">${I.check}Got it</button>`;
}
function sheetSignup(){
  const canEmailSignUp = typeof emailSignUpEnabled === "function" ? emailSignUpEnabled() : true;
  if (!canEmailSignUp) {
    return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Save your library</h2><p class="sheet-sub">New email sign-ups are temporarily unavailable. Please use Google Sign-In to create an account. Existing email accounts can still sign in.</p>
    <div class="card" style="margin-bottom:12px"><div class="col-flex"><button class="btn story block" type="button" data-act="google-signin">${I.external}Continue with Google</button><button class="btn ghost block" type="button" data-sheet="persona">Sign in with existing email</button></div></div>`;
  }
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Save your library</h2><p class="sheet-sub">Use Google for the fastest setup, or create an email login for key redemption, membership linking, and future cross-device shelf sync.</p>
  <div class="card" style="margin-bottom:12px"><button class="btn story block" type="button" data-act="google-signin">${I.external}Continue with Google</button></div>
  <form data-auth-form="signup" class="card"><div class="col-flex"><input class="pill-input" name="email" type="email" autocomplete="email" placeholder="reader@example.com" style="text-align:left"><input class="pill-input" name="password" type="password" autocomplete="new-password" placeholder="Password" style="text-align:left"><div class="faint" data-auth-status style="font-size:.76rem;min-height:1em"></div><button class="btn ghost block" type="submit">${I.user}Create email login</button><button class="btn ghost block" type="button" data-sheet="persona">Back to sign in</button></div></form>`;
}
function sheetForgotPassword(){
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Reset password</h2><p class="sheet-sub">Enter your account email and we will send a secure password reset link.</p>
  <form data-auth-form="recover" class="card"><div class="col-flex"><input class="pill-input" name="email" type="email" autocomplete="email" placeholder="reader@example.com" style="text-align:left"><div class="faint" data-auth-status style="font-size:.76rem;min-height:1em"></div><button class="btn story block" type="submit">${I.mail}Send reset link</button><button class="btn ghost block" type="button" data-sheet="persona">Back to sign in</button></div></form>`;
}
function sheetUpdatePassword(){
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Set new password</h2><p class="sheet-sub">Your reset link is verified. Choose a new password for this reader account.</p>
  <form data-auth-form="update" class="card"><div class="col-flex"><input class="pill-input" name="password" type="password" autocomplete="new-password" placeholder="New password" style="text-align:left"><div class="faint" data-auth-status style="font-size:.76rem;min-height:1em"></div><button class="btn story block" type="submit">${I.user}Update password</button></div></form>`;
}
function sheetLock(chId){
  const f=byId(chId); if(!f) return "<p>Not found.</p>"; const {ch,story}=f; const r=chapterResolved(ch);
  const dispNum = typeof chapterDisplayNumber === "function" ? chapterDisplayNumber(ch) : (ch.n ? String(ch.n) : "");
  const subLine = `${esc(story.title)}${dispNum ? ` · Chapter ${esc(dispNum)}` : ""}`;
  if (r.state === "temporarily_unavailable") {
    return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button>
    <div class="chapter-unavailable-card" style="padding:12px 0;box-shadow:none;border:0;background:transparent">
      <h2>This chapter is temporarily unavailable.</h2>
      <p class="muted" style="font-size:.86rem">The author has temporarily pulled this chapter for updates or review.</p>
      <button class="btn ghost block" data-act="close-sheet">Close</button>
    </div>`;
  }
  const isMatureCodeGate = ch.access_state_backend === "locked_mature_code" || ch.required_tier_slug === "webnovel-pass";
  if (ch.is_nsfw && !ch.required_tier_id && !isMatureCodeGate && !isReadable(r)) {
    return `<div class="locked-fallback"><h2>${esc(ch.title)}</h2><p class="muted">${esc(reasonFor(ch,r))}</p>
      <button class="btn ghost" data-act="close-sheet">Close</button></div>`;
  }
  const countdownPanel = typeof renderUnlockCountdownPanel === "function"
    ? renderUnlockCountdownPanel(ch)
    : (typeof renderUnlockCountdownPill === "function" && renderUnlockCountdownPill(ch)
      ? `<div class="unlock-countdown-panel">${renderUnlockCountdownPill(ch)}</div>`
      : "");
  const tierHeading = isMatureCodeGate
    ? "Mature Access Pass"
    : (ch.required_tier_name && ch.required_tier_name !== "Public" ? `Requires ${ch.required_tier_name} or higher` : accessTag(r)[1]);
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button>
  <div style="display:flex;gap:12px;align-items:center;margin-bottom:6px"><span class="ax ${accessTag(r)[0]}" style="font-size:1.5rem"><span class="ic" style="width:28px;height:28px">${isMatureCodeGate?I.key:accessTag(r)[2]}</span></span><div><h2>${esc(ch.title)}</h2><div class="sheet-sub" style="margin:0">${subLine} · ${esc(tierHeading)}</div></div></div>
  <div class="card" style="margin-bottom:14px"><p class="muted" style="font-size:.86rem;margin:0">${esc(reasonFor(ch,r))}</p></div>
  ${countdownPanel}
  <div class="col-flex" style="gap:9px">
    ${ch.state==='preview'?`<button class="btn story block" data-preview="${ch.id}" data-act="close-sheet">${I.eye}Read the preview</button>`:""}
    ${isMatureCodeGate
      ? `<button class="btn story block" data-act="open-membership">${I.vault}Subscribe</button>
         <button class="btn ghost block" data-act="redeem-access-code" data-chapter-id="${esc(ch.id)}">${I.key}Redeem Access Code</button>`
      : `${r.state==='expired'?`<button class="btn story block" data-act="open-membership">${I.sync}Renew subscription</button>`:`<button class="btn ${ch.state==='preview'?'ghost':'story'} block" data-act="open-membership">${I.vault}Unlock this chapter</button>`}
         <button class="btn ghost block" data-sheet="redeem">${I.key}Redeem an access key</button>`}
    <a class="btn ghost block" data-nav="/benefits">${I.spark}See what access unlocks</a>
    <a class="btn ghost block" data-nav="/support/check-access">${I.shield}Why is this locked?</a>
  </div>`;
}
function sheetRedeem(){
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button>
  <h2>Redeem an access code</h2>
  <p class="sheet-sub">Enter the code you received. Spaces and capital letters don’t matter.</p>
  <form data-redeem-form><div class="col-flex">
    <label for="key-input-sheet">Access code</label>
    <input id="key-input-sheet" class="pill-input" name="key" style="text-align:left;letter-spacing:.05em" placeholder="For example, BlueMoon" autocomplete="off" spellcheck="false" required aria-describedby="key-error">
    <div id="key-error" class="faint" role="status" style="font-size:.8rem;min-height:1em"></div>
    <button class="btn story block" type="submit">${I.key}Redeem code</button>
    ${authState.user ? '<button class="btn ghost block" type="button" data-sheet="connect-provider">Back to access options</button>' : ''}
  </div></form>`;
}
function sheetConnectPatreon(){
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Activate with Patreon</h2><p class="sheet-sub">Patreon verifies membership; your reader account keeps access, keys, progress, and provider links together.</p>
  <div class="card" style="margin-bottom:14px"><div class="between"><div><div style="font-weight:600">One smooth flow</div><div class="faint" style="font-size:.78rem">${authState.user?"We will send you to Patreon, then sync your tier back here.":"Continue with Google first, then we will automatically send you to Patreon to activate access."}</div></div>${I.vault}</div></div>
  <div class="col-flex" style="gap:9px">${authState.user?`<button class="btn story block" data-act="connect-patreon-go">${I.vault}Continue with Patreon</button>`:`<button class="btn story block" data-act="google-then-patreon">${I.external}Continue with Google, then Patreon</button><button class="btn ghost block" data-sheet="persona">${I.user}Use email instead</button>`}<button class="btn ghost block" data-sheet="redeem">${I.key}I have a key instead</button><a class="btn ghost block" data-nav="/support/wrong-account">${I.user}Wrong account?</a></div>`;
}
function sheetConnectProvider(){
  const choices = [
    patreonEnabled() ? `<button class="btn story block" data-sheet="connect-patreon">${I.vault}Connect Patreon</button>` : "",
    boostyDiscordEnabled() ? `<button class="btn story block" data-sheet="connect-boosty">${I.msg}Connect Boosty via Discord</button>` : "",
    accessKeysEnabled() ? `<button class="btn block membership-code" data-sheet="redeem">${I.key}Have an access code?</button>` : ""
  ].join("");
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button>
    <h2>${authState.user ? "You’re signed in" : "Your reading access"}</h2>
    <p class="sheet-sub">Choose how to unlock chapters. You can always come back to these options in the Vault.</p>
    <div class="col-flex" style="gap:10px">${choices}
      <button class="btn ghost block" data-act="close-sheet">Continue browsing</button>
    </div>`;
}
function sheetConnectBoosty(){
  const siteName = typeof SITE_NAME !== "undefined" && String(SITE_NAME || "").trim() ? String(SITE_NAME).trim() : "this site";
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Activate with Boosty</h2><p class="sheet-sub">Boosty assigns your subscriber role in Discord; ${esc(siteName)} verifies that role without reading your messages.</p>
  <div class="card" style="margin-bottom:14px"><div style="font-weight:600;margin-bottom:6px">Before connecting</div><ol class="faint" style="font-size:.78rem;line-height:1.65;margin:0;padding-left:20px"><li>Subscribe to the matching tier on Boosty.</li><li>Connect the same Discord account in Boosty Connected Apps.</li><li>Join the ${esc(siteName)} Discord server and wait for the subscriber role.</li></ol></div>
  <div class="col-flex" style="gap:9px">
    ${BOOSTY_URL?`<button class="btn ghost block" data-act="open-boosty">${I.external}Open the Boosty page</button>`:""}
    ${authState.user?`<button class="btn story block" data-act="connect-boosty-go">${I.msg}Verify my Discord role</button>`:`<button class="btn story block" data-act="google-then-boosty">${I.external}Continue with Google, then Discord</button><button class="btn ghost block" data-sheet="persona">${I.user}Use email instead</button>`}
    <button class="btn ghost block" data-sheet="redeem">${I.key}I have a key instead</button>
    <a class="btn ghost block" data-nav="/support/wrong-account">${I.user}Wrong Discord account?</a>
  </div>`;
}
function sheetContext(){
  const f=currentChapter; if(!f) return "<p>Open a chapter first.</p>"; const {ch,story,index}=f;
  const prog=store.progress[ch.id];
  const next=story.chapters[index+1]; const nr=next?chapterResolved(next):null;
  const dispNum = typeof chapterDisplayNumber === "function" ? chapterDisplayNumber(ch) : (ch.n ? String(ch.n) : "");
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>${esc(ch.title)}</h2><div class="sheet-sub">${esc(story.title)}${dispNum ? ` · Chapter ${esc(dispNum)}` : ""}${ch.arc ? ` · ${esc(ch.arc)}` : ""}</div>
  <div class="card" style="margin-bottom:12px">${prog?`<div class="between"><span class="faint" style="font-size:.78rem">Progress</span><span style="font-size:.8rem;font-weight:600">${prog.pct}%</span></div>${progressBar(prog.pct)}`:`<p class="faint" style="font-size:.8rem;margin:0">Not started. Est. ${ch.wordCount || (ch.readTime * 220)} words.</p>`}</div>
  <div class="col-flex" style="gap:8px">
    <button class="btn ghost block" data-act="reader-bookmark">${I.bookmark}${store.bookmarks.find(b=>b.chapterId===ch.id)?'Remove bookmark':'Bookmark chapter'}</button>
    <button class="btn ghost block" data-act="reader-savequote">${I.quote}Save a quote</button>
    <button class="btn ghost block" data-act="reader-markread">${store.readMarked[ch.id]?I.check+'Marked read':'Mark as read'}</button>
    <a class="btn ghost block" data-nav="/story/${story.slug}/recap">${I.list}Read recap</a>
    <a class="btn ghost block" data-nav="/story/${story.slug}/extras">${I.spark}Bonus materials</a>
    ${next?`<div class="card" style="margin-top:4px"><div class="between"><div><div class="faint" style="font-size:.7rem;text-transform:uppercase">Next</div><div style="font-family:var(--serif);font-weight:600">${next.title}</div><div class="faint" style="font-size:.74rem">${axInline(nr)}</div></div>${isReadable(nr)?`<button class="btn sm story" data-read="${next.id}">${I.play}Go</button>`:`<button class="btn sm" data-lock="${next.id}">${accessTag(nr)[3]}</button>`}</div></div>`:""}
  </div>`;
}
function sheetParaComments(chId, p){
  const list=paraComments(chId,p);
  const signedIn = !!authState.user;
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><h2>Paragraph note</h2><div class="sheet-sub">${list.length} note${list.length===1?'':'s'} on this paragraph</div>
  <div style="margin-bottom:14px">${list.map(commentHTML).join("")||`<p class="faint" style="font-size:.82rem">No notes yet.</p>`}</div>
  ${signedIn?`<form data-para-form="${chId}" data-para-index="${p}"><div class="col-flex"><div class="faint" style="font-size:.74rem">Posting as <b>${esc(accountLabel())}</b></div><input name="text" placeholder="Add a note on this paragraph…" required><button class="btn sm story" type="submit">${I.msg}Post</button></div></form>`:`<div class="card"><p class="faint" style="font-size:.82rem;margin:0 0 10px">Sign in to add paragraph notes.</p><button class="btn sm story" data-sheet="persona">${I.user}Sign in</button></div>`}`;
}
function sheetImage(fig, cap){
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><div style="border-radius:var(--radius);overflow:hidden;border:1px solid var(--border)">${D.FIG[fig]||""}</div><p class="muted center" style="font-size:.82rem;margin-top:10px;font-style:italic">${cap||""}</p>`;
}

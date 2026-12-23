/* Reader membership welcome flow. The decorations below are intentionally not access data. */
"use strict";

const MEMBERSHIP_WELCOME_KEY = "aether-membership-welcome-v1";
let membershipEmailMode = "signin";
const PROFILE_FRAMES = typeof CONFIG !== 'undefined' ? CONFIG.profileFrames || [] : [];
const profileFrameImages = new Map();
const PROFILE_FRAME_ART = Object.fromEntries(PROFILE_FRAMES.map(frame => [frame.id, {src:frame.src, slice:frame.slice}]));

function loadProfileFrameArt(src){
  if (!profileFrameImages.has(src)) {
    profileFrameImages.set(src, new Promise((resolve,reject)=>{
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => { profileFrameImages.delete(src); reject(new Error("Profile frame unavailable")); };
      image.src = src;
    }));
  }
  return profileFrameImages.get(src);
}
async function renderProfileFrame(canvas, frameId, _retried = false){
  const art = PROFILE_FRAME_ART[frameId];
  if (!canvas || !art) return;
  const cssSize = canvas.clientWidth; // Layout width, unaffected by the sheet's opening transform.
  if (!cssSize) {
    if (!_retried && typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (canvas.isConnected && canvas.closest("[data-frame]")?.dataset.frame === frameId) {
          renderProfileFrame(canvas, frameId, true);
        }
      });
    }
    return;
  }
  const initialPixelSize = Math.round(cssSize * Math.min(window.devicePixelRatio || 1, 3));
  if (canvas.dataset.rendered === frameId && canvas.width === initialPixelSize && canvas.height === initialPixelSize) return;
  if (canvas.dataset.rendered !== frameId) {
    canvas.width = canvas.width; // Clear the previous selection while the new source loads.
    delete canvas.dataset.rendered;
  }
  try {
    const image = await loadProfileFrameArt(art.src);
    if (!canvas.isConnected || canvas.closest("[data-frame]")?.dataset.frame !== frameId) return;
    const latestCssSize = canvas.clientWidth || cssSize;
    if (!latestCssSize) return;
    const pixelSize = Math.round(latestCssSize * Math.min(window.devicePixelRatio || 1, 3));
    canvas.width = pixelSize;
    canvas.height = pixelSize;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    const sourceWidth = art.slice == null ? image.naturalWidth : image.naturalWidth / 3;
    context.drawImage(image, (art.slice || 0) * sourceWidth, 0, sourceWidth, image.naturalHeight, 0, 0, pixelSize, pixelSize);
    canvas.dataset.rendered = frameId;
  } catch (_) { /* The CSS image remains as a fallback if canvas rendering fails. */ }
}

function membershipTier(entitlement){
  if (!entitlement || typeof entitlement !== 'object' || typeof CONFIG === 'undefined') return null;
  return CONFIG.tierPresentation?.[entitlement.tier_id] || null;
}
function profileHasEvilTheme(){
  return activeEntitlements().some(entitlement => membershipTier(entitlement)?.siteTheme === 'evil');
}
function membershipTierCards(){
  const tiers = typeof D !== 'undefined' && Array.isArray(D.ACCESS_TIERS) ? D.ACCESS_TIERS : [];
  if (!tiers.length) return '<p class="membership-provider-note">See the provider page for current membership options.</p>';
  return tiers.filter(tier => tier.is_active !== false).map(tier => {
    const visual = typeof CONFIG !== 'undefined' ? CONFIG.tierPresentation?.[tier.id] : null;
    return `<div class="membership-tier ${esc(visual?.className || 'standard')}"><div><strong>${esc(tier.name || 'Member access')}</strong><small>Explore this tier on the membership page</small></div></div>`;
  }).join('');
}

function availableProfileFrames(){
  if (!authState.user) return [];
  const allowed = new Set(activeEntitlements().flatMap(entitlement => membershipTier(entitlement)?.frameIds || []));
  return PROFILE_FRAMES.filter(frame => allowed.has(frame.id));
}
function profileFrameStorageKey(){ return `aether-profile-frame-v1:${authState.user?.id || ""}`; }
function selectedProfileFrame(frames = availableProfileFrames()){
  if (!frames.length) return null;
  const saved = LS.getItem(profileFrameStorageKey());
  const best = [...activeEntitlements()].sort((a,b)=>Number(b.tier_rank||0)-Number(a.tier_rank||0))[0];
  const defaultId = membershipTier(best)?.defaultFrameId;
  return frames.find(frame => frame.id === saved) || frames.find(frame => frame.id === defaultId) || frames[0];
}
function shiftProfileFrame(direction){
  const frames = availableProfileFrames();
  if (!frames.length) return null;
  const index = Math.max(0, frames.findIndex(frame => frame.id === selectedProfileFrame(frames)?.id));
  const next = frames[(index + (direction < 0 ? -1 : 1) + frames.length) % frames.length];
  LS.setItem(profileFrameStorageKey(), next.id);
  return next;
}
function membershipProfileBanner(){
  if (!authState.user) return "";
  const best = [...activeEntitlements()].sort((a,b)=>Number(b.tier_rank||0)-Number(a.tier_rank||0))[0];
  if (best) {
    const name = best.tier_name || best.name || "Member access";
    const tier = membershipTier(best);
    if (tier?.banner) {
      return `<section class="profile-tier ${tier.className} profile-tier-banner" aria-label="Membership active: ${esc(name)}"><img src="${esc(tier.banner)}" alt="${esc(name)}"></section>`;
    }
    const provider = String(best.provider || best.source || "").toLowerCase();
    const source = provider === "patreon" ? "Patreon" : provider === "boosty_discord" ? "Boosty" : provider === "access_key" ? "access key" : "your account";
    return `<section class="profile-tier ${tier?.className || "member"}" aria-label="Membership status"><span class="profile-tier-state">Membership active</span><strong>${esc(name)}</strong><p>Connected through ${esc(source)}. Chapters included with your tier are available to read.</p><button class="profile-tier-link" data-nav="/vault">View your access ${I.chevR}</button></section>`;
  }
  if (isAdmin()) return `<section class="profile-tier admin" aria-label="Reading access"><span class="profile-tier-state">Reader access</span><strong>All published chapters</strong><p>Your account can read published chapters.</p></section>`;
  if ((authState.entitlements || []).some(entitlement => entitlement.source === "test_override" && entitlement.tier_slug === "free")) {
    return `<section class="profile-tier no-tier" aria-label="Membership status"><span class="profile-tier-state">Reading access</span><strong>Free access</strong><p>Free chapters are ready to read.</p><button class="profile-tier-link" data-nav="/vault">View your access ${I.chevR}</button></section>`;
  }
  const connected = providerIsConnected("patreon") || providerIsConnected("boosty_discord");
  return `<section class="profile-tier no-tier" aria-label="Membership status"><span class="profile-tier-state">Membership</span><strong>${connected ? "Connection needs attention" : "No membership connected"}</strong><p>${connected ? "We could not confirm an active tier for this account." : "Free chapters are ready to read."}</p><button class="profile-tier-link" data-nav="/vault">${connected ? "Check your access" : "Connect a membership"} ${I.chevR}</button></section>`;
}
function sheetMembershipJourney(){
  const canEmailSignUp = typeof emailSignUpEnabled === "function" ? emailSignUpEnabled() : true;
  const mode = canEmailSignUp ? membershipEmailMode : "signin";
  const authControls = canEmailSignUp
    ? `<form data-auth-form="${mode}"><label>Email<input class="pill-input" name="email" type="email" autocomplete="email" required placeholder="you@example.com"></label><label>Password<input class="pill-input" name="password" type="password" autocomplete="${mode==="signup"?"new-password":"current-password"}" required placeholder="${mode==="signup"?"Create a password":"Your password"}"></label><div data-auth-status class="membership-form-status" role="status"></div><button class="btn story block" type="submit">${mode==="signup"?"Create account":"Sign in"}</button></form><div class="membership-auth-switch"><button type="button" data-act="membership-email-mode" data-mode="${mode==="signup"?"signin":"signup"}">${mode==="signup"?"Already have an account? Sign in":"Create an account"}</button>${mode==="signin"?`<button type="button" data-sheet="forgot-password">Forgot password?</button>`:""}</div>${googleEnabled()?`<div class="membership-or"><span>or</span></div><button class="btn ghost block" data-act="membership-google">Continue with Google ${I.external}</button>`:""}`
    : `${googleEnabled()?`<button class="btn story block" data-act="membership-google">Continue with Google ${I.external}</button><div class="membership-or"><span>existing email sign-in</span></div>`:""}<form data-auth-form="signin"><label>Email<input class="pill-input" name="email" type="email" autocomplete="email" required placeholder="you@example.com"></label><label>Password<input class="pill-input" name="password" type="password" autocomplete="current-password" required placeholder="Your password"></label><div data-auth-status class="membership-form-status" role="status"></div><button class="btn ghost block" type="submit">Sign in with email</button></form><div class="membership-auth-switch"><button type="button" data-sheet="forgot-password">Forgot password?</button></div>`;
  return `<div class="membership-journey"><button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><header class="membership-intro"><h2>Make the archive yours.</h2><p>Sign in once. Keep your reading access together.</p></header>
    <section class="membership-step" aria-label="Sign in or create an account"><h3>Reader account</h3><p>${canEmailSignUp?"Use your email, or continue with Google.":"New accounts use Google Sign-In. Already have an email account? Sign in below."}</p><div class="membership-auth">${authControls}</div></section>
    <section class="membership-step membership-step-locked" aria-label="Connect membership"><h3>Already a member?</h3><p>After signing in, connect the service where you subscribe${accessKeysEnabled() ? " or redeem an access code" : ""}.</p><div class="membership-provider-actions"><button class="btn ghost" data-act="membership-patreon" disabled>Patreon</button><button class="btn ghost" data-act="membership-boosty" disabled>Boosty via Discord</button></div></section>
    <div class="membership-foot"><button class="membership-guest" data-act="membership-guest">Continue as guest</button><button class="membership-guest" data-act="membership-subscribe">Explore memberships</button></div></div>`;
}
function openMembershipJourney(){
  if (route.name === "read" && currentChapter && !isReadable(chapterResolved(currentChapter.ch))) rememberReturn();
  if (authState.user) { openSheet(sheetConnectProvider); return; }
  LS.setItem(MEMBERSHIP_WELCOME_KEY,"1");
  openSheet(sheetMembershipJourney);
  document.querySelector(".sheet")?.classList.add("membership-sheet");
  document.body.classList.add("has-membership-sheet");
}
function refreshMembershipJourney(){
  if (currentSheet?.builder !== sheetMembershipJourney) return;
  if (authState.user) {
    if (authState.passwordRecovery || store.pendingAuthAction) { closeSheet(); return; }
    if (typeof resumeChapterRedemption === "function" && resumeChapterRedemption()) return;
    openSheet(sheetConnectProvider);
    return;
  }
  openMembershipJourney();
}
function updateMembershipWidget(){
  let widget = document.getElementById("membership-widget");
  if (!widget) {
    widget = document.createElement("button"); widget.id="membership-widget";
    widget.type="button"; widget.setAttribute("data-act","open-membership");
    document.body.appendChild(widget);
  }
  widget.innerHTML = `<span aria-hidden="true">${I.user}</span>`;
  widget.setAttribute("aria-label","Sign in or connect your membership");
  widget.setAttribute("title","Sign in");
  widget.hidden = !authState.ready || !!authState.authPending || !!authState.user || !!currentSheet || !!authState.passwordRecovery;
}
function maybeShowMembershipWelcome(){
  updateMembershipWidget();
  if (!authState.ready || authState.authPending) return;
  if (authState.passwordRecovery) return;
  if (authState.user) {
    const welcome = !!authState.accessWelcomeUserId && authState.accessWelcomeUserId === authState.user.id;
    authState.accessWelcomeUserId = null;
    store.membershipJourneyPending = false;
    saveStore();
    if (typeof resumeChapterRedemption === "function" && resumeChapterRedemption()) return;
    if (welcome && !currentSheet && (patreonEnabled() || boostyDiscordEnabled() || accessKeysEnabled())) {
      openMembershipJourney();
    }
    return;
  }
  if (backendSetupRequired()) return;
  if (store.membershipJourneyPending || !LS.getItem(MEMBERSHIP_WELCOME_KEY)) {
    store.membershipJourneyPending = false; saveStore();
    openMembershipJourney();
  }
}
function showMembershipGuestNotice(){
  openSheet(() => `<div class="membership-guest-notice"><button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><div class="membership-notice-mark" aria-hidden="true">✦</div><h2>Explore at your own pace</h2><p>Free chapters are open to everyone. Sign in whenever you want to connect a membership, unlock eligible chapters, or keep your account-linked activity together.</p><button class="btn story block" data-act="membership-guest-done">Continue browsing</button><button class="btn ghost block" data-act="open-membership">Sign in instead</button></div>`);
  document.querySelector(".sheet")?.classList.add("membership-sheet");
  document.body.classList.add("has-membership-sheet");
}
function openMembershipSubscribe(){
  openSheet(sheetMembershipSubscribe);
  document.querySelector(".sheet")?.classList.add("membership-sheet");
  document.body.classList.add("has-membership-sheet");
}
function sheetMembershipSubscribe(){
  return `<div class="membership-subscribe"><button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><span class="membership-overline">Choose your path</span><h2>Become a member</h2><p class="sheet-sub">Explore the available tiers on the provider that works best for you. After subscribing, return here to connect that account.</p><div class="membership-tier-list">${membershipTierCards()}</div><div class="membership-subscribe-actions">${patreonEnabled()&&PATREON_URL?`<button class="btn story block" data-act="membership-open-patreon">Explore on Patreon ${I.external}</button>`:""}${boostyDiscordEnabled()&&BOOSTY_URL?`<button class="btn ghost block" data-act="membership-open-boosty">Explore on Boosty ${I.external}</button>`:""}</div><p class="membership-provider-note">${esc(typeof providerSyncCopy === "function" ? providerSyncCopy() : "Choose an enabled provider, then connect that membership from the Vault.")}</p><button class="membership-guest" data-act="open-membership">Already subscribed? Connect your membership</button></div>`;
}

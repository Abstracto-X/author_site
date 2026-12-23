/* Extracted from js/subscription/aether-app.js. Classic browser script; keep script order in index.html. */
"use strict";

/* ============ site themes ============ */
const THEMES = [
  { id:"dark", name:"Dark Mode", dot:"linear-gradient(135deg,#14161f,#d4b06a)" },
  { id:"light", name:"Light Mode", dot:"linear-gradient(135deg,#ffffff,#2563eb)" },
  { id:"evil", name:"Member theme", dot:"linear-gradient(135deg,#000000,#e5192b)" }
];
function normalizeTheme(id) {
  return id === "light" || id === "evil" ? id : "dark";
}
function canUseEvilSiteTheme(){
  return !!authState.ready && !!authState.user && typeof profileHasEvilTheme === "function" && profileHasEvilTheme();
}
function effectiveSiteTheme(){
  const theme=normalizeTheme(store.theme);
  return theme==="evil" && !canUseEvilSiteTheme() ? "dark" : theme;
}
function applyTheme(){
  const theme = effectiveSiteTheme();
  document.documentElement.setAttribute("data-theme", theme);
}
function setTheme(id){
  const theme = normalizeTheme(id);
  store.theme = theme==="evil" && !canUseEvilSiteTheme() ? "dark" : theme;
  saveStore();
  applyTheme();
}
function reconcileSiteThemeAccess(){
  if (authState.ready && store.theme==="evil" && !canUseEvilSiteTheme()) setTheme("dark");
  else applyTheme();
}
function toggleSiteTheme(){
  const order = canUseEvilSiteTheme() ? ["dark", "evil", "light"] : ["dark", "light"];
  setTheme(order[(order.indexOf(effectiveSiteTheme()) + 1) % order.length]);
}
function normalizeReaderTheme(id){
  return ["dark","light","parchment","custom"].includes(id) ? id : "dark";
}
function hexToRgb(hex){
  const match=/^#([0-9a-f]{6})$/i.exec(hex||"");
  if(!match) return null;
  const n=parseInt(match[1],16);
  return {r:(n>>16)&255,g:(n>>8)&255,b:n&255};
}
function readerRgb(rgb, brightness){
  const factor=Math.min(1.25,Math.max(.5,Number(brightness)/100||1));
  return {r:Math.round(Math.min(255,rgb.r*factor)),g:Math.round(Math.min(255,rgb.g*factor)),b:Math.round(Math.min(255,rgb.b*factor))};
}
function rgbCss(rgb, alpha){ return alpha==null?`rgb(${rgb.r} ${rgb.g} ${rgb.b})`:`rgb(${rgb.r} ${rgb.g} ${rgb.b} / ${alpha})`; }
function readerLuminance(rgb){
  const values=[rgb.r,rgb.g,rgb.b].map(v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);});
  return values[0]*.2126+values[1]*.7152+values[2]*.0722;
}
function readerContrast(a,b){ const hi=Math.max(readerLuminance(a),readerLuminance(b)); const lo=Math.min(readerLuminance(a),readerLuminance(b)); return (hi+.05)/(lo+.05); }
function mixReaderRgb(a,b,amount){ return {r:Math.round(a.r+(b.r-a.r)*amount),g:Math.round(a.g+(b.g-a.g)*amount),b:Math.round(a.b+(b.b-a.b)*amount)}; }
function readerThemeStyle(settings){
  const theme=normalizeReaderTheme(settings.readerTheme);
  const bases={dark:"#0d0f14",light:"#fffefb",parchment:"#f7edd9"};
  const source=hexToRgb(theme==="custom"?settings.readerCustomBg:bases[theme])||hexToRgb("#1c2330");
  const bg=readerRgb(source,settings.readerBrightness);
  const darkFg=hexToRgb("#20231e"), lightFg=hexToRgb("#f4f1ea");
  const light=readerContrast(bg,darkFg)>=readerContrast(bg,lightFg);
  const fg=light?darkFg:lightFg;
  const dim=mixReaderRgb(fg,bg,.48);
  const card=mixReaderRgb(bg,light?hexToRgb("#000000"):hexToRgb("#ffffff"),light?.055:.075);
  const border=mixReaderRgb(bg,fg,.18);
  const top=mixReaderRgb(bg,card,.35);
  const infoText=light?"#164f63":"#d5f3ff", infoAccent=light?"#0f688d":"#55c5f3";
  const captionText=light?"#7e2933":"#ffe0e2", captionAccent=light?"#a3313d":"#ff939b";
  const readAccent=light?"#8a6515":"#d7b56d";
  const readAccentSoft=light?"rgb(138 101 21 / .14)":"rgb(215 181 109 / .16)";
  const readOnAccent=light?"#ffffff":"#21180b";
  const readGood=light?"#176951":"#7fc79e";
  const readBad=light?"#a74438":"#e18478";
  const readMature=light?"#be123c":"#fb7185";
  const readTrack=light?"rgb(35 40 33 / .22)":"rgb(244 240 230 / .22)";
  const scheme=light?"light":"dark";
  return `color-scheme:${scheme};--read-bg:${rgbCss(bg)};--read-fg:${rgbCss(fg)};--read-dim:${rgbCss(dim)};--read-card:${rgbCss(card)};--read-border:${rgbCss(border,.72)};--read-top:${rgbCss(top,.96)};--read-accent:${readAccent};--read-accent-soft:${readAccentSoft};--read-on-accent:${readOnAccent};--read-good:${readGood};--read-bad:${readBad};--read-mature:${readMature};--read-track:${readTrack};--system-info-text:${infoText};--system-info-accent:${infoAccent};--system-caption-text:${captionText};--system-caption-link:${captionAccent}`;
}
applyTheme();

/* ============ access-state resolver ============ */
function chapterResolved(ch) {
  const P = persona();
  if (ch.access_state_backend === "temporarily_unavailable" || ch.state === "temporarily_unavailable") {
    return { state:"temporarily_unavailable", isEarly:false };
  }
  // Backend catalogs already apply the exact tier-rank and entitlement rules.
  // Do not turn every paid tier into access to every published chapter here.
  if (ch.backend) {
    if (ch.can_read_backend) return { state: ch.access_state_backend === "free" ? "free" : "unlocked", isEarly:false, admin:!!P.admin };
    return { state:gateDisplay(ch), isEarly:ch.state === "early", noTier:!!P.noTier };
  }
  if (ch.state === "free") return { state:"free", isEarly:false };
  if (ch.state === "unavailable") return { state:"unavailable" };
  if (P.admin) return { state:"unlocked", isEarly: ch.state==="early", admin:true };
  if (ch.state === "key") return { state: (P.hasKey || store.grantedKey) ? "unlocked" : "key", isEarly:false };
  const need = Number(ch.required_tier_rank);
  // Unverified legacy/local rows must not infer paid access from a business name.
  if (!Number.isFinite(need) || need <= 0) return { state:gateDisplay(ch), isEarly:ch.state === 'early' };
  // active access covers it
  if (P.level >= need) return { state:"unlocked", isEarly: ch.state==="early" };
  // sync pending (will unlock subscriber-tier content)
  if (P.pending) {
    if (need <= (P.pendingLevel||0)) return { state:"pending" };
    return { state: gateDisplay(ch) };
  }
  // expired (previously held this access)
  if (P.expired) {
    if (need <= (P.prevLevel||0)) return { state:"expired", isEarly: ch.state==="early" };
    return { state: gateDisplay(ch) };
  }
  // Patreon linked but no qualifying tier
  if (P.noTier) return { state: gateDisplay(ch), noTier: ch.state!=="preview" };
  // anonymous / signed-in-no-access / key-holder without this tier
  return { state: gateDisplay(ch), isEarly: ch.state==="early" };
}
// maps an intrinsic chapter gate to what a reader WITHOUT access should see
function gateDisplay(ch){
  if (ch.state === "temporarily_unavailable" || ch.access_state_backend === "temporarily_unavailable") return "temporarily_unavailable";
  if (ch.state === "unavailable") return "unavailable";
  if (ch.state === "preview") return "preview";
  if (ch.state === "early") return "early";
  if (ch.state === "locked") return "locked";
  // base "unlocked" means subscriber-tier gated — never expose as readable without access
  return "locked";
}
function reasonFor(ch, r) {
  if (r.state === "temporarily_unavailable") return "This chapter is temporarily unavailable.";
  if (r.admin) return "Unlocked by your admin reader override.";
  if (!isReadable(r) && (ch.access_state_backend === "locked_mature_code" || ch.required_tier_slug === "webnovel-pass")) {
    return "Requires Mature Access Pass (access code) or an active paid subscription.";
  }
  if (!isReadable(r) && ch.is_nsfw && !ch.required_tier_id) {
    return "This mature chapter is not available yet. Check back after the next release.";
  }
  if (r.state === "pending") return "Verifying your access with Patreon — usually a moment.";
  if (r.state === "expired") return "Your subscription access has expired. Renew to continue.";
  if (r.noTier) return "Your provider tier does not include this library.";
  if (r.state === "key") return "Redeem an access key to read this chapter.";
  if (ch.backend && !isReadable(r)) {
    const statuses = ["patreon", "boosty_discord"].map(providerAccessStatus);
    if (statuses.some(s => s?.state === "checking")) return "We are checking your membership automatically.";
    if (statuses.some(s => s?.state === "unavailable")) return "Membership verification is temporarily unavailable. We will retry automatically; you do not need to reconnect.";
    if (statuses.some(s => s?.state === "reconnect")) return "Your membership authorization needs attention. Reconnect your provider in the Vault to continue.";
    return ch.required_tier_name && ch.required_tier_name !== "Public"
      ? `Requires ${ch.required_tier_name} or higher.`
      : "This chapter is not currently available to your account.";
  }
  return D.KEY_REASONS[ch.id] || "";
}
function isReadable(r){ return r.state==="free" || r.state==="unlocked"; }
function hasImages(ch){ const c = ch.content||ch.preview||[]; return c.some(b=>b.t==="img"); }

/* ============ icons ============ */
const I = {
  home:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-5h5v5"/></svg>`,
  library:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="4" height="16" rx="1"/><rect x="9" y="4" width="4" height="16" rx="1"/><path d="m16 5 4 1-3 14-4-1z"/></svg>`,
  bell:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/><path d="M10 19a2 2 0 0 0 4 0"/></svg>`,
  feed:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>`,
  shelf:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v16M4 4h5a2 2 0 0 1 2 2v14M20 4v16M20 4h-5a2 2 0 0 0-2 2"/></svg>`,
  vault:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="12" cy="12" r="4"/><path d="M12 8v1.5M12 14.5V16M8 12h1.5M14.5 12H16"/></svg>`,
  search:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>`,
  star:`<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2 2.9 6.3 6.8.7-5 4.7 1.4 6.7L12 17.8 5.9 20.4l1.4-6.7-5-4.7 6.8-.7z"/></svg>`,
  clock:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  lock:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>`,
  lockOpen:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-1.5"/></svg>`,
  eye:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
  hourglass:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 21h12M7 3c0 4 5 5 5 9s-5 5-5 9M17 3c0 4-5 5-5 9s5 5 5 9"/></svg>`,
  key:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="4"/><path d="m11 11 9 9M17 17l2-2M14 14l2-2"/></svg>`,
  sync:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/></svg>`,
  alert:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5M12 17.5v.5"/></svg>`,
  check:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 6"/></svg>`,
  pen:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z"/><path d="m13.5 8 3 3"/></svg>`,
  camera:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h4l2-2h6l2 2h4v12H3z"/><circle cx="12" cy="13" r="3.2"/></svg>`,
  checkCirc:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5L16 9"/></svg>`,
  open:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h7M4 6v12M4 18h7M14 4l6 8-6 8"/></svg>`,
  chevR:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>`,
  chevL:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>`,
  aa:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18 8 6l4 12M5.5 14h5M14 18l3-9 3 9M15 15h4"/></svg>`,
  play:`<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>`,
  plus:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  x:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  info:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/></svg>`,
  heart:`<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7-4.5-9.5-9C1 9 2.5 5.5 6 5.5c2 0 3.2 1.2 4 2.3.8-1.1 2-2.3 4-2.3 3.5 0 5 3.5 3.5 6.5C19 16.5 12 21 12 21Z"/></svg>`,
  msg:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8l-4 4z"/></svg>`,
  quote:`<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 6c-3 1-5 4-5 8v4h6v-6H6c0-2 1-4 3-5zm10 0c-3 1-5 4-5 8v4h6v-6h-4c0-2 1-4 3-5z"/></svg>`,
  bookmark:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4z"/></svg>`,
  bookmarkFill:`<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 3h12v18l-6-4-6 4z"/></svg>`,
  moon:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14a8 8 0 1 1-10-10 7 7 0 0 0 10 10Z"/></svg>`,
  sun:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/></svg>`,
  door:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4a1 1 0 0 1 1-1h9l4 3v15"/><path d="M5 21h14M9 11h2"/></svg>`,
  book:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/></svg>`,
  layers:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>`,
  orbit:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-30 12 12)"/></svg>`,
  fire:`<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c1 3-1 4-1 6 0 1 1 2 2 2 0-2 1-2 1-2 2 2 3 4 3 6a5 5 0 0 1-10 0c0-3 2-4 2-6 0-1 1-4 3-6Z"/></svg>`,
  calendar:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/></svg>`,
  mail:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>`,
  gift:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="18" height="12" rx="1"/><path d="M3 13h18M12 9v12M12 9S9 3 6.5 5 9 9 12 9Zm0 0s3-6 5.5-4S15 9 12 9Z"/></svg>`,
  gallery:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-4.5-4.5a1.5 1.5 0 0 0-2.1 0L6 19"/></svg>`,
  evil:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.4 3.2h7.2l5.2 5.2v7.2l-5.2 5.2H8.4l-5.2-5.2V8.4Z"/><path d="M12 12 8.4 3.2h7.2ZM12 12l8.8-3.6v7.2ZM12 12l3.6 8.8H8.4ZM12 12l-8.8 3.6V8.4Z" fill="currentColor" stroke="none"/><path d="M8.4 3.2 15.6 20.8M15.6 3.2 8.4 20.8M20.8 8.4 3.2 15.6M20.8 15.6 3.2 8.4"/></svg>`,
  spark:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-4.5-4.5a1.5 1.5 0 0 0-2.1 0L6 19"/></svg>`,
  external:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>`,
  download:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>`,
  copy:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>`,
  share:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.2M8.7 13.3l6.6 4.2"/></svg>`,
  user:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>`,
  list:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>`,
  map:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 7 6-2 6 2 6-2v12l-6 2-6-2-6 2z"/><path d="M9 5v14M15 7v14"/></svg>`,
  help:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.5a3 3 0 0 1 5.2 1.5c.3 2-2.4 2.3-2.4 4"/><path d="M12 17.5v.5"/></svg>`,
  grid:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg>`,
  shield:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/></svg>`,
  cog:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>`,
  gear:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
  flame:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4c1 2 0 3 0 4s1 2 2 2 1-3 1-3c2 2 4 4 4 7a5 5 0 0 1-10 0c0-3 2-5 3-10Z"/></svg>`,
  tear:`<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11Z"/></svg>`,
  overview:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="11" rx="1.5"/><rect x="3" y="17" width="8" height="4" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/></svg>`,
  palette:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.2 0-1 .9-1.5 2-1.5h2c2.2 0 4-1.8 4-4 0-4.4-4-8-9-8Z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor"/><circle cx="12" cy="7.5" r="1.1" fill="currentColor"/><circle cx="16.5" cy="11" r="1.1" fill="currentColor"/></svg>`,
  trending:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16l5-5 4 3 7-8"/><path d="M16 6h4v4"/></svg>`
};
function icon(n, cls){ return `<span class="${cls||''}">${I[n]||""}</span>`; }

/* ============ cover art generator ============ */
function coverArt(s){
  const imageUrl = s.cover_image_url || s.cover_url || s.cover || "";
  const a=s.accent, a2=s.accent2, dark="#0b0a10";
  const motifs = {
    shards:`<g opacity=".9">${poly(400,200,120,6,a2,.5)}${poly(300,260,80,5,a,.45)}${poly(500,160,90,6,a,.4)}${poly(360,330,70,5,a2,.35)}<g stroke="${a2}" stroke-opacity=".25" fill="none" stroke-width="1">${[...Array(7)].map((_,i)=>`<path d="M${120+i*70} 460 L${200+i*40} 0"/>`).join("")}</g></g>`,
    arcs:`<g fill="none" stroke="${a2}" stroke-opacity=".5" stroke-width="2"><circle cx="400" cy="460" r="140"/><circle cx="400" cy="460" r="200" stroke-opacity=".3"/><circle cx="400" cy="460" r="270" stroke-opacity=".18"/></g><circle cx="400" cy="120" r="60" fill="${a}" opacity=".6"/><g stroke="${a2}" stroke-width="2" stroke-opacity=".6"><path d="M400 320 V460"/></g>`,
    orbit:`<g fill="none" stroke="${a2}" stroke-opacity=".4" stroke-width="2"><ellipse cx="400" cy="240" rx="260" ry="90" transform="rotate(-18 400 240)"/></g><circle cx="400" cy="240" r="86" fill="${a}" opacity=".75"/><circle cx="610" cy="180" r="14" fill="${a2}"/><circle cx="180" cy="300" r="8" fill="${a2}" opacity=".7"/><g fill="${a2}" opacity=".8">${[...Array(40)].map(()=>{const x=Math.random()*800,y=Math.random()*480,r=Math.random()*1.4;return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}"/>`;}).join("")}</g>`,
    map:`<g stroke="${a2}" stroke-opacity=".5" fill="none" stroke-width="1.6">${[...Array(6)].map((_,i)=>`<path d="M${60+i*10} ${120+i*40} C ${260} ${90+i*30}, ${420} ${200+i*20}, ${620+i*10} ${140+i*40}"/>`).join("")}<path d="M120 380 C 300 320, 460 400, 700 340" stroke-opacity=".4"/></g><g fill="${a2}"><circle cx="280" cy="180" r="4"/><circle cx="520" cy="300" r="4"/><circle cx="640" cy="160" r="4"/></g>`,
    key:`<g stroke="${a2}" stroke-width="3" fill="none" stroke-opacity=".55"><circle cx="400" cy="180" r="70"/><circle cx="400" cy="180" r="30" fill="${a}" fill-opacity=".5" stroke="none"/><path d="M400 250 V400 M400 340h40 M400 370h30"/></g><g stroke="${a2}" stroke-opacity=".2" stroke-width="1">${[...Array(8)].map((_,i)=>`<path d="M${400} ${180} L${400+Math.cos(i)*120|0} ${180+Math.sin(i)*120|0}"/>`).join("")}</g>`
  };
  function poly(cx,cy,r,n,fill,op){ const pts=[...Array(n)].map((_,i)=>{const ang=(i/n)*Math.PI*2 - Math.PI/2; return `${cx+Math.cos(ang)*r},${cy+Math.sin(ang)*r}`;}).join(" "); return `<polygon points="${pts}" fill="${fill}" opacity="${op||.4}"/>`; }
  const generated = `<svg class="cover-art" viewBox="0 0 800 480" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs><linearGradient id="cg-${s.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${dark}"/><stop offset="1" stop-color="${a}" stop-opacity=".25"/></linearGradient>
    <radialGradient id="cgR-${s.id}" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="${a}" stop-opacity=".3"/><stop offset="1" stop-color="${dark}" stop-opacity="0"/></radialGradient></defs>
    <rect width="800" height="480" fill="${dark}"/><rect width="800" height="480" fill="url(#cg-${s.id})"/><rect width="800" height="480" fill="url(#cgR-${s.id})"/>
    ${motifs[s.motif]||motifs.arcs}
    <rect width="800" height="480" fill="url(#vg-${s.id})"/>
    <defs><linearGradient id="vg-${s.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${dark}" stop-opacity="0"/><stop offset=".7" stop-color="${dark}" stop-opacity=".2"/><stop offset="1" stop-color="${dark}" stop-opacity=".6"/></linearGradient></defs>
  </svg>`;
  if (!imageUrl) return generated;
  return `<img class="cover-art cover-img" src="${esc(imageUrl)}" alt="${esc(s.title || "Story cover")}" loading="lazy" onerror="this.nextElementSibling.style.display='block';this.remove();">${generated.replace('class="cover-art"', 'class="cover-art" style="display:none"')}`;
}

/* ============ UI primitives ============ */
const esc = s => String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function badge(kind, text){ return `<span class="badge ${kind||""}">${text}</span>`; }
function chip(label, act, active, svg){ return `<button class="chip ${active?"active":""}" ${act?`data-${act}`:""}>${svg?`<span class="ic">${I[svg]||""}</span>`:""}<span>${label}</span></button>`; }
function storyAccentVars(s){
  const accent = String(s.accent || "#d4b06a");
  const full = /^#[0-9a-f]{3}$/i.test(accent)
    ? `#${accent[1]}${accent[1]}${accent[2]}${accent[2]}${accent[3]}${accent[3]}`
    : accent;
  const match = full.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  const rgb = match ? `${parseInt(match[1],16)},${parseInt(match[2],16)},${parseInt(match[3],16)}` : "212,176,106";
  return `--s:${accent};--s2:${s.accent2 || accent};--s-rgb:${rgb};--s-soft:${hexA(accent,0.14)};`;
}
function hexA(hex,a){ const h=hex.replace("#","");const r=parseInt(h.slice(0,2),16),g=parseInt(h.slice(2,4),16),b=parseInt(h.slice(4,6),16);return `rgba(${r},${g},${b},${a})`; }

function accessTag(r){
  if (r.admin) return ["unlocked","Admin Access",I.shield || I.checkCirc,"Read now"];
  const map = {
    free:["free","Public",I.open,"Read now"],
    unlocked:["unlocked","Unlocked",I.checkCirc,"Read now"],
    preview:["preview","Preview",I.eye,"Preview"],
    early:["early","Early Access",I.hourglass,"Early access"],
    locked:["locked","Locked",I.lock,"Unlock"],
    key:["key","Key",I.key,"Redeem key"],
    pending:["pending","Syncing",I.sync,"Verifying"],
    expired:["expired","Expired",I.lock,"Renew"],
    unavailable:["error","Unavailable",I.alert,"Unavailable"],
    temporarily_unavailable:["error","Temporarily unavailable",I.alert,"Unavailable"]
  };
  const m = map[r.state] || map.locked;
  return m;
}
function axInline(r){ const m=accessTag(r); return `<span class="ax ${m[0]}"><span class="ic">${m[2]}</span>${m[1]}</span>`; }

function progressBar(pct){ const p=Math.min(100,Math.max(0,Number(pct)||0)); return `<div class="bar" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="${p}% progress"><i style="width:${p}%"></i></div>`; }
function ring(pct){ return `<div class="ring" style="--p:${pct}"><span>${pct}%</span></div>`; }

function commentCount(chId){ const c=store.comments[chId]||[]; return c.length; }
function paraComments(chId, p){ return (store.comments[chId]||[]).filter(c=>c.para===p); }

function ctaFor(ch, r, story, opts){
  opts = opts||{};
  const cid = ch.id;
  if (r.state === "free" || r.state === "unlocked") return `<button class="btn ${opts.small?'sm':''} ${opts.block?'block':''} story" data-read="${cid}">${I.play}Read</button>`;
  if (r.state === "preview") return `<button class="btn ${opts.small?'sm':''} ${opts.block?'block':''}" data-preview="${cid}">${I.eye}Preview</button>`;
  if (r.state === "early") return `<button class="btn ${opts.small?'sm':''} ${opts.block?'block':''}" data-lock="${cid}">${I.hourglass}Early access</button>`;
  if (r.state === "pending") return `<button class="btn ${opts.small?'sm':''} ${opts.block?'block':''}" data-lock="${cid}">${I.sync}Verifying</button>`;
  if (r.state === "expired") return `<button class="btn ${opts.small?'sm':''} ${opts.block?'block':''}" data-lock="${cid}">${I.lockOpen}Renew</button>`;
  if (r.state === "key") return `<button class="btn ${opts.small?'sm':''} ${opts.block?'block':''}" data-lock="${cid}">${I.key}Redeem key</button>`;
  if (r.state === "unavailable" || r.state === "temporarily_unavailable") return `<button class="btn sm" disabled>Unavailable</button>`;
  return `<button class="btn ${opts.small?'sm':''} ${opts.block?'block':''}" data-lock="${cid}">${I.lockOpen}Unlock</button>`;
}

/* ============ small helpers ============ */
function fmtDate(iso){ if(!iso) return ""; const m=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]; const d=new Date(iso); return Number.isFinite(d.getTime()) ? m[d.getMonth()]+" "+d.getDate() : ""; }
function fmtLocalDateTime(iso){
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  try {
    return d.toLocaleString(undefined, { month:"short", day:"numeric", hour:"numeric", minute:"2-digit" });
  } catch (_) {
    return fmtDate(iso);
  }
}
function daysUntil(iso){
  if (!iso) return null;
  const targetMs = Date.parse(iso);
  if (!Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.round((targetMs - Date.now()) / 86400000));
}
function chapterDisplayNumber(ch){
  if (!ch) return "";
  if (ch.display_number != null && String(ch.display_number).trim() !== "") return String(ch.display_number).trim();
  if (Object.prototype.hasOwnProperty.call(ch, "display_number") && ch.display_number === null) return "";
  return ch.n != null && ch.n !== "" ? String(ch.n) : "";
}
function formatChapterHeading(ch){
  const rawTitle = String(ch?.title || "").trim();
  if (/^chapter\b/i.test(rawTitle)) return rawTitle;
  const num = chapterDisplayNumber(ch);
  return num ? `Chapter ${num}: ${rawTitle}` : rawTitle;
}
function viewerEffectiveRank(pOverride){
  const P = pOverride || (typeof persona === "function" ? persona() : null);
  if (!P) return 0;
  if (P.admin) return 999;
  if (Number.isFinite(Number(P.tierRank))) return Number(P.tierRank);
  if (Number.isFinite(Number(P.level))) return Number(P.level);
  if (P.hasKey || (typeof store !== "undefined" && store?.grantedKey)) return 5;
  return 0;
}
function formatUnlockDuration(remainingMs){
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  if (totalSec < 3600) {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
  }
  const totalHrs = Math.floor(totalMin / 60);
  if (totalHrs < 24) {
    const mins = totalMin % 60;
    return mins > 0 ? `${totalHrs}h ${mins}m` : `${totalHrs}h`;
  }
  const days = Math.floor(totalHrs / 24);
  const hrs = totalHrs % 24;
  return hrs > 0 ? `${days}d ${hrs}h` : `${days}d`;
}
function chapterUnlockCountdown(ch, viewerRank, nowMs){
  if (!ch || !ch.next_unlock_at) return null;
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const rank = viewerRank !== undefined && viewerRank !== null
    ? Number(viewerRank)
    : viewerEffectiveRank();
  if (ch.can_read_backend === true) return null;
  if (viewerRank === undefined && typeof chapterResolved === "function" && isReadable(chapterResolved(ch))) return null;
  if (rank >= 999) return null;
  const reqRank = ch.required_tier_rank != null ? Number(ch.required_tier_rank) : null;
  if (reqRank !== null) {
    const effReq = ch.is_nsfw ? Math.max(5, reqRank) : reqRank;
    if (rank >= effReq) return null;
  }
  const targetMs = Date.parse(ch.next_unlock_at);
  if (!Number.isFinite(targetMs)) return null;
  const remainingMs = targetMs - now;
  if (remainingMs <= 0) return null;

  const rawTargetRank = ch.next_unlock_tier_rank != null
    ? Number(ch.next_unlock_tier_rank)
    : (ch.next_unlock_tier_id ? null : 0);
  if (rawTargetRank === null || !Number.isFinite(rawTargetRank)) return null;

  const effectiveTargetRank = ch.is_nsfw ? Math.max(5, rawTargetRank) : rawTargetRank;
  const targetTierName = ch.next_unlock_tier_name
    || (effectiveTargetRank === 0 ? "Public" : effectiveTargetRank === 5 ? "Mature Access Pass" : "Subscribers");
  const personal = effectiveTargetRank === 0 ? true : rank >= effectiveTargetRank;
  const durationText = formatUnlockDuration(remainingMs);
  const shortDate = fmtDate(ch.next_unlock_at);
  const localDateTime = fmtLocalDateTime(ch.next_unlock_at);
  const underOneHour = remainingMs < 3600000;

  return {
    personal,
    remainingMs,
    underOneHour,
    targetIso: ch.next_unlock_at,
    targetTierName,
    targetTierRank: effectiveTargetRank,
    durationText,
    shortDate,
    localDateTime,
    label: personal
      ? `Unlocks for you in ${durationText}`
      : `Drops to ${targetTierName} · ${shortDate}`
  };
}
function renderUnlockCountdownPill(ch, opts){
  const cd = chapterUnlockCountdown(ch);
  if (!cd) return "";
  const compact = !!(opts && opts.compact);
  const extraClass = opts && opts.className ? " " + opts.className : "";
  const modeClass = cd.personal ? "is-personal" : "is-info";
  const text = compact && cd.personal ? `Unlocks in ${cd.durationText}` : cd.label;
  return `<span class="unlock-countdown-pill ${modeClass}${extraClass}" data-unlock-countdown="1" data-unlock-at="${esc(cd.targetIso)}" data-unlock-tier-name="${esc(cd.targetTierName)}" data-unlock-tier-rank="${esc(String(cd.targetTierRank))}" data-unlock-nsfw="${ch.is_nsfw ? "1" : "0"}" data-unlock-chapter-id="${esc(ch.id || "")}" data-unlock-personal="${cd.personal ? "1" : "0"}" data-unlock-compact="${compact ? "1" : "0"}" title="${esc(cd.localDateTime)}">${I.clock}<span data-unlock-label>${esc(text)}</span></span>`;
}
function relativeReleaseTime(iso){
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMs = Date.now() - ts;
  if (diffMs < 0) return fmtDate(iso);
  const days = Math.floor(diffMs / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks === 1) return "1 week ago";
  if (days < 30) return `${weeks} weeks ago`;
  const months = Math.floor(days / 30);
  if (months === 1) return "1 month ago";
  if (months < 12) return `${months} months ago`;
  const years = Math.floor(days / 365);
  if (years === 1) return "1 year ago";
  if (years > 1 && years < 5) return `${years} years ago`;
  return fmtDate(iso);
}
function formatTocChapterParts(ch){
  const rawTitle = String(ch?.title || "").trim();
  const explicitNullDisp = !!(ch && Object.prototype.hasOwnProperty.call(ch, "display_number") && ch.display_number === null);
  const rawTocIndex = [ch?.display_number, ch?.reading_position, ch?.n]
    .find(v => v != null && String(v).trim() !== "");
  const tocIndex = rawTocIndex != null ? String(rawTocIndex).trim() : (explicitNullDisp ? "★" : "—");
  const hasRealTocIndex = tocIndex !== "—" && tocIndex !== "★";

  const stutterRe = /^chapter\s+\d+(?:\.\d+)?(?:\s*\+\s*\d+)?\s*[:.\-–—]\s*(?=chapter\s+\d)/i;
  let deduped = rawTitle;
  let guard = 0;
  while (stutterRe.test(deduped) && guard < 4) {
    deduped = deduped.replace(stutterRe, "").trim();
    guard++;
  }

  const chapterPrefixMatch = deduped.match(/^chapter\s+(\d+(?:\.\d+)?(?:\s*\+\s*\d+)?)\b/i);
  let num;
  let fullHeading;
  let cleanSubtitle;
  if (chapterPrefixMatch) {
    num = chapterPrefixMatch[1].replace(/\s+/g, "");
    fullHeading = deduped;
    const subMatch = deduped.match(/^chapter\s+\d+(?:\.\d+)?(?:\s*\+\s*\d+)?\s*[:.\-–—]\s*(.+)$/i);
    cleanSubtitle = subMatch && subMatch[1].trim() ? subMatch[1].trim() : deduped;
  } else {
    num = tocIndex;
    cleanSubtitle = deduped;
    if (!deduped) {
      fullHeading = hasRealTocIndex ? `Chapter ${tocIndex}` : "";
    } else if (/^(\[|prologue|epilogue|interlude|side\s+story|bonus)/i.test(deduped) || !hasRealTocIndex) {
      fullHeading = deduped;
    } else {
      fullHeading = `Chapter ${tocIndex}: ${deduped}`;
    }
  }

  return {
    tocIndex,
    num,
    rawNum: num !== "—" && num !== "★" ? num : "",
    cleanSubtitle,
    fullHeading
  };
}
function formatStorySynopsis(raw, opts = {}){
  const cleaned = String(raw == null ? "" : raw)
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<\/?[a-z!][^>]*>/gi, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s*_{3,}\s*$/g, "")
    .trim();
  if (!cleaned) return "";
  const paras = cleaned
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean);
  if (!paras.length) return "";

  const renderParas = list => list.map(para => {
    const lines = para.split("\n").map(l => l.trim()).filter(Boolean);
    const parts = lines.map(line => {
      const escaped = esc(line);
      if (/^\[.+\]$/.test(line)) {
        return { isSystem: true, html: `<span class="synopsis-system-line">${escaped}</span>` };
      }
      return { isSystem: false, html: escaped };
    });
    let inner = "";
    for (let i = 0; i < parts.length; i++) {
      if (i > 0 && !parts[i - 1].isSystem && !parts[i].isSystem) inner += "<br>";
      inner += parts[i].html;
    }
    return `<p class="synopsis-para">${inner}</p>`;
  }).join("");

  const fullHtml = renderParas(paras);
  const collapsible = !!opts.collapsible;
  if (!collapsible) {
    return `<div class="story-tagline story-synopsis-prose" data-synopsis-box>${fullHtml}</div>`;
  }

  const maxParas = Math.max(1, Number(opts.maxParas) || 2);
  const previewChars = Math.max(60, Number(opts.previewChars) || 380);
  const totalChars = paras.reduce((sum, p) => sum + p.length, 0);
  let hasMore = paras.length > maxParas || totalChars > previewChars;
  let previewHtml = fullHtml;

  if (hasMore) {
    const previewParas = [];
    let usedChars = 0;
    let truncated = false;
    for (let i = 0; i < paras.length && i < maxParas; i++) {
      const p = paras[i];
      if (usedChars + p.length <= previewChars) {
        previewParas.push(p);
        usedChars += p.length;
      } else {
        const remaining = previewChars - usedChars;
        if (previewParas.length === 0 || remaining >= 60) {
          const budget = Math.max(80, remaining);
          const slice = p.slice(0, budget + 1);
          const minCut = Math.floor(budget * 0.5);
          let cutIdx = -1;
          const sentenceRe = /[.!?…](?:\s|$)|\n/g;
          let m;
          while ((m = sentenceRe.exec(slice)) !== null) {
            const end = m[0] === "\n" ? m.index : m.index + 1;
            if (end >= minCut && end <= budget) cutIdx = end;
          }
          let excerpt;
          if (cutIdx > 0) {
            excerpt = p.slice(0, cutIdx).trim();
            if (!/[.!?…]$/.test(excerpt)) excerpt += "…";
          } else {
            const spaceIdx = slice.lastIndexOf(" ", budget);
            excerpt = (spaceIdx >= minCut ? p.slice(0, spaceIdx) : p.slice(0, budget)).trim().replace(/[,;:\-–—]+$/, "") + "…";
          }
          previewParas.push(excerpt);
          truncated = true;
        } else {
          truncated = true;
        }
        break;
      }
    }
    hasMore = truncated || previewParas.length < paras.length;
    if (hasMore && previewParas.length) previewHtml = renderParas(previewParas);
  }

  if (!hasMore) {
    return `<div class="story-tagline story-synopsis-prose" data-synopsis-box>${fullHtml}</div>`;
  }
  return `<div class="story-tagline story-synopsis-prose is-collapsible" data-synopsis-box><div class="synopsis-preview">${previewHtml}</div><div class="synopsis-full" hidden>${fullHtml}</div><button type="button" class="synopsis-toggle" data-act="toggle-synopsis" aria-expanded="false">Read full synopsis</button></div>`;
}
function setStoryAccent(s){ document.documentElement.style.setProperty("--s", s.accent); document.documentElement.style.setProperty("--s2", s.accent2); document.documentElement.style.setProperty("--s-soft", hexA(s.accent,0.14)); }
function getActiveStory() {
  if (typeof route === "undefined" || !route) return D.STORIES && D.STORIES[0];
  if (route.name === "read" && typeof currentChapter !== "undefined" && currentChapter) {
    return currentChapter.story;
  }
  if (route.params && route.params.slug) {
    return bySlug(route.params.slug);
  }
  return D.STORIES && D.STORIES[0];
}
function applyBgSettings() {
  if (!document.body) return;
  const settings = store.settings;
  const bgMode = settings.appBackground !== false ? (settings.bgMode || "story") : "solid";
  const bgBlur = settings.bgBlur !== false;
  document.body.setAttribute("data-bg-mode", bgMode);
  document.body.setAttribute("data-bg-blur", bgBlur ? "true" : "false");
  
  const readerWidth = settings.readerWidth || 46;
  document.documentElement.style.setProperty("--reader-w", readerWidth + "rem");
  
  const readerBg = !!settings.readerBg;
  document.body.classList.toggle("show-reader-bg", readerBg);
  
  const story = getActiveStory();
  const bg = document.getElementById("global-bg");
  if (bg) {
    if (bgMode === "story" && story) {
      const selectedWp = settings.bgImageUrl || "default";
      let bgUrl = "";
      if (selectedWp === "default") {
        bgUrl = story.background_image_url || story.cover_image_url || "";
      } else {
        bgUrl = selectedWp;
      }
      
      if (bgUrl) {
        if (bg.style.backgroundImage !== `url("${bgUrl}")`) {
          bg.style.backgroundImage = `url('${bgUrl}')`;
        }
        bg.style.opacity = "1";
        document.body.classList.add("has-story-bg");
      } else {
        bg.style.backgroundImage = "";
        bg.style.opacity = "0";
        document.body.classList.remove("has-story-bg");
      }
    } else {
      bg.style.backgroundImage = "";
      bg.style.opacity = "0";
      document.body.classList.remove("has-story-bg");
    }
  }
}
function meta(items){ return items.filter(Boolean).map(x=>`<span class="mi">${x}</span>`).join(""); }
function countReadable(){ let n=0; D.STORIES.forEach(s=>s.chapters.forEach(c=>{ if(isReadable(chapterResolved(c))) n++; })); return n; }
function activeReads(){ return Object.entries(store.progress).map(([id,p])=>{ const f=byId(id); return f?{...f, prog:p}:null; }).filter(Boolean).sort((a,b)=>b.prog.updatedAt-a.prog.updatedAt); }
function totalComments(){ return Object.values(store.comments).reduce((s,a)=>s+a.length,0); }

/* ============ shared card builders ============ */
function storyCard(s){
  const r = s.chapters.map(chapterResolved);
  const memberOnly = r.every(x=>x.state!=="free") && s.chapters.some(c=>c.state!=="free");
  const freeBadge = s.chapters.some(c=>c.state==="free");
  const prog = s.chapters.map(c=>store.progress[c.id]).filter(Boolean);
  const lastUpd = Math.max(0,...s.chapters.map((c,i)=>i));
  return `<a class="story-card" href="#/story/${s.slug}" data-nav="/story/${s.slug}" style="${storyAccentVars(s)}">
    <div class="cover">${coverArt(s)}${memberOnly?`<span class="ribbon">Subscriber</span>`:""}${prog.length?`<div class="progress-pip">${progressBar(prog[0].pct)}</div>`:""}</div>
    <div class="meta"><h3>${s.title}</h3><div class="by">${s.author} · ${s.genre}</div></div>
  </a>`;
}
function storyCardWide(s){
  const firstProgress = s.chapters.find(c=>store.progress[c.id]);
  const prog = firstProgress ? store.progress[firstProgress.id] : null;
  return `<a class="card tinted" href="#/story/${s.slug}" data-nav="/story/${s.slug}" style="${storyAccentVars(s)};display:flex;gap:13px;align-items:center;">
    <div style="width:54px;height:72px;border-radius:8px;overflow:hidden;flex:0 0 auto;border:1px solid var(--border)">${coverArt(s)}</div>
    <div style="min-width:0;flex:1"><div style="font-family:var(--serif);font-weight:600">${s.title}</div><div class="faint" style="font-size:.74rem">${s.genre} &middot; ${s.status}${s.chapters.length?"":" &middot; chapters coming soon"}</div>${prog?progressBar(prog.pct):""}</div>
  </a>`;
}

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "js/subscription/membership-journey.js"), "utf8");
function journey({ user = null, entitlements = [], connected = false } = {}) {
  const configContext = { window:{} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js/subscription/site-config.js'), 'utf8'), configContext);
  const config = configContext.window.SUBSCRIPTION_SITE_CONFIG.siteProfiles.evilarchives;
  const fixtureIds = { 'Resident Licker':'ba1a06fd-ae33-4d24-9659-302d219bcc22', 'Resident Tyrant':'b592c08d-3f00-42c0-8b53-f551efe01074', 'Resident Nemesis':'f8bfcbae-7ea3-407b-b0db-87808b3c547e', 'Resident Evil':'0fc1b064-415e-4425-b6f6-558e941c1a10' };
  entitlements = entitlements.map(e => ({...e, tier_id:e.tier_id || fixtureIds[e.tier_name]}));
  const context = {
    CONFIG: config,
    authState: { user, profile: null, entitlements, passwordRecovery: false, ready:true, authPending:false },
    activeEntitlements: () => entitlements.filter(item => item.status !== "inactive"),
    providerIsConnected: () => connected,
    isAdmin: () => false,
    providerAccessStatus: () => null,
    profileAvatar: () => "",
    accountLabel: () => user?.email || "Guest",
    persona: () => ({ tier: entitlements[0]?.tier_name || "" }),
    patreonEnabled: () => true,
    boostyDiscordEnabled: () => true,
    accessKeysEnabled: () => true,
    googleEnabled: () => true,
    backendSetupRequired: () => false,
    PATREON_URL: "https://www.patreon.com/cw/HornyShitler",
    BOOSTY_URL: "https://boosty.to/hornyshitler",
    I: { x:"x", check:"✓", user:"u", chevR:"›", external:"↗", book:"b", spark:"✦", gallery:"🖼", evil:"☂" },
    esc: value => String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;"),
    store: { providerPending:false },
    LS: { getItem:()=>null, setItem:()=>{} },
    saveStore:()=>{},
    document: { body:{ appendChild:()=>{} }, getElementById:()=>null, createElement:()=>({setAttribute:()=>{}}) },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

test("guest journey offers account creation and visibly gates membership connection", () => {
  const html = journey().sheetMembershipJourney();
  assert.match(html, /data-auth-form="signin"/);
  assert.match(html, /Continue with Google/);
  assert.match(html, /Create an account/);
  assert.match(html, /After signing in, connect the service/);
  assert.match(html, /data-act="membership-patreon" disabled/);
  assert.match(html, /Continue as guest/);
});

test("signed-in tier display lives in profile and comes only from an active entitlement", () => {
  for (const [tierName, cls, banner] of [
    ["Resident Licker", "licker", "tier-banner-licker.png"],
    ["Resident Tyrant", "tyrant", "tier-banner-tyrant.png"],
    ["Resident Nemesis", "nemesis", "tier-banner-nemesis.png"],
    ["Resident Evil", "evil", "tier-banner-evil.png"]
  ]) {
    assert.ok(fs.statSync(path.join(root, "assets/profile-frames", banner)).size > 50_000);
    const instance = journey({ user:{ email:"reader@example.com" }, entitlements:[{ tier_name:tierName, tier_rank:3, provider:"patreon" }] });
    const html = instance.membershipProfileBanner();
    assert.match(html, new RegExp(tierName));
    assert.match(html, /Membership active/);
    assert.match(html, new RegExp(`profile-tier ${cls} profile-tier-banner`));
    assert.match(html, new RegExp(`assets/profile-frames/${banner}`));
    assert.doesNotMatch(html, /Connected through/);
    assert.doesNotMatch(instance.sheetMembershipJourney(), new RegExp(tierName));
  }
});

test("Evil Profile skin follows verified access, not the selected portrait frame", () => {
  const user = { id:"reader-1", email:"reader@example.com" };
  const evil = journey({ user, entitlements:[{ tier_name:"Resident Evil", tier_rank:40 }] });
  assert.equal(evil.profileHasEvilTheme(),true);
  evil.activeEntitlements = () => [{ tier_id:"f8bfcbae-7ea3-407b-b0db-87808b3c547e", tier_name:"Resident Nemesis", tier_rank:30 }];
  assert.equal(evil.profileHasEvilTheme(),false);
  const sheets = fs.readFileSync(path.join(root, "js/subscription/sheets.js"), "utf8");
  assert.match(sheets, /const evilTheme = profileHasEvilTheme\(\)/);
  assert.match(sheets, /reader-profile--evil/);
  assert.match(sheets, /classList\.remove\("membership-sheet", "profile-evil-sheet"\)/);
  assert.match(sheets, /classList\.toggle\("profile-evil-sheet"/);
  const css = fs.readFileSync(path.join(root, "styles/membership-journey.css"), "utf8");
  assert.match(css, /\.sheet\.profile-evil-sheet\{[^}]*background:#000/);
});

test("profile frames stop at the reader's highest verified tier and default to it", () => {
  const user = { id:"reader-1", email:"reader@example.com" };
  const nemesis = journey({ user, entitlements:[{ tier_name:"Resident Nemesis", tier_rank:3 }] });
  assert.deepEqual(Array.from(nemesis.availableProfileFrames(), frame=>frame.id), ["licker","tyrant","nemesis"]);
  assert.equal(nemesis.selectedProfileFrame().id,"nemesis");
  const evil = journey({ user, entitlements:[{ tier_name:"Resident Evil", tier_rank:4 }] });
  assert.deepEqual(Array.from(evil.availableProfileFrames(), frame=>frame.id), ["licker","tyrant","nemesis","evil-crimson","evil-haunting"]);
  assert.equal(evil.selectedProfileFrame().id,"evil-crimson");
  assert.equal(journey({ user }).availableProfileFrames().length,0);
});

test("saved frame selection is per account and never exceeds current access", () => {
  const instance = journey({ user:{ id:"reader-1" }, entitlements:[{ tier_name:"Resident Tyrant" }] });
  const values = new Map();
  instance.LS.getItem = key => values.get(key) || null;
  instance.LS.setItem = (key,value) => values.set(key,value);
  assert.equal(instance.selectedProfileFrame().id,"tyrant");
  assert.equal(instance.shiftProfileFrame(-1).id,"licker");
  assert.equal(instance.selectedProfileFrame().id,"licker");
  assert.match([...values.keys()][0],/reader-1$/);
  values.set([...values.keys()][0],"evil-haunting");
  assert.equal(instance.selectedProfileFrame().id,"tyrant");
});

test("all supplied transparent frame assets are wired to their tier styles", () => {
  const css = fs.readFileSync(path.join(root, "styles/membership-journey.css"), "utf8");
  for (const asset of ["member-tiers.png", "resident-evil-crimson.png", "resident-evil-haunting.png"]) {
    assert.ok(fs.statSync(path.join(root, "assets/profile-frames", asset)).size > 100_000);
    assert.ok(css.includes(`../assets/profile-frames/${asset}`));
  }
  for (const id of ["licker", "tyrant", "nemesis", "evil-crimson", "evil-haunting"]) {
    assert.ok(css.includes(`data-frame="${id}"`));
  }
});

test("portrait frames render without the old softening filter at a responsive display size", () => {
  const css = fs.readFileSync(path.join(root, "styles/membership-journey.css"), "utf8");
  const sheets = fs.readFileSync(path.join(root, "js/subscription/sheets.js"), "utf8");
  assert.match(css, /\.reader-profile-avatar-wrap\.has-frame\{[^}]*clamp\(128px,38vw,148px\)/);
  assert.doesNotMatch(css, /\.reader-profile-frame-art[^}]*filter:/);
  assert.match(css, /\.reader-profile-frame-art\[data-rendered\]\{background-image:none!important\}/);
  assert.match(sheets, /<canvas class="reader-profile-frame-art" aria-hidden="true"><\/canvas>/);
});

test("each frame's photo opening is filled without the former visible gap", () => {
  const css = fs.readFileSync(path.join(root, "styles/membership-journey.css"), "utf8");
  for (const [frame, size] of [["licker",75],["nemesis",62],["evil-crimson",67],["evil-haunting",60]]) {
    assert.match(css, new RegExp(`\\.reader-profile-avatar-wrap\\[data-frame="${frame}"\\] \\.profile-avatar\\{width:${size}%;height:${size}%\\}`));
  }
  assert.match(css, /\.reader-profile-avatar-wrap\.has-frame \.profile-avatar\{[^}]*width:70%;height:70%/);
});

test("profile frame canvas crops the sprite and downsamples with high quality", async () => {
  const instance = journey();
  instance.window = { devicePixelRatio:1 };
  instance.Image = class {
    naturalWidth = 2172;
    naturalHeight = 724;
    set src(value){ this.loadedSrc = value; this.onload(); }
  };
  const draws = [];
  const canvas = {
    width:300, height:150, clientWidth:148, dataset:{}, isConnected:true,
    closest:()=>({ dataset:{ frame:"tyrant" } }),
    getContext:()=>({ drawImage:(...args)=>draws.push(args) })
  };
  await instance.renderProfileFrame(canvas,"tyrant");
  assert.deepEqual(draws[0].slice(1),[724,0,724,724,0,0,148,148]);
  assert.equal(draws[0][0].loadedSrc,"assets/profile-frames/member-tiers.png");
  assert.equal(canvas.dataset.rendered,"tyrant");
  assert.equal(canvas.width,148);
});

test("connected without a grant is not shown as an unlocked tier", () => {
  const html = journey({ user:{ email:"reader@example.com" }, connected:true }).membershipProfileBanner();
  assert.match(html, /Connection needs attention/);
  assert.doesNotMatch(html, /Membership active/);
});

test("explicit Free test access stays Free even with a connected provider", () => {
  const marker = { source:"test_override", tier_slug:"free", tier_rank:0, status:"inactive", is_active:false };
  const html = journey({ user:{ email:"reader@example.com" }, entitlements:[marker], connected:true }).membershipProfileBanner();
  assert.match(html, /<strong>Free access<\/strong>/);
  assert.doesNotMatch(html, /Connection needs attention|Membership active/);
  const authSource = fs.readFileSync(path.join(root, "js/subscription/auth.js"), "utf8");
  const refresh = authSource.slice(authSource.indexOf("async function refreshEntitlements()"), authSource.indexOf("async function refreshProviderConnections()"));
  assert.doesNotMatch(refresh, /from\("user_entitlements"\)/);
  assert.match(authSource, /currentSheet\?\.builder === sheetProfile\) openSheet\(sheetProfile\)/);
  const backendSource = fs.readFileSync(path.join(root, "js/subscription/backend.js"), "utf8");
  assert.match(backendSource, /!\(authState\.entitlements \|\| \[\]\)\.some\(e => e\.source === "test_override"\)/);
});

test("Resident Evil site theme is unavailable without verified Evil access and reverts after downgrade", () => {
  const utils = fs.readFileSync(path.join(root, "js/subscription/utils.js"), "utf8");
  const source = utils.slice(utils.indexOf("const THEMES ="), utils.indexOf("function normalizeReaderTheme("));
  let eligible = false;
  const attrs = {};
  const ctx = { authState:{ready:false,user:{id:"reader-1"}}, store:{theme:"evil"}, profileHasEvilTheme:()=>eligible,
    saveStore:()=>{}, document:{documentElement:{setAttribute:(key,value)=>{attrs[key]=value;}}} };
  vm.createContext(ctx);
  vm.runInContext(source,ctx);
  ctx.applyTheme();
  assert.equal(attrs["data-theme"],"dark");
  ctx.authState.ready = true;
  ctx.reconcileSiteThemeAccess();
  assert.equal(ctx.store.theme,"dark");
  ctx.setTheme("evil");
  assert.equal(ctx.store.theme,"dark");
  ctx.toggleSiteTheme();
  assert.equal(ctx.store.theme,"light");
  eligible = true;
  ctx.setTheme("evil");
  assert.equal(attrs["data-theme"],"evil");
  eligible = false;
  ctx.reconcileSiteThemeAccess();
  assert.equal(ctx.store.theme,"dark");
  assert.equal(attrs["data-theme"],"dark");
});

test("restoring a signed-in session never opens onboarding", () => {
  const instance = journey({ user:{ email:"reader@example.com" } });
  instance.store.membershipJourneyPending = true;
  instance.openMembershipJourney = () => { throw new Error("onboarding should not open"); };
  instance.maybeShowMembershipWelcome();
  assert.equal(instance.store.membershipJourneyPending, false);
});

async function callbackJourney({ action="", recovery=false, chapter=false }={}) {
  const instance = journey();
  const session = { user:{ id:"fresh-reader" }, access_token:"fixture" };
  const opened = [];
  Object.assign(instance, {
    URL, URLSearchParams, route:{ name:"vault" }, currentSheet:null,
    window:{
      location:{ href:"https://reader.example/?sub_auth=google&code=fixture" + (recovery ? "&type=recovery" : "") },
      history:{ replaceState(){} }
    },
    client:{auth:{
      exchangeCodeForSession:async code => {
        assert.equal(code,"fixture");
        return {data:{session}};
      },
      getSession:async () => ({data:{session}}),
      onAuthStateChange(){}
    }},
    setTimeout(){}, openSheet:builder => opened.push(builder.name),
    sheetConnectProvider:function sheetConnectProvider(){},
    resumeChapterRedemption:() => { if (chapter) opened.push("redeem"); return chapter; }
  });
  instance.store.pendingAuthAction = action;
  vm.runInContext(fs.readFileSync(path.join(root,"js/subscription/auth.js"),"utf8") +
    "\ngetSupabase = () => client; refreshReaderAccountState = async () => {}; ", instance);
  await instance.initAuth();
  assert.equal(vm.runInContext("authState.error",instance),null);
  return { instance, opened };
}

test("fresh Google callback opens access choices exactly once after auth settles", async () => {
  const {instance,opened} = await callbackJourney();
  vm.runInContext("authState.authPending = true",instance);
  instance.maybeShowMembershipWelcome();
  assert.deepEqual(opened,[]);
  vm.runInContext("authState.authPending = false",instance);
  instance.maybeShowMembershipWelcome();
  instance.maybeShowMembershipWelcome();
  assert.deepEqual(opened,["sheetConnectProvider"]);
});

test("chapter redemption, recovery and explicit provider handoffs take priority", async () => {
  for (const options of [{chapter:true},{recovery:true},{action:"connect-patreon"},{action:"connect-boosty-discord"}]) {
    const {instance,opened} = await callbackJourney(options);
    instance.maybeShowMembershipWelcome();
    assert.deepEqual(opened,options.chapter ? ["redeem"] : []);
  }
});

test("signed-in welcome offers enabled providers, code entry and a way to skip", () => {
  const instance = journey({user:{id:"reader"}});
  const sheets = fs.readFileSync(path.join(root,"js/subscription/sheets.js"),"utf8");
  vm.runInContext(sheets.slice(sheets.indexOf("function sheetRedeem()"),sheets.indexOf("function sheetConnectBoosty()")), instance);
  instance.currentSheet = {builder:instance.sheetMembershipJourney};
  let html;
  instance.openSheet = builder => { html = builder(); };
  instance.refreshMembershipJourney();
  assert.match(html,/data-sheet="connect-patreon"/);
  assert.match(html,/data-sheet="connect-boosty"/);
  assert.match(html,/membership-code" data-sheet="redeem".*Have an access code\?/);
  assert.match(html,/Continue browsing/);
  assert.match(instance.sheetRedeem(),/data-redeem-form/);
  instance.accessKeysEnabled = () => false;
  instance.boostyDiscordEnabled = () => false;
  assert.doesNotMatch(instance.sheetConnectProvider(),/membership-code|connect-boosty/);
});

test("standalone redemption refreshes access and finishes without reopening provider choices", async () => {
  const events = fs.readFileSync(path.join(root,"js/subscription/events.js"),"utf8");
  const calls = [];
  const ctx = journey({user:{id:"reader"}});
  Object.assign(ctx,{
    route:{name:"vault"},
    getSupabase:()=>({rpc:async (name,args) => {calls.push(name,args.submitted_code);return {error:null};}}),
    refreshEntitlements:async()=>calls.push("grants"),
    refreshBackendChapterAccess:async()=>calls.push("chapters"),
    closeSheet:()=>calls.push("close"), toast(){}, render:()=>calls.push("render"),
    openMembershipJourney:()=>calls.push("unexpected")
  });
  vm.runInContext(events.slice(events.indexOf("async function redeemKey("),events.indexOf("async function copyText(")),ctx);
  assert.equal(await ctx.redeemKey(" Blue Moon "),true);
  assert.deepEqual(calls,["redeem_access_key","BLUEMOON","grants","chapters","close","render"]);
});

test("account shortcuts remain available in signed-in Profile", () => {
  const sheets = fs.readFileSync(path.join(root, "js/subscription/sheets.js"), "utf8");
  const profile = sheets.slice(sheets.indexOf("function sheetProfile(){"), sheets.indexOf("function sheetWhatsNew(){"));
  for (const route of ["/vault", "/notifications", "/my-shelf", "/settings"]) {
    assert.match(profile, new RegExp(`data-nav="${route}"`));
  }
  assert.match(profile, /href="writer\.html"/);
  assert.match(profile, /href="admin\.html"/);
  assert.match(profile, /data-act="profile-edit-name"/);
  assert.match(profile, /data-act="profile-pick-avatar"/);
  assert.doesNotMatch(profile, /name="username"/);
});

test("editing only the display name preserves the stored username and avatar", async () => {
  const authSource = fs.readFileSync(path.join(root, "js/subscription/auth.js"), "utf8");
  const fn = authSource.slice(authSource.indexOf("async function updateReaderProfile("), authSource.indexOf("const OAUTH_URL_KEYS"));
  let saved;
  const context = {
    authState:{ user:{ id:"reader-1" }, profile:{ username:"existing-handle", display_name:"Old", avatar_url:"https://example.test/avatar.jpg" } },
    getSupabase:()=>({ from:()=>({ update:record=>{ saved=record; return { eq:(field,id)=>{ assert.equal(field,"id"); assert.equal(id,"reader-1"); return { select:()=>({ single:async()=>({ data:record, error:null }) }) }; } }; } }) }),
    uploadReaderAvatar:async()=>{ throw new Error("unexpected upload"); }
  };
  const update = vm.runInNewContext(`${fn}\nupdateReaderProfile`, context);
  await update({ displayName:"New name" });
  assert.equal(saved.username,"existing-handle");
  assert.equal(saved.avatar_url,"https://example.test/avatar.jpg");
  assert.equal(saved.display_name,"New name");
});

test("editing only the avatar preserves name and username", async () => {
  const authSource = fs.readFileSync(path.join(root, "js/subscription/auth.js"), "utf8");
  const fn = authSource.slice(authSource.indexOf("async function updateReaderProfile("), authSource.indexOf("const OAUTH_URL_KEYS"));
  let saved;
  const context = {
    authState:{ user:{ id:"reader-1" }, profile:{ username:"existing-handle", display_name:"Existing name", avatar_url:"old.jpg" } },
    getSupabase:()=>({ from:()=>({ update:record=>{ saved=record; return { eq:(field,id)=>{ assert.equal(field,"id"); assert.equal(id,"reader-1"); return { select:()=>({ single:async()=>({ data:record, error:null }) }) }; } }; } }) }),
    uploadReaderAvatar:async()=>"new.jpg"
  };
  const update = vm.runInNewContext(`${fn}\nupdateReaderProfile`, context);
  await update({ avatarFile:{ name:"photo.jpg" } });
  assert.equal(saved.username,"existing-handle");
  assert.equal(saved.display_name,"Existing name");
  assert.equal(saved.avatar_url,"new.jpg");
});

test("account prompt waits for session verification", () => {
  const instance = journey();
  instance.authState.authPending = true;
  instance.openMembershipJourney = () => { throw new Error("onboarding should wait for auth"); };
  instance.maybeShowMembershipWelcome();
});

test("subscription choices use configured provider links", () => {
  const html = journey().sheetMembershipSubscribe();
  assert.match(html, /Explore on Patreon/);
  assert.match(html, /Explore on Boosty/);
  assert.match(html, /Choose an enabled provider/);
});

test("membership sheet has one vertical anchor on desktop and mobile", () => {
  const css = fs.readFileSync(path.join(root, "styles/membership-journey.css"), "utf8");
  assert.match(css, /\.membership-sheet\.sheet\s*\{[^}]*top:50%;\s*bottom:auto;/);
  assert.match(css, /@media\(max-width:700px\)[\s\S]*\.membership-sheet\.sheet\s*\{[^}]*top:auto;\s*bottom:0;/);
  assert.match(css, /\.membership-sheet\.sheet\s*\{[^}]*z-index:115;/);
});

test("site-wide Resident Evil theme wires transparent PNG UI ornaments and tier banners", () => {
  const foundationCss = fs.readFileSync(path.join(root, "styles/reader-foundation.css"), "utf8");
  assert.match(foundationCss, /html\[data-theme="evil"\][\s\S]*--bg:\s*#000000;[\s\S]*--accent:\s*#e5192b;/);
  for (const file of ["button-frame.png", "divider-ornament.png", "corner-ornament.png", "crest-emblem.png"]) {
    const fullPath = path.join(root, "assets/evil-theme", file);
    assert.ok(fs.existsSync(fullPath), `${file} exists in assets/evil-theme`);
    assert.match(foundationCss, new RegExp(`assets/evil-theme/${file.replace(".", "\\.")}`));
  }
  for (const banner of ["tier-banner-licker.png", "tier-banner-tyrant.png", "tier-banner-nemesis.png", "tier-banner-evil.png"]) {
    assert.ok(fs.existsSync(path.join(root, "assets/profile-frames", banner)), `${banner} exists in assets/profile-frames`);
  }
  const settingsSource = fs.readFileSync(path.join(root, "js/subscription/views/reader-settings.js"), "utf8");
  assert.match(settingsSource, /\["evil","Member theme"\]/);
  assert.doesNotMatch(foundationCss, /:is\([^)]*\.sheet[^)]*\)\s*\{\s*position:\s*relative/);
});

test("topbar replaces Active · {Tier} text pill with cropped tier banner artwork for active Resident tiers", () => {
  const chromeSource = fs.readFileSync(path.join(root, "js/subscription/chrome.js"), "utf8");
  for (const [tierName, cls, banner] of [
    ["Resident Licker", "licker", "topbar-banner-licker.png"],
    ["Resident Tyrant", "tyrant", "topbar-banner-tyrant.png"],
    ["Resident Nemesis", "nemesis", "topbar-banner-nemesis.png"],
    ["Resident Evil", "evil", "topbar-banner-evil.png"]
  ]) {
    assert.ok(fs.statSync(path.join(root, "assets/profile-frames", banner)).size > 100_000);
    const ctx = journey({ user:{ email:"reader@example.com" }, entitlements:[{ tier_name:tierName, tier_rank:30, status:"active", is_active:true }] });
    ctx.SITE_NAME = "EvilArchives";
    ctx.store = { notifs:[], theme:"dark", readerNavCollapsed:false };
    ctx.persona = () => ({ signedIn:true, level:30, tier:tierName });
    ctx.effectiveSiteTheme = () => ctx.store.theme;
    vm.runInContext(chromeSource, ctx);
    const html = ctx.topbar();
    assert.match(html, new RegExp(`class="access-chip access-chip-banner tier-${cls}"`));
    assert.match(html, new RegExp(`data-tier="${cls}"`));
    assert.match(html, new RegExp(`assets/profile-frames/${banner}`));
    assert.match(html, new RegExp(`alt="Active · ${tierName}"`));
    assert.doesNotMatch(html, /<span class="pulse"><\/span>/);
  }
  const guestCtx = journey();
  guestCtx.SITE_NAME = "EvilArchives";
  guestCtx.store = { notifs:[], theme:"dark", readerNavCollapsed:false };
  guestCtx.effectiveSiteTheme = () => guestCtx.store.theme;
  guestCtx.persona = () => ({ signedIn:false, level:0, tier:"" });
  vm.runInContext(chromeSource, guestCtx);
  const guestHtml = guestCtx.topbar();
  assert.doesNotMatch(guestHtml, /access-chip-banner/);
  assert.match(guestHtml, /<span class="pulse"><\/span>Not signed in/);
});

test('topbar uses entitlement tier IDs, keeps real renamed label and never guesses from brand names',()=>{
 const code=fs.readFileSync(path.join(root,'js/subscription/chrome.js'),'utf8');const c=journey({user:{id:'reader'},entitlements:[{tier_id:'b592c08d-3f00-42c0-8b53-f551efe01074',tier_name:'Star Pilot',tier_rank:20}]});vm.runInContext(code,c);
 assert.equal(c.topbarTierBanner({signedIn:true},false).name,'Star Pilot');
 c.activeEntitlements=()=>[{tier_id:'unknown',tier_name:'Resident Tyrant',tier_rank:20}];assert.equal(c.topbarTierBanner({signedIn:true},false),null);
 c.activeEntitlements=()=>[{tier_id:'b592c08d-3f00-42c0-8b53-f551efe01074',tier_name:'Star Pilot'}];c.CONFIG={tierPresentation:{}};assert.equal(c.topbarTierBanner({signedIn:true},false),null);
});
test('profile artwork/theme requires scoped entitlement IDs rather than names or class labels',()=>{
 const c=journey({user:{id:'reader'},entitlements:[{tier_id:'0fc1b064-415e-4425-b6f6-558e941c1a10',tier_name:'Renamed Captain',tier_rank:40}]});
 assert.match(c.membershipProfileBanner(),/Renamed Captain/);assert.match(c.membershipProfileBanner(),/tier-banner-evil.png/);assert.equal(c.profileHasEvilTheme(),true);
 c.activeEntitlements=()=>[{tier_id:'unmapped',tier_name:'Resident Evil',tier_rank:999}];assert.equal(c.profileHasEvilTheme(),false);assert.doesNotMatch(c.membershipProfileBanner(),/tier-banner-/);assert.equal(c.availableProfileFrames().length,0);
 c.CONFIG={tierPresentation:{}};c.activeEntitlements=()=>[{tier_id:'0fc1b064-415e-4425-b6f6-558e941c1a10',tier_name:'Resident Evil',tier_rank:40}];assert.equal(c.profileHasEvilTheme(),false);assert.doesNotMatch(c.membershipProfileBanner(),/tier-banner-/);
});
test('guest membership choices use real backend names including unmapped additional tiers',()=>{
 const c=journey();c.D={ACCESS_TIERS:Array.from({length:6},(_,i)=>({id:'other-'+i,name:i===0?'<Space & Sea>':'Crew '+i,is_active:true}))};
 const html=c.membershipTierCards();assert.match(html,/&lt;Space &amp; Sea>/);assert.match(html,/Crew 5/);assert.doesNotMatch(html,/Resident/);
 c.D.ACCESS_TIERS=[];assert.match(c.membershipTierCards(),/provider page/);assert.doesNotMatch(c.membershipTierCards(),/Resident/);
});
test('membership catalog reads active backend rows with an honest empty failure',async()=>{
 const code=fs.readFileSync(path.join(root,'js/subscription/backend.js'),'utf8');const from=code.indexOf('async function loadPublicAccessTiers('),to=code.indexOf('async function loadSiteSettings(',from);
 const c={D:{},getSupabase:()=>({}),runBackendRequest:async()=>[{id:'real',name:'Crew',is_active:true},{id:'disabled',is_active:false}],console:{warn(){}}};vm.createContext(c);vm.runInContext(code.slice(from,to),c);await c.loadPublicAccessTiers();assert.equal(c.D.ACCESS_TIERS.length,1);assert.equal(c.D.ACCESS_TIERS[0].name,'Crew');c.runBackendRequest=async()=>{throw Error('offline')};await c.loadPublicAccessTiers();assert.equal(c.D.ACCESS_TIERS.length,0);
});
test('disabling email sign-up hides new email registration while keeping Google sign-in and existing email sign-in',async()=>{
 const c=journey();
 c.emailSignUpEnabled=()=>false;
 c.emailPasswordEnabled=()=>true;
 const journeyHtml=c.sheetMembershipJourney();
 assert.match(journeyHtml,/Continue with Google/);
 assert.match(journeyHtml,/data-auth-form="signin"/);
 assert.match(journeyHtml,/Forgot password\?/);
 assert.doesNotMatch(journeyHtml,/data-auth-form="signup"/);
 assert.doesNotMatch(journeyHtml,/membership-email-mode/);

 const sheetsCode=fs.readFileSync(path.join(root,'js/subscription/sheets.js'),'utf8');
 const pStart=sheetsCode.indexOf('function sheetPersona('),pEnd=sheetsCode.indexOf('function sheetProfile(',pStart);
 const sStart=sheetsCode.indexOf('function sheetSignup('),sEnd=sheetsCode.indexOf('function sheetForgotPassword(',sStart);
 vm.runInContext(sheetsCode.slice(pStart,pEnd)+'\n'+sheetsCode.slice(sStart,sEnd),c);
 c.persona=()=>({admin:false,tier:''}); c.profileAvatar=()=>''; c.accountLabel=()=>'Guest'; c.isAdmin=()=>false;
 const personaHtml=c.sheetPersona();
 assert.match(personaHtml,/data-auth-form="signin"/);
 assert.match(personaHtml,/Continue with Google/);
 assert.doesNotMatch(personaHtml,/data-act="show-signup"/);
 const signupHtml=c.sheetSignup();
 assert.match(signupHtml,/Continue with Google/);
 assert.doesNotMatch(signupHtml,/data-auth-form="signup"/);

 const authCode=fs.readFileSync(path.join(root,'js/subscription/auth.js'),'utf8');
 const fnStart=authCode.indexOf('async function signUpWithPassword('),fnEnd=authCode.indexOf('async function sendPasswordReset(',fnStart);
 let signUpCalled=false;
 const authCtx={emailSignUpEnabled:()=>false,emailPasswordEnabled:()=>true,getSupabase:()=>({auth:{signUp:async()=>{signUpCalled=true;}}})};
 vm.createContext(authCtx); vm.runInContext(authCode.slice(fnStart,fnEnd),authCtx);
 await assert.rejects(()=>authCtx.signUpWithPassword('test@example.com','secret123'),/Continue with Google/i);
 assert.equal(signUpCalled,false);
});

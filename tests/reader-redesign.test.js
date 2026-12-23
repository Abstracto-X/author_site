// Isolated rendering/contract checks. Fixtures exist only in this test harness,
// never as a production fallback. Run from repo root: node --test tests/reader-redesign.test.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const read = file => fs.readFileSync(`${process.cwd()}/${file}`, 'utf8');
function harness() {
  const bgEl = { style: {} };
  const bodyAttrs = {};
  const context = vm.createContext({ console, URL, setTimeout, clearTimeout,
    window: { localStorage: { getItem:()=>null, setItem(){} } },
    document: {
      querySelector:()=>null,
      getElementById:id=>id==='global-bg'?bgEl:null,
      body: { setAttribute(k,v){ bodyAttrs[k]=v; }, getAttribute(k){ return bodyAttrs[k]; }, classList:{toggle(){},add(){},remove(){}} },
      documentElement:{setAttribute(){},style:{setProperty(){}}}
    },
    location:{ hash:'' }, navigator:{onLine:true} });
  vm.runInContext(read('js/shared/media-layout.js'),context);
  for (const file of ['config.js','state.js','utils.js','router.js','chrome.js','sheets.js','views/home-library.js','views/story-reader.js','views/gallery.js','views/account-access.js','views/help-support.js','views/reader-settings.js','views/media-stream.js']) {
    vm.runInContext(read(`js/subscription/${file}`),context,{filename:file});
  }
  vm.runInContext(`
    const buildHomeMediaPosts = window.buildHomeMediaPosts;
    const homeMediaPostCard = window.homeMediaPostCard;
    let testEntitled = false;
    const authState = {user:null};
    function isAdmin(){ return false; }
    function activeEntitlements(){ return testEntitled ? [{id:'entitlement',tier_rank:10}] : []; }
    function expiredEntitlements(){ return []; }
    function providerConnection(){ return null; }
    function providerIsConnected(){ return false; }
    function activeProviderConnection(){ return null; }
    function providerAccessStatus(){ return { state: 'disconnected' }; }
    function patreonEnabled(){ return true; }
    function boostyDiscordEnabled(){ return true; }
    function persona(){ return {signedIn:false, label:'Guest Reader', sub:'Browse & preview'}; }
    chapterResolved = ch => ({state:ch.state});
    isReadable = access => access.state==='free' || access.state==='unlocked';
    D.PRIMARY_SLUG='story';
    D.STORIES=[{id:'s1',slug:'story',title:'Real fixture story',author:'Author',genre:'Horror',status:'Ongoing',accent:'#abc',accent2:'#def',tags:[],premise:'A synopsis',chapters:Array.from({length:32},(_,i)=>({id:'ch'+i,n:i+1,title:'Chapter '+(i+1)+': Test',state:i%2?'locked':'free',required_tier_id:i%2?'tier':null,required_tier_name:'Resident Tyrant',wordCount:2200,readTime:10,feed_images:[]}))}];
    D.CHARACTERS=[{id:'c1',story_id:'s1',name:'Character',biography:'Biography',role_title:'Medic'}];
    D.GALLERY_IMAGES=[{id:'safe',story_id:'s1',character_id:'c1',image_url:'https://example.com/safe.jpg',caption:'Safe art',image_tags:['Portrait'],sort_order:1},{id:'mature',story_id:'s1',character_id:'c1',image_url:'https://example.com/mature.jpg',caption:'Mature art',image_tags:['R18'],sort_order:0}];
  `,context);
  return {run:code=>vm.runInContext(code,context), context, bgEl, bodyAttrs};
}
test('all loaded classic reader scripts parse',()=>{
  const scripts = [...read('index.html').matchAll(/<script src="(js\/subscription\/[^?]+)\?/g)].map(m=>m[1]);
  assert.ok(scripts.length>=16);
  scripts.forEach(file=>new vm.Script(read(file),{filename:file}));
});
test('editorial geometry trial is homepage-scoped with deliberate radii and quiet borders',()=>{
  const css = read('styles/reader-redesign.css');
  const trial = css.slice(css.indexOf('/* Homepage-only editorial geometry trial:'));
  assert.match(trial,/body:not\(\.in-reader\):not\(\.in-studio\):has\(#main \.rh-home\)/);
  assert.match(trial,/border-radius: 0;/);
  assert.match(trial,/border-radius: 3px;/);
  assert.match(trial,/border-radius: 5px;/);
  assert.match(trial,/border-radius: 4px;/);
  assert.match(trial,/border-color: transparent;/);
  assert.match(trial,/\.rh-masonry\s*\{\s*padding: 12px 16px 16px;\s*gap: 8px;/);
  assert.doesNotMatch(trial,/\.pulse|\.avatar|\.reader-spinner|\.access-chip|\.tb-btn|\.sidenav a/);
  assert.match(css,/\.rg-art\s*\{[^}]*border-radius: 12px/);
});
test('split homepage preserves reading/follow/access actions and pagination',()=>{
  const h=harness(); const html=h.run('VIEWS.home()');
  assert.match(html,/rh-hero/); assert.match(html,/data-follow="s1"/);
  assert.match(html,/data-read="ch0"/); assert.match(html,/data-lock="ch31"/);
  assert.match(html,/home-feed-load-more/); assert.match(html,/data-nav="\/gallery\/story"/);
});
test('home retains curated split and mixed feed but ignores removed modes',()=>{
  const h=harness();
  for (const oldMode of ['compact','focus']) {
    const html=h.run(`store.homeDisplay="${oldMode}";VIEWS.home()`);
    assert.match(html,/rh-chapter/);
    assert.doesNotMatch(html,/data-home-display|home-display|traditional-chapter-row/);
  }
  assert.match(h.run('store.homeLayout="multigrid";VIEWS.home()'),/archive-feed-grid/);
});

test('homepage tier filtering preserves exact required tier IDs',()=>{
  const h=harness(); const html=h.run('store.filters.homeTier="free";VIEWS.home()');
  assert.doesNotMatch(html,/data-lock=/); assert.match(html,/data-read="ch30"/);
});
test('home mature behavior stays entitled-only without gallery opt-in',()=>{
  const h=harness(); assert.equal(h.run('homeGalleryItems(D.STORIES[0]).length'),1);
  assert.equal(h.run('testEntitled=true;homeGalleryItems(D.STORIES[0]).length'),2);
});
test('gallery mature images require entitlement but not opt-in to appear',()=>{
  const h=harness();
  assert.equal(h.run('State.showR18=true;filterGalleryImages(D.GALLERY_IMAGES).length'),1);
  assert.equal(h.run('testEntitled=true;State.showR18=false;filterGalleryImages(D.GALLERY_IMAGES).length'),2);
  assert.equal(h.run('State.showR18=true;filterGalleryImages(D.GALLERY_IMAGES).length'),2);
});
test('chapter reader source and backend contracts remain unchanged by redesign',()=>{
  const css=read('styles/reader-redesign.css');
  assert.match(css,/body:not\(\.in-reader\)/);
  assert.doesNotMatch(css,/^:root\s*\{/m);
  assert.doesNotMatch(read('js/subscription/views/home-library.js'),/picsum\.photos/);
});
test('unified gallery and character deep links render the same browser controls',()=>{
  const h=harness();
  const all=h.run('route.params.slug="story";VIEWS.gallery()');
  assert.match(all,/rg-masthead/); assert.match(all,/Search captions or tags/);
  assert.match(all,/select-gallery-character/); assert.match(all,/SHOW NSFW/);
  assert.match(h.run('route.params.charId="c1";VIEWS.galleryChar()'),/Biography/);
  assert.match(h.run('route.params.charId="missing";VIEWS.galleryChar()'),/Character not found/);
});
test('gallery search includes hydrated character names and tags',()=>{
  const h=harness();
  assert.equal(h.run('State.gallerySearch="character";filterGalleryImages(D.GALLERY_IMAGES).length'),1);
  assert.equal(h.run('State.gallerySearch="portrait";filterGalleryImages(D.GALLERY_IMAGES).length'),1);
  assert.equal(h.run('State.gallerySearch="missing";filterGalleryImages(D.GALLERY_IMAGES).length'),0);
});
test('gallery incremental loading caps DOM while lightbox retains all filtered images',()=>{
  const h=harness();
  h.run(`State.currentGalleryImages=Array.from({length:40},(_,i)=>({...D.GALLERY_IMAGES[0],id:'art'+i}));`);
  assert.equal(h.run('galleryResultMarkup().visible.length'),24);
  assert.equal(h.run('State.galleryLimit=36;galleryResultMarkup().visible.length'),36);
  assert.equal(h.run('galleryLightboxImages().length'),40);
});
test('shuffle order survives rendering without mutating backend data',()=>{
  const h=harness();
  assert.equal(h.run(`State.gallerySort='shuffle';State.galleryShuffleIds=['safe','mature'];sortGalleryImages(D.GALLERY_IMAGES)[0].id`),'safe');
  assert.equal(h.run(`D.GALLERY_IMAGES[0].id`),'safe');
});
test('Shuffled selection generates an order for the current gallery and refreshes on collection change',()=>{
  const h=harness();
  h.run(`State.currentGalleryImages=Array.from({length:8},(_,i)=>({...D.GALLERY_IMAGES[0],id:'art'+i,sort_order:i}));State.galleryContextKey='s1:all';Math.random=()=>0;shuffleGalleryArtwork(true);`);
  assert.equal(h.run('State.gallerySort'),'shuffle');
  assert.equal(h.run('State.galleryShuffleIds.length'),8);
  assert.notEqual(h.run('sortGalleryImages(State.currentGalleryImages).map(img=>img.id).join(",")'),'art0,art1,art2,art3,art4,art5,art6,art7');
  assert.match(read('js/subscription/events.js'),/t\.value==="shuffle"\) shuffleGalleryArtwork\(true\)/);
  h.run(`route.params.slug='story';route.params.charId='c1';VIEWS.galleryChar()`);
  assert.equal(h.run('State.galleryShuffleContext'),'s1:c1');
  assert.equal(h.run('State.galleryShuffleIds.length'),2);
});
test('home artwork keeps true newest-first order without grouping mature images',()=>{
  const h=harness();
  h.run(`D.GALLERY_IMAGES=[...Array.from({length:24},(_,i)=>({id:'safe'+i,story_id:'s1',image_url:'https://example.com/s'+i+'.jpg',image_tags:[],created_at:new Date(2026,0,24-i).toISOString()})),...Array.from({length:5},(_,i)=>({id:'mature'+i,story_id:'s1',image_url:'https://example.com/m'+i+'.jpg',image_tags:['NSFW'],created_at:new Date(2025,0,5-i).toISOString()}))];`);
  assert.equal(h.run('homeGalleryItems(D.STORIES[0]).length'),24);
  h.run('testEntitled=true');
  assert.equal(h.run('homeGalleryItems(D.STORIES[0]).slice(0,10).filter(item=>homeIsMatureGalleryImage(item.image)).length'),5); assert.equal(h.run('homeGalleryItems(D.STORIES[0]).slice(0,10).filter(item=>!homeIsMatureGalleryImage(item.image)).length'),5);
  assert.equal(h.run('homeGalleryItems(D.STORIES[0]).slice(10).filter(item=>homeIsMatureGalleryImage(item.image)).length'),0); h.run('route.params.slug="story";VIEWS.gallery()'); assert.equal(h.run('State.gallerySort'),'shuffle'); assert.equal(h.run('galleryResultMarkup().visible.slice(0,10).filter(img=>homeIsMatureGalleryImage(img)).length'),5);
  assert.equal(h.run('homeGalleryItems(D.STORIES[0]).length'),29);
});
test('grid and deck openers use the same image indices as lightbox',()=>{
  const h=harness();
  h.run('State.currentGalleryImages=D.GALLERY_IMAGES;');
  const markup=h.run('galleryResultMarkup().html');
  assert.match(markup,/data-img-id="safe" data-img-index="0"/);
  assert.match(h.run('renderGalleryLightbox(0)'),/safe\.jpg/);
  assert.equal(h.run('renderGalleryLightbox(1)'), '');
  assert.match(h.run('State.galleryViewMode="deck";galleryResultMarkup().html'),/rg-deck-stack/);
});
test('artwork cards use existing votes, not demo counters or discussions',()=>{
  const h=harness(); h.run('State.imageVotes.safe={score:7,userVote:-1}');
  const html=h.run('renderGalleryCard(D.GALLERY_IMAGES[0],0)');
  assert.match(html,/data-val="-1"/); assert.match(html,/Artwork score">7</);
  assert.doesNotMatch(html,/discussion|picsum\.photos/);
});
test('gallery refuses unsafe media URLs and escapes captions',()=>{
  const h=harness();
  assert.equal(h.run('filterGalleryImages([{image_url:"javascript:alert(1)"}]).length'),0);
  assert.match(h.run('renderGalleryCard({...D.GALLERY_IMAGES[0],caption:"<script>"},0)'),/&lt;script&gt;/);
});

test('library pins resolve current story IDs and legacy slugs',()=>{
  const h=harness();
  const html=h.run('store.followed=["s1","story"];VIEWS.library()');
  const pins=html.slice(html.indexOf('Pinned to My Shelf'));
  assert.equal((pins.match(/Real fixture story/g)||[]).length,2);
});

test('curated cards display combined chapter numbers from real titles',()=>{
  const h=harness();
  const html=h.run('homeReferenceChapterCard({chapter:{...D.STORIES[0].chapters[0],n:80,title:"Chapter 78+79: Combined"}},0)');
  assert.match(html,/rh-chapter-num">78\+79</);
  assert.match(html,/<h3>Combined<\/h3>/);
});

test('home artwork tiles have no visible labels but keep accessible captions',()=>{
  const h=harness();
  const html=h.run('homeTraditionalGalleryCard({image:D.GALLERY_IMAGES[0]})');
  assert.doesNotMatch(html,/traditional-gallery-overlay|<strong>|<small>/);
  assert.match(html,/aria-label="View Safe art"/);
  assert.match(html,/alt="Safe art"/);
});
test('updates reuse curated cards with access gates and story context',()=>{
  const h=harness();
  const html=h.run('D.UPDATES=[{when:"Latest",story:"story",chapter:"ch0",note:"Published"},{when:"Latest",story:"story",chapter:"ch1",note:"Members"}];VIEWS.updates()');
  assert.match(html,/rh-updates-grid/);
  assert.match(html,/data-read="ch0"/);
  assert.match(html,/data-lock="ch1"/);
  assert.match(html,/rh-update-context">Real fixture story/);
  assert.match(html,/rh-update-note">Members/);
});

test('desktop shell is edge-latched and home artwork scrolls vertically',()=>{
  const css=read('styles/reader-redesign.css');
  assert.match(css, /#app \{ width: 100%; max-width: none; margin: 0; padding-left: 78px/);
  assert.match(css, /\.sidenav \{[\s\S]*?position: fixed; top: 0; bottom: 0; left: 0;/);
  assert.match(css, /\.rh-masonry \{[^}]*display: grid; grid-template-columns: repeat\(2,minmax\(0,1fr\)\); grid-auto-flow: row dense; grid-auto-rows: 8px;[^}]*overflow-y: auto; overflow-x: hidden;/);
  assert.doesNotMatch(css, /\.rh-masonry \{[^}]*column-count:/);
});

test('masonry spans follow each artwork natural aspect ratio',()=>{
  const h=harness();
  assert.ok(h.run('homeMasonrySpan(260,600,1000)') > h.run('homeMasonrySpan(260,1000,600)'));
  assert.equal(h.run('homeMasonrySpan(0,1000,600)'),1); assert.equal(h.run('homeMasonrySpan(240,1000,600,4,8)'),13); assert.match(read('styles/reader-redesign.css'),/\.rh-masonry \.traditional-gallery-card img \{[^}]*height: 100%; min-height: 0; object-fit: cover;/);
  assert.match(read('js/subscription/views/home-library.js'),/ResizeObserver/);
});

test('NSFW previews blur by default across home, gallery, decks and lightbox',()=>{
  const h=harness();
  assert.match(h.run('VIEWS.home()'),/SHOW NSFW/);
  assert.match(h.run('route.params.slug="story";VIEWS.gallery()'),/SHOW NSFW/);
  h.run('testEntitled=true;State.showR18=false;State.currentGalleryImages=D.GALLERY_IMAGES');
  assert.match(h.run('homeTraditionalGalleryCard({image:D.GALLERY_IMAGES[1]})'),/traditional-gallery-card nsfw-blurred/);
  assert.match(h.run('homeFeedGalleryCard({image:D.GALLERY_IMAGES[1]},0)'),/archive-gallery-card[^\"]*nsfw-blurred/);
  assert.match(h.run('renderGalleryCard(D.GALLERY_IMAGES[1],1)'),/rg-art nsfw-blurred/);
  assert.match(h.run('renderGalleryDecks([D.GALLERY_IMAGES[1]])'),/rg-deck-card nsfw-blurred/);
  assert.match(h.run('renderGalleryLightbox(0)'),/rg-lb-stage nsfw-blurred/);
  assert.doesNotMatch(h.run('State.showR18=true;renderGalleryCard(D.GALLERY_IMAGES[1],1)'),/nsfw-blurred/);
  assert.match(h.run('State.showR18=false;homeGalleryImageSheet("https://example.com/mature.jpg","Mature","Character",true)'),/home-gallery-sheet nsfw-blurred/);
  assert.match(read('styles/reader-redesign.css'),/nsfw-blurred:hover img \{ filter: none;/);
});
test('non-subscribed readers see only normal artwork and an access prompt',()=>{
  const h=harness();
  assert.equal(h.run('filterGalleryImages(D.GALLERY_IMAGES).length'),1);
  assert.equal(h.run('homeGalleryItems(D.STORIES[0]).length'),1);
  assert.match(h.run('matureArtworkAccessSheet()'),/Subscription required/);
  assert.match(h.run('route.params.slug="story";VIEWS.gallery()'),/data-act="toggle-r18"/);
});

test('Stage 1–4 reader surfaces render within .reader-workspace and preserve task hooks',()=>{
  const h=harness();
  h.run('route.params.slug="story"');
  const lib=h.run('VIEWS.library()');
  assert.match(lib,/reader-workspace library-page/);
  assert.match(lib,/id="lib-search"/);
  assert.match(lib,/library-story-card/);

  const story=h.run('VIEWS.story()');
  assert.match(story,/reader-workspace story-workspace/);
  assert.match(story,/story-subnav|reader-subnav/);
  assert.match(story,/data-follow="s1"/);

  const chaps=h.run('VIEWS.chapters()');
  assert.match(chaps,/reader-workspace chapters-workspace/);
  assert.match(chaps,/data-chapter-sort="asc"/);
  assert.match(chaps,/data-chapter-sort="desc"/);

  for (const viewExpr of [
    'VIEWS.recap()',
    'VIEWS.extras()',
    'VIEWS.storyUpdates()',
    'VIEWS.updates()',
    'VIEWS.calendar()',
    'VIEWS.collections()',
    'VIEWS.vault()',
    'VIEWS.shelf()',
    'VIEWS.bookmarks()',
    'VIEWS.quotes()',
    'VIEWS.history()',
    'VIEWS.notifications()',
    'VIEWS.benefits()',
    'VIEWS.onboarding()',
    'VIEWS.help()',
    'VIEWS.checkAccess()',
    'VIEWS.wrongAccount()',
    'VIEWS.contact()',
    'VIEWS.settings()',
    'notFound("Story")'
  ]) {
    const html=h.run(viewExpr);
    assert.match(html,/reader-workspace/, `Expected .reader-workspace in ${viewExpr}`);
  }
});

test('disabling appBackground in settings turns off background artwork layer',()=>{
  const h=harness();
  h.run('D.STORIES[0].cover_image_url="https://example.com/cover.jpg";store.settings.appBackground=true;applyBgSettings()');
  assert.equal(h.bodyAttrs['data-bg-mode'],'story');
  assert.equal(h.bgEl.style.opacity,'1');

  h.run('store.settings.appBackground=false;applyBgSettings()');
  assert.equal(h.bodyAttrs['data-bg-mode'],'solid');
  assert.equal(h.bgEl.style.opacity,'0');
});

test('mobile story sidebar retains metadata, progress and Follow for populated and empty stories',()=>{
  const h=harness();
  h.run('route.params.slug="story"');
  const html=h.run('VIEWS.story()');
  assert.match(html,/story-sidebar-meta/);
  assert.match(html,/story-sidebar-progress/);
  assert.match(html,/story-sidebar-actions/);
  assert.match(html,/data-follow="s1"/);
  const empty=h.run('D.STORIES[0].chapters=[];VIEWS.story()');
  assert.match(empty,/story-sidebar-meta/);
  assert.match(empty,/story-sidebar-actions/);
  assert.match(empty,/data-follow="s1"/);
  const mobile=read('styles/reader-foundation.css').split('@media (max-width: 920px)')[1].split('@media (max-width: 680px)')[0];
  assert.match(mobile,/\.story-workspace \.story-sidebar-meta,\s*\.story-workspace \.story-sidebar-progress \{ display: block; \}/);
  assert.match(mobile,/\.story-workspace \.story-sidebar-actions \{ display: flex; \}/);
});

test('the unified media stream includes posts beyond the primary story while home remains scoped',()=>{
  const h=harness();
  const result=h.run(`D.GALLERY_IMAGES=[];D.MEDIA_POSTS=[{id:'primary',story_id:'s1',title:'Primary',items:[{id:'one',media_url:'https://example.com/a.jpg'}]},{id:'secondary',story_id:'s2',title:'Secondary',items:[{id:'two',media_url:'https://example.com/b.jpg'}]}]; [window.buildHomeMediaPosts(D.STORIES[0]).length,window.buildHomeMediaPosts(null,true).length]`);
  assert.deepEqual(Array.from(result),[1,2]);
});

test('Webnovel pass alone keeps mature gallery and Home artwork hidden', () => {
  const h = harness();
  h.run('activeEntitlements = () => [{tier_rank:5}]');
  assert.equal(h.run('homeCanViewMatureGallery()'), false);
  assert.equal(h.run('homeGalleryItems(D.STORIES[0]).length'), 1);
  assert.equal(h.run('filterGalleryImages(D.GALLERY_IMAGES).length'), 1);
});

test('formatStorySynopsis renders paragraphs, system lines, safe escaping, and in-place scrollable container', () => {
  const h = harness();
  const sample = [
    'Opening paragraph with A & B "quoted" 2 < 3.<script>alert(1)</script>',
    '[System: Survivor Protocol Initialized]',
    'Third paragraph expanding the stakes well past the preview threshold for home hero.',
    '____'
  ].join('\n\n');
  const full = h.run(`formatStorySynopsis(${JSON.stringify(sample)})`);
  assert.match(full, /class="story-tagline story-synopsis-prose" tabindex="0" aria-label="Story synopsis"/);
  assert.equal((full.match(/class="synopsis-para"/g) || []).length, 3);
  assert.match(full, /<span class="synopsis-system-line">\[System: Survivor Protocol Initialized\]<\/span>/);
  assert.doesNotMatch(full, /____/);
  assert.doesNotMatch(full, /<script>/i);
  assert.match(full, /A &amp; B &quot;quoted&quot; 2 &lt; 3\./);
  assert.doesNotMatch(full, /synopsis-preview|synopsis-full|data-act="toggle-synopsis"/);

  const evenWithOpts = h.run(`formatStorySynopsis(${JSON.stringify(sample)}, { collapsible: true, maxParas: 2, previewChars: 120 })`);
  assert.equal((evenWithOpts.match(/class="synopsis-para"/g) || []).length, 3);
  assert.doesNotMatch(evenWithOpts, /synopsis-preview|synopsis-full|data-act="toggle-synopsis"/);

  const foundationCss = read('styles/reader-foundation.css');
  assert.match(foundationCss, /\.story-synopsis-prose\s*\{[^}]*overflow-y:\s*auto;/);
  assert.match(foundationCss, /\.synopsis-system-line\s*\{[^}]*background:\s*none;/);
});

test('formatTocChapterParts deduplicates repeated chapter prefixes and preserves offset/combined numbers', () => {
  const h = harness();
  const stutter = h.run(`formatTocChapterParts({ title: "Chapter 91: Chapter 94: What Is It?", n: 91 })`);
  assert.equal(stutter.tocIndex, '91');
  assert.equal(stutter.num, '94');
  assert.equal(stutter.cleanSubtitle, 'What Is It?');
  assert.equal(stutter.fullHeading, 'Chapter 94: What Is It?');

  const combined = h.run(`formatTocChapterParts({ title: "Chapter 78+79: Combined", n: 80 })`);
  assert.equal(combined.tocIndex, '80');
  assert.equal(combined.num, '78+79');
  assert.equal(combined.cleanSubtitle, 'Combined');
  assert.equal(combined.fullHeading, 'Chapter 78+79: Combined');

  const combinedRow = h.run(`formatTocChapterParts({ n: 11, display_number: "11", title: "Chapter 11+12" })`);
  assert.equal(combinedRow.tocIndex, '11');
  assert.equal(combinedRow.num, '11+12');
  assert.equal(combinedRow.cleanSubtitle, 'Chapter 11+12');
  assert.equal(combinedRow.fullHeading, 'Chapter 11+12');

  const offsetRow = h.run(`formatTocChapterParts({ n: 12, display_number: "12", title: "Chapter 13" })`);
  assert.equal(offsetRow.tocIndex, '12');
  assert.equal(offsetRow.num, '13');
  assert.equal(offsetRow.cleanSubtitle, 'Chapter 13');
  assert.equal(offsetRow.fullHeading, 'Chapter 13');

  const bonusParen = h.run(`formatTocChapterParts({ n: 9, display_number: "9", title: "Chapter 9 (Bonus Extra Long Chapter)" })`);
  assert.equal(bonusParen.tocIndex, '9');
  assert.equal(bonusParen.num, '9');
  assert.equal(bonusParen.cleanSubtitle, 'Chapter 9 (Bonus Extra Long Chapter)');
  assert.equal(bonusParen.fullHeading, 'Chapter 9 (Bonus Extra Long Chapter)');

  const offsetNamed = h.run(`formatTocChapterParts({ n: 95, display_number: "95", title: "Chapter 107: Five Guns and No Kevlar" })`);
  assert.equal(offsetNamed.tocIndex, '95');
  assert.equal(offsetNamed.num, '107');
  assert.equal(offsetNamed.cleanSubtitle, 'Five Guns and No Kevlar');
  assert.equal(offsetNamed.fullHeading, 'Chapter 107: Five Guns and No Kevlar');

  const prologue = h.run(`formatTocChapterParts({ n: 1, display_number: "1", title: "Prologue: Outbreak" })`);
  assert.equal(prologue.tocIndex, '1');
  assert.equal(prologue.num, '1');
  assert.equal(prologue.fullHeading, 'Prologue: Outbreak');

  const unprefixed = h.run(`formatTocChapterParts({ n: 2, display_number: "2", title: "Into the Mansion" })`);
  assert.equal(unprefixed.tocIndex, '2');
  assert.equal(unprefixed.num, '2');
  assert.equal(unprefixed.cleanSubtitle, 'Into the Mansion');
  assert.equal(unprefixed.fullHeading, 'Chapter 2: Into the Mansion');

  const tightColon = h.run(`formatTocChapterParts({ n: 94, display_number: "94", title: "Chapter 106:Rodeo Backup" })`);
  assert.equal(tightColon.num, '106');
  assert.equal(tightColon.cleanSubtitle, 'Rodeo Backup');
  assert.equal(tightColon.fullHeading, 'Chapter 106: Rodeo Backup');

  const bareStutter = h.run(`formatTocChapterParts({ n: 84, display_number: "84", title: "Chapter 96: 96: A Valentine's Tale II" })`);
  assert.equal(bareStutter.num, '96');
  assert.equal(bareStutter.cleanSubtitle, "A Valentine's Tale II");
  assert.equal(bareStutter.fullHeading, "Chapter 96: A Valentine's Tale II");
});

test('VIEWS.chapters renders color-legend filters, slim masthead, unified 2-column directional-wash index without per-row tier labels or share icons', () => {
  const h = harness();
  h.run('route.params.slug="story"');
  const html = h.run('VIEWS.chapters()');
  assert.match(html, /class="toc-masthead"/);
  assert.match(html, /class="toc-masthead-cell toc-latest-bar" style="--chapter-tier-rgb:/);
  assert.match(html, /class="toc-tier-filters"/);
  assert.doesNotMatch(html, /class="toc-ribbon"/);
  assert.doesNotMatch(html, /class="toc-vault/);
  assert.match(html, /id="toc-search-input"/);
  assert.match(html, /class="toc-grid"/);
  assert.match(html, /class="toc-row /);
  assert.match(html, /class="toc-count-label">32 chapters</);

  const singleHtml = h.run('State.tocSearch="Chapter 32:";VIEWS.chapters()');
  assert.match(singleHtml, /class="toc-count-label">1 chapter</);
  h.run('State.tocSearch=""');

  const publicFiltered = h.run('State.tocTierFilter="public";VIEWS.chapters()');
  assert.match(publicFiltered, /class="toc-count-label">16 chapters</);
  h.run('State.tocTierFilter="all"');

  const freeRow = h.run('chapterTocRow(D.STORIES[0].chapters[0], D.STORIES[0], 0)');
  assert.match(freeRow, /class="toc-row chapter-access-coded is-public/);
  assert.doesNotMatch(freeRow, /toc-tier-pill|toc-share|is-locked/);

  const lockedRow = h.run('chapterTocRow(D.STORIES[0].chapters[1], D.STORIES[0], 1)');
  assert.match(lockedRow, /class="toc-row chapter-access-coded is-paid/);
  assert.match(lockedRow, /class="toc-status-ic is-locked"/);
  assert.match(lockedRow, /title="Resident Tyrant tier"/);
  assert.doesNotMatch(lockedRow, /toc-tier-pill|toc-share/);

  const homePublicCard = h.run('homeReferenceChapterCard({chapter:D.STORIES[0].chapters[0]}, 0)');
  assert.match(homePublicCard, /<span class="rh-tier">Public<\/span>/);

  const combinedTocRow = h.run('chapterTocRow({ id:"ch11", n:11, display_number:"11", title:"Chapter 11+12", state:"free", wordCount:3469 }, D.STORIES[0], 0)');
  assert.match(combinedTocRow, /<span class="toc-num">11\+12<\/span>/);
  assert.match(combinedTocRow, /<span class="toc-title">Chapter 11\+12<\/span>/);

  const offsetNamedRow = h.run('chapterTocRow({ id:"ch95", n:95, display_number:"95", title:"Chapter 107: Five Guns and No Kevlar", state:"locked", required_tier_id:"tier", required_tier_name:"Resident Nemesis", wordCount:2695 }, D.STORIES[0], 1)');
  assert.match(offsetNamedRow, /<span class="toc-num">107<\/span>/);
  assert.match(offsetNamedRow, /<span class="toc-title">Five Guns and No Kevlar<\/span>/);

  const eventsSrc = read('js/subscription/events.js');
  assert.match(eventsSrc, /data-toc-count/);
  assert.match(eventsSrc, /toc-count-label/);
  assert.doesNotMatch(eventsSrc, /case "toggle-synopsis"/);

  const redesignCss = read('styles/reader-redesign.css');
  assert.doesNotMatch(redesignCss, /#home-chapters-panel\s+\.rh-chapter/);
  const foundationCss = read('styles/reader-foundation.css');
  assert.match(foundationCss, /\.reader-skip-link:focus-visible\s*\{\s*top:\s*12px;\s*\}/);
  assert.doesNotMatch(foundationCss, /\.reader-skip-link:focus\s*\{\s*top:\s*12px;\s*\}/);
});

test('commentsBlock renders chapter-level, legacy para:0, and paragraph-anchored notes for all readers', () => {
  const h = harness();
  h.run(`
    store.comments.ch0 = [
      { id: 'c1', para: null, name: 'Alice', text: 'Chapter note', time: '1h ago' },
      { id: 'c2', para: 0, name: 'Bob', text: 'Legacy zero-para note', time: '2h ago' },
      { id: 'c3', para: 17, name: 'Cara', text: 'Inline note', time: '3h ago' }
    ];
    if (typeof communityState !== 'undefined') communityState.commentsLoaded.ch0 = true;
  `);
  const html = h.run('commentsBlock("ch0")');
  assert.match(html, /Chapter note/);
  assert.match(html, /Legacy zero-para note/);
  assert.match(html, /Inline note/);
  assert.match(html, /¶17/);
  const backendSrc = read('js/subscription/backend.js');
  assert.match(backendSrc, /meta\.para !== null && meta\.para !== undefined && meta\.para !== ""/);
  assert.match(backendSrc, /para !== null && para !== undefined && para !== ""/);
});

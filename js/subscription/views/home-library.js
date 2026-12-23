/* Extracted from js/subscription/aether-app.js. Classic browser script; keep script order in index.html. */
"use strict";

/* ============ HOME SHARED HELPERS ============ */
function accessBanner(kind,title,sub,link,label){
  const col = {expired:"bad",pending:"warn",none:"muted",anon:"info"}[kind];
  return `<div class="card" style="margin-bottom:14px;display:flex;gap:13px;align-items:center;border-color:color-mix(in srgb,var(--${col==='bad'?'bad':col==='warn'?'warn':col==='info'?'info':'text-faint'}) 30%,var(--border));background:linear-gradient(160deg,color-mix(in srgb,var(--${col==='bad'?'bad':col==='warn'?'warn':col==='info'?'info':'text-faint'}) 8%,var(--surface)),var(--surface))">
    <span class="ax ${col==='bad'?'expired':col==='warn'?'pending':col==='info'?'preview':'locked'}" style="font-size:1.4rem"><span class="ic" style="width:26px;height:26px">${kind==='expired'?I.lock:kind==='pending'?I.sync:kind==='anon'?I.info:I.alert}</span></span>
    <div style="flex:1;min-width:0"><div style="font-weight:700;font-family:var(--serif)">${title}</div><div class="faint" style="font-size:.8rem;margin-top:1px">${sub}</div></div>
    <button class="btn sm" data-nav="${link}">${label}</button>
  </div>`;
}
function updateRow(u){
  const s=bySlug(u.story); if(!s) return "";
  const found=u.chapter?byId(u.chapter):null;
  const ch=found?.ch || null;
  const tierLabel=ch?(chapterTierVisual(ch).label):"";
  const kindLabel=tierLabel || {early:"Early access","public-unlock":"Public release","newly-available":"Newly unlocked",note:"Author note",schedule:"Schedule",campaign:"Key campaign"}[u.kind]||"Update";
  const kColor={early:"early","public-unlock":"free","newly-available":"gold","member-drop":"key",note:"",schedule:"",campaign:"key"}[u.kind]||"";
  const tierStyle=ch && typeof chapterTierStyle==="function" ? chapterTierStyle(ch) : "";
  return `<div class="row home-update-row ${ch?'chapter-access-coded':''}" style="${tierStyle}" ${u.chapter?`data-read="${u.chapter}"`:`data-nav="/story/${s.slug}/updates"`}>
    <span class="ic-col" style="color:var(--${kColor||'text-dim'})">${u.chapter?I.feed:I.msg}</span>
    <span class="body"><span class="t"><span class="tt">${u.title}</span></span>
    <span class="sub">${meta([`<i>${I.clock}</i>${u.when}`,s.title,u.note])}</span></span>
    <span class="update-tier-slot">${badge(ch?'chapter-tier-badge':kColor,kindLabel)}</span>
    <span class="cta">${u.chapter?`<button class="btn sm" data-read="${u.chapter}">Read</button>`:`<span class="faint">${I.chevR}</span>`}</span>
  </div>`;
}

/* ============ LIBRARY ============ */
function libraryStoryCard(s){
  const chapters = s.chapters || [];
  const readableCount = chapters.filter(c=>isReadable(chapterResolved(c))).length;
  const readCount = chapters.filter(c=>store.readMarked[c.id] || Number(store.progress[c.id]?.pct || 0) >= 100).length;
  const pct = chapters.length ? Math.round(readCount / chapters.length * 100) : 0;
  const followed = store.followed.includes(s.id) || store.followed.includes(s.slug);
  const rawSynopsis = String(s.premise || s.tagline || "").trim();
  const synopsisHtml = rawSynopsis ? formatStorySynopsis(rawSynopsis, { collapsible: true, maxParas: 1, previewChars: 240 }) : "";
  return `<article class="reader-panel library-story-card" style="${storyAccentVars(s)}">
    <a class="library-story-cover" href="#/story/${esc(s.slug)}" data-nav="/story/${esc(s.slug)}">${coverArt(s)}</a>
    <div class="library-story-body">
      <div class="rh-kicker">${esc([s.genre,s.status].filter(Boolean).join(" · "))}</div>
      <h3><a href="#/story/${esc(s.slug)}" data-nav="/story/${esc(s.slug)}">${esc(s.title)}</a></h3>
      <div class="library-story-author">by ${esc(s.author)}</div>
      ${synopsisHtml}
      <div class="library-story-stats">
        <span><b>${chapters.length}</b> chapter${chapters.length===1?"":"s"}</span>
        <span><b>${readableCount}</b> available to read</span>
        <span><b>${pct}%</b> completed</span>
      </div>
      ${progressBar(pct)}
      <div class="library-story-actions">
        <a class="btn story sm" href="#/story/${esc(s.slug)}" data-nav="/story/${esc(s.slug)}">${I.book}Open story</a>
        <a class="btn ghost sm" href="#/story/${esc(s.slug)}/chapters" data-nav="/story/${esc(s.slug)}/chapters">${I.list}Chapters</a>
        <button type="button" class="btn ghost sm" data-follow="${esc(s.id)}">${followed?I.checkCirc+"Following":I.plus+"Follow"}</button>
      </div>
    </div>
  </article>`;
}
VIEWS.library = function(){
  const q=store.filters.q||"";
  function matches(s){
    if(q){ const t=(s.title+" "+s.author+" "+s.genre+" "+(s.tags||[]).join(" ")).toLowerCase(); if(!t.includes(q.toLowerCase())) return false; }
    return true;
  }
  const list=D.STORIES.filter(matches);
  const pinned=store.followed.map(id=>D.STORIES.find(story=>story.id===id)||bySlug(id)).filter(Boolean);
  return `<div class="reader-workspace library-page">
    ${readerPageHeading("The Library",`${D.STORIES.length} published ${D.STORIES.length===1?"story":"stories"} in the archive.`,`<a class="btn ghost" href="#/updates" data-nav="/updates">Latest updates ${I.chevR}</a>`)}
    <div class="library-toolbar">
      <div class="library-search">
        <span class="library-search-icon" aria-hidden="true">${I.search}</span>
        <input id="lib-search" class="pill-input" placeholder="Search stories, authors, genres…" value="${esc(q)}" aria-label="Search library">
      </div>
      <span class="reader-note">${list.length} ${list.length===1?"story":"stories"} shown</span>
    </div>
    <section class="library-section" aria-labelledby="library-stories-heading">
      <div class="section-head"><h2 id="library-stories-heading">${q?"Matching stories":"All stories"}</h2></div>
      ${list.length?`<div class="library-showcase-grid">${list.map(libraryStoryCard).join("")}</div>`:readerEmptyState("library","No stories match","Try searching for a broader title, author, or genre.")}
    </section>
    <section class="library-section reader-panel" aria-labelledby="library-pinned-heading">
      <div class="section-head"><h2 id="library-pinned-heading">Pinned to My Shelf</h2><a class="reader-text-link" href="#/my-shelf" data-nav="/my-shelf">Open My Shelf ${I.chevR}</a></div>
      ${pinned.length?`<div class="grid-stories library-pinned-grid">${pinned.map(storyCard).join("")}</div>`:`<p class="reader-note">Follow a story to pin it to your shelf for quick access.</p>`}
    </section>
  </div>`;
};

/* ============ HOME (story masthead + mixed archive feed) ============ */
function homeSafeMediaUrl(value){
  const raw = String(value || "").trim();
  if (!raw || /^(undefined|null)$/i.test(raw)) return "";
  try {
    const url = new URL(raw, location.href);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch (_) {
    return "";
  }
}
function homeThumbnailUrl(value, width = 720){
  const fullUrl = homeSafeMediaUrl(value);
  if (!fullUrl) return "";
  try {
    const url = new URL(fullUrl);
    const objectPath = "/storage/v1/object/public/";
    if (!url.pathname.includes(objectPath)) return fullUrl;
    url.pathname = url.pathname.replace(objectPath, "/storage/v1/render/image/public/");
    url.searchParams.set("width", String(Math.max(240, Math.min(1200, Number(width) || 720))));
    url.searchParams.set("quality", "72");
    url.searchParams.set("resize", "contain");
    return url.href;
  } catch (_) {
    return fullUrl;
  }
}
function homeThumbnailFailed(image){
  const fallback = homeSafeMediaUrl(image?.dataset?.fullSrc);
  if (fallback && image.src !== fallback) {
    image.dataset.fullSrc = "";
    image.src = fallback;
    return true;
  }
  if (image) image.hidden = true;
  return false;
}
function homeCanViewMatureGallery(){
  return isAdmin() || activeEntitlements().some(grant => Number(grant.tier_rank) >= 10);
}
function homeIsMatureGalleryImage(image){
  const mature = new Set(["r18", "mature", "nsfw", "18+"]);
  return (image.image_tags || []).some(tag => mature.has(String(tag || "").toLowerCase().trim()));
}
function homeFeedDate(value){
  const stamp = new Date(value || 0).getTime();
  return Number.isFinite(stamp) ? stamp : 0;
}
function shuffleGalleryArray(items){
  const list = [...(items || [])];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
function buildBalancedGalleryOrder(items, isMatureFn = homeIsMatureGalleryImage){
  const list = [...(items || [])];
  const mature = shuffleGalleryArray(list.filter(item => isMatureFn(item)));
  const normal = shuffleGalleryArray(list.filter(item => !isMatureFn(item)));
  if (!mature.length) return normal;
  if (!normal.length) return mature;
  const mixed = [];
  const maxLen = Math.max(mature.length, normal.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < mature.length && i < normal.length) {
      if (i > 0 && Math.random() < 0.5) {
        mixed.push(normal[i], mature[i]);
      } else {
        mixed.push(mature[i], normal[i]);
      }
    } else if (i < mature.length) {
      mixed.push(mature[i]);
    } else if (i < normal.length) {
      mixed.push(normal[i]);
    }
  }
  return mixed;
}
function homeGalleryItems(story){
  const canViewMature = homeCanViewMatureGallery();
  const galleryItems = (D.GALLERY_IMAGES || [])
    .filter(image => image.story_id === story.id && (canViewMature || !homeIsMatureGalleryImage(image)))
    .map(image => ({
      id:`gallery-${image.id}`,
      type:"gallery",
      date:image.created_at || "",
      image,
      story
    }));
  const characterArt = (D.CHARACTERS || [])
    .filter(character => character.story_id === story.id && character.profile_image_url)
    .map(character => ({
      id:`gallery-char-${character.id}`,
      type:"gallery",
      date:character.created_at || "",
      image:{
        id:`char-${character.id}`,
        image_url:character.profile_image_url,
        caption:character.bio || `${character.name} profile illustration`,
        character_name:character.name,
        story_id:story.id
      },
      story
    }));
  const allItems = [...galleryItems, ...characterArt];
  const contextKey = `${story.id}:${canViewMature ? "mature" : "safe"}:${allItems.map(item => item.id).join(",")}`;
  if (
    State.homeGalleryShuffleContext !== contextKey ||
    !Array.isArray(State.homeGalleryShuffleIds) ||
    State.homeGalleryShuffleIds.length !== allItems.length
  ) {
    const ordered = buildBalancedGalleryOrder(allItems, item => homeIsMatureGalleryImage(item.image));
    State.homeGalleryShuffleIds = ordered.map(item => item.id);
    State.homeGalleryShuffleContext = contextKey;
    return ordered;
  }
  const positions = new Map(State.homeGalleryShuffleIds.map((id, i) => [id, i]));
  return [...allItems].sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity));
}
function homeFeedItems(story, precomputedGallery){
  // 1. All published chapters for this story, sorted strictly by canonical reading_position descending
  const chapterItems = (story.chapters || [])
    .slice()
    .sort((a,b) => (Number(b.reading_position || b.n || 0) - Number(a.reading_position || a.n || 0)) || String(b.id).localeCompare(String(a.id)))
    .map(chapter => ({
      id:`chapter-${chapter.id}`,
      type:"chapter",
      date:chapter.updated_at || chapter.created_at || chapter.publicDate || "",
      chapter,
      story
    }));

  // Combine gallery items up to max 6 images
  const maxImages = 6;
  const galleryPool = (Array.isArray(precomputedGallery) ? precomputedGallery : homeGalleryItems(story)).slice(0, maxImages);

  // Intersperse gallery artwork items cleanly between chapter cards
  // Chapters ALWAYS remain in strict descending index order (46, 45, 44, 43, 42...)
  const result = [];
  let galIdx = 0;

  chapterItems.forEach((chItem, idx) => {
    result.push(chItem);
    // Insert an artwork card after every 3 chapters if available, up to maxImages
    if ((idx === 0 || (idx + 1) % 3 === 0) && galIdx < galleryPool.length) {
      result.push(galleryPool[galIdx]);
      galIdx++;
    }
  });

  // Append any remaining gallery images up to max 6
  while (galIdx < galleryPool.length) {
    result.push(galleryPool[galIdx]);
    galIdx++;
  }

  return result;
}
function homeFeedLayoutClass(index, type, hasArtwork){
  const slot = Math.max(0, Math.min(Number(index) || 0, 9));
  if (hasArtwork || type === "gallery") {
    return `feed-media-${slot % 5}${slot === 0 ? " feed-media-lead" : ""}`;
  }
  return `feed-text-${slot % 4}`;
}
function homeFeedChapterCard(item, index){
  const ch = item.chapter;
  const resolved = chapterResolved(ch);
  const readable = isReadable(resolved);
  const action = readable || resolved.state === "preview" ? `data-read="${ch.id}"` : `data-lock="${ch.id}"`;
  const tierName = chapterTierVisual(ch).label;
  const accessLabel = readable ? "Available" : resolved.state === "preview" ? "Preview" : "Locked";
  const rawTitle = String(ch.title || "").trim();
  const hasChapterPrefix = /^chapter\b/i.test(rawTitle);
  const dispNum = typeof chapterDisplayNumber === "function" ? chapterDisplayNumber(ch) : (ch.n ? String(ch.n) : "");
  const displayTitle = hasChapterPrefix ? rawTitle : (dispNum ? `Chapter ${dispNum}: ${rawTitle}` : rawTitle);
  const cleanArc = ch.arc && !/member\s*archive/i.test(ch.arc) ? ch.arc : "";
  const kickerSub = cleanArc || (hasChapterPrefix ? "" : (dispNum ? `Chapter ${dispNum}` : ""));
  const excerpt = String(ch.excerpt || "").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim().slice(0,150);
  const feedImage = (ch.feed_images || []).find(image => homeSafeMediaUrl(image.image_url));
  // Chapter media is intentionally public in this feed: it is a visual index, not gated prose.
  const artUrl = homeSafeMediaUrl(feedImage?.image_url);
  const artThumbnailUrl = homeThumbnailUrl(artUrl, 960);
  const progress = Number(store.progress[ch.id]?.pct || 0);
  const isRead = store.readMarked[ch.id] || progress >= 100;
  const unread = !isRead && progress <= 0;
  const readClass = isRead ? "is-read" : "is-unread";
  const leadClass = artUrl && index === 0 ? "is-featured" : "";
  const layoutClass = `${homeFeedLayoutClass(index, "chapter", !!artUrl)} ${leadClass} ${artUrl?"has-art":""} ${readClass}`;
  const countdownHtml = !readable && typeof renderUnlockCountdownPill === "function" ? renderUnlockCountdownPill(ch, { compact: true }) : "";
  return `<button class="archive-feed-card archive-chapter-card ${layoutClass} chapter-access-coded" style="${chapterTierStyle(ch)}--unread-delay:-${(index%5)*1.1}s" ${action} data-feed-image-count="${(ch.feed_images || []).length}" aria-label="${esc(accessLabel)}: ${esc(displayTitle)}">
    ${artUrl?`<img class="archive-chapter-art" src="${esc(artThumbnailUrl)}" data-full-src="${artThumbnailUrl!==artUrl?esc(artUrl):""}" alt="" loading="${index===0?"eager":"lazy"}" decoding="async" onerror="homeFeedImageFailed(this)"><div class="archive-chapter-shade"></div>`:""}
    <div class="archive-card-glow"></div>
    <div class="archive-card-body">
      <div class="archive-chapter-copy">
        ${kickerSub?`<div class="archive-chapter-number">${esc(kickerSub)}</div>`:""}
        <h3>${esc(displayTitle)}</h3>
        ${excerpt?`<p>${esc(excerpt)}</p>`:""}
      </div>
      <div class="archive-card-footer">
        <div class="archive-footer-meta">
          <strong>${Number(ch.wordCount || (ch.readTime * 220) || 0).toLocaleString()} words</strong>
          <span class="archive-tier-pill">${esc(tierName)}</span>
        </div>
        ${countdownHtml}
      </div>
    </div>
  </button>`;
}
function homeFeedImageFailed(image){
  if (homeThumbnailFailed(image)) return;
  const card = image.closest(".archive-chapter-card");
  if (!card) return;
  const mediaClass = [...card.classList].find(name => name.startsWith("feed-media-"));
  if (mediaClass) {
    card.classList.remove(mediaClass);
    card.classList.add(`feed-text-${mediaClass.replace("feed-media-", "")}`);
  }
  card.classList.remove("has-art", "is-featured");
  image.remove();
  card.querySelector(".archive-chapter-shade")?.remove();
}
function homeFeedGalleryCard(item, index){
  const image = item.image;
  const url = homeSafeMediaUrl(image.image_url);
  if (!url) return "";
  const character = image.character?.name || "Gallery";
  const caption = image.caption || `${character} artwork`;
  const thumbnailUrl = homeThumbnailUrl(url, 800);
  const tagLine = image.image_tags?.length ? image.image_tags.slice(0,2).join(" · ") : "New artwork";
  return `<article class="archive-feed-card archive-gallery-card ${homeFeedLayoutClass(index, "gallery", true)} ${galleryMatureBlurClass(image)}">
    <button class="archive-gallery-open" data-act="open-home-gallery" data-gallery-url="${esc(url)}" data-gallery-caption="${esc(caption)}" data-gallery-character="${esc(character)}" data-gallery-nsfw="${homeIsMatureGalleryImage(image)}" aria-label="View ${esc(caption)}">
      <img class="archive-gallery-image" src="${esc(thumbnailUrl)}" data-full-src="${thumbnailUrl!==url?esc(url):""}" alt="${esc(caption)}" loading="lazy" decoding="async" onerror="homeThumbnailFailed(this)">
      <span class="archive-image-shade"></span>
      <span class="archive-card-badge">${I.spark} Gallery</span>
      <span class="archive-gallery-copy"><small>${esc(tagLine)}</small><strong>${esc(caption)}</strong><span>${esc(character)}</span></span>
      <span class="archive-gallery-zoom">${I.grid}</span>
    </button>
  </article>`;
}
function homeTraditionalGalleryCard(item){
  const image = item.image;
  const url = homeSafeMediaUrl(image.image_url);
  if (!url) return "";
  const character = image.character?.name || image.character_name || "Gallery";
  const caption = image.caption || `${character} artwork`;
  const thumbnailUrl = homeThumbnailUrl(url, 560);
  return `<article class="traditional-gallery-card ${galleryMatureBlurClass(image)}">
    <button data-act="open-home-gallery" data-gallery-url="${esc(url)}" data-gallery-caption="${esc(caption)}" data-gallery-character="${esc(character)}" data-gallery-nsfw="${homeIsMatureGalleryImage(image)}" aria-label="View ${esc(caption)}">
      <img src="${esc(thumbnailUrl)}" data-full-src="${thumbnailUrl!==url?esc(url):""}" alt="${esc(caption)}" loading="lazy" decoding="async" onerror="homeThumbnailFailed(this)">
    </button>
  </article>`;
}
let homeMasonryObserver = null;
let homeMasonryRaf = 0;
let homeArchiveRaf = 0;
function scheduleHomeRaf(fn){
  if (typeof requestAnimationFrame === "function") return requestAnimationFrame(fn);
  fn();
  return 0;
}
function homeMasonrySpan(tileWidth, imageWidth, imageHeight, rowHeight = 8, rowGap = 8){
  if (!(tileWidth > 0 && imageWidth > 0 && imageHeight > 0)) return 1;
  const track = Math.max(1, Number(rowHeight) || 8);
  const gap = Math.max(0, Number.isFinite(Number(rowGap)) ? Number(rowGap) : 8);
  return Math.max(1, Math.round((tileWidth * imageHeight / imageWidth + gap) / (track + gap)));
}
function sizeHomeGalleryTiles(){
  if (homeMasonryObserver) { homeMasonryObserver.disconnect(); homeMasonryObserver = null; }
  if (homeMasonryRaf && typeof cancelAnimationFrame === "function") { cancelAnimationFrame(homeMasonryRaf); homeMasonryRaf = 0; }

  const archiveCards = [...document.querySelectorAll(".archive-gallery-card")];
  if (archiveCards.length) {
    let archiveRaf = 0;
    const batchArchiveCards = () => {
      archiveRaf = 0;
      const rowHeight = (typeof window !== "undefined" && window.innerWidth <= 760) ? 270 : 245;
      const measurements = [];
      archiveCards.forEach(card => {
        const image = card.querySelector(".archive-gallery-image");
        if (!image || !image.naturalWidth || !image.naturalHeight) return;
        const w = card.clientWidth;
        if (!w) return;
        const desiredHeight = w * (image.naturalHeight / image.naturalWidth);
        const span = Math.max(1, Math.min(5, Math.ceil((desiredHeight + 10) / (rowHeight + 10))));
        measurements.push([card, span]);
      });
      measurements.forEach(([card, span]) => {
        card.style.gridRowEnd = `span ${span}`;
      });
    };
    const scheduleArchiveBatch = () => {
      if (archiveRaf) return;
      archiveRaf = scheduleHomeRaf(batchArchiveCards);
    };
    let hasCompleteArchive = false;
    archiveCards.forEach(card => {
      const image = card.querySelector(".archive-gallery-image");
      if (!image) return;
      if (image.complete) hasCompleteArchive = true;
      else image.addEventListener("load", scheduleArchiveBatch, { once: true });
    });
    if (hasCompleteArchive) scheduleArchiveBatch();
  }

  const masonry = document.querySelector(".rh-masonry");
  if (!masonry) return;
  const cards = [...masonry.querySelectorAll(".traditional-gallery-card")];
  const sizeCards = () => {
    homeMasonryRaf = 0;
    const computed = typeof window !== "undefined" && typeof window.getComputedStyle === "function" ? window.getComputedStyle(masonry) : null;
    const rowHeight = parseFloat(computed?.gridAutoRows) || 8;
    const rowGap = parseFloat(computed?.rowGap ?? computed?.gap) || 8;
    const spans = [];
    cards.forEach(card => {
      const image = card.querySelector("img");
      if (image?.naturalWidth && image.naturalHeight && card.clientWidth > 0) {
        spans.push([card, homeMasonrySpan(card.clientWidth, image.naturalWidth, image.naturalHeight, rowHeight, rowGap)]);
      }
    });
    spans.forEach(([card, span]) => {
      card.style.gridRowEnd = `span ${span}`;
    });
  };
  const scheduleMasonry = () => {
    if (homeMasonryRaf) return;
    homeMasonryRaf = scheduleHomeRaf(sizeCards);
  };
  let hasCompleteMasonry = false;
  cards.forEach(card => {
    const image = card.querySelector("img");
    if (image?.complete) hasCompleteMasonry = true;
    else image?.addEventListener("load", scheduleMasonry, { once: true });
  });
  if (hasCompleteMasonry) scheduleMasonry();
  if (typeof ResizeObserver !== "undefined") {
    let lastWidth = masonry.clientWidth;
    homeMasonryObserver = new ResizeObserver(entries => {
      const nextWidth = entries?.[0]?.contentRect?.width ?? masonry.clientWidth;
      if (Math.abs(nextWidth - lastWidth) >= 1) {
        lastWidth = nextWidth;
        scheduleMasonry();
      }
    });
    homeMasonryObserver.observe(masonry);
  }
}
function homeGalleryImageSheet(url, caption, character, mature){
  const safeUrl = homeSafeMediaUrl(url);
  if (!safeUrl) return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button><div class="empty"><h3>Image unavailable</h3><p>This gallery image could not be opened.</p></div>`;
  return `<button type="button" class="close-x" data-act="close-sheet" aria-label="Close">${I.x}</button>
    <div class="home-gallery-sheet ${mature && homeCanViewMatureGallery() && !State.showR18?"nsfw-blurred":""}">
      <img src="${esc(safeUrl)}" alt="${esc(caption || character || "Gallery image")}">
      <div><div class="eyebrow">${esc(character || "Gallery")}</div><h3>${esc(caption || "Untitled artwork")}</h3></div>
    </div>`;
}
VIEWS.home = function(){
  const P = persona();
  const primary = bySlug(D.PRIMARY_SLUG) || D.STORIES[0];
  if (!primary) return backendSetupView();
  let banner = "";
  if (P.expired) banner = accessBanner("expired","Your subscription access has expired","Renew to continue reading subscriber chapters.","/vault","Renew access");
  else if (P.pending) banner = accessBanner("pending","We're verifying your access","Your provider connection is syncing — we'll update automatically.","/support/check-access","Check status");
  else if (P.noTier) banner = accessBanner("none","Your provider tier doesn't include access","See which subscription tier unlocks this library.","/benefits","See what unlocks");
  else if (!P.signedIn) banner = accessBanner("anon","Browsing as a guest","Read public chapters and previews. Sign in or redeem a key to unlock more.","/vault","Activate access");
  const lastRead = activeReads().find(item => item.story.id === primary.id);
  const firstReadable = primary.chapters.find(ch => isReadable(chapterResolved(ch)));
  const nextChapter = lastRead?.ch || firstReadable || primary.chapters[0];
  const nextAction = nextChapter ? (isReadable(chapterResolved(nextChapter)) || chapterResolved(nextChapter).state === "preview" ? `data-read="${esc(nextChapter.id)}"` : `data-lock="${esc(nextChapter.id)}"`) : `data-nav="/story/${esc(primary.slug)}/chapters"`;
  const readCount = primary.chapters.filter(ch => store.readMarked[ch.id] || Number(store.progress[ch.id]?.pct || 0) >= 100).length;
  const readPercent = primary.chapters.length ? Math.round(readCount / primary.chapters.length * 100) : 0;
  const words = primary.chapters.reduce((sum,ch) => sum + Number(ch.wordCount || ch.readTime * 220 || 0),0);
  const adultCount = primary.chapters.filter(ch => ch.is_nsfw).length;
  const rawSynopsis = String(primary.premise || primary.tagline || "").trim();
  const synopsisHtml = rawSynopsis ? formatStorySynopsis(rawSynopsis, { collapsible: true, maxParas: 2, previewChars: 380 }) : "";
  const gallery = homeGalleryItems(primary);
  const mediaPosts = typeof buildHomeMediaPosts === "function" ? buildHomeMediaPosts(primary) : [];
  const canViewMatureMedia = typeof window.mediaPostCanViewMature === "function" && window.mediaPostCanViewMature();
  const mediaPostLimit = Math.max(4, Number(State.homeMediaPostLimit || 4));
  const mixed = homeFeedItems(primary, gallery);
  const chapterItems = mixed.filter(item => item.type === "chapter");
  const tierMap = new Map();
  const tierKey = ch => ch.maturePassWindow || ch.required_tier_slug === "webnovel-pass" || (ch.is_nsfw && !ch.required_tier_id) ? (ch.access_state_backend === "locked_tier" ? "unavailable" : "mature") : ch.required_tier_id || "free";
  chapterItems.forEach(({chapter:ch}) => tierMap.set(tierKey(ch), chapterTierVisual(ch).label));
  const tier = store.filters.homeTier || "all";
  const chapters = chapterItems.filter(({chapter:ch}) => tier === "all" || tierKey(ch) === tier);
  const layout = store.homeLayout === "multigrid" ? "multigrid" : "traditional";
  const mobileTab = State.homeMobileTab === "gallery" ? "gallery" : "chapters";
  const limit = Math.max(8,Number(store.homeFeedLimit || 8));
  const filter = store.filters.homeFeed || "all";
  const mixedFiltered = mixed.filter(item => filter === "chapters" ? item.type === "chapter" : filter === "gallery" ? item.type === "gallery" : filter.startsWith("character:") ? item.type === "gallery" && item.image.character_id === filter.slice(10) : true);
  const characters = (D.CHARACTERS || []).filter(c => c.story_id === primary.id);
  const mixedFilters = [["all","All"],["chapters","Chapters"],["gallery","Gallery"],...characters.map(c => [`character:${c.id}`,c.name])];
  const followed = store.followed.includes(primary.id) || store.followed.includes(primary.slug);
  return `${banner}<section class="rh-home" data-home-mobile="${mobileTab}">
    <section class="rh-hero">
      <div class="rh-cover">${coverArt(primary)}</div>
      <div class="rh-hero-copy">
        <div class="rh-kicker">${esc([primary.genre,primary.status].filter(Boolean).join(" · "))}</div>
        <h1>${esc(primary.title)}</h1>
        <div class="rh-author">by <strong>${esc(primary.author)}</strong></div>
        ${synopsisHtml}
        <div class="rh-actions">
          <button class="btn primary" ${nextAction}>${I.play}${lastRead?"Continue Reading":firstReadable?"Start Reading":nextChapter?"Unlock Chapters":"Browse Chapters"}</button>
          <button class="btn ghost" data-nav="/story/${esc(primary.slug)}/chapters">Browse Chapters</button>
          <button class="btn ghost" data-follow="${esc(primary.id)}">${followed?I.checkCirc:I.plus}${followed?"Following":"Follow Story"}</button>
        </div>
      </div>
      <aside class="rh-hero-aside">
        <div class="rh-kicker">Your reading journey</div>
        <div class="rh-progress-label"><strong>${readPercent}% read</strong><span>${readCount} / ${primary.chapters.length} chapters</span></div>
        ${progressBar(readPercent)}
        <div class="rh-stats"><div><b>${primary.chapters.length}</b><span>Chapters</span></div><div><b>${words>=1000?Math.round(words/1000).toLocaleString()+"K+":words.toLocaleString()}</b><span>Total words</span></div><div><b>${gallery.length}</b><span>Artworks</span></div></div>
        ${adultCount?`<small class="rh-content-note">${I.shield}${adultCount} adult chapter${adultCount===1?"":"s"} · existing access rules apply</small>`:""}
      </aside>
    </section>
    <div class="rh-switcher">
      <div><div class="rh-kicker">Story index + media drops</div><h2>Continue exploring</h2></div>
      <div class="rh-switch-controls">
        <div class="rh-segmented" role="group" aria-label="Home archive layout">${[["traditional","Split archive"],["media","Media feed"],["multigrid","Multigrid"]].map(([value,label])=> value === "media" ? `<button data-act="expand-media-stream" aria-pressed="false">${label}</button>` : `<button data-act="home-layout" data-home-layout="${value}" aria-pressed="${layout===value}" class="${layout===value?"active":""}">${label}</button>`).join("")}</div>
      </div>
    </div>
    ${layout==="traditional"?`
      <div class="rh-mobile-tabs" role="group" aria-label="Home panels">${["chapters","gallery"].map(value=>`<button data-act="home-mobile-tab" data-home-tab="${value}" aria-pressed="${mobileTab===value}" class="${mobileTab===value?"active":""}">${value==="chapters"?"Chapters":"Media Posts"}</button>`).join("")}</div>
      <div class="rh-split">
        <section class="rh-panel rh-chapters" id="home-chapters-panel">
          <header class="rh-panel-head"><div><div class="rh-kicker">Story index</div><h2>Latest Chapters</h2></div><span>${chapters.length} chapters</span></header>
          <div class="rh-filters" role="group" aria-label="Chapter access tier"><button data-act="home-tier" data-home-tier="all" class="${tier==="all"?"active":""}" aria-pressed="${tier==="all"}">All tiers</button>${[...tierMap].map(([id,name])=>`<button data-act="home-tier" data-home-tier="${esc(id)}" class="${tier===id?"active":""}" aria-pressed="${tier===id}">${esc(name)}</button>`).join("")}</div>
          <div class="rh-chapter-grid">${chapters.slice(0,limit).map((item,index)=>homeReferenceChapterCard(item,index)).join("") || `<div class="rh-empty"><h3>No matching chapters</h3><p>Published chapters for this tier will appear here.</p></div>`}</div>
          ${chapters.length>limit?`<button class="rh-panel-link" data-act="home-feed-load-more">Load more chapters (${chapters.length-limit} remaining) ${I.chevR}</button>`:""}
          <button class="rh-panel-link" data-nav="/story/${esc(primary.slug)}/chapters">Browse every chapter ${I.chevR}</button>
        </section>
        <section class="rh-panel rh-gallery" id="home-gallery-panel">
          <header class="rh-panel-head"><div><div class="rh-kicker">Visual drops</div><h2>Media Posts</h2></div><span>${mediaPosts.length} posts</span></header>
          <div class="rh-gallery-alert"><button class="btn ghost" data-act="toggle-media-r18" aria-pressed="${canViewMatureMedia && !!State.showR18}">${canViewMatureMedia && State.showR18?"BLUR NSFW":"SHOW NSFW"}</button><button class="btn primary" data-act="expand-media-stream">Expand Stream ↗</button><button class="btn ghost" data-nav="/gallery/${esc(primary.slug)}">Gallery ${I.external}</button></div>
          <div class="mp-split-stack">${mediaPosts.slice(0,mediaPostLimit).map(homeMediaPostCard).join("") || `<div class="rh-empty"><h3>No media posts yet</h3><p>Published artwork sets will appear here.</p></div>`}</div>
          ${mediaPosts.length>mediaPostLimit?`<button class="rh-panel-link" data-act="home-media-load-more">Load more posts (${mediaPosts.length-mediaPostLimit} remaining) ${I.chevR}</button>`:""}
        </section>
      </div>`:`
      <div class="rh-filters" role="group" aria-label="Mixed feed filter"><button data-act="toggle-r18" aria-pressed="${homeCanViewMatureGallery() && !!State.showR18}">${homeCanViewMatureGallery() && State.showR18?"BLUR NSFW":"SHOW NSFW"}</button>${mixedFilters.map(([value,label])=>`<button data-act="home-feed-filter" data-feed-filter="${esc(value)}" class="${filter===value?"active":""}" aria-pressed="${filter===value}">${esc(label)}</button>`).join("")}</div>
      <div class="archive-feed-grid">${mixedFiltered.slice(0,limit).map((item,index)=>item.type==="gallery"?homeFeedGalleryCard(item,index):homeFeedChapterCard(item,index)).join("") || `<div class="rh-empty"><h3>Nothing published here yet</h3><p>No published content matches this filter.</p></div>`}</div>
      ${mixedFiltered.length>limit?`<button class="rh-panel-link" data-act="home-feed-load-more">Load more chapters &amp; artwork (${mixedFiltered.length-limit} remaining) ${I.chevR}</button>`:""}`}
    <nav class="rh-quick-links" aria-label="Story quick links">
      ${[["chapters","All Chapters","Browse the full story archive",I.book],["extras","Story Extras","Characters, artwork and lore",I.spark]].map(([path,title,desc,icon])=>`<a href="#/story/${esc(primary.slug)}/${path}" data-nav="/story/${esc(primary.slug)}/${path}"><span class="rh-qicon">${icon}</span><span><strong>${title}</strong><small>${desc}</small></span></a>`).join("")}
      <a href="#/benefits" data-nav="/benefits"><span class="rh-qicon">${I.key}</span><span><strong>Membership</strong><small>Support this archive</small></span></a>
      <button data-sheet="persona"><span class="rh-qicon">${I.user}</span><span><strong>Account</strong><small>Profile and reading history</small></span></button>
    </nav>
  </section>`;
};
function homeReferenceChapterCard(item,index,context){
  const ch = item.chapter;
  const access = chapterResolved(ch);
  const readable = isReadable(access);
  const pct = Math.min(100,Math.max(0,Number(store.progress[ch.id]?.pct || 0)));
  const read = !!store.readMarked[ch.id] || pct>=100;
  const status = read ? "Read" : pct>0 ? `Continue · ${Math.round(pct)}%` : "Unread";
  const tier = chapterTierVisual(ch).label;
  const showTierPill = !!(ch.required_tier_id || ch.is_nsfw || ch.maturePassWindow || ch.required_tier_slug === "webnovel-pass" || !readable);
  const parts = typeof formatTocChapterParts === "function"
    ? formatTocChapterParts(ch)
    : { num: String(ch.n || "—"), cleanSubtitle: ch.title, fullHeading: ch.title };
  const action = readable || access.state==="preview" ? `data-read="${esc(ch.id)}"` : `data-lock="${esc(ch.id)}"`;
  const date = ch.publicDate || ch.updated_at || ch.created_at;
  const relTime = typeof relativeReleaseTime === "function" ? relativeReleaseTime(date) : fmtDate(date);
  const countdownHtml = !readable && typeof renderUnlockCountdownPill === "function" ? renderUnlockCountdownPill(ch, { compact: true }) : "";
  return `<button class="rh-chapter ${read?"is-read":pct>0?"in-progress":"is-unread"} ${index===0?"is-featured":""}" style="${chapterTierStyle(ch)}" ${action} aria-label="${esc(parts.fullHeading)} — ${esc(readable?"Available":access.state==="preview"?"Preview":"Locked")}">
    <span class="rh-chapter-top"><span class="rh-chapter-num">${esc(parts.num)}</span><span class="rh-chapter-labels">${showTierPill?`<span class="rh-tier">${esc(tier)}</span>`:""}<span class="rh-read-state">${read?I.check:""}${esc(status)}</span></span></span>
    ${context?`<span class="rh-update-context">${esc(context.storyTitle)}</span>`:""}
    <h3>${esc(parts.cleanSubtitle)}</h3>${context?.note?`<span class="rh-update-note">${esc(context.note)}</span>`:""}${countdownHtml ? `<span class="rh-chapter-countdown">${countdownHtml}</span>` : ""}<span class="rh-chapter-meta">${relTime?`<span>${I.clock}${esc(relTime)}</span>`:""}<span>${Number(ch.wordCount || ch.readTime*220 || 0).toLocaleString()} words</span>${ch.readTime?`<span>${ch.readTime} min</span>`:""}<span>${readable?I.play:access.state==="preview"?I.eye:I.lock}${readable?"Available":access.state==="preview"?"Preview":"Locked"}</span></span>
    <span class="rh-chapter-progress"><i style="width:${read?100:pct}%"></i></span></button>`;
}
let homePanelObserver = null;
function setupHomeArchive(){
  if (homePanelObserver) { homePanelObserver.disconnect(); homePanelObserver = null; }
  if (homeArchiveRaf && typeof cancelAnimationFrame === "function") { cancelAnimationFrame(homeArchiveRaf); homeArchiveRaf = 0; }
  const chapters = document.getElementById("home-chapters-panel");
  const gallery = document.getElementById("home-gallery-panel");
  if (!chapters || !gallery) return;
  let pendingHeight = null;
  const applyHeight = () => {
    homeArchiveRaf = 0;
    if (typeof window !== "undefined" && window.innerWidth <= 920) {
      gallery.style.height = "";
      return;
    }
    const h = pendingHeight != null ? pendingHeight : chapters.getBoundingClientRect().height;
    pendingHeight = null;
    if (h > 0) gallery.style.height = Math.round(h) + "px";
  };
  const scheduleSync = (entries) => {
    const boxSize = entries?.[0]?.borderBoxSize?.[0]?.blockSize;
    pendingHeight = Number.isFinite(boxSize) && boxSize > 0 ? boxSize : null;
    if (homeArchiveRaf) return;
    homeArchiveRaf = scheduleHomeRaf(applyHeight);
  };
  scheduleSync();
  if (typeof ResizeObserver !== "undefined") {
    homePanelObserver = new ResizeObserver(scheduleSync);
    homePanelObserver.observe(chapters);
  }
  if (typeof applyHomeReturnAnim === "function") applyHomeReturnAnim();
}

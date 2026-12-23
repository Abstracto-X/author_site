/* Extracted from js/subscription/aether-app.js. Classic browser script; keep script order in index.html. */
"use strict";

/* ============ STORY SUBNAV & HUB ============ */
function storySubnav(s, active){
  const backPath = active === "story" ? "/library" : `/story/${s.slug}`;
  const backLabel = active === "story" ? "Library" : s.title;
  const tabs = [
    ["story", `/story/${s.slug}`, "Overview"],
    ["chapters", `/story/${s.slug}/chapters`, `Chapters (${s.chapters.length})`],
    ["recap", `/story/${s.slug}/recap`, "Recap"],
    ["extras", `/story/${s.slug}/extras`, "Extras"],
    ["updates", `/story/${s.slug}/updates`, "Updates"],
    ["gallery", `/gallery/${s.slug}`, "Gallery"]
  ];
  return `<nav class="reader-subnav story-subnav" aria-label="${esc(s.title)} navigation">
    <a class="reader-back-link" href="#${esc(backPath)}" data-nav="${esc(backPath)}">${I.chevL}<span>${esc(backLabel)}</span></a>
    <div class="reader-subnav-tabs">${tabs.map(([id,path,label])=>`<a href="#${esc(path)}" data-nav="${esc(path)}" class="${active===id?'active':''}" ${active===id?'aria-current="page"':''}>${esc(label)}</a>`).join("")}</div>
  </nav>`;
}

VIEWS.story = function(){
  const s=bySlug(route.params.slug); if(!s) return notFound("Story");
  setStoryAccent(s);
  const readCount=s.chapters.filter(c=>store.readMarked[c.id] || (store.progress[c.id]&&store.progress[c.id].pct>=100)).length;
  const total=s.chapters.length;
  const followed=store.followed.includes(s.id) || store.followed.includes(s.slug);
  const synopsis=String(s.premise || s.tagline || "").trim();

  if (!total) {
    return `<div class="reader-workspace story-workspace" style="${storyAccentVars(s)}">
      ${storySubnav(s, "story")}
      <div class="story-hub">
        <aside class="story-sidebar reader-panel">
          <div class="story-cover-card">${coverArt(s)}</div>
          <div class="story-sidebar-meta">
            <div class="eyebrow">${esc([s.genre,s.status].filter(Boolean).join(" · "))}</div>
            <h1 class="story-sidebar-title">${esc(s.title)}</h1>
            <div class="author">by ${esc(s.author)}</div>
            ${(s.tags||[]).length?`<div class="tags">${s.tags.map(t=>badge("",t)).join("")}</div>`:""}
          </div>
          <div class="story-sidebar-actions col-flex" style="gap:8px;width:100%">
            <button class="btn block ${followed?'ghost':'story'}" data-follow="${esc(s.id)}">${followed?I.checkCirc+"Following":I.plus+"Follow story"}</button>
          </div>
        </aside>
        <div class="story-main">
          ${synopsis?`<section class="reader-panel story-synopsis-panel"><div class="rh-kicker">Synopsis</div>${formatStorySynopsis(synopsis)}</section>`:""}
          ${readerEmptyState("book","No chapters published yet","This story is live in the archive, but no chapters have been published yet.")}
        </div>
      </div>
    </div>`;
  }

  const pct=Math.round(readCount/total*100);
  const readableCount=s.chapters.filter(c=>isReadable(chapterResolved(c))).length;
  const lockedCount=s.chapters.filter(c=>!isReadable(chapterResolved(c)) && c.state!=="unavailable").length;
  const nextUnread=s.chapters.find(c=>!(store.readMarked[c.id]||(store.progress[c.id]&&store.progress[c.id].pct>=100)));
  const firstFree=s.chapters.find(c=>isReadable(chapterResolved(c)));
  const lastRead=activeReads().find(x=>x.story.id===s.id);
  const startChObj=lastRead?.ch || firstFree || s.chapters[0];
  const startCh=startChObj.id;
  const startReadable=isReadable(chapterResolved(startChObj)) || chapterResolved(startChObj).state==="preview";
  const startAttr=startReadable ? `data-read="${esc(startCh)}"` : `data-lock="${esc(startCh)}"`;
  const firstCh=s.chapters[0];
  const latestChapters=s.chapters.slice(-4).reverse();

  return `<div class="reader-workspace story-workspace" style="${storyAccentVars(s)}">
    ${storySubnav(s, "story")}
    <div class="story-hub">
      <aside class="story-sidebar reader-panel">
        <div class="story-cover-card">${coverArt(s)}</div>
        <div class="story-sidebar-meta">
          <div class="eyebrow">${esc([s.genre,s.status].filter(Boolean).join(" · "))}</div>
          <h1 class="story-sidebar-title">${esc(s.title)}</h1>
          <div class="author">by ${esc(s.author)}</div>
          ${(s.tags||[]).length?`<div class="tags">${s.tags.map(t=>badge("",t)).join("")}</div>`:""}
        </div>
        <div class="story-sidebar-progress">
          <div class="between" style="align-items:center;margin-bottom:8px">
            <span class="faint" style="font-size:.74rem;font-weight:600;text-transform:uppercase;letter-spacing:.05em">Reading progress</span>
            <span style="font-family:var(--serif);font-size:.86rem;font-weight:600;white-space:nowrap">${readCount}/${total} (${pct}%)</span>
          </div>
          ${progressBar(pct)}
          <div class="story-progress-meta">
            <span><b>${readableCount}</b> open</span>
            <span><b>${lockedCount}</b> locked</span>
          </div>
          ${nextUnread?`<div class="reader-note" style="margin-top:8px">Up next: <strong>${esc(nextUnread.title)}</strong></div>`:""}
        </div>
        <div class="story-sidebar-actions col-flex" style="gap:8px;width:100%">
          <button class="btn block ${followed?'ghost':'story'}" data-follow="${esc(s.id)}">${followed?I.checkCirc+"Following":I.plus+"Follow story"}</button>
          <a class="btn ghost block" href="#/story/${esc(s.slug)}/chapters" data-nav="/story/${esc(s.slug)}/chapters">${I.list}All ${total} chapters</a>
        </div>
      </aside>

      <div class="story-main">
        <section class="reader-panel story-synopsis-panel">
          <div class="rh-kicker">About this story</div>
          <h2 class="story-main-heading">${esc(s.title)}</h2>
          ${formatStorySynopsis(synopsis || "Explore the published chapters and artwork in this archive.")}
          <div class="story-cta-bar">
            <button class="btn primary" ${startAttr}>
              ${lastRead ? `${I.play}Continue — ${esc(lastRead.ch.title)}` : startReadable ? `${I.play}Start reading` : `${I.lock}Unlock chapters`}
            </button>
            ${lastRead && firstCh && lastRead.ch.id !== firstCh.id ? `<button class="btn ghost" data-read="${esc(firstCh.id)}">${I.book}From Chapter 1</button>` : ""}
            <a class="btn ghost" href="#/story/${esc(s.slug)}/chapters" data-nav="/story/${esc(s.slug)}/chapters">${I.list}Chapter catalog</a>
            <a class="btn ghost" href="#/gallery/${esc(s.slug)}" data-nav="/gallery/${esc(s.slug)}">${I.spark}Visual archive</a>
          </div>
        </section>

        <section class="story-section" aria-labelledby="story-latest-heading">
          <div class="section-head">
            <h2 id="story-latest-heading">Latest releases</h2>
            <a class="reader-text-link" href="#/story/${esc(s.slug)}/chapters" data-nav="/story/${esc(s.slug)}/chapters">Browse all ${total} chapters ${I.chevR}</a>
          </div>
          <div class="rh-chapter-grid">
            ${latestChapters.map((c,idx)=>typeof homeReferenceChapterCard==="function"?homeReferenceChapterCard({chapter:c},idx):chapterRow(c,s)).join("")}
          </div>
        </section>

        ${((s.cast&&s.cast.length > 0) || (s.glossary&&s.glossary.length > 0)) ? `
        <section class="reader-panel story-section" aria-labelledby="story-world-heading">
          <h2 id="story-world-heading">Cast &amp; world dossier</h2>
          ${s.cast && s.cast.length > 0 ? `
          <div class="cast-grid" style="margin-bottom:${s.glossary&&s.glossary.length?'24px':'0'}">
            ${s.cast.map(c=>`
              <div class="cast-tile">
                ${c.img ? `<img src="${esc(c.img)}" alt="${esc(c.n)}" onerror="this.nextElementSibling.style.display='grid';this.remove();" />` : ''}
                <div class="cast-fallback" style="display:${c.img ? 'none' : 'grid'}">${esc(c.n.slice(0, 1).toUpperCase())}</div>
                <div class="cast-label"><div>${esc(c.n)}</div><div class="cast-role">${esc(c.r)}</div></div>
              </div>
            `).join("")}
          </div>
          ` : ''}
          ${s.glossary && s.glossary.length > 0 ? `<dl class="dl">${s.glossary.map(g=>`<dt>${esc(g.t)}</dt><dd>${esc(g.d)}</dd>`).join("")}</dl>` : ''}
        </section>
        ` : ''}
      </div>
    </div>
  </div>`;
};

/* ============ CHAPTER CATALOG ============ */
function tocTierKey(ch){
  if (!ch) return "public";
  if (ch.access_state_backend === "temporarily_unavailable" || ch.state === "temporarily_unavailable") return "unavailable";
  if (ch.maturePassWindow || ch.required_tier_slug === "webnovel-pass" || ch.access_state_backend === "locked_mature_code" || (ch.is_nsfw && !ch.required_tier_id)) return "mature-pass";
  if (!ch.required_tier_id) return "public";
  return String(ch.required_tier_id);
}
function tocShortTierLabel(label){
  const s = String(label || "").trim();
  if (/^mature access pass$/i.test(s)) return "Mature Pass";
  return s.replace(/^Resident\s+/i, "");
}
function buildTocTierSummary(s){
  const map = new Map();
  const chapters = s?.chapters || [];
  chapters.forEach(ch => {
    const key = tocTierKey(ch);
    const vis = chapterTierVisual(ch);
    if (!map.has(key)) {
      const rank = key === "public" ? 0
        : key === "mature-pass" ? 5
        : key === "unavailable" ? 999
        : Number(CONFIG.tierPresentation?.[ch.required_tier_id]?.rank ?? ch.required_tier_rank ?? 10);
      map.set(key, {
        key,
        rank,
        label: vis.label,
        shortLabel: tocShortTierLabel(vis.label),
        rgb: vis.rgb,
        accent: vis.accent,
        chapters: []
      });
    }
    map.get(key).chapters.push(ch);
  });
  const groups = [...map.values()].sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
  return { groups, total: chapters.length };
}
function getFilteredTocChapters(s){
  const sortOrder = store.filters.chapterSort || "asc";
  const base = sortOrder === "desc" ? [...s.chapters].reverse() : [...s.chapters];
  const tierFilter = String((typeof State !== "undefined" && State.tocTierFilter) || "all");
  const byTier = tierFilter === "all"
    ? base
    : base.filter(ch => tocTierKey(ch) === tierFilter);
  const q = String((typeof State !== "undefined" && State.tocSearch) || "").trim().toLowerCase();
  if (!q) return byTier;
  return byTier.filter(ch => {
    const parts = typeof formatTocChapterParts === "function" ? formatTocChapterParts(ch) : { tocIndex: String(ch.display_number ?? ch.reading_position ?? ch.n ?? ""), num: String(ch.n || ""), fullHeading: String(ch.title || "") };
    const hay = `${parts.tocIndex || ""} ${parts.num} ${parts.fullHeading} ${ch.title || ""} ${ch.arc || ""}`.toLowerCase();
    return hay.includes(q);
  });
}
function renderTocGridMarkup(story, opts){
  const s = story || (typeof getActiveStory === "function" ? getActiveStory() : null);
  if (!s) return "";
  const filtered = getFilteredTocChapters(s);
  if (!filtered.length) {
    return `<div class="toc-empty" data-toc-count="0">${readerEmptyState("search", "No chapters match", "Try a different chapter number, title keyword, or tier filter.")}</div>`;
  }
  const animate = opts && opts.animate ? " is-animating" : "";
  return `<div class="toc-grid${animate}" data-toc-count="${filtered.length}">${filtered.map((c, i) => chapterTocRow(c, s, i)).join("")}</div>`;
}
VIEWS.chapters = function(){
  const s=bySlug(route.params.slug); if(!s) return notFound("Story");
  setStoryAccent(s);

  if (!s.chapters.length) return `<div class="reader-workspace chapters-workspace" style="${storyAccentVars(s)}">
    ${storySubnav(s, "chapters")}
    ${readerPageHeading("Chapter Catalog", "0 chapters published.")}
    ${readerEmptyState("book", "No chapters yet", "The story is published, but no chapters are published for it yet.")}
  </div>`;

  const sortOrder = store.filters.chapterSort || "asc";
  const summary = buildTocTierSummary(s);
  const activeTier = String((typeof State !== "undefined" && State.tocTierFilter) || "all");
  if (activeTier !== "all" && !summary.groups.some(g => g.key === activeTier) && typeof State !== "undefined") {
    State.tocTierFilter = "all";
  }
  const currentTier = String((typeof State !== "undefined" && State.tocTierFilter) || "all");
  const filtered = getFilteredTocChapters(s);
  const readableChapters = s.chapters.filter(c=>isReadable(chapterResolved(c)));
  const readableCount = readableChapters.length;
  const readCount = s.chapters.filter(c=>store.readMarked[c.id] || (store.progress[c.id] && store.progress[c.id].pct >= 100)).length;
  const sortControls = `<div class="reader-segmented" role="group" aria-label="Chapter order">
    <button type="button" class="btn sm ${sortOrder === 'asc' ? 'story' : 'ghost'}" data-chapter-sort="asc" aria-pressed="${sortOrder === 'asc'}">Chapter 1 → ${s.chapters.length}</button>
    <button type="button" class="btn sm ${sortOrder === 'desc' ? 'story' : 'ghost'}" data-chapter-sort="desc" aria-pressed="${sortOrder === 'desc'}">Newest first</button>
  </div>`;

  const lastRead = typeof activeReads === "function" ? activeReads().find(x => x.story.id === s.id) : null;
  const firstReadable = readableChapters[0] || s.chapters[0];
  const continueCh = lastRead?.ch || firstReadable;
  const continueR = chapterResolved(continueCh);
  const continueAct = isReadable(continueR)
    ? `data-read="${esc(continueCh.id)}"`
    : (continueR.state === "preview" ? `data-preview="${esc(continueCh.id)}"` : `data-lock="${esc(continueCh.id)}"`);
  const continueParts = typeof formatTocChapterParts === "function" ? formatTocChapterParts(continueCh) : { num: String(continueCh.n || ""), cleanSubtitle: continueCh.title, fullHeading: continueCh.title };
  const continueTitle = (continueParts.cleanSubtitle && continueParts.cleanSubtitle !== continueParts.fullHeading)
    ? `${continueParts.num} · ${continueParts.cleanSubtitle}`
    : continueParts.fullHeading;
  const continuePct = lastRead ? Math.min(100, Math.max(0, Math.round(store.progress[continueCh.id]?.pct || 0))) : 0;

  /* Latest Release points to the newest chapter readable by the reader's current tier (fallback to newest chapter if none readable) */
  const latestPool = readableChapters.length ? readableChapters : s.chapters;
  const latestCh = latestPool.reduce((best, ch) => {
    if (!best) return ch;
    const bp = Number(best.reading_position ?? best.n ?? 0);
    const cp = Number(ch.reading_position ?? ch.n ?? 0);
    return cp >= bp ? ch : best;
  }, null) || latestPool[latestPool.length - 1];
  const latestR = chapterResolved(latestCh);
  const latestAct = isReadable(latestR)
    ? `data-read="${esc(latestCh.id)}"`
    : (latestR.state === "preview" ? `data-preview="${esc(latestCh.id)}"` : `data-lock="${esc(latestCh.id)}"`);
  const latestParts = typeof formatTocChapterParts === "function" ? formatTocChapterParts(latestCh) : { num: String(latestCh.n || ""), cleanSubtitle: latestCh.title, fullHeading: latestCh.title };
  const latestTitle = (latestParts.cleanSubtitle && latestParts.cleanSubtitle !== latestParts.fullHeading)
    ? `${latestParts.num} · ${latestParts.cleanSubtitle}`
    : latestParts.fullHeading;
  const latestTierVisual = chapterTierVisual(latestCh);
  const latestRelTime = typeof relativeReleaseTime === "function"
    ? relativeReleaseTime(latestCh.updated_at || latestCh.created_at || latestCh.publicDate)
    : fmtDate(latestCh.updated_at || latestCh.created_at || latestCh.publicDate);

  const filterChips = [
    `<button type="button" class="toc-filter-chip ${currentTier === 'all' ? 'active' : ''}" data-act="toc-tier" data-tier-key="all" aria-pressed="${currentTier === 'all'}">All <span class="toc-chip-cnt">${summary.total}</span></button>`,
    ...summary.groups.map(g => `<button type="button" class="toc-filter-chip ${currentTier === g.key ? 'active' : ''}" data-act="toc-tier" data-tier-key="${esc(g.key)}" aria-pressed="${currentTier === g.key}" style="--chapter-tier-rgb:${esc(g.rgb)};--chapter-tier-accent:${esc(g.accent)};"><span class="chapter-tier-dot"></span>${esc(g.shortLabel)} <span class="toc-chip-cnt">${g.chapters.length}</span></button>`)
  ].join("");

  const headingSub = readCount > 0
    ? `${s.chapters.length} chapters · ${readableCount} readable · ${readCount} read`
    : `${s.chapters.length} chapters · ${readableCount} readable for you now`;

  return `<div class="reader-workspace chapters-workspace" style="${storyAccentVars(s)}">
    ${storySubnav(s, "chapters")}
    ${readerPageHeading("Chapter Catalog", headingSub, sortControls)}
    <div class="toc-toolbar">
      <div class="toc-tier-filters" role="group" aria-label="Filter by access tier">${filterChips}</div>
      <div class="toc-search-wrap">
        <input type="search" id="toc-search-input" class="pill-input toc-search" placeholder="Filter chapters…" value="${esc((typeof State !== "undefined" && State.tocSearch) || "")}" aria-label="Filter chapters">
      </div>
    </div>
    <div class="toc-masthead">
      <button type="button" class="toc-masthead-cell is-continue" ${continueAct}>
        <span class="toc-masthead-copy">
          <span class="toc-masthead-label">${lastRead ? "Continue Reading" : "Start Reading"}</span>
          <span class="toc-masthead-title">${esc(continueTitle)}</span>
        </span>
        <span class="toc-masthead-right">
          ${lastRead ? `<span class="toc-progress-pill">${continuePct}%</span>` : ""}
          <span class="toc-masthead-arrow" aria-hidden="true">${I.chevR}</span>
        </span>
      </button>
      <button type="button" class="toc-masthead-cell toc-latest-bar" style="${chapterTierStyle(latestCh)}" ${latestAct}>
        <span class="toc-masthead-copy">
          <span class="toc-masthead-label">Latest Release${latestRelTime ? ` · <span class="toc-latest-time">${esc(latestRelTime)}</span>` : ""}</span>
          <span class="toc-latest-link">${esc(latestTitle)}</span>
        </span>
        <span class="toc-masthead-right">
          <span class="toc-tier-pill is-masthead"><span class="chapter-tier-dot"></span>${esc(latestTierVisual.label)}</span>
          <span class="toc-masthead-arrow" aria-hidden="true">${I.chevR}</span>
        </span>
      </button>
    </div>
    <div class="toc-archive-head">
      <span class="toc-archive-label">${esc(s.arc || "Chapter Index")}</span>
      <span class="toc-count-label">${filtered.length} chapter${filtered.length === 1 ? "" : "s"}</span>
    </div>
    <div id="toc-grid-host">${renderTocGridMarkup(s)}</div>
  </div>`;
};


function getLockTierClass(ch) {
  return CONFIG.tierPresentation?.[ch.required_tier_id]?.lockClass || 'tier-standard';
}
function getLockColor(ch) { return chapterTierVisual(ch).accent; }
function chapterTierVisual(ch) {
  if (ch.access_state_backend === 'temporarily_unavailable' || ch.state === 'temporarily_unavailable') {
    return { rgb:'148, 163, 184', accent:'#94a3b8', label:'Unavailable' };
  }
  if (ch.maturePassWindow || ch.required_tier_slug === 'webnovel-pass' || ch.access_state_backend === 'locked_mature_code' || (ch.is_nsfw && !ch.required_tier_id))
    return { rgb:'251, 110, 184', accent:'#fb6eb8', label:ch.access_state_backend === 'locked_tier' ? 'Unavailable' : (ch.required_tier_name || 'Mature Access Pass') };
  if (!ch.required_tier_id) {
    return { rgb:'34, 197, 94', accent:'#22c55e', label:'Public' };
  }
  const visual = CONFIG.tierPresentation?.[ch.required_tier_id];
  return { rgb:visual?.rgb || '148, 163, 184', accent:visual?.accent || '#94a3b8', label:ch.required_tier_name || ch.tier || 'Subscriber access' };
}


function chapterTierStyle(ch) {
  const visual = chapterTierVisual(ch);
  return `--chapter-tier-rgb:${visual.rgb};--chapter-tier-accent:${visual.accent};`;
}

function chapterTocRow(ch, story, idx) {
  const r = chapterResolved(ch);
  const prog = store.progress[ch.id];
  const read = store.readMarked[ch.id] || (prog && prog.pct >= 100);
  const now_ = !read && prog && prog.pct > 0 && prog.pct < 100;
  const illus = hasImages(ch);
  const locked = !isReadable(r);
  const tierKey = tocTierKey(ch);
  const tierKindClass = tierKey === "public" ? "is-public" : (tierKey === "mature-pass" ? "is-pass" : "is-paid");
  const act = isReadable(r) ? `data-read="${esc(ch.id)}"` : (r.state === "preview" ? `data-preview="${esc(ch.id)}"` : `data-lock="${esc(ch.id)}"`);
  const parts = typeof formatTocChapterParts === "function"
    ? formatTocChapterParts(ch)
    : { tocIndex: String(ch.display_number ?? ch.reading_position ?? ch.n ?? "—"), num: String(ch.n || "—"), cleanSubtitle: ch.title, fullHeading: typeof formatChapterHeading === "function" ? formatChapterHeading(ch) : ch.title };
  const displayNum = parts.num || parts.tocIndex || "—";
  const displayTitle = parts.cleanSubtitle || parts.fullHeading || ch.title;
  const tierVisual = chapterTierVisual(ch);
  const countdownHtml = locked && typeof renderUnlockCountdownPill === "function" ? renderUnlockCountdownPill(ch, { compact: true }) : "";

  const relTime = typeof relativeReleaseTime === "function"
    ? relativeReleaseTime(ch.publicDate || ch.updated_at || ch.created_at)
    : fmtDate(ch.publicDate || ch.updated_at || ch.created_at);
  const words = Number(ch.wordCount || (ch.readTime * 220) || 0);
  const metaItems = [];
  if (relTime) metaItems.push(`<span>${esc(relTime)}</span>`);
  if (words > 0) metaItems.push(`<span>${words.toLocaleString()} words</span>`);
  if (illus) metaItems.push(`<span>Illustrated</span>`);
  const metaParts = metaItems.join(`<span aria-hidden="true">·</span>`);

  const trailing = [];
  if (ch.is_nsfw) {
    trailing.push(`<span class="toc-nsfw-pill">18+</span>`);
  }
  if (now_) {
    trailing.push(`<span class="toc-progress-pill">${Math.round(prog.pct)}%</span>`);
  }
  if (locked) {
    const lockTip = `${tierVisual.label} tier`;
    trailing.push(`<span class="toc-status-ic is-locked" aria-label="${esc(lockTip)}" title="${esc(lockTip)}">${I.lock}</span>`);
  }
  const trailingHtml = trailing.length ? `<span class="toc-badges">${trailing.join("")}</span>` : "";
  const staggerDelay = typeof idx === "number" ? `--toc-delay:${Math.min(idx, 18) * 16}ms;` : "";

  return `<div class="toc-row chapter-access-coded ${tierKindClass} ${read?'is-read':now_?'in-progress':'is-unread'} ${locked?'is-locked':''}" style="${story?storyAccentVars(story):''}${chapterTierStyle(ch)}${staggerDelay}"><button type="button" class="toc-row-main" ${act}><span class="toc-num">${esc(displayNum)}</span><span class="toc-body"><span class="toc-title">${esc(displayTitle)}</span><span class="toc-meta">${metaParts}</span>${countdownHtml ? `<span class="toc-countdown">${countdownHtml}</span>` : ''}</span>${trailingHtml}</button></div>`;
}
function chapterGridCard(ch, story) {
  return chapterTocRow(ch, story);
}

function chapterRow(ch, story){
  const r=chapterResolved(ch);
  const prog=store.progress[ch.id];
  const read = store.readMarked[ch.id] || (prog&&prog.pct>=100);
  const now_ = prog && prog.pct>0 && prog.pct<100;
  const cmt = commentCount(ch.id);
  const illus = hasImages(ch);
  const act = isReadable(r)?`data-read="${ch.id}"`:(r.state==='preview'?`data-preview="${ch.id}"`:`data-lock="${ch.id}"`);
  const compact = (store.filters.shelfView==="compact");
  const locked = !isReadable(r);
  
  const statusIcon = read 
    ? `<span style="color:var(--good); display:inline-flex;">${I.check}</span>`
    : (locked 
      ? `<span style="color:${getLockColor(ch)}; display:inline-flex;">${I.lock}</span>`
      : `<span style="opacity:0.25; display:inline-flex;">${I.book}</span>`);
      
  const tierClass = locked ? getLockTierClass(ch) : "";
  const tierVisual = chapterTierVisual(ch);
  const tierBadge = `<span class="badge chapter-tier-badge" style="margin-right:8px; font-size:0.72rem; font-weight:600; padding:3px 10px; border-radius:12px; display:inline-flex; align-items:center; gap:6px;"><span class="chapter-tier-dot"></span>${esc(tierVisual.label)}</span>`;
  const heading = typeof formatChapterHeading === "function" ? formatChapterHeading(ch) : ch.title;
  const countdownHtml = locked && typeof renderUnlockCountdownPill === "function" ? renderUnlockCountdownPill(ch, { compact: true }) : "";
      
  return `<div class="row chapter-access-coded ${read?'read':''} ${now_?'now':''} ${locked?'locked':''} ${tierClass}" style="${story?storyAccentVars(story):''}${chapterTierStyle(ch)}" ${act}>
    <span class="num">${statusIcon}</span>
    <span class="body">
      <span class="t"><span class="tt">${esc(heading)}</span>${ch.is_nsfw?badge('mature','18+'):''}${r.isEarly?badge('early','Early'):''}${illus?badge('illus','Illus'):''}${ch.state==='key'?badge('key','Key'):''}</span>
      <span class="sub">${meta([axInline(r),`${ch.wordCount || (ch.readTime * 220)} words`,cmt?`<i>${I.msg}</i>${cmt}`:"",ch.publicDate?`<i>${I.calendar}</i>Public ${fmtDate(ch.publicDate)}`:""])}</span>
      ${countdownHtml ? `<span class="chapter-row-countdown">${countdownHtml}</span>` : ""}
      ${(!compact && reasonFor(ch,r))?`<span class="reason">${esc(reasonFor(ch,r))}</span>`:""}
    </span>
    <span class="cta" style="display:flex; align-items:center;">
      <button class="chapter-share" type="button" data-act="share-chapter" data-chapter-id="${ch.id}" aria-label="Share direct link to ${esc(heading)}" title="Share chapter link" style="margin-right:8px">${I.share}</button>
      ${tierBadge}
      ${ctaFor(ch,r,story,{small:true})}
    </span>
  </div>`;
}

/* ============ READER ============ */
let currentChapter = null;
function readerTemporarilyUnavailable(info, storyOverride){
  const story = storyOverride || (info?.story_id ? (D.STORIES || []).find(s => s.id === info.story_id) : null) || null;
  const accentStyle = story ? storyAccentVars(story) : "";
  const dispNum = info?.display_number ? `Chapter ${esc(info.display_number)}` : "Chapter";
  return `<div class="locked-fallback" style="${accentStyle}">
    <div class="chapter-unavailable-card">
      <div class="emblem" style="width:76px;height:76px;margin:0 auto 16px">${I.alert}</div>
      <h1>This chapter is temporarily unavailable.</h1>
      <p class="muted">The author has temporarily pulled this chapter for updates or review. It is not a subscription or account error.</p>
      ${story ? `<div class="faint" style="font-size:.82rem;margin-bottom:18px">${esc(story.title)}${info?.display_number ? ` · ${dispNum}` : ""}</div>` : ""}
      <div class="col-flex" style="gap:9px;max-width:300px;margin:0 auto">
        ${story ? `<button class="btn story block" data-nav="/story/${esc(story.slug)}/chapters">${I.list}Browse ${esc(story.title)}</button>` : ""}
        <button class="btn ghost block" data-nav="/library">${I.library}Back to library</button>
      </div>
    </div>
  </div>`;
}
VIEWS.read = function(){
  const targetId = route.params.id;
  const found = byId(targetId);
  if (!found) {
    currentChapter = null;
    if (typeof directChapterProbeCache !== "undefined" && typeof probeDirectReaderChapter === "function") {
      const probe = directChapterProbeCache[targetId];
      if (!probe && typeof getSupabase === "function" && getSupabase()) {
        probeDirectReaderChapter(targetId).then(() => {
          if (route.name === "read" && route.params.id === targetId) render({ noTransition: true });
        });
        return `<div class="reader-loading" style="padding-top:120px"><div class="reader-spinner" style="margin-bottom:12px"></div><h3>Opening chapter</h3><p>Checking chapter availability…</p></div>`;
      }
      if (probe?.status === "loading") {
        return `<div class="reader-loading" style="padding-top:120px"><div class="reader-spinner" style="margin-bottom:12px"></div><h3>Opening chapter</h3><p>Checking chapter availability…</p></div>`;
      }
      if (probe?.status === "temporarily_unavailable") {
        return readerTemporarilyUnavailable(probe);
      }
    }
    return notFound("Chapter");
  }
  const {ch, story, index} = found; currentChapter = found;
  setStoryAccent(story);
  const r = chapterResolved(ch);
  if (r.state === "temporarily_unavailable" || ch.contentErrorCode === "temporarily_unavailable") {
    return readerTemporarilyUnavailable({ story_id: story.id, display_number: typeof chapterDisplayNumber === "function" ? chapterDisplayNumber(ch) : null }, story);
  }
  if (r.state === "preview") return readerPreview(ch, story, index, r);
  if (!isReadable(r)) return readerLocked(ch, story, index, r);
  if (ch.backend && !ch.content) {
    if (!ch.contentLoading && !ch.contentError) loadReaderChapterFromBackend(ch.id).then(() => render());
    const message = ch.contentError || "Loading secure chapter text from Supabase...";
    return readerShell(`theme-${normalizeReaderTheme(store.settings.readerTheme)}`, `
      <div class="reader-loading" style="padding-top:120px">
        ${ch.contentError 
          ? `<div class="em" style="font-size:2.5rem; color:var(--bad); margin-bottom:12px;">${I.alert}</div>` 
          : `<div class="reader-spinner" style="margin-bottom:12px;"></div>`
        }
        <h3>${ch.contentError ? "Chapter unavailable" : "Opening secure chapter"}</h3>
        <p>${esc(message)}</p>
        ${ch.contentError ? `<div class="reader-recovery-actions"><button class="btn story" data-act="retry-chapter">${I.sync}Try again</button><button class="btn ghost" data-nav="/story/${story.slug}">${I.book}Back to book</button><button class="btn ghost" data-act="expected-access">${I.help}Check access</button></div>` : ""}
      </div>
    `);
  }
  if (window.lastIncrementedChapterId !== ch.id) {
    window.lastIncrementedChapterId = ch.id;
    ch.views = (ch.views || 0) + 1;
    incrementChapterViews(ch.id);
  }
  return readerFull(ch, story, index, r);
};
function readerShell(themeClass, inner, settings){
  const st = store.settings;
  const fs = (0.9*st.fontScale).toFixed(3)+"rem";
  return `<div class="reader ${themeClass} ${st.dyslexiaMode?'dyslexia-mode':''}" id="reader" style="--fs:${fs};--lh:${st.lineHeight};${readerThemeStyle(st)}">
    <div class="reader-progress"><i id="rprog" style="width:0%"></i></div>
    <header class="reader-top" id="rtop">
      <button type="button" class="rback" data-nav="/story/${currentChapter.story.slug}" aria-label="Back to story">${I.chevL}</button>
      <button type="button" class="ctx" data-reader-chapters aria-label="Open chapter list" title="Open chapter list"><span class="s">${esc(currentChapter.story.title)}</span><span class="c">${esc(currentChapter.ch.title)}</span></button>
      <span class="rspacer" aria-hidden="true"></span>
    </header>
    <div class="cme-flow"><div class="reader-stage" id="rstage">${inner}</div></div>
    ${readerBar()}
  </div>`;
}
function readerBar(){
  const f = currentChapter;
  const chapters = f?.story?.chapters || [];
  const idx = f ? chapters.indexOf(f.ch) : -1;
  const hasPrev = idx > 0;
  const hasNext = idx >= 0 && idx < chapters.length - 1;
  return `<div class="reader-bar" id="rbar" role="toolbar" aria-label="Reader navigation">
    <button type="button" data-act="reader-prev" aria-label="Previous chapter" title="Previous chapter" ${hasPrev ? "" : "disabled"}>${I.chevL}</button>
    <button type="button" data-reader-chapters aria-label="Chapter list" title="Chapter list">${I.list}</button>
    <button type="button" data-reader-preferences aria-label="Reader settings" title="Reader settings">${I.gear}</button>
    <button type="button" data-act="reader-next" aria-label="Next chapter" title="Next chapter" ${hasNext ? "" : "disabled"}>${I.chevR}</button>
  </div>`;
}
function systemDialogChapterNumber(chapter){
  const titleMatch = String(chapter?.title || "").match(/\bchapter\s*#?\s*(\d+(?:\.\d+)?)\b/i);
  if (titleMatch) return Number(titleMatch[1]);
  return Number(chapter?.n ?? chapter?.chapter_order ?? 0);
}
function renderBlocks(blocks, chId, chapter){
  const behavior = typeof readerBehavior === "function" ? readerBehavior() : {};
  const ornateAfter = Number(behavior.ornateSystemDialogAfterChapter ?? 0);
  const storyId = chapter?.story_id || (typeof byId === 'function' ? byId(chId)?.story?.id : null);
  const scopedStories = typeof CONFIG !== 'undefined' ? CONFIG.appearance?.ornateStoryIds || [] : [];
  const useOrnateSystemDialog = behavior.enableOrnateSystemDialog === true && scopedStories.includes(storyId) && systemDialogChapterNumber(chapter) > ornateAfter;
  return blocks.map((b,i)=>{
    if(b.t==="scene") return `<div class="scene" role="separator" aria-label="Scene break"><span aria-hidden="true">✦</span></div>`;
    if(b.t==="system"){
      const caption = b.variant === "caption" || /<a\b/i.test(String(b.v || ""));
      if (useOrnateSystemDialog) {
        return `<div class="reader-system-dialog-v2${caption ? " reader-system-caption" : ""}">
          <img class="reader-system-dialog-v2__top" src="assets/system-dialog/system-dialog-top.png" alt="" aria-hidden="true">
          <div class="reader-system-dialog-v2__middle"><div class="reader-system-dialog-v2__content">${b.v}</div></div>
          <img class="reader-system-dialog-v2__bottom" src="assets/system-dialog/system-dialog-bottom.png" alt="" aria-hidden="true">
        </div>`;
      }
      return `<div class="reader-system-message${caption ? " reader-system-caption" : ""}">${b.v}</div>`;
    }
    if(b.t==="html"){
      const tag = ["h2","h3","h4","blockquote"].includes(b.tag) ? b.tag : "p";
      return `<${tag} class="${tag === 'blockquote' ? 'quote-block' : 'chapter-heading'}">${b.v}</${tag}>`;
    }
    if(b.t==="media_post") return `<div class="chapter-media-embed" data-embed-kind="media_post" data-media-post-id="${esc(b.postId)}"></div>`;
    if(b.t==="gallery_embed") return `<div class="chapter-media-embed" data-embed-kind="gallery" data-gallery-ids="${esc((b.galleryIds||[]).join(","))}"${b.label?` data-gallery-label="${esc(b.label)}"`:""}></div>`;
    if(b.t==="img") return `<figure data-fig="${b.fig}" style="cursor:pointer">${D.FIG[b.fig]||""}<figcaption>${b.cap||""}</figcaption></figure>`;
    if(b.t==="p"){
      const pc = paraComments(chId,i);
      return `<p class="para" data-p="${i}">${b.v}<span class="pchip ${pc.length?'has':''}" data-para="${i}">${pc.length||'+'}</span></p>`;
    }
    return "";
  }).join("");
}
function readerNavButtons(ch, story, index) {
  const prev = story.chapters[index-1];
  const next = story.chapters[index+1];
  
  const prevAct = prev ? (isReadable(chapterResolved(prev)) ? `data-read="${prev.id}"` : `data-lock="${prev.id}"`) : 'disabled';
  const nextAct = next ? (isReadable(chapterResolved(next)) ? `data-read="${next.id}"` : `data-lock="${next.id}"`) : 'disabled';
  
  return `
    <div class="reader-nav-buttons" style="display:flex; flex-wrap:wrap; justify-content:center; align-items:center; gap:12px; margin: 24px 0 32px; width:100%;">
      <button class="btn sm ghost" ${prevAct} style="display:inline-flex; align-items:center; gap:6px; min-width:105px; justify-content:center; padding: 8px 16px; font-size:0.8rem; border-radius:8px; border:1px solid var(--read-border, var(--border)); background:var(--read-card, var(--surface)); color:var(--read-fg, var(--text)); ${!prev ? 'opacity:0.3; pointer-events:none;' : ''}">
        ${I.chevL} Previous
      </button>
      <button class="btn sm ghost" data-nav="/story/${story.slug}" style="display:inline-flex; align-items:center; gap:6px; min-width:105px; justify-content:center; padding: 8px 16px; font-size:0.8rem; border-radius:8px; border:1px solid var(--read-border, var(--border)); background:var(--read-card, var(--surface)); color:var(--read-fg, var(--text));">
        ${I.book} Book Hub
      </button>
      <button class="btn sm ghost" data-act="share-chapter" data-chapter-id="${ch.id}" style="display:inline-flex; align-items:center; gap:6px; min-width:105px; justify-content:center; padding: 8px 16px; font-size:0.8rem; border-radius:8px; border:1px solid var(--read-border, var(--border)); background:var(--read-card, var(--surface)); color:var(--read-fg, var(--text));">
        ${I.share} Share
      </button>
      <button class="btn sm ghost" ${nextAct} style="display:inline-flex; align-items:center; gap:6px; min-width:105px; justify-content:center; padding: 8px 16px; font-size:0.8rem; border-radius:8px; border:1px solid var(--read-border, var(--border)); background:var(--read-card, var(--surface)); color:var(--read-fg, var(--text)); ${!next ? 'opacity:0.3; pointer-events:none;' : ''}">
        Next ${I.chevR}
      </button>
    </div>
  `;
}
function readerFull(ch, story, index, r){
  const st=store.settings;
  const themeClass=`theme-${normalizeReaderTheme(st.readerTheme)}`;
  if (typeof loadChapterCommunity === "function" && !(communityState.commentsLoaded[ch.id] && communityState.reactionsLoaded[ch.id])) {
    loadChapterCommunity(ch.id).then(ok => { if (ok && currentChapter?.ch?.id === ch.id) renderReaderOnly(); });
  }
  const blocks = ch.content || ch.preview || (ch.excerpt ? [{t:"p",v:ch.excerpt}] : [{t:"p",v:"The full text of this chapter will appear here once it is published."}]);
  const next = story.chapters[index+1];
  const nr = next?chapterResolved(next):null;
  const statsSpan = isAdmin() ? ` &middot; <span class="admin-stats" style="color:var(--accent); font-weight:bold; display:inline-flex; align-items:center; gap:4px;"><span style="display:inline-flex; width:14px; height:14px;">${I.eye}</span> ${ch.views || 0} views</span>` : '';
  const matureBadge = ch.is_nsfw ? ` <span class="badge mature" style="background:color-mix(in srgb, var(--read-mature, #fb7185) 12%, transparent); color:var(--read-mature, #fb7185); border:1px solid color-mix(in srgb, var(--read-mature, #fb7185) 30%, transparent); font-size:0.68rem; padding:2px 8px; border-radius:12px; vertical-align:middle; margin-left:6px;">18+ Mature</span>` : '';
  return readerShell(themeClass, `
    <h1 class="ch-title">${esc(ch.title)}${matureBadge}</h1>
    <div class="ch-by">${esc(story.title)} &middot; ${ch.wordCount || (ch.readTime * 220)} words &middot; ${r.isEarly?'Early access until '+fmtDate(ch.publicDate):'Unlocked'}${statsSpan}</div>
    ${ch.arc?`<div class="faint" style="font-size:.72rem;text-transform:uppercase;letter-spacing:.12em;margin-bottom:24px">${esc(ch.arc)}</div>`:""}
    
    ${readerNavButtons(ch, story, index)}
    
    <div class="prose" id="prose">${renderBlocks(blocks, ch.id, ch)}</div>
    
    ${readerNavButtons(ch, story, index)}
    
    ${endOfChapter(ch, story, next, nr)}
    ${commentsBlock(ch.id)}
  `);
}
function readerExternalChapter(ch, story, index, r){
  const st=store.settings;
  const themeClass=`theme-${normalizeReaderTheme(st.readerTheme)}`;
  const url = ch.external_url || (typeof readerExternalUrl === "function" ? readerExternalUrl("") : "");
  return readerShell(themeClass, `
    <div class="locked-fallback" style="${storyAccentVars(story)};min-height:auto;padding:70px 18px 90px">
      <div class="emblem" style="width:84px;height:84px">${I.external || I.lock}</div>
      <h1>${esc(ch.title)}</h1>
      <div class="sub">${esc(story.title)}</div>
      <div class="card" style="max-width:520px;margin:0 auto 18px;text-align:left">
        <div class="ax early" style="font-size:1rem;margin-bottom:8px"><span class="ic" style="width:20px;height:20px">${I.alert}</span>External-only chapter</div>
        <p class="muted" style="font-size:.9rem;margin:0 0 8px">This chapter is marked NSFW/external and is not rendered in the member reader. Use the author-provided external link to continue.</p>
        <p class="faint" style="font-size:.76rem;margin:0">Access state is still tracked here, but local chapter content is intentionally withheld.</p>
      </div>
      <div class="col-flex" style="gap:9px;max-width:360px;margin:0 auto">
        ${url ? `<a class="btn story block" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${I.external || ""}Open external chapter</a>` : `<button class="btn story block" disabled>${I.alert}External URL missing</button>`}
        <button class="btn ghost block" data-act="share-chapter" data-chapter-id="${ch.id}">${I.share}Share direct link</button>
        <button class="btn ghost" data-nav="/story/${story.slug}">${I.book}Back to book</button>
      </div>
    </div>
  `);
}
function readerPreview(ch, story, index, r){
  const st=store.settings;
  const themeClass=`theme-${normalizeReaderTheme(st.readerTheme)}`;
  const tierLabel = ch.required_tier_name || ch.tier || "Subscriber access";
  return readerShell(themeClass, `
    <div class="badge preview" style="margin-bottom:14px">${I.eye}Preview</div>
    <h1 class="ch-title">${esc(typeof formatChapterHeading === "function" ? formatChapterHeading(ch) : ch.title)}</h1>
    <div class="ch-by">${esc(story.title)} &middot; preview &middot; Requires ${esc(tierLabel)} or higher</div>
    
    ${readerNavButtons(ch, story, index)}
    
    <div class="prose" id="prose">${renderBlocks(ch.preview||[], ch.id, ch)}</div>
    
    <div class="preview-wall" style="${storyAccentVars(story)}">
      <div class="top"></div>
      <div class="inner">
        <h3>You've reached the end of the preview</h3>
        <p>Unlock the full chapter — and ${countReadable()} others — to continue ${esc(story.title)}. The complete text loads only after access is verified; nothing is hidden behind a blur.</p>
        <div class="col-flex" style="gap:9px;max-width:340px;margin:0 auto">
          <button class="btn story block" data-lock="${ch.id}">${I.lockOpen}Unlock with ${esc(tierLabel)}</button>
          <button class="btn ghost block" data-sheet="redeem">${I.key}Redeem an access key</button>
          ${ch.publicDate?`<div class="faint" style="font-size:.76rem">Or wait for the public release on <b style="color:var(--read-fg, var(--text))">${fmtDate(ch.publicDate)}</b> (in ${daysUntil(ch.publicDate)} days).</div>`:""}
        </div>
      </div>
    </div>
    
    ${readerNavButtons(ch, story, index)}
  `);
}
function renderUnlockCountdownPanel(ch){
  if (typeof chapterUnlockCountdown !== "function") return "";
  const cd = chapterUnlockCountdown(ch);
  if (!cd) return "";
  const pill = renderUnlockCountdownPill(ch);
  const sub = cd.personal
    ? `Scheduled for ${cd.localDateTime} in your local time.`
    : `Scheduled to open for ${cd.targetTierName} on ${cd.localDateTime}.`;
  return `<div class="unlock-countdown-panel ${cd.personal ? "is-personal" : "is-info"}">
    <div class="unlock-countdown-panel-head">${pill}</div>
    <p class="faint" style="font-size:.78rem;margin:6px 0 0">${esc(sub)}</p>
  </div>`;
}
function readerLocked(ch, story, index, r){
  const isMatureCodeGate = ch.access_state_backend === "locked_mature_code" || ch.required_tier_slug === "webnovel-pass";
  const heading = typeof formatChapterHeading === "function" ? formatChapterHeading(ch) : ch.title;
  const countdownPanel = renderUnlockCountdownPanel(ch);
  if (ch.is_nsfw && !ch.required_tier_id && !isMatureCodeGate && !isReadable(r)) {
    return `<div class="locked-fallback"><h2>${esc(heading)}</h2><p class="muted">${esc(reasonFor(ch,r))}</p>
      <button class="btn ghost" data-nav="/story/${esc(story.slug)}" data-act="close-sheet">Back to book</button></div>`;
  }
  if (isMatureCodeGate) {
    return `<div class="locked-fallback" style="${storyAccentVars(story)}">
      <div class="emblem" style="width:84px;height:84px">${I.key}</div>
      <h1>${esc(heading)}</h1>
      <div class="sub">${esc(story.title)}</div>
      <div class="card" style="max-width:460px;margin:0 auto 18px;text-align:left">
        <div class="ax locked" style="font-size:1rem;margin-bottom:8px"><span class="ic" style="width:20px;height:20px">${I.lock}</span>Mature Access Pass required</div>
        <p class="muted" style="font-size:.9rem;margin:0 0 6px">${esc(reasonFor(ch,r))}</p>
        <p class="faint" style="font-size:.76rem;margin:0">Sign in to redeem a lifetime Mature Access Pass code or connect an active paid subscription.</p>
      </div>
      ${countdownPanel}
      <div class="col-flex" style="gap:9px;max-width:340px;margin:0 auto">
        <button class="btn story block" data-act="open-membership">${I.vault}Subscribe</button>
        <button class="btn ghost block" data-act="redeem-access-code" data-chapter-id="${esc(ch.id)}">${I.key}Redeem Access Code</button>
        <button class="btn ghost block" data-act="share-chapter" data-chapter-id="${esc(ch.id)}">${I.share}Share direct link</button>
        <button class="btn ghost" data-nav="/story/${esc(story.slug)}">${I.book}Back to book</button>
      </div>
    </div>`;
  }
  const tierHeading = ch.required_tier_name && ch.required_tier_name !== "Public"
    ? `Requires ${ch.required_tier_name} or higher`
    : accessTag(r)[1];
  return `<div class="locked-fallback" style="${storyAccentVars(story)}">
    <div class="emblem" style="width:84px;height:84px">${r.state==='expired'?I.lockOpen:r.state==='pending'?I.sync:r.state==='key'?I.key:I.lock}</div>
    <h1>${esc(heading)}</h1>
    <div class="sub">${esc(story.title)}</div>
    <div class="card" style="max-width:420px;margin:0 auto 18px;text-align:left">
      <div class="ax ${accessTag(r)[0]}" style="font-size:1rem;margin-bottom:8px"><span class="ic" style="width:20px;height:20px">${accessTag(r)[2]}</span>${esc(tierHeading)}</div>
      <p class="muted" style="font-size:.86rem;margin:0 0 4px">${esc(reasonFor(ch,r))}</p>
      <p class="faint" style="font-size:.76rem;margin:0">The full text for this chapter is never sent to your browser until access is verified server-side.</p>
    </div>
    ${countdownPanel}
    <div class="col-flex" style="gap:9px;max-width:340px;margin:0 auto">
      ${ch.state==='preview'?`<button class="btn story block" data-preview="${ch.id}">${I.eye}Read the preview</button>`:""}
      <button class="btn ${ch.state==='preview'?'ghost':'story'} block" data-lock="${ch.id}">${I.lockOpen}${r.state==='expired'?'Renew subscription':'Unlock options'}</button>
      <button class="btn ghost block" data-act="share-chapter" data-chapter-id="${ch.id}">${I.share}Share direct link</button>
      <button class="btn ghost block" data-act="expected-access">${I.help}Expected this to be unlocked?</button>
      <button class="btn ghost" data-nav="/story/${story.slug}">${I.book}Back to book</button>
    </div>
  </div>`;
}
function endOfChapter(ch, story, next, nr){
  const st=store.settings;
  const reac = REACTIONS; const mine = store.reactions[ch.id]?.picked;
  const counts = store.reactions[ch.id]?.counts || {};
  return `<div class="eoc">
    <div class="done"><div class="orn">✦</div><p>Chapter complete</p></div>
    ${st.showReactions?`<div class="faint center" style="font-size:.74rem;margin-bottom:10px">How did this chapter land?</div>
    <div class="reactions">${reac.map(rk=>{const n=counts[rk.k]||0;return `<button class="react ${mine===rk.k?'picked':''}" data-react="${rk.k}"><span class="e">${rk.e}</span><span class="n">${n}</span></button>`;}).join("")}</div>`:""}
    <div class="between" style="max-width:420px;margin:0 auto 18px">
      <button class="btn sm ghost" data-act="reader-bookmark">${I.bookmark}Bookmark</button>
      <button class="btn sm ghost" data-act="reader-savequote">${I.quote}Save quote</button>
      <button class="btn sm ghost" data-act="reader-markread">${store.readMarked[ch.id]?I.check:'✓'}Mark read</button>
    </div>
    <div class="card tinted" style="max-width:440px;margin:0 auto">
      ${next?`<div class="between"><div style="min-width:0"><div class="faint" style="font-size:.7rem;text-transform:uppercase;letter-spacing:.1em">Next chapter</div><div style="font-family:var(--serif);font-weight:600;margin-top:2px">${esc(next.title)}</div><div class="faint" style="font-size:.74rem;margin-top:2px">${axInline(nr)} &middot; ${next.wordCount || (next.readTime * 220)} words</div></div>${isReadable(nr)?`<button class="btn sm story" data-read="${next.id}">${I.play}Read</button>`:`<button class="btn sm" data-lock="${next.id}">${accessTag(nr)[3]}</button>`}</div>`
      :`<div class="center"><div class="faint" style="font-size:.74rem">You've reached the latest chapter.</div><button class="btn sm" data-nav="/story/${story.slug}" style="margin-top:8px">${I.book}Back to book</button></div>`}
    </div>
  </div>`;
}
const REACTIONS=[{k:"heart",e:"❤️",l:"Love"},{k:"gasp",e:"😮",l:"Gasp"},{k:"theory",e:"💡",l:"Theory"},{k:"tear",e:"😢",l:"Tears"},{k:"next",e:"🔥",l:"Need next"}];
const REACTION_SEED={};

function commentsBlock(chId){
  const all = store.comments[chId] || [];
  const loaded = typeof communityState !== "undefined" && !!communityState.commentsLoaded[chId];
  const signedIn = !!authState.user;
  const label = signedIn ? accountLabel() : "";
  const countLabel = loaded ? `${all.length} total` : "Loading…";
  const listHtml = all.length
    ? all.slice().reverse().map(c=>commentHTML(c)).join("")
    : (loaded
      ? `<p class="faint" style="font-size:.82rem">Be the first to leave a note.</p>`
      : `<p class="faint" style="font-size:.82rem">Loading reader notes…</p>`);
  return `<div class="comments" id="cmtblock">
    <div class="section-head"><h2>Reader notes</h2><span class="faint" style="font-size:.74rem">${countLabel}</span></div>
    ${signedIn
      ? `<form class="cmt-form" data-cmt-form="${chId}"><div class="comment-as">Posting as <b>${esc(label)}</b></div><input name="text" placeholder="Add a note about this chapter…" required><button class="btn sm story" type="submit">${I.msg}Post</button></form>`
      : `<div class="cmt-guest-bar"><span class="faint">Reading public notes &middot; sign in to post</span><button class="btn sm story" data-sheet="persona">${I.user}Sign in</button></div>`}
    <div>${listHtml}</div>
  </div>`;
}
function commentHTML(c){
  const paraTag = typeof c.para === "number" && c.para > 0
    ? ` <span class="faint" style="font-size:.7rem;margin-left:4px">¶${c.para}</span>`
    : "";
  return `<div class="cmt"><div class="ava" style="background:${c.color||'var(--accent)'}">${esc((c.name||"R").slice(0,1).toUpperCase())}</div><div class="body"><div class="who">${esc(c.name||"Reader")}${paraTag} <time>${esc(c.time||"just now")}</time></div><p>${esc(c.text)}</p></div></div>`;
}

/* ============ RECAP ============ */
VIEWS.recap = function(){
  const s=bySlug(route.params.slug); if(!s) return notFound("Story"); setStoryAccent(s);
  if (!s.chapters.length) return `<div class="reader-workspace" style="${storyAccentVars(s)}">${storySubnav(s, "recap")}${readerPageHeading("Story Recap","Revisit the premise without reading ahead.")}${readerEmptyState("info","No recap yet","Publish chapters first, then the recap page will have chapter context.")}</div>`;
  return `<div class="reader-workspace" style="${storyAccentVars(s)}">
    ${storySubnav(s, "recap")}
    ${readerPageHeading("Story Recap","Revisit the premise without reading ahead.",`<button class="btn story" data-read="${esc(s.chapters[0].id)}">${I.play}Start / continue reading</button>`)}
    <div class="reader-support-grid">
      <section class="reader-panel story-synopsis-panel">
        <div class="rh-kicker">Spoiler-free premise</div>
        <h2>${esc(s.title)}</h2>
        ${formatStorySynopsis(s.recapSafe || s.premise || "No public recap has been written yet.")}
      </section>
      <section class="reader-panel">
        <div class="rh-kicker">Archive status</div>
        <h2>No detailed recap yet</h2>
        <p class="reader-note">A chapter-by-chapter recap is not available for this story. You can browse the full chapter index to return to where you left off.</p>
        <a class="reader-text-link" href="#/story/${esc(s.slug)}/chapters" data-nav="/story/${esc(s.slug)}/chapters">Open chapter catalog ${I.chevR}</a>
      </section>
    </div>
  </div>`;
};

/* ============ EXTRAS ============ */
VIEWS.extras = function(){
  const s=bySlug(route.params.slug); if(!s) return notFound("Story"); setStoryAccent(s);
  return `<div class="reader-workspace" style="${storyAccentVars(s)}">
    ${storySubnav(s, "extras")}
    ${readerPageHeading("Bonus Materials","Author notes, deleted scenes, lore, and art posted for this story.",`<a class="btn ghost" href="#/gallery/${esc(s.slug)}" data-nav="/gallery/${esc(s.slug)}">${I.spark}Open visual archive</a>`)}
    ${readerEmptyState("spark","No extras yet","No bonus materials are available for this story.",`<a class="btn ghost" href="#/gallery/${esc(s.slug)}" data-nav="/gallery/${esc(s.slug)}">${I.spark}Explore character gallery</a>`)}
  </div>`;
};

/* ============ STORY UPDATES ============ */
VIEWS.storyUpdates = function(){
  const s=bySlug(route.params.slug); if(!s) return notFound("Story"); setStoryAccent(s);
  const items=D.UPDATES.filter(u=>u.story===s.id || u.story===s.slug);
  return `<div class="reader-workspace" style="${storyAccentVars(s)}">
    ${storySubnav(s, "updates")}
    ${readerPageHeading("Story Updates",`Releases and archive notes for ${s.title}.`,`<a class="btn ghost" href="#/updates" data-nav="/updates">All site updates ${I.chevR}</a>`)}
    ${items.length ? `<div class="rh-chapter-grid rh-updates-grid">${items.map(curatedUpdateCard).join("")}</div>` : readerEmptyState("feed","No story updates yet","Updates will appear when this story has release activity.")}
  </div>`;
};

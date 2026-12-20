/* ==========================================================================
   Live Reader Full-Bleed Cinematic Carousel Prototype (embed-reader.js)
   Read-only Supabase integration:
   - Fetches real published story + free SFW chapters (get_chapter_catalog / get_reader_chapter)
   - Fetches real media posts (get_media_post_feed + MediaStorage.signFeed)
   - Fetches real media post comments read-only (get_media_post_comments)
   - Fetches real published gallery images (character_gallery_images)
   - Interleaves 3 live carousels naturally inside the real chapter prose
   - Zero production writes (likes/upvotes/comments stay strictly local!)
   - Zero mock DB fallbacks (honest error/empty banner on failure)
   ========================================================================== */
(function () {
  "use strict";

  const PREFERRED_POST_ID = "f4582527-b27f-47d9-8a3a-7d516ddff04b"; // Jill X Trilobite (public SFW + video + teasers + multi-para note)

  const ICONS = {
    plate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><circle cx="8.5" cy="9.5" r="1.5"></circle><path d="m21 15-4.5-4.5L7 20"></path></svg>',
    gallery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5"></rect><rect x="13" y="3" width="8" height="8" rx="1.5"></rect><rect x="3" y="13" width="8" height="8" rx="1.5"></rect><rect x="13" y="13" width="8" height="8" rx="1.5"></rect></svg>',
    chevL: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>',
    chevR: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"></circle><circle cx="12" cy="12" r="1.7"></circle><circle cx="19" cy="12" r="1.7"></circle></svg>',
    chevD: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>',
    chevU: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>',
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>',
    inspect: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><polyline points="21 3 21 9 15 9"></polyline></svg>',
    arrowUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>'
  };

  /* ---------- State ---------- */
  const state = {
    client: null,
    sessionUser: null,
    story: null,
    freeChapters: [],
    selectedChapterId: null,
    chapterBlocks: [],
    chapterMeta: null,
    mediaPosts: [],
    selectedPostId: null,
    galleryRows: [],
    embeds: {}, // keyed by "plate-01", "gallery-01", "plate-03"
    activeIndexes: { "plate-01": 0, "gallery-01": 0, "plate-03": 0 },
    expandedNotes: new Set(),
    commentsByPost: {},
    localLikes: {},
    localUpvotes: {},
    theme: "dark",
    guestBlur: false,
    showNsfw: false,
    simulateOmit: false,
    ttlSeconds: 600,
    drawerPostId: null,
    drawerDrafts: {},
    lightbox: { open: false, embedId: null, index: 0, zoomed: false },
    activeVideoEl: null,
    activeVideoEmbedId: null,
    observer: null
  };

  const scrollTimers = new Map();
  const isProgrammaticScroll = new Map();

  /* ---------- Utilities ---------- */
  const $ = (id) => document.getElementById(id);

  function esc(val) {
    return String(val ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);
  }

  function safeUrl(val) {
    return /^(https?:\/\/|blob:)/i.test(String(val || "")) ? String(val) : "";
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function fmtShortDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function showToast(msg) {
    const el = $("cme-toast");
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("is-visible"), 2600);
  }

  function renderErrorBanner(msg) {
    $("ch-head").hidden = true;
    $("reader-nav-buttons").hidden = true;
    $("chapter-comments").hidden = true;
    $("prose").innerHTML = `<div class="cme-error-banner" role="alert">${esc(msg)}</div>`;
    $("renewal-global-status").textContent = "DB error";
  }

  function isR18GalleryRow(row) {
    const tags = Array.isArray(row?.image_tags) ? row.image_tags : [];
    return tags.some((t) => /^(r18|nsfw|18\+|mature|explicit|adult)$/i.test(String(t || "").trim()));
  }

  /* ---------- Chapter HTML/Text Parser (Matches js/subscription/backend.js) ---------- */
  function mergeConsecutiveSystemBlocks(blocks) {
    const out = [];
    for (const b of blocks) {
      const prev = out[out.length - 1];
      if (b.t === "system" && prev && prev.t === "system") {
        prev.v = prev.v + "<br>" + b.v;
        if (b.variant === "caption") prev.variant = "caption";
      } else {
        out.push(Object.assign({}, b));
      }
    }
    return out;
  }

  function parseChapterContent(rawValue) {
    const raw = String(rawValue || "").trim();
    if (!raw) return [];
    const cleaned = raw.replace(/<!--([\s\S]*?)-->/g, "");
    if (/<\/?(p|div|br|hr|h[1-6]|li|blockquote|a|img)\b/i.test(cleaned)) {
      const box = document.createElement("div");
      box.innerHTML = cleaned;
      box.querySelectorAll("script,style,iframe,object,embed,link,meta,.chapter-media-embed").forEach((n) => n.remove());
      box.querySelectorAll(".sys-soft-break").forEach((n) => n.replaceWith(document.createElement("br")));
      box.querySelectorAll("*").forEach((node) => {
        if (!["P","DIV","BR","STRONG","B","EM","I","BLOCKQUOTE","H2","H3","H4","HR","UL","OL","LI","A","IMG","SPAN","U","S","SUB","SUP","PRE","CODE"].includes(node.tagName)) {
          const frag = document.createDocumentFragment();
          while (node.firstChild) frag.appendChild(node.firstChild);
          node.replaceWith(frag);
          return;
        }
        const isSys = node.tagName === "DIV" && node.classList.contains("sys-msg-box");
        const isBracket = ["P","DIV"].includes(node.tagName) && /^\[[\s\S]+\]$/.test((node.textContent || "").trim());
        [...node.attributes].forEach((attr) => {
          const nm = attr.name.toLowerCase();
          if (node.tagName === "A" && ["href","target","rel"].includes(nm)) return;
          if (node.tagName === "IMG" && nm === "src") return;
          node.removeAttribute(attr.name);
        });
        if (isSys || isBracket) node.dataset.systemMessage = "true";
      });
      const blocks = Array.from(box.children).map((node) => {
        if (node.tagName === "HR") return { t: "scene" };
        if (["P","DIV"].includes(node.tagName) && /^-{2,3}$/.test((node.textContent || "").replace(/\u00a0/g, " ").trim())) return { t: "scene" };
        if (node.dataset.systemMessage === "true") {
          const txt = (node.textContent || "").trim();
          const m = txt.match(/^\[([\s\S]+)\]$/);
          const html = m ? esc(m[1].trim()).replace(/\n/g, "<br>") : (node.innerHTML || esc(txt));
          return { t: "system", v: html, variant: node.querySelector("a[href]") ? "caption" : "" };
        }
        if (["H2","H3","H4"].includes(node.tagName)) return { t: "html", tag: node.tagName.toLowerCase(), v: node.innerHTML };
        if (node.tagName === "BLOCKQUOTE") return { t: "html", tag: "blockquote", v: node.innerHTML };
        if (["P","DIV"].includes(node.tagName)) return { t: "p", v: node.innerHTML || esc(node.textContent || "") };
        return null;
      }).filter((b) => b && (b.t === "scene" || String(b.v || "").replace(/<br\s*\/?>/gi, "").trim()));
      return mergeConsecutiveSystemBlocks(blocks);
    }

    // Plain-text chapters (like Chapters 1-5)
    const parts = cleaned.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    return mergeConsecutiveSystemBlocks(parts.map((part) => {
      if (/^[-*_]{2,3}$/.test(part)) return { t: "scene" };
      const m = part.match(/^\[([\s\S]+)\]$/);
      if (m) return { t: "system", v: esc(m[1].trim()).replace(/\n/g, "<br>"), variant: "" };
      return { t: "p", v: esc(part).replace(/\n/g, "<br>") };
    }));
  }

  /* ---------- Build Live Embed Objects ---------- */
  function buildLiveEmbeds() {
    const embeds = {};

    // Embed 1: Selected real Media Post
    const post = state.mediaPosts.find((p) => p.id === state.selectedPostId) || state.mediaPosts[0] || null;
    if (post) {
      const items = (post.items || []).map((it, idx) => ({
        id: it.id || `mp-${idx}`,
        title: it.media_type === "video"
          ? `${post.title} · Video ${idx + 1}`
          : `${post.title} · Plate ${idx + 1}`,
        media_type: it.media_type === "video" ? "video" : "image",
        src: safeUrl(it.media_url),
        poster: safeUrl(it.poster_url),
        blur_thumb: safeUrl(it.blur_thumb_url),
        duration: Number(it.duration_seconds) || 0,
        width: Number(it.width) || 0,
        height: Number(it.height) || 0,
        content_label: it.content_label || (post.is_nsfw ? "nsfw" : "sfw"),
        studio_audience: it.studio_audience || "public",
        server_locked: Boolean(it.locked) || !it.media_url,
        desc: post.title
      }));

      const localLike = state.localLikes[post.id] || {
        liked: Boolean(post.liked),
        count: Number(post.like_count ?? post.likes ?? 0)
      };

      // Land cleanly on first unlocked public/SFW slide (or index 1 if all unlocked)
      let defaultIdx = items.findIndex((it) => !it.server_locked && it.content_label === "sfw");
      if (defaultIdx < 0) defaultIdx = items.findIndex((it) => !it.server_locked);
      if (defaultIdx < 0) defaultIdx = 0;

      embeds["plate-01"] = {
        id: "plate-01",
        postId: post.id,
        kind: "media_post",
        label: "Author's Visual Note",
        sublabel: post.title,
        postTitle: post.title,
        caption: String(post.caption || "").trim(),
        date: fmtShortDate(post.created_at || post.updated_at),
        liked: localLike.liked,
        likes: localLike.count,
        likePending: false,
        defaultIdx,
        items
      };
      if (state.activeIndexes["plate-01"] >= items.length || !buildLiveEmbeds._hydratedPostId || buildLiveEmbeds._hydratedPostId !== post.id) {
        state.activeIndexes["plate-01"] = defaultIdx;
        buildLiveEmbeds._hydratedPostId = post.id;
      }
    }

    // Embed 2: Real Published Gallery Collection (up to 8 images)
    const gallerySlice = state.galleryRows.slice(0, 8);
    if (gallerySlice.length) {
      const charName = gallerySlice[0]?.characters?.name || "Gallery";
      const localUp = state.localUpvotes["gallery-01"] || { upvoted: false, count: 0 };
      embeds["gallery-01"] = {
        id: "gallery-01",
        kind: "gallery",
        label: charName,
        sublabel: "",
        caption: "",
        upvoted: localUp.upvoted,
        upvotes: localUp.count,
        items: gallerySlice.map((row) => ({
          id: row.id,
          caption: String(row.caption || "").trim(),
          title: String(row.caption || "").trim() || charName,
          media_type: "image",
          src: safeUrl(row.image_url),
          poster: "",
          blur_thumb: "",
          duration: 0,
          width: 0,
          height: 0,
          content_label: isR18GalleryRow(row) ? "nsfw" : "sfw",
          studio_audience: "public",
          server_locked: false,
          desc: row.caption || (Array.isArray(row.image_tags) && row.image_tags.length ? row.image_tags.join(", ") : charName)
        }))
      };
      if (state.activeIndexes["gallery-01"] >= gallerySlice.length) state.activeIndexes["gallery-01"] = 0;
    }

    // Embed 3: Real Single Hero Plate (pick a distinct image from the gallery pool, SFW preferred)
    const singleCandidate = state.galleryRows.slice(8).find((r) => !isR18GalleryRow(r)) || state.galleryRows[gallerySlice.length] || state.galleryRows[0] || null;
    if (singleCandidate) {
      const cName = singleCandidate?.characters?.name || "Featured Plate";
      embeds["plate-03"] = {
        id: "plate-03",
        kind: "gallery",
        label: cName,
        sublabel: "",
        caption: "",
        upvoted: Boolean(state.localUpvotes["plate-03"]?.upvoted),
        upvotes: Number(state.localUpvotes["plate-03"]?.count || 0),
        items: [{
          id: singleCandidate.id,
          caption: String(singleCandidate.caption || "").trim(),
          title: String(singleCandidate.caption || "").trim() || cName,
          media_type: "image",
          src: safeUrl(singleCandidate.image_url),
          poster: "",
          blur_thumb: "",
          duration: 0,
          width: 0,
          height: 0,
          content_label: isR18GalleryRow(singleCandidate) ? "nsfw" : "sfw",
          studio_audience: "public",
          server_locked: false,
          desc: singleCandidate.caption || cName
        }]
      };
      state.activeIndexes["plate-03"] = 0;
    }

    state.embeds = embeds;
  }

  /* ---------- Access Gating (Real Server Lock + Client Preview Toggles) ---------- */
  function getItemAccess(item, embed) {
    // 1. Server denied original URL (fail-closed!)
    if (item.server_locked || !item.src) {
      return {
        locked: true,
        kind: item.blur_thumb ? "blur_teaser" : "hard_lock",
        title: item.blur_thumb ? "Member Plate Locked" : "Protected Member Vault",
        reason: item.blur_thumb
          ? "Original high-res file is withheld by Supabase RLS for this session. Showing signed blurred teaser."
          : "Original file and preview are withheld by Supabase RLS for this session.",
        displaySrc: item.blur_thumb || "",
        isServerLocked: true
      };
    }
    // 2. Simulate Guest Blur preview toggle
    if (state.guestBlur && (item.studio_audience === "paid" || item.content_label !== "sfw")) {
      return {
        locked: true,
        kind: item.content_label === "nsfw-extreme" && !item.blur_thumb ? "hard_lock" : "blur_teaser",
        title: item.studio_audience === "paid" ? "Preview: Paid Member Gate" : "Preview: Mature Blur",
        reason: "Guest Blur simulation is active. Turn off Guest Blur to view the live unlocked file.",
        displaySrc: item.blur_thumb || item.poster || item.src,
        isServerLocked: false
      };
    }
    // 3. Respect Show NSFW toggle on unlocked mature items
    if (item.content_label !== "sfw" && !state.showNsfw) {
      return {
        locked: true,
        kind: "blur_teaser",
        title: "Mature Plate Blurred",
        reason: "Enable Show NSFW in the bar above to reveal this unlocked mature item.",
        displaySrc: item.poster || item.src,
        isServerLocked: false
      };
    }
    return {
      locked: false,
      kind: "open",
      title: "",
      reason: "",
      displaySrc: item.media_type === "video" ? (item.poster || "") : item.src,
      isServerLocked: false
    };
  }

  /* ---------- Video Playback Controls ---------- */
  function pauseActiveVideo(reason) {
    const v = state.activeVideoEl;
    if (!v || v.paused) return;
    v.pause();
    if (reason === "offscreen") {
      showToast("Video paused automatically (scrolled out of view)");
    }
  }

  function wireRealVideo(slideEl, videoEl) {
    const btnCenter = slideEl.querySelector(".cme-video-center-play");
    const btnHud = slideEl.querySelector(".cme-video-btn");
    const scrub = slideEl.querySelector(".cme-video-scrub");
    const fill = slideEl.querySelector(".cme-video-scrub-fill");
    const timeEl = slideEl.querySelector(".cme-video-time");
    const embedId = slideEl.closest(".cme-carousel")?.dataset.carouselId || "";

    function syncPlayState() {
      const playing = !videoEl.paused && !videoEl.ended;
      slideEl.classList.toggle("is-playing", playing);
      if (btnHud) btnHud.innerHTML = playing ? ICONS.pause : ICONS.play;
      if (playing) {
        if (state.activeVideoEl && state.activeVideoEl !== videoEl) {
          state.activeVideoEl.pause();
        }
        state.activeVideoEl = videoEl;
        state.activeVideoEmbedId = embedId;
      } else if (state.activeVideoEl === videoEl) {
        state.activeVideoEl = null;
        state.activeVideoEmbedId = null;
      }
    }

    function toggle() {
      if (videoEl.paused || videoEl.ended) {
        videoEl.play().catch(() => showToast("Playback blocked by browser autoplay policy"));
      } else {
        videoEl.pause();
      }
    }

    btnCenter?.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
    btnHud?.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
    videoEl.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
    videoEl.addEventListener("play", syncPlayState);
    videoEl.addEventListener("pause", syncPlayState);
    videoEl.addEventListener("ended", syncPlayState);
    videoEl.addEventListener("timeupdate", () => {
      const dur = videoEl.duration || Number(videoEl.dataset.duration) || 0;
      const cur = videoEl.currentTime || 0;
      if (fill && dur > 0) fill.style.width = `${Math.min(100, (cur / dur) * 100)}%`;
      if (timeEl) timeEl.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    });
    scrub?.addEventListener("click", (e) => {
      e.stopPropagation();
      const dur = videoEl.duration || Number(videoEl.dataset.duration) || 0;
      if (!dur) return;
      const rect = scrub.getBoundingClientRect();
      videoEl.currentTime = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * dur;
    });
  }

  /* ---------- Carousel HTML Builder ---------- */
  function clampRatio(w, h) {
    if (!w || !h || w <= 0 || h <= 0) return null;
    return Math.max(0.5, Math.min(2.4, w / h));
  }

  function closeAllMoreMenus() {
    document.querySelectorAll(".cme-more-menu.is-open").forEach((m) => m.classList.remove("is-open"));
    document.querySelectorAll("[data-more-toggle]").forEach((b) => b.setAttribute("aria-expanded", "false"));
  }

  function buildCarouselHTML(embed) {
    const isSingle = embed.items.length === 1;
    const activeIdx = Math.min(embed.items.length - 1, Math.max(0, state.activeIndexes[embed.id] || 0));
    const activeItem = embed.items[activeIdx];
    const isLongNote = embed.caption.length > 180;
    const isExpanded = state.expandedNotes.has(embed.id);

    const slidesHtml = embed.items.map((item, idx) => {
      const access = getItemAccess(item, embed);
      const ratio = clampRatio(item.width, item.height);
      const styleAttr = ratio ? ` style="aspect-ratio:${ratio.toFixed(4)}"` : "";
      const classes = [
        "cme-slide",
        idx === activeIdx ? "is-active" : "",
        access.locked ? (access.kind === "hard_lock" ? "is-hard-locked" : "is-blurred") : ""
      ].filter(Boolean).join(" ");

      let mediaInner = "";
      if (access.locked && !access.displaySrc) {
        mediaInner = `<div class="cme-hard-lock-plate" aria-hidden="true"></div>`;
      } else if (!access.locked && item.media_type === "video") {
        mediaInner = `
          <video class="cme-real-video" data-item-id="${esc(item.id)}" data-duration="${item.duration}" playsinline preload="metadata" ${item.poster ? `poster="${esc(item.poster)}"` : ""} src="${esc(item.src)}"></video>
          <span class="cme-slide-badge">${fmtTime(item.duration || 0)}</span>
          <button type="button" class="cme-video-center-play" aria-label="Play ${esc(item.title)}">${ICONS.play}</button>
          <div class="cme-video-hud">
            <button type="button" class="cme-video-btn" aria-label="Toggle playback">${ICONS.play}</button>
            <div class="cme-video-scrub" role="slider" aria-label="Seek video">
              <div class="cme-video-scrub-fill"></div>
            </div>
            <span class="cme-video-time">0:00 / ${fmtTime(item.duration || 0)}</span>
          </div>
        `;
      } else {
        const imgSrc = access.displaySrc;
        const badge = (!access.locked && item.content_label !== "sfw") ? `<span class="cme-slide-badge">R18</span>` : "";
        const loadMode = Math.abs(idx - activeIdx) <= 2 ? "eager" : "lazy";
        mediaInner = `
          ${imgSrc ? `<img class="cme-slide-img" data-item-id="${esc(item.id)}" src="${esc(imgSrc)}" alt="${esc(item.title)}" loading="${loadMode}" decoding="async" draggable="false">` : `<div class="cme-hard-lock-plate"></div>`}
          ${badge}
        `;
      }

      const lockOverlay = access.locked ? `
        <div class="cme-lock-overlay">
          <div class="cme-lock-icon">${ICONS.lock}</div>
          <p class="cme-lock-title">${esc(access.title)}</p>
          <p class="cme-lock-desc">${esc(access.reason)}</p>
          ${!access.isServerLocked
            ? (state.guestBlur
                ? `<button type="button" class="cme-lock-btn" data-disable-guest-blur="true">Exit Guest Blur</button>`
                : `<button type="button" class="cme-lock-btn" data-reveal-nsfw="true">Show NSFW</button>`)
            : ""}
        </div>
      ` : "";

      return `
        <div class="${classes}"${styleAttr} data-slide-index="${idx}" data-item-id="${esc(item.id)}" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${embed.items.length}">
          ${mediaInner}
          ${lockOverlay}
        </div>
      `;
    }).join("");

    const thumbsHtml = embed.items.map((item, idx) => {
      const access = getItemAccess(item, embed);
      const tSrc = access.locked ? access.displaySrc : (item.media_type === "video" ? (item.poster || "") : item.src);
      const tClasses = [
        "cme-thumb",
        idx === activeIdx ? "is-active" : "",
        access.locked ? (access.kind === "hard_lock" ? "is-locked" : "is-blurred") : ""
      ].filter(Boolean).join(" ");
      let overlay = "";
      if (access.locked) overlay = `<span class="cme-thumb-overlay">${ICONS.lock}</span>`;
      else if (item.media_type === "video") overlay = `<span class="cme-thumb-overlay">${ICONS.play}</span>`;

      return `
        <button type="button" class="${tClasses}" data-thumb-index="${idx}" aria-label="Slide ${idx + 1}" aria-current="${idx === activeIdx ? "true" : "false"}">
          ${tSrc ? `<img src="${esc(tSrc)}" alt="" loading="eager" decoding="async" draggable="false">` : `<span class="cme-thumb-lock-bg"></span>`}
          ${overlay}
        </button>
      `;
    }).join("");

    const noteHtml = embed.caption ? `
      <aside class="cme-note ${isLongNote && !isExpanded ? "is-clamped" : ""}" aria-label="Author’s Note">
        <div class="cme-note-bg" aria-hidden="true"></div>
        <div class="cme-note-frame" aria-hidden="true">
          <div class="cme-nf-row is-top">
            <span class="cme-nf-corner is-tl"></span>
            <span class="cme-nf-rail is-top"></span>
            <span class="cme-nf-crest is-top"></span>
            <span class="cme-nf-rail is-top"></span>
            <span class="cme-nf-corner is-tr"></span>
          </div>
          <div class="cme-nf-mid">
            <span class="cme-nf-side is-left"></span>
            <span class="cme-nf-side is-right"></span>
          </div>
          <div class="cme-nf-row is-bottom">
            <span class="cme-nf-corner is-bl"></span>
            <span class="cme-nf-rail is-bottom"></span>
            <span class="cme-nf-crest is-bottom"></span>
            <span class="cme-nf-rail is-bottom"></span>
            <span class="cme-nf-corner is-br"></span>
          </div>
        </div>
        <div class="cme-note-inner">
          <h4 class="cme-note-heading">Author’s Note</h4>
          <p class="cme-note-text">${esc(embed.caption)}</p>
          ${isLongNote ? `
            <button type="button" class="cme-note-toggle" data-toggle-note="${embed.id}" aria-expanded="${isExpanded}">
              <span>${isExpanded ? "Show less" : "Read more"}</span>
              ${isExpanded ? ICONS.chevU : ICONS.chevD}
            </button>
          ` : ""}
        </div>
      </aside>
    ` : "";

    const commentCount = embed.postId ? (state.commentsByPost[embed.postId]?.length || 0) : 0;
    const activeCaption = activeItem.caption ? `<span class="cme-slide-caption">${esc(activeItem.caption)}</span><span class="cme-meta-dot" aria-hidden="true">&middot;</span>` : "";

    const inlineControls = embed.kind === "gallery" ? `
      <span class="cme-more-wrap">
        <button type="button" class="cme-inline-btn" data-more-toggle="${embed.id}" aria-haspopup="menu" aria-expanded="false" aria-label="More options">${ICONS.more}</button>
        <div class="cme-more-menu" role="menu">
          <button type="button" role="menuitem" class="cme-more-item ${embed.upvoted ? "is-active" : ""}" data-upvote="${embed.id}">
            ${ICONS.arrowUp}<span>Upvote (${embed.upvotes})</span>
          </button>
          <button type="button" role="menuitem" class="cme-more-item" data-inspect="${embed.id}">
            ${ICONS.inspect}<span>Inspect fullscreen</span>
          </button>
        </div>
      </span>
    ` : `
      <span class="cme-meta-dot" aria-hidden="true">&middot;</span>
      <button type="button" class="cme-inline-btn ${embed.liked ? "is-liked" : ""}" data-like="${embed.id}" aria-pressed="${embed.liked}" aria-label="Like">
        ${ICONS.heart}<span>${embed.likes}</span>
      </button>
      <button type="button" class="cme-inline-btn" data-open-comments="${embed.id}" aria-label="Comments">
        ${ICONS.comment}<span>${commentCount}</span>
      </button>
      <span class="cme-more-wrap">
        <button type="button" class="cme-inline-btn" data-more-toggle="${embed.id}" aria-haspopup="menu" aria-expanded="false" aria-label="More options">${ICONS.more}</button>
        <div class="cme-more-menu" role="menu">
          <button type="button" role="menuitem" class="cme-more-item" data-inspect="${embed.id}">
            ${ICONS.inspect}<span>Inspect fullscreen</span>
          </button>
        </div>
      </span>
    `;

    return `
      <section class="cme-carousel ${isSingle ? "is-single" : ""}" data-carousel-id="${embed.id}" aria-label="${esc(embed.label)}">
        <div class="cme-label-row">
          <span class="cme-label-text">${esc(embed.label)}</span>
          ${embed.sublabel ? `<span class="cme-label-sub">&middot; ${esc(embed.sublabel)}</span>` : ""}
          <span class="cme-renew-dot" aria-live="polite">${ICONS.refresh}<span>Re-signing…</span></span>
        </div>

        <div class="cme-stage-wrap">
          <div class="cme-edge-fade is-left" aria-hidden="true"></div>
          <div class="cme-edge-fade is-right" aria-hidden="true"></div>

          <button type="button" class="cme-arrow is-prev" data-nav-dir="-1" aria-label="Previous slide" ${activeIdx <= 0 ? "disabled" : ""}>${ICONS.chevL}</button>
          <div class="cme-track" role="region" aria-label="${esc(embed.label)} slides">
            ${slidesHtml}
          </div>
          <button type="button" class="cme-arrow is-next" data-nav-dir="1" aria-label="Next slide" ${activeIdx >= embed.items.length - 1 ? "disabled" : ""}>${ICONS.chevR}</button>
        </div>

        <div class="cme-meta-bar">
          ${activeCaption}
          <span class="cme-counter">${activeIdx + 1} / ${embed.items.length}</span>
          ${inlineControls}
        </div>

        <div class="cme-thumbs-wrap">
          <div class="cme-thumbs" role="tablist" aria-label="Select slide">
            ${thumbsHtml}
          </div>
        </div>

        ${noteHtml}
      </section>
    `;
  }

  /* ---------- Dynamic Variable-Width Track Centering & Arrow Seam Sync ---------- */
  function syncTrackGeometry(carouselEl) {
    const track = carouselEl.querySelector(".cme-track");
    const slides = carouselEl.querySelectorAll(".cme-slide");
    if (!track || !slides.length) return;
    const isSingle = slides.length === 1;
    if (!isSingle) {
      const firstW = slides[0].offsetWidth || 320;
      const lastW = slides[slides.length - 1].offsetWidth || 320;
      const padL = Math.max(16, (track.clientWidth - firstW) / 2);
      const padR = Math.max(16, (track.clientWidth - lastW) / 2);
      track.style.paddingLeft = `${padL}px`;
      track.style.paddingRight = `${padR}px`;
    }
    const activeSlide = carouselEl.querySelector(".cme-slide.is-active") || slides[0];
    if (activeSlide && activeSlide.offsetWidth > 0) {
      carouselEl.style.setProperty("--cme-active-w", `${activeSlide.offsetWidth}px`);
    }
  }

  function scrollThumbIntoView(carouselEl, index, behavior = "smooth") {
    const strip = carouselEl.querySelector(".cme-thumbs");
    const thumb = carouselEl.querySelector(`.cme-thumb[data-thumb-index="${index}"]`);
    if (!strip || !thumb) return;
    const left = thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2;
    strip.scrollTo({ left: Math.max(0, left), behavior });
  }

  function scrollTrackToIndex(carouselEl, index, behavior = "smooth") {
    syncTrackGeometry(carouselEl);
    const track = carouselEl.querySelector(".cme-track");
    const slide = carouselEl.querySelector(`.cme-slide[data-slide-index="${index}"]`);
    if (!track || !slide) return;
    const targetLeft = slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2;
    const embedId = carouselEl.dataset.carouselId;
    isProgrammaticScroll.set(embedId, true);
    track.scrollTo({ left: Math.max(0, targetLeft), behavior });
    clearTimeout(scrollTimers.get(`prog-${embedId}`));
    scrollTimers.set(`prog-${embedId}`, setTimeout(() => isProgrammaticScroll.set(embedId, false), 420));
  }

  function syncActiveUI(embedId, newIdx) {
    const embed = state.embeds[embedId];
    const carouselEl = document.querySelector(`.cme-carousel[data-carousel-id="${embedId}"]`);
    if (!embed || !carouselEl) return;

    const prevIdx = state.activeIndexes[embedId];
    state.activeIndexes[embedId] = newIdx;
    closeAllMoreMenus();

    if (prevIdx !== newIdx && state.activeVideoEmbedId === embedId) {
      pauseActiveVideo("slide");
    }

    carouselEl.querySelectorAll(".cme-slide").forEach((s) => {
      s.classList.toggle("is-active", Number(s.dataset.slideIndex) === newIdx);
    });
    carouselEl.querySelectorAll(".cme-thumb").forEach((t) => {
      const act = Number(t.dataset.thumbIndex) === newIdx;
      t.classList.toggle("is-active", act);
      t.setAttribute("aria-current", String(act));
    });
    scrollThumbIntoView(carouselEl, newIdx, "smooth");

    const counterEl = carouselEl.querySelector(".cme-counter");
    if (counterEl) counterEl.textContent = `${newIdx + 1} / ${embed.items.length}`;

    const capEl = carouselEl.querySelector(".cme-slide-caption");
    const nextCap = embed.items[newIdx].caption || "";
    if (capEl) {
      capEl.textContent = nextCap;
      capEl.style.display = nextCap ? "" : "none";
    }

    const prevBtn = carouselEl.querySelector(".cme-arrow.is-prev");
    const nextBtn = carouselEl.querySelector(".cme-arrow.is-next");
    if (prevBtn) prevBtn.disabled = newIdx <= 0;
    if (nextBtn) nextBtn.disabled = newIdx >= embed.items.length - 1;

    syncTrackGeometry(carouselEl);
  }

  function bindAspectRatioSizing(carouselEl, embedId) {
    carouselEl.querySelectorAll("img.cme-slide-img").forEach((img) => {
      function apply() {
        const slide = img.closest(".cme-slide");
        if (!slide) return;
        const ratio = clampRatio(img.naturalWidth, img.naturalHeight);
        if (ratio) {
          slide.style.aspectRatio = ratio.toFixed(4);
          syncTrackGeometry(carouselEl);
          if (slide.classList.contains("is-active") && !isProgrammaticScroll.get(embedId)) {
            scrollTrackToIndex(carouselEl, state.activeIndexes[embedId] || 0, "auto");
          }
        }
      }
      if (img.complete && img.naturalWidth > 0) apply();
      else img.addEventListener("load", apply, { once: true });
    });
  }

  function bindCarousel(embedId, hostEl) {
    const embed = state.embeds[embedId];
    const carouselEl = hostEl.querySelector(".cme-carousel");
    if (!carouselEl || !embed) return;

    bindAspectRatioSizing(carouselEl, embedId);
    carouselEl.querySelectorAll("video.cme-real-video").forEach((v) => {
      wireRealVideo(v.closest(".cme-slide"), v);
    });

    requestAnimationFrame(() => {
      syncTrackGeometry(carouselEl);
      scrollTrackToIndex(carouselEl, state.activeIndexes[embedId] || 0, "auto");
      scrollThumbIntoView(carouselEl, state.activeIndexes[embedId] || 0, "auto");
    });

    const track = carouselEl.querySelector(".cme-track");
    if (track && embed.items.length > 1) {
      track.addEventListener("scroll", () => {
        if (isProgrammaticScroll.get(embedId)) return;
        clearTimeout(scrollTimers.get(`scroll-${embedId}`));
        scrollTimers.set(`scroll-${embedId}`, setTimeout(() => {
          const centerX = track.scrollLeft + track.clientWidth / 2;
          let closest = 0;
          let bestDist = Infinity;
          track.querySelectorAll(".cme-slide").forEach((s) => {
            const dist = Math.abs(s.offsetLeft + s.offsetWidth / 2 - centerX);
            if (dist < bestDist) {
              bestDist = dist;
              closest = Number(s.dataset.slideIndex);
            }
          });
          if (closest !== state.activeIndexes[embedId]) syncActiveUI(embedId, closest);
        }, 60));
      }, { passive: true });
    }

    carouselEl.addEventListener("click", (e) => {
      const arrow = e.target.closest("[data-nav-dir]");
      if (arrow) {
        const nextIdx = Math.max(0, Math.min(embed.items.length - 1, (state.activeIndexes[embedId] || 0) + Number(arrow.dataset.navDir)));
        syncActiveUI(embedId, nextIdx);
        scrollTrackToIndex(carouselEl, nextIdx, "smooth");
        return;
      }

      const thumb = e.target.closest("[data-thumb-index]");
      if (thumb) {
        const idx = Number(thumb.dataset.thumbIndex);
        syncActiveUI(embedId, idx);
        scrollTrackToIndex(carouselEl, idx, "smooth");
        return;
      }

      if (e.target.closest("[data-disable-guest-blur]")) {
        state.guestBlur = false;
        syncTopBarControls();
        renderAllEmbeds();
        return;
      }

      if (e.target.closest("[data-reveal-nsfw]")) {
        state.showNsfw = true;
        syncTopBarControls();
        renderAllEmbeds();
        return;
      }

      const slideClick = e.target.closest(".cme-slide");
      if (slideClick && !e.target.closest(".cme-lock-overlay") && !e.target.closest(".cme-video-hud") && !e.target.closest(".cme-video-center-play")) {
        const idx = Number(slideClick.dataset.slideIndex);
        if (idx !== state.activeIndexes[embedId]) {
          syncActiveUI(embedId, idx);
          scrollTrackToIndex(carouselEl, idx, "smooth");
        } else if (embed.items[idx].media_type !== "video") {
          openLightbox(embedId, idx);
        }
        return;
      }

      const noteToggle = e.target.closest("[data-toggle-note]");
      if (noteToggle) {
        if (state.expandedNotes.has(embedId)) state.expandedNotes.delete(embedId);
        else state.expandedNotes.add(embedId);
        renderEmbed(embedId);
        return;
      }

      const likeBtn = e.target.closest("[data-like]");
      if (likeBtn) {
        if (embed.likePending) return;
        embed.likePending = true;
        embed.liked = !embed.liked;
        embed.likes += embed.liked ? 1 : -1;
        if (embed.postId) state.localLikes[embed.postId] = { liked: embed.liked, count: embed.likes };
        likeBtn.classList.toggle("is-liked", embed.liked);
        likeBtn.setAttribute("aria-pressed", String(embed.liked));
        likeBtn.querySelector("span").textContent = String(embed.likes);
        showToast("Like toggled locally (no DB write in prototype)");
        setTimeout(() => { embed.likePending = false; }, 200);
        return;
      }

      const moreToggle = e.target.closest("[data-more-toggle]");
      if (moreToggle) {
        e.stopPropagation();
        const menu = moreToggle.parentElement.querySelector(".cme-more-menu");
        const willOpen = !menu.classList.contains("is-open");
        closeAllMoreMenus();
        if (willOpen) {
          menu.classList.add("is-open");
          moreToggle.setAttribute("aria-expanded", "true");
        }
        return;
      }

      const upvoteBtn = e.target.closest("[data-upvote]");
      if (upvoteBtn) {
        embed.upvoted = !embed.upvoted;
        embed.upvotes += embed.upvoted ? 1 : -1;
        state.localUpvotes[embed.id] = { upvoted: embed.upvoted, count: embed.upvotes };
        upvoteBtn.classList.toggle("is-active", embed.upvoted);
        upvoteBtn.querySelector("span").textContent = `Upvote (${embed.upvotes})`;
        closeAllMoreMenus();
        showToast(embed.upvoted ? "Upvoted locally (no DB write)" : "Upvote removed locally");
        return;
      }

      if (e.target.closest("[data-open-comments]")) {
        closeAllMoreMenus();
        openCommentsDrawer(embedId);
        return;
      }

      if (e.target.closest("[data-inspect]")) {
        closeAllMoreMenus();
        openLightbox(embedId, state.activeIndexes[embedId] || 0);
      }
    });
  }

  function renderEmbed(embedId) {
    const host = document.querySelector(`.chapter-media-embed[data-embed-id="${embedId}"]`);
    const embed = state.embeds[embedId];
    if (!host) return;
    if (!embed || (embedId === "plate-01" && state.simulateOmit)) {
      host.setAttribute("data-state", "omitted");
      host.innerHTML = "";
      return;
    }
    host.removeAttribute("data-state");
    host.innerHTML = buildCarouselHTML(embed);
    bindCarousel(embedId, host);
  }

  function renderAllEmbeds() {
    Object.keys(state.embeds).forEach(renderEmbed);
  }

  /* ---------- Render Full Real Chapter With Interleaved Carousels ---------- */
  function renderChapterPage() {
    const ch = state.chapterMeta;
    const blocks = state.chapterBlocks;
    if (!ch || !blocks.length) {
      renderErrorBanner("No readable chapter content returned from Supabase.");
      return;
    }

    $("reader-top-title").textContent = ch.title || "Chapter";
    $("reader-top-vol").textContent = state.story?.title || "Resident Evil";
    $("ch-title").textContent = ch.title || "Untitled Chapter";
    const wordCount = blocks.reduce((sum, b) => sum + (b.t === "p" || b.t === "system" ? String(b.v).replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length : 0), 0);
    $("ch-by").textContent = `${state.story?.title || ""} · ${wordCount.toLocaleString()} words · Free Published Chapter`;
    $("ch-head").hidden = false;
    $("reader-nav-buttons").hidden = false;
    $("chapter-comments").hidden = false;

    const total = blocks.length;
    const slot1 = Math.min(Math.max(2, total - 1), 3); // Media Post after ~3rd paragraph
    const slot2 = Math.min(Math.max(slot1 + 2, Math.floor(total * 0.48)), total - 1); // Gallery mid-chapter
    const slot3 = Math.min(Math.max(slot2 + 2, Math.floor(total * 0.80)), total - 1); // Single Hero Plate late

    const parts = [];
    blocks.forEach((b, i) => {
      if (b.t === "scene") {
        parts.push(`<div class="scene" role="separator" aria-label="Scene break"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2z"></path></svg></div>`);
      } else if (b.t === "system") {
        const cls = b.variant === "caption" ? "reader-system-message reader-system-caption" : "reader-system-message";
        parts.push(`<div class="${cls}">${b.v}</div>`);
      } else if (b.t === "html") {
        const tag = ["h2","h3","h4","blockquote"].includes(b.tag) ? b.tag : "p";
        parts.push(`<${tag}>${b.v}</${tag}>`);
      } else if (b.t === "p") {
        parts.push(`<p class="para" data-p="${i}">${b.v}<button type="button" class="pchip" data-para="${i}" aria-label="Paragraph note">+</button></p>`);
      }

      if (i === slot1 && state.embeds["plate-01"]) {
        parts.push(`<div class="chapter-media-embed" data-embed-id="plate-01" contenteditable="false"></div>`);
      }
      if (i === slot2 && state.embeds["gallery-01"] && slot2 !== slot1) {
        parts.push(`<div class="chapter-media-embed" data-embed-id="gallery-01" contenteditable="false"></div>`);
      }
      if (i === slot3 && state.embeds["plate-03"] && slot3 !== slot2 && slot3 !== slot1) {
        parts.push(`<div class="chapter-media-embed" data-embed-id="plate-03" contenteditable="false"></div>`);
      }
    });

    $("prose").innerHTML = parts.join("");

    // Bind pchip demo popovers
    $("prose").querySelectorAll(".pchip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const idx = Number(chip.dataset.para) + 1;
        $("pchip-popover-title").textContent = `Paragraph ${idx} Notes`;
        $("pchip-popover-body").textContent = `Inline paragraph chip on paragraph ${idx} stays independent from the embedded carousel comment drawer.`;
        $("pchip-popover").classList.add("is-open");
      });
    });

    // Hydrate all 3 carousels and observe for off-screen video auto-pause
    if (state.observer) state.observer.disconnect();
    state.observer = new IntersectionObserver((entries) => {
      if (!state.activeVideoEl || state.activeVideoEl.paused) return;
      entries.forEach((entry) => {
        if (entry.target.dataset.embedId === state.activeVideoEmbedId && !entry.isIntersecting) {
          pauseActiveVideo("offscreen");
        }
      });
    }, { threshold: 0.15 });

    document.querySelectorAll(".chapter-media-embed").forEach((el) => {
      renderEmbed(el.dataset.embedId);
      state.observer.observe(el);
    });

    updatePrevNextButtons();
  }

  function updatePrevNextButtons() {
    const idx = state.freeChapters.findIndex((c) => c.id === state.selectedChapterId);
    $("btn-prev-chapter").disabled = idx <= 0;
    $("btn-next-chapter").disabled = idx < 0 || idx >= state.freeChapters.length - 1;
  }

  /* ---------- Scoped Read-Only Comments Drawer ---------- */
  async function openCommentsDrawer(embedId) {
    const embed = state.embeds[embedId];
    if (!embed || embed.kind !== "media_post" || !embed.postId) return;
    state.drawerPostId = embedId;
    renderCommentsDrawer();
    $("cme-drawer-backdrop").classList.add("is-open");
    $("cme-comment-drawer").classList.add("is-open");
    $("cme-comment-drawer").setAttribute("aria-hidden", "false");

    if (!state.commentsByPost[embed.postId]) {
      try {
        const { data, error } = await state.client.rpc("get_media_post_comments", { p_post_id: embed.postId });
        if (!error && Array.isArray(data)) {
          state.commentsByPost[embed.postId] = data.map((r) => ({
            author: r.is_guest ? "Guest" : (r.author_label || "Reader"),
            time: fmtShortDate(r.created_at) || "Recent",
            body: r.body || ""
          }));
          if (state.drawerPostId === embedId) renderCommentsDrawer();
          renderEmbed(embedId);
        }
      } catch (_) { /* ignore read-only comment fetch failure */ }
    }
  }

  function closeCommentsDrawer() {
    const ta = document.querySelector("#cme-drawer-footer textarea");
    if (ta && state.drawerPostId) state.drawerDrafts[state.drawerPostId] = ta.value;
    state.drawerPostId = null;
    $("cme-drawer-backdrop").classList.remove("is-open");
    $("cme-comment-drawer").classList.remove("is-open");
    $("cme-comment-drawer").setAttribute("aria-hidden", "true");
  }

  function renderCommentsDrawer() {
    const embed = state.embeds[state.drawerPostId];
    if (!embed || !embed.postId) return;
    const rows = state.commentsByPost[embed.postId] || [];
    $("cme-drawer-count").textContent = String(rows.length);
    $("cme-drawer-sub").textContent = `${embed.postTitle} · ${embed.items.length} items`;

    $("cme-drawer-list").innerHTML = rows.length
      ? rows.map((c) => `
          <div class="cme-comment-item">
            <div class="cme-comment-item-meta">
              <span class="cme-comment-item-author">${esc(c.author)}</span>
              <span class="cme-comment-item-time">${esc(c.time)}</span>
            </div>
            <p class="cme-comment-item-body">${esc(c.body)}</p>
          </div>
        `).join("")
      : '<p style="font-size:13px;color:var(--read-dim);margin:0;">No comments on this media post yet.</p>';

    const savedDraft = state.drawerDrafts[embed.id] || "";
    $("cme-drawer-footer").innerHTML = `
      <p class="cme-readonly-note">Read-only preview — drafts append locally only.</p>
      <form class="cme-drawer-form" id="cme-drawer-form">
        <textarea class="cme-drawer-textarea" id="cme-drawer-textarea" placeholder="Test local comment on this media post…">${esc(savedDraft)}</textarea>
        <div class="cme-drawer-submit-row">
          <button type="submit" class="reader-btn primary">Preview Comment</button>
        </div>
      </form>
    `;
    const ta = $("cme-drawer-textarea");
    ta.addEventListener("input", () => { state.drawerDrafts[embed.id] = ta.value; });
    $("cme-drawer-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) return;
      state.commentsByPost[embed.postId] = (state.commentsByPost[embed.postId] || []).concat({
        author: "Local Preview",
        time: "Just now",
        body: text
      });
      state.drawerDrafts[embed.id] = "";
      renderCommentsDrawer();
      renderEmbed(embed.id);
      showToast("Added locally (not written to Supabase)");
    });
  }

  /* ---------- Fullscreen Keyboard-Navigable Inspect Lightbox ---------- */
  function openLightbox(embedId, index) {
    pauseActiveVideo("lightbox");
    state.lightbox = { open: true, embedId, index, zoomed: false };
    renderLightbox();
    $("cme-lightbox").classList.add("is-open");
    $("cme-lightbox").classList.remove("is-zoomed");
    $("cme-lightbox").setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    const v = $("cme-lb-media-host").querySelector("video");
    if (v) v.pause();
    state.lightbox.open = false;
    state.lightbox.zoomed = false;
    $("cme-lightbox").classList.remove("is-open", "is-zoomed");
    $("cme-lightbox").setAttribute("aria-hidden", "true");
  }

  function stepLightbox(dir) {
    const embed = state.embeds[state.lightbox.embedId];
    if (!embed) return;
    state.lightbox.index = (state.lightbox.index + dir + embed.items.length) % embed.items.length;
    state.lightbox.zoomed = false;
    $("cme-lightbox").classList.remove("is-zoomed");
    renderLightbox();
  }

  function renderLightbox() {
    const embed = state.embeds[state.lightbox.embedId];
    if (!embed) return;
    const item = embed.items[state.lightbox.index];
    const access = getItemAccess(item, embed);

    $("cme-lb-counter").textContent = `${String(state.lightbox.index + 1).padStart(2, "0")} / ${String(embed.items.length).padStart(2, "0")}`;
    $("cme-lb-title").textContent = item.title;
    $("cme-lb-caption").textContent = item.desc || "";
    $("cme-lb-zoom-label").textContent = state.lightbox.zoomed ? "Fit" : "Zoom";
    $("cme-lb-zoom").setAttribute("aria-pressed", String(state.lightbox.zoomed));

    const host = $("cme-lb-media-host");
    if (access.locked) {
      host.innerHTML = `<div style="padding:36px 26px;border-radius:14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.16);text-align:center;max-width:420px;">
        <div style="color:#e0be70;margin-bottom:10px;">${ICONS.lock}</div>
        <p style="font-family:var(--font-serif);font-size:17px;margin:0 0 8px;">${esc(access.title)}</p>
        <p style="font-size:13px;color:rgba(243,237,226,0.75);margin:0;">${esc(access.reason)}</p>
      </div>`;
    } else if (item.media_type === "video") {
      host.innerHTML = `<video controls playsinline ${item.poster ? `poster="${esc(item.poster)}"` : ""} src="${esc(item.src)}"></video>`;
    } else {
      host.innerHTML = `<img src="${esc(item.src)}" alt="${esc(item.title)}">`;
    }
    const hideNav = embed.items.length <= 1;
    $("cme-lb-prev").style.display = hideNav ? "none" : "grid";
    $("cme-lb-next").style.display = hideNav ? "none" : "grid";
  }

  /* ---------- Live Data Fetchers ---------- */
  async function loadMediaPostsLive() {
    const { data, error } = await state.client.rpc("get_media_post_feed", {
      p_story_id: null,
      p_limit: 12,
      p_offset: 0
    });
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    const signed = window.MediaStorage ? await window.MediaStorage.signFeed(state.client, rows) : rows;
    state.mediaPosts = signed;
    state.ttlSeconds = 600;
    return signed;
  }

  async function loadPostCommentsReadOnly(postId) {
    if (!postId) return;
    try {
      const { data, error } = await state.client.rpc("get_media_post_comments", { p_post_id: postId });
      if (!error && Array.isArray(data)) {
        state.commentsByPost[postId] = data.map((r) => ({
          author: r.is_guest ? "Guest" : (r.author_label || "Reader"),
          time: fmtShortDate(r.created_at) || "Recent",
          body: r.body || ""
        }));
      }
    } catch (_) { /* optional */ }
  }

  async function loadChapterById(chapterId) {
    if (!chapterId) return;
    const { data, error } = await state.client.rpc("get_reader_chapter", { target_chapter_id: chapterId });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.can_read || !row.content) {
      throw new Error("Selected chapter could not be read by this session.");
    }
    state.selectedChapterId = chapterId;
    state.chapterMeta = Object.assign({}, state.freeChapters.find((c) => c.id === chapterId) || {}, row);
    state.chapterBlocks = parseChapterContent(row.content);
  }

  async function renewUrlsInPlace() {
    const status = $("renewal-global-status");
    const prevScroll = window.scrollY;
    const prevActiveIdx = state.activeIndexes["plate-01"] || 0;
    const wasPlaying = state.activeVideoEl && !state.activeVideoEl.paused;
    const prevTime = state.activeVideoEl ? state.activeVideoEl.currentTime : 0;

    status.textContent = "Re-signing…";
    status.classList.add("is-refreshing");
    document.querySelectorAll(".cme-carousel").forEach((c) => c.classList.add("is-renewing"));
    try {
      await loadMediaPostsLive();
      buildLiveEmbeds();
      state.activeIndexes["plate-01"] = prevActiveIdx;

      // In-place URL swap on existing DOM nodes so scroll, drawer draft & video stay intact!
      const embed = state.embeds["plate-01"];
      const car = document.querySelector('.cme-carousel[data-carousel-id="plate-01"]');
      if (embed && car) {
        embed.items.forEach((it) => {
          const access = getItemAccess(it, embed);
          const img = car.querySelector(`img.cme-slide-img[data-item-id="${CSS.escape(it.id)}"]`);
          if (img && access.displaySrc && img.getAttribute("src") !== access.displaySrc) {
            img.src = access.displaySrc;
          }
          const vid = car.querySelector(`video.cme-real-video[data-item-id="${CSS.escape(it.id)}"]`);
          if (vid && it.src && vid.getAttribute("src") !== it.src) {
            const ct = vid.currentTime || prevTime;
            const playAfter = !vid.paused || wasPlaying;
            vid.src = it.src;
            vid.currentTime = ct;
            if (playAfter) vid.play().catch(() => {});
          }
        });
      }
      window.scrollTo({ top: prevScroll, behavior: "instant" });
      showToast("Live signed URLs renewed — scroll, slide & draft preserved");
    } catch (err) {
      showToast(`Renewal failed: ${err?.message || err}`);
    } finally {
      status.classList.remove("is-refreshing");
      document.querySelectorAll(".cme-carousel").forEach((c) => c.classList.remove("is-renewing"));
      updateStatusBadge();
    }
  }

  function updateStatusBadge() {
    const label = state.sessionUser ? "Signed-In" : "Guest";
    $("renewal-global-status").textContent = `${label} · ${fmtTime(state.ttlSeconds)}`;
  }

  function populatePickers() {
    const chSel = $("chapter-select");
    chSel.innerHTML = state.freeChapters.map((c) =>
      `<option value="${esc(c.id)}" ${c.id === state.selectedChapterId ? "selected" : ""}>${esc(c.title)}</option>`
    ).join("");

    const postSel = $("post-select");
    postSel.innerHTML = state.mediaPosts.map((p) =>
      `<option value="${esc(p.id)}" ${p.id === state.selectedPostId ? "selected" : ""}>${esc(p.title)} (${(p.items || []).length})</option>`
    ).join("");
  }

  function syncTopBarControls() {
    document.querySelectorAll("#theme-switcher [data-theme-choice]").forEach((b) => {
      const act = b.dataset.themeChoice === state.theme;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    $("toggle-guest-blur").setAttribute("aria-pressed", String(state.guestBlur));
    $("toggle-nsfw").setAttribute("aria-pressed", String(state.showNsfw));
    $("toggle-omit").setAttribute("aria-pressed", String(state.simulateOmit));
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.body.dataset.readerTheme = theme;
    $("reader").className = `reader theme-${theme}`;
    syncTopBarControls();
  }

  function bindGlobalEvents() {
    $("proto-mobile-toggle").addEventListener("click", () => {
      const open = $("proto-controls").classList.toggle("is-open");
      $("proto-mobile-toggle").setAttribute("aria-expanded", String(open));
    });

    $("theme-switcher").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-theme-choice]");
      if (btn) applyTheme(btn.dataset.themeChoice);
    });

    $("chapter-select").addEventListener("change", async (e) => {
      try {
        await loadChapterById(e.target.value);
        renderChapterPage();
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) {
        showToast(err?.message || "Could not load chapter");
      }
    });

    $("post-select").addEventListener("change", async (e) => {
      state.selectedPostId = e.target.value;
      buildLiveEmbeds();
      renderEmbed("plate-01");
      await loadPostCommentsReadOnly(state.selectedPostId);
      renderEmbed("plate-01");
    });

    $("btn-prev-chapter").addEventListener("click", async () => {
      const idx = state.freeChapters.findIndex((c) => c.id === state.selectedChapterId);
      if (idx > 0) {
        await loadChapterById(state.freeChapters[idx - 1].id);
        populatePickers();
        renderChapterPage();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    $("btn-next-chapter").addEventListener("click", async () => {
      const idx = state.freeChapters.findIndex((c) => c.id === state.selectedChapterId);
      if (idx >= 0 && idx < state.freeChapters.length - 1) {
        await loadChapterById(state.freeChapters[idx + 1].id);
        populatePickers();
        renderChapterPage();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    $("toggle-guest-blur").addEventListener("click", () => {
      state.guestBlur = !state.guestBlur;
      syncTopBarControls();
      renderAllEmbeds();
    });

    $("toggle-nsfw").addEventListener("click", () => {
      state.showNsfw = !state.showNsfw;
      syncTopBarControls();
      renderAllEmbeds();
      if (state.lightbox.open) renderLightbox();
    });

    $("toggle-omit").addEventListener("click", () => {
      state.simulateOmit = !state.simulateOmit;
      syncTopBarControls();
      renderEmbed("plate-01");
      showToast(state.simulateOmit ? "Post silently omitted (zero broken frame)" : "Post restored");
    });

    $("btn-renew-urls").addEventListener("click", renewUrlsInPlace);

    $("cme-drawer-backdrop").addEventListener("click", closeCommentsDrawer);
    $("cme-drawer-close").addEventListener("click", closeCommentsDrawer);
    $("cme-lb-close").addEventListener("click", closeLightbox);
    $("cme-lb-prev").addEventListener("click", () => stepLightbox(-1));
    $("cme-lb-next").addEventListener("click", () => stepLightbox(1));
    $("cme-lb-zoom").addEventListener("click", () => {
      state.lightbox.zoomed = !state.lightbox.zoomed;
      $("cme-lightbox").classList.toggle("is-zoomed", state.lightbox.zoomed);
      renderLightbox();
    });
    $("pchip-popover-close").addEventListener("click", () => $("pchip-popover").classList.remove("is-open"));

    $("ch-comment-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = $("ch-comment-input");
      const text = input.value.trim();
      if (!text) return;
      const card = document.createElement("div");
      card.className = "ch-comment-card";
      card.innerHTML = `<div class="ch-comment-meta"><span class="ch-comment-author">Local Preview</span><span class="ch-comment-time">Just now</span></div><p class="ch-comment-body"></p>`;
      card.querySelector(".ch-comment-body").textContent = text;
      $("ch-comments-list").appendChild(card);
      input.value = "";
      $("ch-comments-count").textContent = String($("ch-comments-list").children.length);
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".cme-more-wrap")) closeAllMoreMenus();
    });

    document.addEventListener("keydown", (e) => {
      if (state.lightbox.open) {
        if (e.key === "Escape") closeLightbox();
        else if (e.key === "ArrowLeft") stepLightbox(-1);
        else if (e.key === "ArrowRight") stepLightbox(1);
      } else if (state.drawerPostId && e.key === "Escape") {
        closeCommentsDrawer();
      } else if (e.key === "Escape") {
        closeAllMoreMenus();
      }
    });

    window.addEventListener("scroll", () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const pct = h > 0 ? Math.max(0, Math.min(100, (window.scrollY / h) * 100)) : 0;
      $("reader-progress-fill").style.width = `${pct}%`;
    }, { passive: true });

    let resizeT = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeT);
      resizeT = setTimeout(() => {
        document.querySelectorAll(".cme-carousel").forEach((c) => {
          scrollTrackToIndex(c, state.activeIndexes[c.dataset.carouselId] || 0, "auto");
        });
      }, 120);
    });

    setInterval(() => {
      if (state.ttlSeconds > 0) state.ttlSeconds -= 1;
      if (!$("renewal-global-status").classList.contains("is-refreshing")) {
        updateStatusBadge();
      }
    }, 1000);
  }

  /* ---------- Bootstrap Live Read-Only Session ---------- */
  async function init() {
    bindGlobalEvents();
    syncTopBarControls();

    const cfg = window.SUBSCRIPTION_SITE_CONFIG?.supabase;
    if (!cfg || !window.supabase || !cfg.url || !cfg.anonKey) {
      renderErrorBanner("Site Supabase configuration did not load. Serve the repo root over http://localhost:8080 and reload.");
      return;
    }

    state.client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });

    try {
      const { data: sessionData } = await state.client.auth.getSession();
      state.sessionUser = sessionData?.session?.user && !sessionData.session.user.is_anonymous
        ? sessionData.session.user
        : null;

      // Parallel read-only fetches
      const [storyRes, , galleryRes] = await Promise.all([
        state.client.from("stories").select("id, title, slug").eq("is_published", true).order("created_at", { ascending: false }).limit(1),
        loadMediaPostsLive(),
        state.client.from("character_gallery_images")
          .select("id, character_id, image_url, caption, image_tags, sort_order, created_at, characters!inner(id, story_id, name, role_title)")
          .eq("is_published", true)
          .order("created_at", { ascending: false })
          .limit(24)
      ]);

      if (storyRes.error) throw storyRes.error;
      const story = storyRes.data?.[0];
      if (!story) {
        renderErrorBanner("No published stories found in Supabase.");
        return;
      }
      state.story = story;
      state.galleryRows = galleryRes.error ? [] : (galleryRes.data || []);

      // Prefer "Jill X Trilobite" (public SFW image + video + teasers + real multi-paragraph note)
      const preferred = state.mediaPosts.find((p) => p.id === PREFERRED_POST_ID);
      state.selectedPostId = preferred ? preferred.id : (state.mediaPosts[0]?.id || null);

      const { data: catalog, error: catErr } = await state.client.rpc("get_chapter_catalog", { target_story_id: story.id });
      if (catErr) throw catErr;
      state.freeChapters = (Array.isArray(catalog) ? catalog : [])
        .filter((c) => c.access_state === "free" && !c.is_nsfw)
        .slice(0, 5);

      if (!state.freeChapters.length) {
        renderErrorBanner("No free published non-NSFW chapters available to preview.");
        return;
      }

      await Promise.all([
        loadChapterById(state.freeChapters[0].id),
        loadPostCommentsReadOnly(state.selectedPostId)
      ]);

      buildLiveEmbeds();
      populatePickers();
      renderChapterPage();
      updateStatusBadge();
    } catch (err) {
      renderErrorBanner(`Failed to fetch live Supabase preview data: ${err?.message || err}`);
    }
  }

  init();
})();

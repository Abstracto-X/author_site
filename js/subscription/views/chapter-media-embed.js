/* ==========================================================================
   Live Reader — Inline Chapter Embeds (window.ChapterMediaEmbed)
   Hydrates both:
     - .chapter-media-embed[data-embed-kind="media_post"][data-media-post-id]
     - .chapter-media-embed[data-embed-kind="gallery"][data-gallery-ids]
   Reuses approved Variable-Width Cinematic Carousel + Botanical Copperplate
   10-Slice Author's Note (omitted when caption empty or on gallery embeds).
   Uses live reader helpers: D.MEDIA_POSTS, loadMediaPostsByIdsBackend,
   toggleMediaPostLikeBackend, loadMediaPostComments, postMediaPostComment,
   D.GALLERY_IMAGES, submitGalleryVote, fetchGalleryVotes, homeSafeMediaUrl,
   homeIsMatureGalleryImage, homeCanViewMatureGallery, State.showR18.
   ========================================================================== */
"use strict";

(function () {
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const ICONS = {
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
    arrowUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    zoom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>'
  };

  const CmeState = {
    mounts: new Map(), // mountKey -> { el, embed }
    activeIndexes: new Map(), // mountKey -> idx
    expandedNotes: new Set(),
    commentsByPost: new Map(), // postId -> []
    extraPosts: new Map(), // postId -> signed row
    extraGallery: new Map(), // imageId -> row
    drawerMountKey: null,
    drawerReturnFocus: null,
    drawerDrafts: new Map(),
    lightbox: { open: false, mountKey: null, index: 0, zoomed: false },
    lightboxReturnFocus: null,
    activeVideoEl: null,
    activeVideoKey: null,
    observer: null,
    themeObserver: null,
    likePending: new Set(),
    votePending: new Set(),
    globalsBound: false,
    mountSeq: 0,
    resizeBound: false,
    scrollTimers: new Map(),
    progScroll: new Map(),
    geomRafs: new Map(),
    extraRefreshTimer: 0,
    extraLinksUntil: 0,
    extraHardRefreshAt: 0,
    refreshInFlight: null
  };

  function safeEsc(val) {
    if (typeof esc === "function") return esc(val);
    return String(val ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);
  }

  function safeUrl(val) {
    if (typeof homeSafeMediaUrl === "function") return homeSafeMediaUrl(val);
    return /^https?:\/\//i.test(String(val || "")) ? String(val) : "";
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

  function clampRatio(w, h) {
    const nw = Number(w) || 0;
    const nh = Number(h) || 0;
    if (nw <= 0 || nh <= 0) return null;
    return Math.max(0.5, Math.min(2.4, nw / nh));
  }

  function isMatureGallery(row) {
    if (typeof homeIsMatureGalleryImage === "function") return homeIsMatureGalleryImage(row);
    const tags = Array.isArray(row?.image_tags) ? row.image_tags : [];
    return tags.some((t) => /^(r18|nsfw|18\+|mature|explicit|adult)$/i.test(String(t || "").trim()));
  }

  function canViewMatureGallery() {
    return typeof homeCanViewMatureGallery === "function" ? homeCanViewMatureGallery() : false;
  }

  function isSignedInMember() {
    return Boolean(typeof authState !== "undefined" && authState?.user && !authState.user.is_anonymous);
  }

  function closeAllMoreMenus() {
    document.querySelectorAll(".cme-more-menu.is-open").forEach((m) => m.classList.remove("is-open"));
    document.querySelectorAll(".cme-carousel [data-more-toggle]").forEach((b) => b.setAttribute("aria-expanded", "false"));
  }

  function pauseActiveVideo() {
    if (CmeState.activeVideoEl && !CmeState.activeVideoEl.paused) {
      try { CmeState.activeVideoEl.pause(); } catch (_) {}
    }
  }

  function notify(title, desc, opts) {
    if (typeof toast === "function") toast(title, desc || null, opts || {});
  }

  function syncDrawerTheme() {
    const drawer = document.getElementById("cme-comment-drawer");
    if (!drawer) return;
    if (typeof readerThemeStyle === "function" && typeof store !== "undefined" && store?.settings) {
      drawer.style.cssText = readerThemeStyle(store.settings);
    }
    const reader = document.getElementById("reader");
    if (reader) {
      ["theme-dark", "theme-light", "theme-parchment", "theme-custom"].forEach((cls) => {
        drawer.classList.toggle(cls, reader.classList.contains(cls));
      });
    }
  }

  function syncOverlayBodyLock() {
    if (typeof document === "undefined" || !document.body) return;
    const anyOpen = Boolean(CmeState.lightbox.open || CmeState.drawerMountKey);
    if (anyOpen) {
      document.body.classList.add("lightbox-open");
    } else if (!document.getElementById("gallery-lightbox") && !document.getElementById("mp-fs-modal")?.classList.contains("open")) {
      document.body.classList.remove("lightbox-open");
    }
  }

  function trapFocusIn(container, e) {
    const focusable = Array.from(container.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'))
      .filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
    if (!focusable.length) {
      e.preventDefault();
      container.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ---------- Scoped Overlays (lazy singleton attached to body) ---------- */
  function ensureOverlays() {
    if (!document.getElementById("cme-drawer-backdrop")) {
      const backdrop = document.createElement("div");
      backdrop.className = "cme-drawer-backdrop";
      backdrop.id = "cme-drawer-backdrop";
      backdrop.addEventListener("click", closeCommentsDrawer);
      document.body.appendChild(backdrop);
    }
    if (!document.getElementById("cme-comment-drawer")) {
      const drawer = document.createElement("aside");
      drawer.className = "cme-comment-drawer";
      drawer.id = "cme-comment-drawer";
      drawer.setAttribute("role", "dialog");
      drawer.setAttribute("aria-modal", "true");
      drawer.setAttribute("aria-labelledby", "cme-drawer-title");
      drawer.setAttribute("aria-hidden", "true");
      drawer.setAttribute("tabindex", "-1");
      drawer.innerHTML = `
        <div class="cme-drawer-handle" aria-hidden="true"></div>
        <div class="cme-drawer-head">
          <div>
            <h3 class="cme-drawer-title" id="cme-drawer-title">Comments <span class="cme-drawer-count" id="cme-drawer-count">0</span></h3>
            <div class="cme-drawer-sub" id="cme-drawer-sub"></div>
          </div>
          <button type="button" class="cme-drawer-close" id="cme-drawer-close" aria-label="Close comments">${ICONS.close}</button>
        </div>
        <div class="cme-drawer-list" id="cme-drawer-list"></div>
        <div class="cme-drawer-footer" id="cme-drawer-footer"></div>
      `;
      document.body.appendChild(drawer);
      drawer.querySelector("#cme-drawer-close").addEventListener("click", closeCommentsDrawer);
    }
    syncDrawerTheme();
    if (!document.getElementById("cme-lightbox")) {
      const lb = document.createElement("div");
      lb.className = "cme-lightbox";
      lb.id = "cme-lightbox";
      lb.setAttribute("aria-hidden", "true");
      lb.setAttribute("role", "dialog");
      lb.setAttribute("aria-modal", "true");
      lb.setAttribute("aria-labelledby", "cme-lb-title");
      lb.setAttribute("tabindex", "-1");
      lb.innerHTML = `
        <div class="cme-lb-top">
          <div class="cme-lb-meta">
            <span class="cme-lb-counter" id="cme-lb-counter">01 / 01</span>
            <span class="cme-lb-title" id="cme-lb-title"></span>
          </div>
          <div class="cme-lb-actions">
            <button type="button" class="cme-lb-btn" id="cme-lb-zoom" aria-pressed="false">${ICONS.zoom}<span id="cme-lb-zoom-label">Zoom</span></button>
            <button type="button" class="cme-lb-btn" id="cme-lb-close" aria-label="Close viewer">${ICONS.close}<span>Close</span></button>
          </div>
        </div>
        <div class="cme-lb-stage">
          <button type="button" class="cme-lb-nav prev" id="cme-lb-prev" aria-label="Previous">${ICONS.chevL}</button>
          <div class="cme-lb-media-host" id="cme-lb-media-host"></div>
          <button type="button" class="cme-lb-nav next" id="cme-lb-next" aria-label="Next">${ICONS.chevR}</button>
        </div>
        <div class="cme-lb-bottom">
          <span id="cme-lb-caption"></span>
          <span class="cme-lb-keys">← / → Navigate · Esc Close</span>
        </div>
      `;
      document.body.appendChild(lb);
      lb.querySelector("#cme-lb-close").addEventListener("click", closeLightbox);
      lb.querySelector("#cme-lb-prev").addEventListener("click", () => stepLightbox(-1));
      lb.querySelector("#cme-lb-next").addEventListener("click", () => stepLightbox(1));
      lb.querySelector("#cme-lb-zoom").addEventListener("click", () => {
        CmeState.lightbox.zoomed = !CmeState.lightbox.zoomed;
        lb.classList.toggle("is-zoomed", CmeState.lightbox.zoomed);
        renderLightbox();
      });
      lb.addEventListener("click", (e) => {
        const stage = lb.querySelector(".cme-lb-stage");
        if (e.target === lb || e.target === stage) closeLightbox();
      });
    }
    if (!CmeState.globalsBound) {
      CmeState.globalsBound = true;
      document.addEventListener("click", (e) => {
        if (!e.target.closest(".cme-more-wrap")) closeAllMoreMenus();
      });
      document.addEventListener("keydown", (e) => {
        if (CmeState.lightbox.open) {
          const lb = document.getElementById("cme-lightbox");
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeLightbox(); }
          else if (e.key === "ArrowLeft") { e.preventDefault(); stepLightbox(-1); }
          else if (e.key === "ArrowRight") { e.preventDefault(); stepLightbox(1); }
          else if (e.key === "Tab" && lb) { trapFocusIn(lb, e); }
        } else if (CmeState.drawerMountKey) {
          const dr = document.getElementById("cme-comment-drawer");
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            closeCommentsDrawer();
          } else if (e.key === "Tab" && dr) {
            trapFocusIn(dr, e);
          }
        }
      });
    }
    if (!CmeState.resizeBound) {
      CmeState.resizeBound = true;
      let resizeT = 0;
      window.addEventListener("resize", () => {
        clearTimeout(resizeT);
        resizeT = setTimeout(() => {
          document.querySelectorAll(".cme-carousel").forEach((c) => {
            const key = c.dataset.mountKey;
            scrollTrackToIndex(c, CmeState.activeIndexes.get(key) || 0, "auto");
          });
        }, 120);
      });
    }
  }

  /* ---------- Data Normalization ---------- */
  function normalizeMediaPostRow(row) {
    const rawItems = Array.isArray(row.items) ? row.items : [];
    const items = rawItems.map((it, i) => {
      const isPrivate = Boolean(it.studio_private);
      const isNsfw = isPrivate ? it.content_label !== "sfw" : Boolean(row.is_nsfw);
      const mediaUrl = safeUrl(it.media_url);
      const posterUrl = safeUrl(it.poster_url);
      const blurUrl = safeUrl(it.blur_thumb_url);
      const locked = Boolean(it.locked) || !mediaUrl;
      const tierName = it.audience === "registered"
        ? "Sign in"
        : (it.required_tier_name || row.required_tier_name || (isPrivate ? "Member access" : "Resident Licker+"));
      const isAccessKeyTier = String(tierName || "").toLowerCase().includes("mature access pass");
      return {
        id: String(it.id || `${row.id}-${i}`),
        media_type: it.media_type === "video" ? "video" : "image",
        src: locked ? "" : mediaUrl,
        poster: locked ? "" : posterUrl,
        blurThumb: blurUrl,
        accessMode: it.access_mode || "blur_teaser",
        audience: it.audience || it.studio_audience || "public",
        requiredTierId: it.required_tier_id || null,
        requiredTierName: tierName,
        isAccessKeyTier,
        width: Number(it.width) || 0,
        height: Number(it.height) || 0,
        duration: Number(it.duration_seconds) || 0,
        isNsfw,
        serverLocked: locked,
        caption: "",
        title: it.media_type === "video" ? `${row.title || "Media"} · Video ${i + 1}` : `${row.title || "Media"} · Plate ${i + 1}`
      };
    });

    let defaultIdx = items.findIndex((it) => !it.serverLocked && !it.isNsfw);
    if (defaultIdx < 0) defaultIdx = items.findIndex((it) => !it.serverLocked);
    if (defaultIdx < 0) defaultIdx = 0;

    return {
      kind: "media_post",
      postId: row.id,
      label: "Author’s Visual Note",
      sublabel: row.title || "",
      postTitle: row.title || "Media Post",
      caption: String(row.caption || "").trim(),
      liked: Boolean(row.user_liked),
      likes: Number(row.like_count || 0),
      commentCount: Number(row.comment_count || 0),
      defaultIdx,
      items
    };
  }

  function normalizeGalleryRows(rows, customLabel) {
    const firstChar = rows[0]?.characters?.name || rows[0]?.character_name || "";
    const label = String(customLabel || firstChar || "Gallery").trim();
    const items = rows.map((row, i) => {
      const cap = String(row.caption || "").trim();
      const src = safeUrl(row.image_url);
      return {
        id: String(row.id || `gal-${i}`),
        media_type: "image",
        src,
        poster: "",
        blurThumb: "",
        accessMode: "public",
        audience: "public",
        requiredTierName: "",
        width: 0,
        height: 0,
        duration: 0,
        isNsfw: isMatureGallery(row),
        serverLocked: !src,
        caption: cap,
        title: cap || `${label} · ${i + 1}`
      };
    }).filter((it) => Boolean(it.src));

    if (!items.length) return null;
    return {
      kind: "gallery",
      postId: null,
      label,
      sublabel: "",
      postTitle: label,
      caption: "",
      liked: false,
      likes: 0,
      commentCount: 0,
      defaultIdx: 0,
      items
    };
  }

  function getItemAccess(item) {
    if (item.serverLocked || !item.src) {
      const needsSignIn = item.audience === "registered" && !isSignedInMember();
      const isKeyTier = Boolean(item.isAccessKeyTier);
      return {
        locked: true,
        kind: item.blurThumb && item.accessMode !== "hard_lock" ? "blur_teaser" : "hard_lock",
        title: needsSignIn ? "Sign in to view" : (item.blurThumb ? "Member Plate Locked" : "Protected Member Vault"),
        reason: needsSignIn
          ? "Create or sign in to your free reader account to unlock this image."
          : `Requires ${item.requiredTierName || "active membership"} to view the full-resolution file.`,
        displaySrc: item.accessMode === "hard_lock" ? "" : (item.blurThumb || ""),
        ctaLabel: needsSignIn ? "Sign in" : (isKeyTier ? "Redeem access key" : ("Unlock " + (item.requiredTierName && item.requiredTierName !== "Member access" ? item.requiredTierName : "access"))),
        ctaAction: needsSignIn ? "signin" : (isKeyTier ? "redeem-key" : "unlock")
      };
    }
    if (item.isNsfw && !State.showR18) {
      // If we reach here, the server already verified access and signed the asset (including Access Key holders!)
      return {
        locked: true,
        kind: "blur_teaser",
        title: "Mature Artwork (18+)",
        reason: "Click below to reveal this unlocked mature artwork inline.",
        displaySrc: item.poster || item.src,
        ctaLabel: "Show NSFW",
        ctaAction: "reveal-nsfw"
      };
    }
    return {
      locked: false,
      kind: "open",
      title: "",
      reason: "",
      displaySrc: item.media_type === "video" ? (item.poster || "") : item.src,
      ctaLabel: "",
      ctaAction: ""
    };
  }

  /* ---------- Video Playback & Signed-Token Error Recovery ---------- */
  function wireVideoErrorRecovery(videoEl, mountKey) {
    if (!videoEl || videoEl.dataset.cmeErrWired) return;
    videoEl.dataset.cmeErrWired = "1";
    videoEl.addEventListener("error", () => {
      const now = Date.now();
      const lastRetry = Number(videoEl.dataset.cmeRetryAt || 0);
      if (now - lastRetry < 30000) return;
      videoEl.dataset.cmeRetryAt = String(now);
      const entry = mountKey ? CmeState.mounts.get(mountKey) : null;
      const carouselEl = entry?.el?.querySelector(".cme-carousel");
      if (carouselEl) carouselEl.classList.add("is-renewing");
      refreshSignedUrls({ forceResign: true, forceActiveVideo: true })
        .catch(() => {})
        .finally(() => {
          if (carouselEl?.isConnected) carouselEl.classList.remove("is-renewing");
        });
    });
  }

  function wireRealVideo(slideEl, videoEl, mountKey) {
    const btnCenter = slideEl.querySelector(".cme-video-center-play");
    const btnHud = slideEl.querySelector(".cme-video-btn");
    const scrub = slideEl.querySelector(".cme-video-scrub");
    const fill = slideEl.querySelector(".cme-video-scrub-fill");
    const timeEl = slideEl.querySelector(".cme-video-time");

    wireVideoErrorRecovery(videoEl, mountKey);

    function syncPlay() {
      const playing = !videoEl.paused && !videoEl.ended;
      slideEl.classList.toggle("is-playing", playing);
      if (btnHud) btnHud.innerHTML = playing ? ICONS.pause : ICONS.play;
      if (playing) {
        if (CmeState.activeVideoEl && CmeState.activeVideoEl !== videoEl) {
          try { CmeState.activeVideoEl.pause(); } catch (_) {}
        }
        CmeState.activeVideoEl = videoEl;
        CmeState.activeVideoKey = mountKey;
      } else if (CmeState.activeVideoEl === videoEl) {
        CmeState.activeVideoEl = null;
        CmeState.activeVideoKey = null;
      }
    }

    function toggle() {
      if (videoEl.paused || videoEl.ended) {
        videoEl.play().catch(() => notify("Playback blocked", "Tap play again to start the video."));
      } else {
        videoEl.pause();
      }
    }

    btnCenter?.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
    btnHud?.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
    videoEl.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
    videoEl.addEventListener("play", syncPlay);
    videoEl.addEventListener("pause", syncPlay);
    videoEl.addEventListener("ended", syncPlay);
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
  function buildCarouselHTML(mountKey, embed) {
    const isSingle = embed.items.length === 1;
    const activeIdx = Math.min(embed.items.length - 1, Math.max(0, CmeState.activeIndexes.get(mountKey) ?? embed.defaultIdx ?? 0));
    CmeState.activeIndexes.set(mountKey, activeIdx);
    const activeItem = embed.items[activeIdx];
    const isLongNote = embed.kind === "media_post" && embed.caption.length > 180;
    const isExpanded = CmeState.expandedNotes.has(mountKey);

    const slidesHtml = embed.items.map((item, idx) => {
      const access = getItemAccess(item);
      const ratio = clampRatio(item.width, item.height);
      const styleAttr = ratio ? ` style="aspect-ratio:${ratio.toFixed(4)}"` : "";
      const classes = [
        "cme-slide",
        idx === activeIdx ? "is-active" : "",
        access.locked ? (access.kind === "hard_lock" ? "is-hard-locked" : "is-blurred") : ""
      ].filter(Boolean).join(" ");

      let mediaInner = "";
      if (access.locked && !access.displaySrc) {
        mediaInner = '<div class="cme-hard-lock-plate" aria-hidden="true"></div>';
      } else if (!access.locked && item.media_type === "video") {
        mediaInner = `
          <video class="cme-real-video" data-cme-item-id="${safeEsc(item.id)}" data-duration="${item.duration}" playsinline preload="metadata" ${item.poster ? `poster="${safeEsc(item.poster)}"` : ""} src="${safeEsc(item.src)}"></video>
          <span class="cme-slide-badge">${fmtTime(item.duration || 0)}</span>
          <button type="button" class="cme-video-center-play" aria-label="Play ${safeEsc(item.title)}">${ICONS.play}</button>
          <div class="cme-video-hud">
            <button type="button" class="cme-video-btn" aria-label="Toggle playback">${ICONS.play}</button>
            <div class="cme-video-scrub" role="slider" aria-label="Seek video">
              <div class="cme-video-scrub-fill"></div>
            </div>
            <span class="cme-video-time">0:00 / ${fmtTime(item.duration || 0)}</span>
          </div>
        `;
      } else {
        const badge = (!access.locked && item.isNsfw) ? '<span class="cme-slide-badge">R18</span>' : "";
        mediaInner = `
          ${access.displaySrc ? `<img class="cme-slide-img" data-cme-item-id="${safeEsc(item.id)}" src="${safeEsc(access.displaySrc)}" alt="${safeEsc(item.title)}" loading="eager" decoding="async" draggable="false">` : '<div class="cme-hard-lock-plate"></div>'}
          ${badge}
        `;
      }

      const lockOverlay = access.locked ? `
        <div class="cme-lock-overlay">
          <div class="cme-lock-icon">${ICONS.lock}</div>
          <p class="cme-lock-title">${safeEsc(access.title)}</p>
          <p class="cme-lock-desc">${safeEsc(access.reason)}</p>
          ${access.ctaLabel ? `<button type="button" class="cme-lock-btn" data-cme-cta="${safeEsc(access.ctaAction)}">${safeEsc(access.ctaLabel)}</button>` : ""}
        </div>
      ` : "";

      return `
        <div class="${classes}"${styleAttr} data-slide-index="${idx}" data-cme-item-id="${safeEsc(item.id)}" role="group" aria-roledescription="slide" aria-label="${idx + 1} of ${embed.items.length}">
          ${mediaInner}
          ${lockOverlay}
        </div>
      `;
    }).join("");

    const thumbsHtml = embed.items.map((item, idx) => {
      const access = getItemAccess(item);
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
          ${tSrc ? `<img data-cme-thumb-id="${safeEsc(item.id)}" src="${safeEsc(tSrc)}" alt="" loading="eager" decoding="async" draggable="false">` : '<span class="cme-thumb-lock-bg"></span>'}
          ${overlay}
        </button>
      `;
    }).join("");

    // Botanical 10-Slice Author's Note — rendered ONLY on media_post embeds with non-empty caption
    const noteHtml = (embed.kind === "media_post" && embed.caption) ? `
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
          <p class="cme-note-text">${safeEsc(embed.caption)}</p>
          ${isLongNote ? `
            <button type="button" class="cme-note-toggle" data-toggle-note="${safeEsc(mountKey)}" aria-expanded="${isExpanded}">
              <span>${isExpanded ? "Show less" : "Read more"}</span>
              ${isExpanded ? ICONS.chevU : ICONS.chevD}
            </button>
          ` : ""}
        </div>
      </aside>
    ` : "";

    const cachedComments = embed.postId ? CmeState.commentsByPost.get(embed.postId) : null;
    const commentCount = cachedComments ? cachedComments.length : (embed.commentCount || 0);
    const activeCaption = activeItem.caption
      ? `<span class="cme-slide-caption">${safeEsc(activeItem.caption)}</span><span class="cme-meta-dot" aria-hidden="true">&middot;</span>`
      : '<span class="cme-slide-caption" style="display:none"></span>';

    const voteObj = (embed.kind === "gallery" && typeof State !== "undefined" && State.imageVotes)
      ? (State.imageVotes[activeItem.id] || { score: 0, userVote: 0 })
      : { score: 0, userVote: 0 };
    const canUpvote = embed.kind === "gallery" && typeof submitGalleryVote === "function";

    const inlineControls = embed.kind === "gallery" ? `
      <span class="cme-more-wrap">
        <button type="button" class="cme-inline-btn" data-more-toggle="${safeEsc(mountKey)}" aria-haspopup="menu" aria-expanded="false" aria-label="More options">${ICONS.more}</button>
        <div class="cme-more-menu" role="menu">
          ${canUpvote ? `
            <button type="button" role="menuitem" class="cme-more-item ${voteObj.userVote === 1 ? "is-active" : ""}" data-cme-upvote="${safeEsc(activeItem.id)}">
              ${ICONS.arrowUp}<span>Upvote (${Number(voteObj.score) || 0})</span>
            </button>
          ` : ""}
          <button type="button" role="menuitem" class="cme-more-item" data-inspect="${safeEsc(mountKey)}">
            ${ICONS.inspect}<span>Inspect fullscreen</span>
          </button>
        </div>
      </span>
    ` : `
      <span class="cme-meta-dot" aria-hidden="true">&middot;</span>
      <button type="button" class="cme-inline-btn ${embed.liked ? "is-liked" : ""}" data-like="${safeEsc(mountKey)}" aria-pressed="${embed.liked}" aria-label="Like">
        ${ICONS.heart}<span>${embed.likes}</span>
      </button>
      <button type="button" class="cme-inline-btn" data-open-comments="${safeEsc(mountKey)}" aria-label="Comments">
        ${ICONS.comment}<span>${commentCount}</span>
      </button>
      <span class="cme-more-wrap">
        <button type="button" class="cme-inline-btn" data-more-toggle="${safeEsc(mountKey)}" aria-haspopup="menu" aria-expanded="false" aria-label="More options">${ICONS.more}</button>
        <div class="cme-more-menu" role="menu">
          <button type="button" role="menuitem" class="cme-more-item" data-inspect="${safeEsc(mountKey)}">
            ${ICONS.inspect}<span>Inspect fullscreen</span>
          </button>
        </div>
      </span>
    `;

    return `
      <section class="cme-carousel ${isSingle ? "is-single" : ""}" data-mount-key="${safeEsc(mountKey)}" aria-label="${safeEsc(embed.label)}">
        <div class="cme-label-row">
          <span class="cme-label-text">${safeEsc(embed.label)}</span>
          ${embed.sublabel ? `<span class="cme-label-sub">&middot; ${safeEsc(embed.sublabel)}</span>` : ""}
          <span class="cme-renew-dot" aria-live="polite">${ICONS.refresh}<span>Re-signing…</span></span>
        </div>

        <div class="cme-stage-wrap">
          <div class="cme-edge-fade is-left" aria-hidden="true"></div>
          <div class="cme-edge-fade is-right" aria-hidden="true"></div>

          <button type="button" class="cme-arrow is-prev" data-nav-dir="-1" aria-label="Previous slide" ${activeIdx <= 0 ? "disabled" : ""}>${ICONS.chevL}</button>
          <div class="cme-track" role="region" aria-label="${safeEsc(embed.label)} slides">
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

  /* ---------- Track Geometry & Active State ---------- */
  function syncTrackGeometry(carouselEl) {
    const track = carouselEl.querySelector(".cme-track");
    const slides = carouselEl.querySelectorAll(".cme-slide");
    if (!track || !slides.length) return;
    if (slides.length > 1) {
      const firstW = slides[0].offsetWidth || 320;
      const lastW = slides[slides.length - 1].offsetWidth || 320;
      track.style.paddingLeft = `${Math.max(16, (track.clientWidth - firstW) / 2)}px`;
      track.style.paddingRight = `${Math.max(16, (track.clientWidth - lastW) / 2)}px`;
    }
    const activeSlide = carouselEl.querySelector(".cme-slide.is-active") || slides[0];
    if (activeSlide && activeSlide.offsetWidth > 0) {
      carouselEl.style.setProperty("--cme-active-w", `${activeSlide.offsetWidth}px`);
    }
  }

  function scrollThumbIntoView(carouselEl, idx, behavior = "smooth") {
    const strip = carouselEl.querySelector(".cme-thumbs");
    const thumb = carouselEl.querySelector(`.cme-thumb[data-thumb-index="${idx}"]`);
    if (!strip || !thumb) return;
    const left = thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2;
    strip.scrollTo({ left: Math.max(0, left), behavior });
  }

  function scrollTrackToIndex(carouselEl, idx, behavior = "smooth") {
    syncTrackGeometry(carouselEl);
    const track = carouselEl.querySelector(".cme-track");
    const slide = carouselEl.querySelector(`.cme-slide[data-slide-index="${idx}"]`);
    if (!track || !slide) return;
    const mountKey = carouselEl.dataset.mountKey;
    const targetLeft = slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2;
    CmeState.progScroll.set(mountKey, true);
    track.scrollTo({ left: Math.max(0, targetLeft), behavior });
    clearTimeout(CmeState.scrollTimers.get(`prog-${mountKey}`));
    CmeState.scrollTimers.set(`prog-${mountKey}`, setTimeout(() => CmeState.progScroll.set(mountKey, false), 420));
  }

  function syncActiveUI(mountKey, newIdx) {
    const entry = CmeState.mounts.get(mountKey);
    if (!entry) return;
    const carouselEl = entry.el.querySelector(".cme-carousel");
    if (!carouselEl) return;

    const prevIdx = CmeState.activeIndexes.get(mountKey);
    CmeState.activeIndexes.set(mountKey, newIdx);
    closeAllMoreMenus();

    if (prevIdx !== newIdx && CmeState.activeVideoKey === mountKey) pauseActiveVideo();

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
    if (counterEl) counterEl.textContent = `${newIdx + 1} / ${entry.embed.items.length}`;

    const nextItem = entry.embed.items[newIdx];
    const capEl = carouselEl.querySelector(".cme-slide-caption");
    if (capEl) {
      capEl.textContent = nextItem?.caption || "";
      capEl.style.display = nextItem?.caption ? "" : "none";
    }

    const upBtn = carouselEl.querySelector("[data-cme-upvote]");
    if (upBtn && nextItem && typeof State !== "undefined" && State.imageVotes) {
      const v = State.imageVotes[nextItem.id] || { score: 0, userVote: 0 };
      upBtn.dataset.cmeUpvote = nextItem.id;
      upBtn.classList.toggle("is-active", v.userVote === 1);
      const sp = upBtn.querySelector("span");
      if (sp) sp.textContent = `Upvote (${Number(v.score) || 0})`;
    }

    const prevBtn = carouselEl.querySelector(".cme-arrow.is-prev");
    const nextBtn = carouselEl.querySelector(".cme-arrow.is-next");
    if (prevBtn) prevBtn.disabled = newIdx <= 0;
    if (nextBtn) nextBtn.disabled = newIdx >= entry.embed.items.length - 1;

    syncTrackGeometry(carouselEl);
  }

  function scheduleTrackSync(carouselEl, mountKey, recenterActive = false) {
    const existing = CmeState.geomRafs.get(mountKey);
    if (existing) {
      existing.recenter = existing.recenter || recenterActive;
      return;
    }
    const job = { recenter: recenterActive, id: 0 };
    job.id = requestAnimationFrame(() => {
      CmeState.geomRafs.delete(mountKey);
      if (!carouselEl.isConnected) return;
      syncTrackGeometry(carouselEl);
      if (job.recenter && !CmeState.progScroll.get(mountKey)) {
        scrollTrackToIndex(carouselEl, CmeState.activeIndexes.get(mountKey) || 0, "auto");
      }
    });
    CmeState.geomRafs.set(mountKey, job);
  }

  function bindAspectRatioSizing(carouselEl, mountKey) {
    carouselEl.querySelectorAll("img.cme-slide-img").forEach((img) => {
      function apply() {
        const slide = img.closest(".cme-slide");
        if (!slide) return;
        const ratio = clampRatio(img.naturalWidth, img.naturalHeight);
        if (ratio) {
          slide.style.aspectRatio = ratio.toFixed(4);
          scheduleTrackSync(carouselEl, mountKey, slide.classList.contains("is-active"));
        }
      }
      if (img.complete && img.naturalWidth > 0) apply();
      else img.addEventListener("load", apply, { once: true });
    });
  }

  function bindCarousel(mountKey) {
    const entry = CmeState.mounts.get(mountKey);
    if (!entry) return;
    const { el, embed } = entry;
    const carouselEl = el.querySelector(".cme-carousel");
    if (!carouselEl) return;

    bindAspectRatioSizing(carouselEl, mountKey);
    carouselEl.querySelectorAll("video.cme-real-video").forEach((v) => {
      wireRealVideo(v.closest(".cme-slide"), v, mountKey);
    });

    requestAnimationFrame(() => {
      syncTrackGeometry(carouselEl);
      const cur = CmeState.activeIndexes.get(mountKey) || 0;
      scrollTrackToIndex(carouselEl, cur, "auto");
      scrollThumbIntoView(carouselEl, cur, "auto");
    });

    const track = carouselEl.querySelector(".cme-track");
    if (track && embed.items.length > 1) {
      track.addEventListener("scroll", () => {
        if (CmeState.progScroll.get(mountKey)) return;
        clearTimeout(CmeState.scrollTimers.get(`scroll-${mountKey}`));
        CmeState.scrollTimers.set(`scroll-${mountKey}`, setTimeout(() => {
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
          if (closest !== CmeState.activeIndexes.get(mountKey)) syncActiveUI(mountKey, closest);
        }, 60));
      }, { passive: true });
    }

    carouselEl.addEventListener("click", async (e) => {
      const arrow = e.target.closest("[data-nav-dir]");
      if (arrow) {
        const cur = CmeState.activeIndexes.get(mountKey) || 0;
        const nextIdx = Math.max(0, Math.min(embed.items.length - 1, cur + Number(arrow.dataset.navDir)));
        syncActiveUI(mountKey, nextIdx);
        scrollTrackToIndex(carouselEl, nextIdx, "smooth");
        return;
      }

      const thumb = e.target.closest("[data-thumb-index]");
      if (thumb) {
        const idx = Number(thumb.dataset.thumbIndex);
        syncActiveUI(mountKey, idx);
        scrollTrackToIndex(carouselEl, idx, "smooth");
        return;
      }

      const cta = e.target.closest("[data-cme-cta]");
      if (cta) {
        const action = cta.dataset.cmeCta;
        if (action === "reveal-nsfw") {
          if (typeof State !== "undefined") State.showR18 = true;
          CmeState.mounts.forEach((_, k) => renderMount(k));
        } else if (action === "signin") {
          if (typeof openSheet === "function" && typeof sheetPersona === "function") openSheet(sheetPersona);
        } else if (action === "redeem-key") {
          if (isSignedInMember() && typeof openSheet === "function" && typeof sheetRedeem === "function") openSheet(sheetRedeem);
          else if (typeof openSheet === "function" && typeof sheetPersona === "function") openSheet(sheetPersona);
        } else if (action === "unlock") {
          if (typeof nav === "function") nav("/vault");
        }
        return;
      }

      const slideClick = e.target.closest(".cme-slide");
      if (slideClick && !e.target.closest(".cme-lock-overlay") && !e.target.closest(".cme-video-hud") && !e.target.closest(".cme-video-center-play")) {
        const idx = Number(slideClick.dataset.slideIndex);
        if (idx !== CmeState.activeIndexes.get(mountKey)) {
          syncActiveUI(mountKey, idx);
          scrollTrackToIndex(carouselEl, idx, "smooth");
        } else if (embed.items[idx]?.media_type !== "video") {
          openLightbox(mountKey, idx);
        }
        return;
      }

      const noteToggle = e.target.closest("[data-toggle-note]");
      if (noteToggle) {
        if (CmeState.expandedNotes.has(mountKey)) CmeState.expandedNotes.delete(mountKey);
        else CmeState.expandedNotes.add(mountKey);
        renderMount(mountKey);
        return;
      }

      const likeBtn = e.target.closest("[data-like]");
      if (likeBtn && embed.postId) {
        if (CmeState.likePending.has(embed.postId)) return;
        if (typeof toggleMediaPostLikeBackend !== "function") return;
        CmeState.likePending.add(embed.postId);
        likeBtn.disabled = true;
        try {
          const res = await toggleMediaPostLikeBackend(embed.postId);
          const row = Array.isArray(res) ? res[0] : res;
          if (row && typeof row.like_count !== "undefined") {
            embed.likes = Number(row.like_count) || 0;
            embed.liked = Boolean(row.user_liked);
          } else {
            embed.liked = !embed.liked;
            embed.likes = Math.max(0, embed.likes + (embed.liked ? 1 : -1));
          }
          // Sync back to D.MEDIA_POSTS cache
          if (Array.isArray(D.MEDIA_POSTS)) {
            const cached = D.MEDIA_POSTS.find((p) => p.id === embed.postId);
            if (cached) {
              cached.like_count = embed.likes;
              cached.user_liked = embed.liked;
            }
          }
          likeBtn.classList.toggle("is-liked", embed.liked);
          likeBtn.setAttribute("aria-pressed", String(embed.liked));
          const sp = likeBtn.querySelector("span");
          if (sp) sp.textContent = String(embed.likes);
        } catch (err) {
          notify("Could not update like", err?.message || "Please try again.", { kind: "bad" });
        } finally {
          CmeState.likePending.delete(embed.postId);
          likeBtn.disabled = false;
        }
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

      const upvoteBtn = e.target.closest("[data-cme-upvote]");
      if (upvoteBtn && typeof submitGalleryVote === "function") {
        const imgId = upvoteBtn.dataset.cmeUpvote;
        if (!imgId || CmeState.votePending.has(imgId)) return;
        CmeState.votePending.add(imgId);
        try {
          const curVote = (typeof State !== "undefined" && State.imageVotes?.[imgId]?.userVote) || 0;
          const nextVote = await submitGalleryVote(imgId, curVote === 1 ? 0 : 1);
          upvoteBtn.classList.toggle("is-active", nextVote?.userVote === 1);
          const sp = upvoteBtn.querySelector("span");
          if (sp) sp.textContent = `Upvote (${Number(nextVote?.score) || 0})`;
          closeAllMoreMenus();
        } catch (err) {
          notify("Could not save vote", err?.message || "Sign in to vote on gallery art.", { kind: "bad" });
        } finally {
          CmeState.votePending.delete(imgId);
        }
        return;
      }

      if (e.target.closest("[data-open-comments]")) {
        closeAllMoreMenus();
        openCommentsDrawer(mountKey);
        return;
      }

      if (e.target.closest("[data-inspect]")) {
        closeAllMoreMenus();
        openLightbox(mountKey, CmeState.activeIndexes.get(mountKey) || 0);
      }
    });
  }

  function renderMount(mountKey) {
    const entry = CmeState.mounts.get(mountKey);
    if (!entry) return;
    entry.el.hidden = false;
    entry.el.removeAttribute("data-state");
    entry.el.dataset.cmeKey = mountKey;
    entry.el.innerHTML = buildCarouselHTML(mountKey, entry.embed);
    bindCarousel(mountKey);
    if (CmeState.observer) CmeState.observer.observe(entry.el);
  }

  /* ---------- Scoped Media Post Comments Drawer ---------- */
  async function openCommentsDrawer(mountKey) {
    const entry = CmeState.mounts.get(mountKey);
    if (!entry || entry.embed.kind !== "media_post" || !entry.embed.postId) return;
    ensureOverlays();
    const wasOpen = Boolean(CmeState.drawerMountKey);
    if (!wasOpen) CmeState.drawerReturnFocus = document.activeElement;
    CmeState.drawerMountKey = mountKey;
    syncDrawerTheme();
    renderCommentsDrawer();
    document.getElementById("cme-drawer-backdrop").classList.add("is-open");
    const drawer = document.getElementById("cme-comment-drawer");
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    syncOverlayBodyLock();
    if (!wasOpen) {
      requestAnimationFrame(() => {
        if (CmeState.drawerMountKey) {
          (document.getElementById("cme-drawer-close") || drawer)?.focus();
        }
      });
    }

    const postId = entry.embed.postId;
    if (!CmeState.commentsByPost.has(postId) && typeof loadMediaPostComments === "function") {
      try {
        const rows = await loadMediaPostComments(postId);
        CmeState.commentsByPost.set(postId, Array.isArray(rows) ? rows : []);
        if (CmeState.drawerMountKey === mountKey) renderCommentsDrawer();
        updateCommentCountBadge(mountKey, (rows || []).length);
      } catch (err) {
        notify("Could not load comments", err?.message || "Please try again.", { kind: "bad" });
      }
    }
  }

  function updateCommentCountBadge(mountKey, count) {
    const entry = CmeState.mounts.get(mountKey);
    if (!entry) return;
    entry.embed.commentCount = count;
    const btn = entry.el.querySelector("[data-open-comments] span");
    if (btn) btn.textContent = String(count);
  }

  function closeCommentsDrawer() {
    const wasOpen = Boolean(CmeState.drawerMountKey);
    const ta = document.querySelector("#cme-drawer-footer textarea");
    if (ta && CmeState.drawerMountKey) CmeState.drawerDrafts.set(CmeState.drawerMountKey, ta.value);
    CmeState.drawerMountKey = null;
    document.getElementById("cme-drawer-backdrop")?.classList.remove("is-open");
    const dr = document.getElementById("cme-comment-drawer");
    if (dr) {
      dr.classList.remove("is-open");
      dr.setAttribute("aria-hidden", "true");
    }
    syncOverlayBodyLock();
    if (wasOpen && CmeState.drawerReturnFocus?.isConnected) {
      CmeState.drawerReturnFocus.focus();
    }
    CmeState.drawerReturnFocus = null;
  }

  function renderCommentsDrawer() {
    const mountKey = CmeState.drawerMountKey;
    const entry = CmeState.mounts.get(mountKey);
    if (!entry || !entry.embed.postId) return;
    syncDrawerTheme();
    const embed = entry.embed;
    const rows = CmeState.commentsByPost.get(embed.postId) || [];
    document.getElementById("cme-drawer-count").textContent = String(rows.length);
    document.getElementById("cme-drawer-sub").textContent = `${embed.postTitle} · ${embed.items.length} items`;

    const listEl = document.getElementById("cme-drawer-list");
    listEl.innerHTML = rows.length
      ? rows.map((c) => `
          <div class="cme-comment-item">
            <div class="cme-comment-item-meta">
              <span class="cme-comment-item-author">${safeEsc(c.author || "Reader")}</span>
              <span class="cme-comment-item-time">${safeEsc(fmtShortDate(c.created_at) || "Recent")}</span>
            </div>
            <p class="cme-comment-item-body">${safeEsc(c.text || "")}</p>
          </div>
        `).join("")
      : '<p style="font-size:13px;color:var(--read-dim);margin:0;">No comments on this media post yet.</p>';

    const footerEl = document.getElementById("cme-drawer-footer");
    const draft = CmeState.drawerDrafts.get(mountKey) || "";
    footerEl.innerHTML = `
      <form class="cme-drawer-form" id="cme-drawer-form">
        <textarea class="cme-drawer-textarea" id="cme-drawer-textarea" placeholder="Add a comment on this media post…">${safeEsc(draft)}</textarea>
        <div class="cme-drawer-submit-row">
          <button type="submit" class="cme-drawer-submit">Post Comment</button>
        </div>
      </form>
    `;
    const ta = footerEl.querySelector("#cme-drawer-textarea");
    const submitBtn = footerEl.querySelector("button[type=submit]");
    ta.addEventListener("input", () => CmeState.drawerDrafts.set(mountKey, ta.value));
    footerEl.querySelector("#cme-drawer-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text || typeof postMediaPostComment !== "function") return;
      submitBtn.disabled = true;
      try {
        const updated = await postMediaPostComment(embed.postId, text);
        CmeState.commentsByPost.set(embed.postId, Array.isArray(updated) ? updated : []);
        CmeState.drawerDrafts.set(mountKey, "");
        if (CmeState.drawerMountKey === mountKey) renderCommentsDrawer();
        updateCommentCountBadge(mountKey, (updated || []).length);
        notify("Comment posted", null);
      } catch (err) {
        notify("Comment not posted", err?.message || "Please try again.", { kind: "bad" });
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  /* ---------- Fullscreen Lightbox ---------- */
  function openLightbox(mountKey, index) {
    ensureOverlays();
    pauseActiveVideo();
    const wasOpen = Boolean(CmeState.lightbox.open);
    if (!wasOpen) CmeState.lightboxReturnFocus = document.activeElement;
    CmeState.lightbox = { open: true, mountKey, index, zoomed: false };
    renderLightbox();
    const lb = document.getElementById("cme-lightbox");
    lb.classList.add("is-open");
    lb.classList.remove("is-zoomed");
    lb.setAttribute("aria-hidden", "false");
    syncOverlayBodyLock();
    if (!wasOpen) {
      requestAnimationFrame(() => {
        if (CmeState.lightbox.open) {
          (document.getElementById("cme-lb-close") || lb)?.focus();
        }
      });
    }
  }

  function closeLightbox() {
    const lb = document.getElementById("cme-lightbox");
    if (!lb) return;
    const wasOpen = Boolean(CmeState.lightbox.open);
    const v = lb.querySelector("video");
    if (v) try { v.pause(); } catch (_) {}
    CmeState.lightbox.open = false;
    CmeState.lightbox.zoomed = false;
    lb.classList.remove("is-open", "is-zoomed");
    lb.setAttribute("aria-hidden", "true");
    syncOverlayBodyLock();
    if (wasOpen && CmeState.lightboxReturnFocus?.isConnected) {
      CmeState.lightboxReturnFocus.focus();
    }
    CmeState.lightboxReturnFocus = null;
  }

  function stepLightbox(dir) {
    const entry = CmeState.mounts.get(CmeState.lightbox.mountKey);
    if (!entry) return;
    const len = entry.embed.items.length;
    CmeState.lightbox.index = (CmeState.lightbox.index + dir + len) % len;
    CmeState.lightbox.zoomed = false;
    document.getElementById("cme-lightbox")?.classList.remove("is-zoomed");
    renderLightbox();
  }

  function renderLightbox() {
    const entry = CmeState.mounts.get(CmeState.lightbox.mountKey);
    if (!entry) return;
    const embed = entry.embed;
    const item = embed.items[CmeState.lightbox.index];
    if (!item) return;
    const access = getItemAccess(item);

    document.getElementById("cme-lb-counter").textContent = `${String(CmeState.lightbox.index + 1).padStart(2, "0")} / ${String(embed.items.length).padStart(2, "0")}`;
    document.getElementById("cme-lb-title").textContent = item.title;
    document.getElementById("cme-lb-caption").textContent = item.caption || embed.sublabel || "";
    document.getElementById("cme-lb-zoom-label").textContent = CmeState.lightbox.zoomed ? "Fit" : "Zoom";
    document.getElementById("cme-lb-zoom").setAttribute("aria-pressed", String(CmeState.lightbox.zoomed));

    const host = document.getElementById("cme-lb-media-host");
    if (access.locked) {
      host.innerHTML = `<div style="padding:36px 26px;border-radius:14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.16);text-align:center;max-width:420px;">
        <div style="color:#e0be70;margin-bottom:10px;">${ICONS.lock}</div>
        <p style="font-family:var(--cme-font-serif);font-size:17px;margin:0 0 8px;">${safeEsc(access.title)}</p>
        <p style="font-size:13px;color:rgba(243,237,226,0.75);margin:0;">${safeEsc(access.reason)}</p>
      </div>`;
    } else if (item.media_type === "video") {
      host.innerHTML = `<video data-cme-lb-item-id="${safeEsc(item.id)}" controls playsinline ${item.poster ? `poster="${safeEsc(item.poster)}"` : ""} src="${safeEsc(item.src)}"></video>`;
      const lbVid = host.querySelector("video");
      if (lbVid) wireVideoErrorRecovery(lbVid, CmeState.lightbox.mountKey);
    } else {
      host.innerHTML = `<img data-cme-lb-item-id="${safeEsc(item.id)}" src="${safeEsc(item.src)}" alt="${safeEsc(item.title)}">`;
    }
    const hideNav = embed.items.length <= 1;
    document.getElementById("cme-lb-prev").style.display = hideNav ? "none" : "grid";
    document.getElementById("cme-lb-next").style.display = hideNav ? "none" : "grid";
  }

  /* ---------- Public API ---------- */
  async function mountAll() {
    const prose = document.getElementById("prose");
    if (!prose) return;
    const nodes = Array.from(prose.querySelectorAll(".chapter-media-embed"));
    if (!nodes.length) return;

    ensureOverlays();
    if (CmeState.observer) CmeState.observer.disconnect();
    CmeState.observer = new IntersectionObserver((entries) => {
      if (!CmeState.activeVideoEl || CmeState.activeVideoEl.paused) return;
      entries.forEach((ev) => {
        if (ev.target.dataset.cmeKey === CmeState.activeVideoKey && !ev.isIntersecting) {
          pauseActiveVideo();
        }
      });
    }, { threshold: 0.15 });

    CmeState.mounts.clear();

    const feedById = new Map((Array.isArray(D.MEDIA_POSTS) ? D.MEDIA_POSTS : []).map((p) => [p.id, p]));
    const galleryById = new Map((Array.isArray(D.GALLERY_IMAGES) ? D.GALLERY_IMAGES : []).map((g) => [g.id, g]));

    const missingPostIds = new Set();
    const missingGalleryIds = new Set();

    const descriptors = nodes.map((el) => {
      const kind = el.getAttribute("data-embed-kind") || (el.getAttribute("data-gallery-ids") ? "gallery" : "media_post");
      if (kind === "gallery") {
        const ids = (el.getAttribute("data-gallery-ids") || "")
          .split(",").map((s) => s.trim()).filter((s) => UUID_RE.test(s));
        ids.forEach((id) => { if (!galleryById.has(id) && !CmeState.extraGallery.has(id)) missingGalleryIds.add(id); });
        return { el, kind: "gallery", ids, label: el.getAttribute("data-gallery-label") || "" };
      }
      const postId = (el.getAttribute("data-media-post-id") || "").trim();
      if (UUID_RE.test(postId) && !feedById.has(postId) && !CmeState.extraPosts.has(postId)) {
        missingPostIds.add(postId);
      }
      return { el, kind: "media_post", postId };
    });

    // Batched lookups for any embedded UUIDs missing from D caches
    const tasks = [];
    if (missingPostIds.size && typeof loadMediaPostsByIdsBackend === "function") {
      tasks.push(
        loadMediaPostsByIdsBackend([...missingPostIds]).then((rows) => {
          (rows || []).forEach((r) => CmeState.extraPosts.set(r.id, r));
        }).catch(() => {})
      );
    }
    if (missingGalleryIds.size && typeof getSupabase === "function") {
      const client = getSupabase();
      if (client) {
        tasks.push(
          client.from("character_gallery_images")
            .select("id, character_id, image_url, caption, image_tags, is_published, characters(id, story_id, name)")
            .in("id", [...missingGalleryIds])
            .eq("is_published", true)
            .then(({ data, error }) => {
              if (!error && Array.isArray(data)) {
                data.forEach((r) => CmeState.extraGallery.set(r.id, r));
              }
            }).catch(() => {})
        );
      }
    }
    if (tasks.length) await Promise.all(tasks);

    // Abort cleanly if user navigated away during fetch
    if (!document.getElementById("prose") || document.getElementById("prose") !== prose) return;

    // Re-read D.MEDIA_POSTS and D.GALLERY_IMAGES after async fetches in case fallback or concurrent load populated them
    const latestFeedById = new Map((Array.isArray(D.MEDIA_POSTS) ? D.MEDIA_POSTS : []).map((p) => [p.id, p]));
    const latestGalleryById = new Map((Array.isArray(D.GALLERY_IMAGES) ? D.GALLERY_IMAGES : []).map((g) => [g.id, g]));

    const allGalleryIdsForVotes = [];
    descriptors.forEach((desc) => {
      const key = `cme-${++CmeState.mountSeq}`;
      if (desc.kind === "gallery") {
        const rows = desc.ids
          .map((id) => latestGalleryById.get(id) || CmeState.extraGallery.get(id))
          .filter(Boolean);
        const embed = rows.length ? normalizeGalleryRows(rows, desc.label) : null;
        if (!embed) {
          desc.el.setAttribute("data-state", "omitted");
          desc.el.hidden = true;
          return;
        }
        desc.el.hidden = false;
        desc.el.removeAttribute("data-state");
        embed.items.forEach((it) => allGalleryIdsForVotes.push(it.id));
        CmeState.mounts.set(key, { el: desc.el, embed });
        renderMount(key);
      } else {
        const row = latestFeedById.get(desc.postId) || CmeState.extraPosts.get(desc.postId) || null;
        if (!row || !Array.isArray(row.items) || !row.items.length) {
          console.warn("[ChapterMediaEmbed] Omitting media_post embed:", desc.postId);
          desc.el.setAttribute("data-state", "omitted");
          desc.el.hidden = true;
          return;
        }
        desc.el.hidden = false;
        desc.el.removeAttribute("data-state");
        const embed = normalizeMediaPostRow(row);
        CmeState.mounts.set(key, { el: desc.el, embed });
        renderMount(key);
      }
    });

    if (CmeState.themeObserver) CmeState.themeObserver.disconnect();
    const readerEl = document.getElementById("reader");
    if (readerEl && typeof MutationObserver !== "undefined") {
      CmeState.themeObserver = new MutationObserver(() => syncDrawerTheme());
      CmeState.themeObserver.observe(readerEl, { attributes: true, attributeFilter: ["class", "style"] });
    }
    syncDrawerTheme();

    if (allGalleryIdsForVotes.length && typeof fetchGalleryVotes === "function") {
      fetchGalleryVotes([...new Set(allGalleryIdsForVotes)]).then(() => {
        CmeState.mounts.forEach((entry, k) => {
          if (entry.embed.kind !== "gallery") return;
          const idx = CmeState.activeIndexes.get(k) || 0;
          const item = entry.embed.items[idx];
          const upBtn = entry.el.querySelector("[data-cme-upvote]");
          if (upBtn && item && typeof State !== "undefined" && State.imageVotes) {
            const v = State.imageVotes[item.id] || { score: 0, userVote: 0 };
            upBtn.classList.toggle("is-active", v.userVote === 1);
            const sp = upBtn.querySelector("span");
            if (sp) sp.textContent = `Upvote (${Number(v.score) || 0})`;
          }
        });
      }).catch(() => {});
    }

    ensureSignedRefreshScheduled();
  }

  function hasMountedPrivateStudioMedia() {
    let found = false;
    CmeState.mounts.forEach((entry) => {
      if (found || entry.embed.kind !== "media_post" || !entry.embed.postId) return;
      const row = (Array.isArray(D.MEDIA_POSTS) ? D.MEDIA_POSTS.find((p) => p.id === entry.embed.postId) : null)
        || CmeState.extraPosts.get(entry.embed.postId);
      if (row && Array.isArray(row.items) && row.items.some((it) => it && it.studio_private)) {
        found = true;
      }
    });
    return found;
  }

  function ensureSignedRefreshScheduled() {
    clearTimeout(CmeState.extraRefreshTimer);
    CmeState.extraRefreshTimer = 0;
    if (!hasMountedPrivateStudioMedia()) return;

    const lifetimeSec = Number(window.MediaStorage?.lifetimeSeconds || 600);
    const refreshLeadMs = Math.max(30000, (lifetimeSec - 90) * 1000);

    // Activate backend.js scheduleMediaFeedRefresh when CmeState.extraPosts holds signed studio media
    if (typeof mediaLinksUntil !== "undefined" && !mediaLinksUntil && window.MediaStorage && Array.isArray(D.MEDIA_POSTS) && D.MEDIA_POSTS.length) {
      mediaLinksUntil = Date.now() + refreshLeadMs;
      if (typeof mediaLinkHardRefreshAt !== "undefined") mediaLinkHardRefreshAt = mediaLinksUntil + 60000;
    }
    const backendRefreshCanRun = typeof scheduleMediaFeedRefresh === "function"
      && typeof mediaLinksUntil === "number"
      && mediaLinksUntil > 0
      && Array.isArray(D.MEDIA_POSTS)
      && D.MEDIA_POSTS.length > 0;
    if (backendRefreshCanRun) {
      scheduleMediaFeedRefresh();
      return;
    }

    // Fallback timer when D.MEDIA_POSTS is empty and only CmeState.extraPosts holds signed studio media
    if (!CmeState.extraLinksUntil || CmeState.extraLinksUntil <= Date.now()) {
      CmeState.extraLinksUntil = Date.now() + refreshLeadMs;
      CmeState.extraHardRefreshAt = CmeState.extraLinksUntil + 60000;
    }
    const delay = Math.max(500, CmeState.extraLinksUntil - Date.now());
    CmeState.extraRefreshTimer = setTimeout(async () => {
      if (typeof route !== "undefined" && route.name !== "read") return;
      const activeVideos = Array.from(document.querySelectorAll(".cme-real-video, #cme-lb-media-host video"));
      if (document.visibilityState === "hidden" || (Date.now() < CmeState.extraHardRefreshAt && activeVideos.some((el) => !el.paused))) {
        CmeState.extraLinksUntil = Date.now() + 15000;
        ensureSignedRefreshScheduled();
        return;
      }
      const pastHardDeadline = Date.now() >= CmeState.extraHardRefreshAt;
      CmeState.extraLinksUntil = 0;
      await refreshSignedUrls({ forceResign: true, forceActiveVideo: pastHardDeadline }).catch(() => {});
      ensureSignedRefreshScheduled();
    }, delay);
  }

  function swapVideoSourceInPlace(vid, nextSrc, nextPoster, forceSwap) {
    if (!vid || !nextSrc || vid.getAttribute("src") === nextSrc) return;
    if (!vid.paused && !vid.ended && !vid.error && !forceSwap) return;
    const wasPlaying = !vid.paused && !vid.ended;
    const ct = vid.currentTime || 0;
    vid.src = nextSrc;
    if (nextPoster) vid.poster = nextPoster;
    vid.addEventListener("loadedmetadata", () => {
      if (ct > 0) {
        try { vid.currentTime = ct; } catch (_) {}
      }
      if (wasPlaying) vid.play().catch(() => {});
    }, { once: true });
  }

  async function refreshSignedUrls(opts = {}) {
    if (CmeState.refreshInFlight) return CmeState.refreshInFlight;

    const task = (async () => {
      const postIds = [];
      CmeState.mounts.forEach((entry) => {
        if (entry.embed.kind === "media_post" && entry.embed.postId) postIds.push(entry.embed.postId);
      });
      const uniqueIds = [...new Set(postIds)];
      if (!uniqueIds.length) return;

      const refreshed = opts.forceResign
        ? new Map()
        : new Map((Array.isArray(D.MEDIA_POSTS) ? D.MEDIA_POSTS : []).map((p) => [p.id, p]));
      const needRpc = uniqueIds.filter((id) => !refreshed.has(id));
      if (needRpc.length && typeof loadMediaPostsByIdsBackend === "function") {
        const extra = await loadMediaPostsByIdsBackend(needRpc).catch(() => []);
        (extra || []).forEach((r) => {
          refreshed.set(r.id, r);
          CmeState.extraPosts.set(r.id, r);
        });
      }

      const hardExpired = typeof mediaLinkHardRefreshAt === "number"
        && mediaLinkHardRefreshAt > 0
        && Date.now() >= mediaLinkHardRefreshAt;
      const forceVideo = Boolean(opts.forceActiveVideo || hardExpired);

      // In-place URL swap — NEVER rebuild DOM or reset video/scroll/drawer draft
      CmeState.mounts.forEach((entry) => {
        if (entry.embed.kind !== "media_post") return;
        const row = refreshed.get(entry.embed.postId);
        if (!row) return;
        const next = normalizeMediaPostRow(row);
        entry.embed.items = next.items;
        next.items.forEach((item) => {
          const access = getItemAccess(item);
          const selId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(item.id) : item.id.replace(/"/g, "");
          const img = entry.el.querySelector(`img.cme-slide-img[data-cme-item-id="${selId}"]`);
          if (img && access.displaySrc && img.getAttribute("src") !== access.displaySrc) {
            img.src = access.displaySrc;
          }
          const thumb = entry.el.querySelector(`img[data-cme-thumb-id="${selId}"]`);
          const tSrc = access.locked ? access.displaySrc : (item.media_type === "video" ? (item.poster || "") : item.src);
          if (thumb && tSrc && thumb.getAttribute("src") !== tSrc) {
            thumb.src = tSrc;
          }
          const vid = entry.el.querySelector(`video.cme-real-video[data-cme-item-id="${selId}"]`);
          if (vid && item.src) {
            swapVideoSourceInPlace(vid, item.src, item.poster, forceVideo);
          }
        });
      });

      // Update open #cme-lightbox media src in place without closing or resetting zoom
      if (CmeState.lightbox.open && CmeState.lightbox.mountKey) {
        const lbEntry = CmeState.mounts.get(CmeState.lightbox.mountKey);
        const lbItem = lbEntry?.embed?.kind === "media_post"
          ? lbEntry.embed.items[CmeState.lightbox.index]
          : null;
        const host = document.getElementById("cme-lb-media-host");
        if (lbItem && host) {
          const lbImg = host.querySelector("img");
          if (lbImg && lbItem.src && lbImg.getAttribute("src") !== lbItem.src) {
            lbImg.src = lbItem.src;
          }
          const lbVid = host.querySelector("video");
          if (lbVid && lbItem.src) {
            swapVideoSourceInPlace(lbVid, lbItem.src, lbItem.poster, forceVideo);
          }
        }
      }
    })();

    CmeState.refreshInFlight = task;
    try {
      await task;
    } finally {
      if (CmeState.refreshInFlight === task) CmeState.refreshInFlight = null;
    }
  }

  function unmount() {
    if (CmeState.observer) {
      CmeState.observer.disconnect();
      CmeState.observer = null;
    }
    if (CmeState.themeObserver) {
      CmeState.themeObserver.disconnect();
      CmeState.themeObserver = null;
    }
    clearTimeout(CmeState.extraRefreshTimer);
    CmeState.extraRefreshTimer = 0;
    CmeState.extraLinksUntil = 0;
    CmeState.extraHardRefreshAt = 0;
    CmeState.scrollTimers.forEach((timerId) => clearTimeout(timerId));
    CmeState.scrollTimers.clear();
    CmeState.progScroll.clear();
    if (typeof cancelAnimationFrame === "function") {
      CmeState.geomRafs.forEach((job) => { if (job?.id) cancelAnimationFrame(job.id); });
    }
    CmeState.geomRafs.clear();
    pauseActiveVideo();
    closeCommentsDrawer();
    closeLightbox();
    CmeState.activeVideoEl = null;
    CmeState.activeVideoKey = null;
    CmeState.mounts.clear();
    CmeState.activeIndexes.clear();
    CmeState.expandedNotes.clear();
    CmeState.drawerDrafts.clear();
  }

  function clearCache() {
    CmeState.extraPosts.clear();
    CmeState.extraGallery.clear();
    CmeState.commentsByPost.clear();
  }

  window.ChapterMediaEmbed = {
    mountAll,
    refreshSignedUrls,
    unmount,
    clearCache
  };
}());

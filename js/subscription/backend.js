/* Extracted from js/subscription/aether-app.js. Classic browser script; keep script order in index.html. */
"use strict";

/* ============ Supabase story/catalog bridge ============ */
const backendState = { loaded:false, loading:false, error:null, usingFixtures:false };
const communityState = { commentsLoaded:{}, reactionsLoaded:{} };
const BACKEND_REQUEST_TIMEOUT_MS = 12000;
const BACKEND_REQUEST_RETRIES = 1;
function backendWait(ms){ return new Promise(resolve => window.setTimeout(resolve, ms)); }
function backendFriendlyError(error, label){
  if (error?.readerMessage) return error;
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const timedOut = error?.code === "reader_timeout" || error?.name === "AbortError";
  const networkFailed = /failed to fetch|networkerror|network request failed|load failed/i.test(String(error?.message || ""));
  const message = offline
    ? "You appear to be offline. Reconnect, then try again."
    : timedOut
      ? `${label} took too long to respond. Please try again.`
      : networkFailed
        ? "Unable to reach the reader service. Check your connection and try again."
      : (error?.message || `Unable to load ${label}. Please try again.`);
  const wrapped = new Error(message);
  wrapped.code = offline ? "reader_offline" : timedOut ? "reader_timeout" : networkFailed ? "reader_network" : (error?.code || "reader_request_failed");
  wrapped.status = error?.status;
  wrapped.readerMessage = true;
  wrapped.cause = error;
  return wrapped;
}
function backendErrorIsTransient(error){
  const status = Number(error?.status || error?.cause?.status || 0);
  const code = String(error?.code || error?.cause?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  return code === "reader_timeout" || code === "reader_offline" || code === "reader_network" || status === 408 || status === 429 || status >= 500 || /failed to fetch|network|timeout|load failed/.test(message);
}
async function runBackendRequest(label, requestFactory, options = {}){
  const timeoutMs = Number(options.timeoutMs || BACKEND_REQUEST_TIMEOUT_MS);
  const retries = Number.isFinite(Number(options.retries)) ? Number(options.retries) : BACKEND_REQUEST_RETRIES;
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) throw backendFriendlyError(null, label);
    let timer = null;
    try {
      const timeout = new Promise((_, reject) => {
        timer = window.setTimeout(() => {
          const error = new Error(`${label} timed out.`);
          error.code = "reader_timeout";
          reject(error);
        }, timeoutMs);
      });
      const result = await Promise.race([Promise.resolve().then(requestFactory), timeout]);
      if (result?.error) throw result.error;
      return result?.data ?? result;
    } catch (error) {
      lastError = backendFriendlyError(error, label);
      if (attempt >= retries || !backendErrorIsTransient(lastError) || lastError.code === "reader_offline") throw lastError;
      await backendWait(500 * (attempt + 1));
    } finally {
      if (timer) window.clearTimeout(timer);
    }
  }
  throw lastError || backendFriendlyError(null, label);
}
function estimateReadTime(row){
  const words = Number(row.word_count || row.words || 0);
  return Math.max(1, Math.round(words / 220)) || 6;
}
function colorPair(row, index){
  const accents = ["#c75b6b", "#d4b06a", "#5bb8c9", "#9a7ed1", "#8fb98a", "#e08a4a"];
  const local = CONFIG.storyPresentation?.[row.id];
  const accent = local?.accent || accents[index % accents.length];
  return { accent, accent2: local?.accent2 || accent };
}
function normalizeBackendStory(row, index){
  const colors = colorPair(row, index);
  return {
    id: row.id,
    slug: row.slug || row.id,
    title: row.title || "Untitled story",
    author: row.author || row.author_name || SITE_NAME,
    tagline: row.short_description || row.tagline || row.subtitle || "Open the chapter shelf.",
    premise: row.synopsis || row.description || row.short_description || "",
    recapSafe: row.short_description || row.synopsis || "",
    genre: row.genre || row.category || "Serial fiction",
    status: row.status || "ongoing",
    motif: row.motif || "arcs",
    tags: Array.isArray(row.tags) ? row.tags : [],
    arc: row.arc || "",
    cover_image_url: row.cover_image_url || row.cover_url || "",
    background_image_url: row.background_image_url || "",
    accent: colors.accent,
    accent2: colors.accent2,
    cast: [],
    glossary: [],
    chapters: [],
    wallpapers: [],
    backend: true
  };
}
function backendStateToAether(row){
  if (row.access_state === "temporarily_unavailable") return "temporarily_unavailable";
  if (row.can_read && row.access_state !== "free") return "unlocked";
  if (row.access_state === "free") return "free";
  if (row.is_nsfw || row.access_state === "locked_mature_code") return "locked";
  if (row.access_state === "early_access") return row.preview_text ? "preview" : "early";
  if (row.access_state === "key_locked") return "key";
  if (row.preview_text) return "preview";
  return "locked";
}
function mergeConsecutiveSystemBlocks(blocks){
  const merged = [];
  for (const b of blocks) {
    const prev = merged[merged.length - 1];
    if (b.t === "system" && prev && prev.t === "system") {
      prev.v = prev.v + "<br>" + b.v;
      if (b.variant === "caption") prev.variant = "caption";
    } else {
      merged.push({ ...b });
    }
  }
  return merged;
}
function textToBlocks(value){
  const raw = String(value || "").trim();
  if (!raw) return [];
  const EMBED_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const withoutImports = raw.replace(/<!--([\s\S]*?)-->/g, "");
  if (/<\/?(p|div|br|hr|h[1-6]|li|blockquote|a|img)\b/i.test(withoutImports)) {
    const container = document.createElement("div");
    container.innerHTML = withoutImports;
    container.querySelectorAll("script,style,iframe,object,embed,link,meta").forEach(node => node.remove());
    container.querySelectorAll(".sys-soft-break").forEach(node => node.replaceWith(document.createElement("br")));
    // Preserve validated inline chapter media embeds before generic attribute stripping
    const preservedEmbeds = new Map();
    let embedSeq = 0;
    container.querySelectorAll("div.chapter-media-embed").forEach(node => {
      const postId = String(node.getAttribute("data-media-post-id") || "").trim();
      const rawGallery = String(node.getAttribute("data-gallery-ids") || "").trim();
      if (EMBED_UUID_RE.test(postId)) {
        const key = String(++embedSeq);
        preservedEmbeds.set(key, { t: "media_post", postId });
        node.innerHTML = "";
        [...node.attributes].forEach(attr => node.removeAttribute(attr.name));
        node.setAttribute("data-cme-token", key);
      } else if (rawGallery) {
        const seen = new Set();
        const galleryIds = rawGallery.split(",").map(s => s.trim()).filter(id => {
          if (!EMBED_UUID_RE.test(id) || seen.has(id.toLowerCase())) return false;
          seen.add(id.toLowerCase());
          return true;
        }).slice(0, 24);
        if (!galleryIds.length) {
          node.remove();
          return;
        }
        const label = String(node.getAttribute("data-gallery-label") || "").replace(/\s+/g, " ").trim().slice(0, 80);
        const key = String(++embedSeq);
        preservedEmbeds.set(key, { t: "gallery_embed", galleryIds, label });
        node.innerHTML = "";
        [...node.attributes].forEach(attr => node.removeAttribute(attr.name));
        node.setAttribute("data-cme-token", key);
      } else {
        node.remove();
      }
    });
    container.querySelectorAll("*").forEach(node => {
      if (node.tagName === "DIV" && node.hasAttribute("data-cme-token")) return;
      if (!["P","DIV","BR","STRONG","B","EM","I","BLOCKQUOTE","H2","H3","H4","HR","UL","OL","LI","A","IMG","SPAN","U","S","SUB","SUP","PRE","CODE"].includes(node.tagName)) {
        const frag = document.createDocumentFragment();
        while (node.firstChild) frag.appendChild(node.firstChild);
        node.replaceWith(frag);
        return;
      }
      const isSystemMessage = node.tagName === "DIV" && node.classList.contains("sys-msg-box");
      const bracketSystem = ["P","DIV"].includes(node.tagName) && /^\[[\s\S]+\]$/.test((node.textContent || "").trim());
      [...node.attributes].forEach(attr => {
        const name = attr.name.toLowerCase();
        if (node.tagName === "A" && ["href", "target", "rel"].includes(name)) return;
        if (node.tagName === "IMG" && name === "src") return;
        node.removeAttribute(attr.name);
      });
      if (isSystemMessage || bracketSystem) node.dataset.systemMessage = "true";
    });
    const nodes = Array.from(container.children);
    const rawBlocks = nodes.map(node => {
      if (node.tagName === "DIV" && node.hasAttribute("data-cme-token")) {
        return preservedEmbeds.get(node.getAttribute("data-cme-token")) || null;
      }
      if (node.tagName === "HR") return { t:"scene" };
      if (["P","DIV"].includes(node.tagName) && /^-{2,3}$/.test((node.textContent || "").replace(/\u00a0/g, " ").trim())) return { t:"scene" };
      if (node.dataset.systemMessage === "true") {
        const text = (node.textContent || "").trim();
        const bracket = text.match(/^\[([\s\S]+)\]$/);
        const html = bracket ? esc(bracket[1].trim()).replace(/\n/g, "<br>") : (node.innerHTML || esc(text));
        return { t:"system", v: html, variant: node.querySelector("a[href]") ? "caption" : "" };
      }
      if (["H2","H3","H4"].includes(node.tagName)) return { t:"html", tag:node.tagName.toLowerCase(), v:node.innerHTML };
      if (node.tagName === "BLOCKQUOTE") return { t:"html", tag:"blockquote", v:node.innerHTML };
      if (["P","DIV"].includes(node.tagName)) return { t:"p", v:node.innerHTML || esc(node.textContent || "") };
      return { t:"p", v:node.outerHTML };
    }).filter(b => b && (b.t === "scene" || b.t === "media_post" || b.t === "gallery_embed" || String(b.v || "").trim()));
    const blocks = mergeConsecutiveSystemBlocks(rawBlocks);
    if (blocks.length) return blocks;
    const text = (container.textContent || "").trim();
    return text ? mergeConsecutiveSystemBlocks(text.split(/\n{2,}/).map(part => {
      const trimmed = part.trim();
      const bracket = trimmed.match(/^\[([\s\S]+)\]$/);
      if (/^-{2,3}$/.test(trimmed)) return { t:"scene" };
      return bracket ? { t:"system", v: esc(bracket[1].trim()).replace(/\n/g, "<br>") } : { t:"p", v: esc(trimmed) };
    }).filter(b => b.t === "scene" || String(b.v || "").trim())) : [];
  }
  return mergeConsecutiveSystemBlocks(withoutImports.split(/\n{2,}|\r?\n/).map(part => {
    const trimmed = part.trim();
    const bracket = trimmed.match(/^\[([\s\S]+)\]$/);
    if (/^-{2,3}$/.test(trimmed)) return { t:"scene" };
    return bracket ? { t:"system", v: esc(bracket[1].trim()).replace(/\n/g, "<br>") } : { t:"p", v: esc(trimmed) };
  }).filter(b => b.t === "scene" || String(b.v || "").trim()));
}
function normalizeBackendChapter(row, story){
  const state = backendStateToAether(row);
  const preview = !row.is_nsfw && row.preview_text ? textToBlocks(row.preview_text) : [];
  const wordCount = Number(row.word_count || row.words || 0);
  const readingPosition = Number(row.reading_position || 0) || (story.chapters.length + 1);
  const hasExplicitDisplayNumber = Object.prototype.hasOwnProperty.call(row, "display_number");
  const displayNumber = hasExplicitDisplayNumber
    ? (row.display_number != null && String(row.display_number).trim() !== "" ? String(row.display_number).trim() : null)
    : undefined;
  const requiredTierSlug = row.required_tier_slug || "";
  const requiredTierRank = row.required_tier_rank != null
    ? Number(row.required_tier_rank)
    : (row.required_tier_id ? null : 0);
  const isMaturePass = !!row.is_nsfw && (requiredTierSlug === "webnovel-pass" || row.access_state === "locked_mature_code");
  const tierLabel = row.access_state === "temporarily_unavailable"
    ? "Unavailable"
    : (!row.required_tier_id && !row.is_nsfw)
      ? "Public"
      : isMaturePass
        ? (row.required_tier_name || "Mature Access Pass")
        : (row.required_tier_name || requiredTierSlug || "Subscriber access");
  const rawArc = row.arc || story.arc || "";
  return {
    id: row.id,
    backend: true,
    story_id: row.story_id || story.id,
    n: Number(row.chapter_order || row.reading_position || row.order_index || row.chapter_number || 0) || (story.chapters.length + 1),
    reading_position: readingPosition,
    display_number: displayNumber,
    release_behavior: row.release_behavior || "standard",
    arc: /member\s*archive/i.test(rawArc) ? "" : rawArc,
    title: row.title || "Untitled chapter",
    state,
    tier: tierLabel,
    required_tier_id: row.required_tier_id || null,
    required_tier_name: row.required_tier_name || (!row.required_tier_id && !row.is_nsfw ? "Public" : (isMaturePass ? "Mature Access Pass" : "")),
    required_tier_slug: requiredTierSlug,
    required_tier_rank: requiredTierRank,
    next_unlock_at: row.next_unlock_at || null,
    next_unlock_tier_id: row.next_unlock_tier_id || null,
    next_unlock_tier_name: row.next_unlock_tier_name || null,
    next_unlock_tier_rank: row.next_unlock_tier_rank != null ? Number(row.next_unlock_tier_rank) : null,
    publicDate: row.public_release_at || row.public_release_date || "",
    readTime: estimateReadTime(row),
    wordCount,
    excerpt: row.is_nsfw ? "" : row.preview_text || "",
    preview,
    content: null,
    feed_images: [],
    is_nsfw: !!row.is_nsfw,
    maturePassWindow: isMaturePass,
    external_url: row.external_url || "",
    views: Number(row.views || 0),
    can_read_backend: !!row.can_read,
    access_state_backend: row.access_state || state,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}
function buildBackendUpdates(stories){
  const rows = [];
  stories.forEach(story => (story.chapters || []).forEach(ch => {
    const rawState = ch.access_state_backend || ch.state;
    const isFree = rawState === "free";
    const isEarly = rawState === "early_access" || rawState === "early" || ch.state === "early";
    const isUnlocked = rawState === "unlocked";
    const isMaturePass = !!ch.maturePassWindow || ch.required_tier_slug === "webnovel-pass" || rawState === "locked_mature_code";
    const lockedNote = isMaturePass
      ? "Requires Mature Access Pass or a paid subscription."
      : (ch.required_tier_name && ch.required_tier_name !== "Public")
        ? `Requires ${ch.required_tier_name} or higher.`
        : "Requires an active subscription.";

    rows.push({
      id:`be-${ch.id}`,
      when: ch.publicDate ? fmtDate(ch.publicDate) : "Latest",
      kind: isFree ? "public-unlock" : isEarly ? "early" : "member-drop",
      story: story.slug,
      chapter: ch.id,
      title: ch.title,
      note: isFree ? "Public — open to all readers." : isUnlocked ? "Available through your current access." : lockedNote
    });
  }));
  return rows.slice(-12).reverse();
}
function relativeTime(iso){
  if (!iso) return "just now";
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 60000) return "just now";
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return fmtDate(iso);
}
function normalizeBackendComment(row){
  const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const name = meta.display_name || meta.name || meta.username || "Reader";
  const color = meta.color || "#d4b06a";
  const hasPara = meta.para !== null && meta.para !== undefined && meta.para !== "";
  const para = hasPara && Number.isFinite(Number(meta.para)) ? Number(meta.para) : null;
  return {
    id: row.id,
    backend: true,
    para,
    name,
    text: row.content || "",
    time: relativeTime(row.created_at),
    color,
    avatar: meta.avatar_url || ""
  };
}
function applyReactionRows(chapterId, rows){
  const counts = {};
  let picked = null;
  (rows || []).forEach(row => {
    const key = row.reaction;
    if (!key) return;
    counts[key] = (counts[key] || 0) + 1;
    if (authState.user && row.user_id === authState.user.id) picked = key;
  });
  store.reactions[chapterId] = { picked, counts };
}
async function loadChapterCommunity(chapterId, options = {}){
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  const client = getSupabase();
  if (!client || !chapterId) return false;
  if (!options.force && communityState.commentsLoaded[chapterId] && communityState.reactionsLoaded[chapterId]) return true;
  try {
    const [{ data: comments, error: commentError }, reactionResult] = await Promise.all([
      client.from("comments")
        .select("id,user_id,target_id,target_type,content,metadata,created_at")
        .eq("target_type", "chapter")
        .eq("target_id", chapterId)
        .order("created_at", { ascending:true }),
      client.from("chapter_reactions")
        .select("user_id,chapter_id,reaction")
        .eq("chapter_id", chapterId)
    ]);
    if (commentError) throw commentError;
    if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return false;
    store.comments[chapterId] = (comments || []).map(normalizeBackendComment);
    communityState.commentsLoaded[chapterId] = true;
    if (!reactionResult.error) {
      applyReactionRows(chapterId, reactionResult.data || []);
    } else {
      console.warn("Chapter reactions are not available yet.", reactionResult.error);
    }
    communityState.reactionsLoaded[chapterId] = true;
    saveStore();
    return true;
  } catch (err) {
    console.warn("Unable to load reader notes from Supabase.", err);
    return false;
  }
}
async function postChapterComment(chapterId, text, para){
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  const client = getSupabase();
  if (!client || !authState.user) throw new Error("Sign in before posting a reader note.");
  const profile = authState.profile || {};
  const display = accountLabel();
  const hasPara = para !== null && para !== undefined && para !== "";
  const metadata = {
    display_name: display,
    username: profile.username || "",
    avatar_url: profile.avatar_url || "",
    para: hasPara && Number.isFinite(Number(para)) ? Number(para) : null,
    color: "#d4b06a"
  };
  const { error } = await client.from("comments").insert({
    user_id: authState.user.id,
    target_type: "chapter",
    target_id: chapterId,
    content: text,
    metadata
  });
  if (error) throw error;
  if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return null;
  communityState.commentsLoaded[chapterId] = false;
  await loadChapterCommunity(chapterId, { force:true });
}
async function saveChapterReaction(chapterId, reaction){
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  const client = getSupabase();
  if (!client || !authState.user) throw new Error("Sign in before reacting.");
  const current = store.reactions[chapterId]?.picked || null;
  if (current === reaction) {
    const { error } = await client.from("chapter_reactions").delete().eq("chapter_id", chapterId).eq("user_id", authState.user.id);
    if (error) throw error;
  } else {
    const { error } = await client.from("chapter_reactions").upsert({
      chapter_id: chapterId,
      user_id: authState.user.id,
      reaction,
      updated_at: new Date().toISOString()
    }, { onConflict:"user_id,chapter_id" });
    if (error) throw error;
  }
  if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return null;
  communityState.reactionsLoaded[chapterId] = false;
  await loadChapterCommunity(chapterId, { force:true });
}
async function loadPublicAccessTiers(){
  const client = getSupabase();
  D.ACCESS_TIERS = [];
  if (!client) return [];
  try {
    const rows = await runBackendRequest('membership tier catalog', () => client.from('reader_access_tiers')
      .select('id,slug,name,tier_rank,is_active').eq('is_active',true).order('tier_rank',{ascending:true}), { retries:0 });
    D.ACCESS_TIERS = (rows || []).filter(tier => tier.is_active === true && tier.slug !== 'webnovel-pass');
  } catch (err) { console.warn('Membership options unavailable; use configured provider page.', err); }
  return D.ACCESS_TIERS;
}
async function loadSiteSettings(){
  const client = getSupabase();
  if (!client) return [];
  try {
    const data = await runBackendRequest("site settings", () => client
      .from("site_settings")
      .select("setting_key, setting_value")
      .in("setting_key", ["site_identity", "reader_behavior", "site_name", "site_tagline", "meta_description"]), { retries:0 });
    applySiteSettings(data || []);
    return data || [];
  } catch (err) {
    console.warn("Unable to load site settings; using local site-config.js values.", err);
    return [];
  }
}
async function loadOptionalBackendRows(label, requestFactory){
  try {
    return (await runBackendRequest(label, requestFactory, { retries:0 })) || [];
  } catch (err) {
    console.warn(`Could not load ${label}:`, err);
    return [];
  }
}
let backendReloadRequested = false;
let backendLoadedUserId = undefined;
let backendLoadedStore = null;
async function loadBackendLibrary(options = {}){
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  const client = getSupabase();
  if (!client || backendState.loading) {
    if (client && options.force) backendReloadRequested = true;
    if (!client) {
      backendState.error = new Error(configuredSupabase() && (!window.supabase || !window.supabase.createClient)
        ? "The local Supabase reader dependency did not load. Reload the page or verify vendor/supabase on the deployed site."
        : "Supabase is not configured. Add your project URL and anon/publishable key to js/subscription/site-config.js.");
      backendState.usingFixtures = false;
    }
    return false;
  }
  const hasSameAccountCatalog = (D.STORIES || []).length > 0
    && backendLoadedStore === requestStore
    && backendLoadedUserId === requestUserId;
  if (options.force && !hasSameAccountCatalog) backendState.loaded = false;
  backendState.loading = true;
  backendState.error = null;
  try {
    const primaryStoryId = (typeof CONFIG !== "undefined" && CONFIG?.library?.primaryStoryId)
      ? String(CONFIG.library.primaryStoryId)
      : "";
    const [
      _siteSettings,
      storyResult,
      castRows,
      galleryRows,
      chapterFeedImageRows,
      loreRows,
      wallpaperRows,
      primaryCatalogResult,
      mediaPostsResult
    ] = await Promise.all([
      loadSiteSettings(),
      runBackendRequest("published stories", () => client
        .from("stories")
        .select("*")
        .eq("is_published", true)
        .order("created_at", { ascending:false })),
      loadOptionalBackendRows("characters", () => client
        .from("characters")
        .select("id, story_id, name, role_title, profile_image_url")
        .order("sort_order", { ascending: true })),
      loadOptionalBackendRows("gallery images", () => client
        .from("character_gallery_images")
        .select("id, character_id, image_url, caption, image_tags, sort_order, created_at, characters!inner(id, story_id, name, role_title, profile_image_url)")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(500)),
      loadOptionalBackendRows("chapter feed images", () => client
        .from("chapter_feed_images")
        .select("id, story_id, chapter_id, image_url, source_kind, caption, sort_order, blur_for_guests")
        .eq("is_published", true)
        .order("sort_order", { ascending: true })),
      loadOptionalBackendRows("lore entries", () => client
        .from("lore_entries")
        .select("id, story_id, title, description, slug")
        .order("title", { ascending: true })),
      loadOptionalBackendRows("wallpapers", () => client
        .from("story_wallpapers")
        .select("id, story_id, image_url, label")
        .order("sort_order", { ascending: true })),
      primaryStoryId
        ? runBackendRequest("chapter catalog", () => client.rpc("get_chapter_catalog", { target_story_id: primaryStoryId }))
          .then(data => ({ ok: true, data }), error => ({ ok: false, error }))
        : Promise.resolve(null),
      typeof loadMediaPostsFeed === "function"
        ? loadMediaPostsFeed(null, 40, 0).catch(() => [])
        : Promise.resolve([])
    ]);
    const storyRows = storyResult;

    const stories = (storyRows || []).map(normalizeBackendStory);
    const feedImagesByChapter = new Map();
    chapterFeedImageRows.forEach(image => {
      const rows = feedImagesByChapter.get(image.chapter_id) || [];
      rows.push(image);
      feedImagesByChapter.set(image.chapter_id, rows);
    });
    await Promise.all(stories.map(async story => {
      let data;
      if (primaryStoryId && String(story.id) === primaryStoryId && primaryCatalogResult) {
        if (!primaryCatalogResult.ok) throw primaryCatalogResult.error;
        data = primaryCatalogResult.data;
      } else {
        data = await runBackendRequest("chapter catalog", () => client.rpc("get_chapter_catalog", { target_story_id: story.id }));
      }
      story.chapters = (data || [])
        .map(row => normalizeBackendChapter(row, story))
        .sort((a, b) => (Number(a.reading_position || 0) - Number(b.reading_position || 0)) || String(a.id).localeCompare(String(b.id)));
      story.chapters.forEach(chapter => {
        chapter.feed_images = (feedImagesByChapter.get(chapter.id) || [])
          .map(image => ({
            id: image.id,
            image_url: image.image_url || "",
            source_kind: image.source_kind || "content",
            caption: image.caption || "",
            sort_order: Number(image.sort_order || 0),
            blur_for_guests: image.blur_for_guests !== false
          }))
          .filter(image => image.image_url);
      });
      
      story.cast = castRows
        .filter(c => c.story_id === story.id)
        .map(c => ({ id: c.id, n: c.name, r: c.role_title || "", img: c.profile_image_url || "" }));
        
      story.glossary = loreRows
        .filter(l => l.story_id === story.id)
        .map(l => ({ id: l.id, t: l.title, d: l.description || "", slug: l.slug || "" }));

      story.wallpapers = wallpaperRows
        .filter(w => w.story_id === story.id)
        .map(w => ({ id: w.id, image_url: w.image_url, name: w.label || "" }));
    }));
    if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return false;
    const mediaPosts = stories.length && Array.isArray(mediaPostsResult) ? mediaPostsResult : [];
    if (typeof setMediaFeedRows === "function") setMediaFeedRows(mediaPosts);
    if (typeof window !== "undefined" && typeof window.resetMediaStreamData === "function") window.resetMediaStreamData(false);
    if (stories.length) {
      D.STORIES = stories;
      D.UPDATES = buildBackendUpdates(stories);
      D.CHARACTERS = castRows.map(c => ({
        id: c.id,
        story_id: c.story_id,
        name: c.name || "Character",
        role_title: c.role_title || "",
        profile_image_url: c.profile_image_url || ""
      }));
      const castById = new Map(castRows.map(c => [c.id, c]));
      D.GALLERY_IMAGES = galleryRows.map(row => {
        const joinedCharacter = Array.isArray(row.characters) ? row.characters[0] : row.characters;
        const character = castById.get(row.character_id) || joinedCharacter || {};
        return {
          id: row.id,
          character_id: row.character_id,
          story_id: character.story_id || "",
          image_url: row.image_url || "",
          caption: row.caption || "",
          image_tags: Array.isArray(row.image_tags) ? row.image_tags : [],
          sort_order: Number(row.sort_order || 0),
          created_at: row.created_at || "",
          character: {
            id: character.id || row.character_id,
            name: character.name || "Character",
            role_title: character.role_title || "",
            profile_image_url: character.profile_image_url || ""
          }
        };
      }).filter(row => row.image_url);
      D.CHAPTER_FEED_IMAGES = chapterFeedImageRows.map(row => ({
        id: row.id,
        story_id: row.story_id,
        chapter_id: row.chapter_id,
        image_url: row.image_url || "",
        source_kind: row.source_kind || "content",
        caption: row.caption || "",
        sort_order: Number(row.sort_order || 0),
        blur_for_guests: row.blur_for_guests !== false
      })).filter(row => row.image_url);
      const selection = window.SiteSettings.selectLibrary(stories, CONFIG.library);
      D.PRIMARY_SLUG = selection.primarySlug;
      D.FEATURED_SLUGS = selection.featuredSlugs;
      backendLoadedUserId = requestUserId;
      backendLoadedStore = requestStore;
      backendState.usingFixtures = false;
      backendState.loaded = true;
      backendState.error = stories.some(story => story.chapters.length) ? null : new Error("Published stories were found, but no published chapters exist yet.");
      return true;
    } else {
      backendState.error = new Error("No published backend stories were found.");
      backendState.usingFixtures = false;
      backendLoadedUserId = undefined;
      backendLoadedStore = null;
      D.PRIMARY_SLUG = "";
      D.FEATURED_SLUGS = [];
      D.STORIES = [];
      D.UPDATES = [];
      D.CHARACTERS = [];
      D.GALLERY_IMAGES = [];
      D.CHAPTER_FEED_IMAGES = [];
      backendState.loaded = true;
      return false;
    }
  } catch (err) {
    if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return false;
    backendState.error = err;
    console.error("Subscription backend library load failed; no local content fallback will be used.", err);
    backendState.usingFixtures = false;
    const sameLoadedAccount = (D.STORIES || []).length > 0
      && backendLoadedStore === requestStore
      && backendLoadedUserId === requestUserId;
    if (sameLoadedAccount) {
      backendState.loaded = true;
      if (typeof toast === "function") {
        toast("Refresh unavailable", err?.message || "Showing previously loaded library. Try again shortly.", { icon: "alert", kind: "warn", ms: 5000 });
      }
      return false;
    }
    if (typeof setMediaFeedRows === "function") setMediaFeedRows([]);
    if (typeof window !== "undefined" && typeof window.resetMediaStreamData === "function") window.resetMediaStreamData(false);
    backendLoadedUserId = undefined;
    backendLoadedStore = null;
    D.PRIMARY_SLUG = "";
    D.FEATURED_SLUGS = [];
    D.STORIES = [];
    D.UPDATES = [];
    D.CHARACTERS = [];
    D.GALLERY_IMAGES = [];
    D.CHAPTER_FEED_IMAGES = [];
    backendState.loaded = true;
    return false;
  } finally {
    backendState.loading = false;
    if (backendReloadRequested || store !== requestStore || (authState.user?.id || null) !== requestUserId) {
      backendReloadRequested = false;
      window.setTimeout(() => loadBackendLibrary({ force:true }).then(() => {
        if (typeof render === 'function') render({ preserveScroll:true });
      }).catch(err => console.warn('Deferred library refresh failed', err)), 0);
    }
  }
}

function normalizeNotification(row){
  return {
    id: row.id,
    k: row.notification_type || "chapter",
    t: row.title || "Reader update",
    d: row.body || "",
    time: row.created_at ? relativeTime(row.created_at) : "just now",
    chapter: row.chapter_id || null,
    url: row.url || "",
    read: !!row.read_at,
    dismissed: !!row.dismissed_at,
    created_at: row.created_at || ""
  };
}
async function loadNotificationPreferences(){
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  const client = getSupabase();
  if (!client || !authState.user) return null;
  try {
    const { data, error } = await client
      .from("reader_notification_preferences")
      .select("*")
      .eq("user_id", authState.user.id)
      .maybeSingle();
    if (error) throw error;
    if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return null;
    store.notificationPrefs = data || {
      user_id: authState.user.id,
      browser_enabled: !!store.settings.browserNotifications,
      email_enabled: store.settings.emailNotifications !== false,
      new_chapters_enabled: store.settings.chapterNotifications !== false,
      minimum_tier_rank: 0
    };
    store.settings.browserNotifications = !!store.notificationPrefs.browser_enabled;
    store.settings.emailNotifications = store.notificationPrefs.email_enabled !== false;
    store.settings.chapterNotifications = store.notificationPrefs.new_chapters_enabled !== false;
    saveStore();
    return store.notificationPrefs;
  } catch (err) {
    console.warn("Notification preferences unavailable", err);
    return null;
  }
}
async function saveNotificationPreferences(prefs){
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  const client = getSupabase();
  if (!client || !authState.user) throw new Error("Sign in before changing notification preferences.");
  const record = {
    user_id: authState.user.id,
    browser_enabled: !!prefs.browser_enabled,
    email_enabled: !!prefs.email_enabled,
    new_chapters_enabled: prefs.new_chapters_enabled !== false,
    minimum_tier_rank: Math.max(0, Number(prefs.minimum_tier_rank || 0))
  };
  const { data, error } = await client
    .from("reader_notification_preferences")
    .upsert(record, { onConflict:"user_id" })
    .select()
    .single();
  if (error) throw error;
  if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return null;
  store.notificationPrefs = data || record;
  store.settings.browserNotifications = !!record.browser_enabled;
  store.settings.emailNotifications = !!record.email_enabled;
  store.settings.chapterNotifications = record.new_chapters_enabled !== false;
  saveStore();
  return store.notificationPrefs;
}
async function loadReaderNotifications(options = {}){
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  const client = getSupabase();
  if (!client || !authState.user) return [];
  try {
    const { data, error } = await client
      .from("reader_notifications")
      .select("*")
      .is("dismissed_at", null)
      .order("created_at", { ascending:false })
      .limit(40);
    if (error) throw error;
    if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return [];
    const remote = (data || []).map(normalizeNotification).filter(n => !store.dismissedNotifs.includes(n.id));
    const local = (store.notifs || []).filter(n => !n.id || !String(n.id).match(/^[0-9a-f-]{36}$/i));
    store.notifs = [...remote, ...local].slice(0, 50);
    saveStore();
    if (options.browser !== false) maybeShowBrowserNotifications(remote);
    return remote;
  } catch (err) {
    console.warn("Reader notifications unavailable", err);
    return [];
  }
}
let readerNotificationPollTimer = null;
let readerNotificationVisibilityBound = false;
function notificationStoreSignature(){
  return (store.notifs || []).map(n=>`${n.id}:${n.read?1:0}:${n.dismissed?1:0}`).join("|");
}
async function refreshReaderNotifications(options = {}){
  if (!authState.user) return [];
  const before = notificationStoreSignature();
  const rows = await loadReaderNotifications({ browser:options.browser !== false });
  const changed = before !== notificationStoreSignature();
  if (changed && options.updateUi !== false) {
    if (route?.name === "notifications") render();
    else if (typeof refreshTopbarChrome === "function") refreshTopbarChrome();
    else if (document.querySelector(".topbar") && typeof topbar === "function") document.querySelector(".topbar").outerHTML = topbar();
  }
  return rows;
}
function startReaderNotificationPolling(){
  if (readerNotificationPollTimer) clearInterval(readerNotificationPollTimer);
  readerNotificationPollTimer = setInterval(()=>{
    if (document.visibilityState === "visible") refreshReaderNotifications().catch(()=>{});
  }, 60000);
  if (!readerNotificationVisibilityBound) {
    document.addEventListener("visibilitychange", ()=>{
      if (document.visibilityState === "visible") refreshReaderNotifications().catch(()=>{});
    });
    readerNotificationVisibilityBound = true;
  }
}
async function markReaderNotificationsRead(ids){
  const client = getSupabase();
  if (!client || !authState.user || !ids.length) return false;
  const { error } = await client.from("reader_notifications").update({ read_at: new Date().toISOString() }).in("id", ids);
  if (error) throw error;
  return true;
}
async function dismissReaderNotification(id){
  const client = getSupabase();
  if (client && authState.user && String(id).match(/^[0-9a-f-]{36}$/i)) {
    await client.from("reader_notifications").update({ dismissed_at: new Date().toISOString() }).eq("id", id);
  }
  if (!store.dismissedNotifs.includes(id)) store.dismissedNotifs.push(id);
  store.notifs = store.notifs.filter(n => n.id !== id);
  saveStore();
}
function maybeShowBrowserNotifications(items){
  if (!store.settings.browserNotifications || !store.settings.chapterNotifications) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const lastKey = `ea-last-browser-notification:${authState.user?.id || "anon"}`;
  const lastSeen = Number(LS.getItem(lastKey) || 0);
  const fresh = (items || []).filter(n => !n.read && new Date(n.created_at || 0).getTime() > lastSeen).slice(0, 3);
  fresh.forEach(n => {
    try {
      const notice = new Notification(n.t, { body: n.d, tag: n.id, icon: profileAvatar() || undefined });
      notice.onclick = () => { window.focus(); if (n.chapter) nav("/read/" + n.chapter); };
    } catch (_) {}
  });
  if (fresh.length) LS.setItem(lastKey, String(Date.now()));
}
async function requestBrowserNotifications(){
  if (!("Notification" in window)) throw new Error("This browser does not support notifications.");
  const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (permission !== "granted") throw new Error("Browser notification permission was not granted.");
  store.settings.browserNotifications = true;
  if (store.notificationPrefs) store.notificationPrefs.browser_enabled = true;
  saveStore();
  return permission;
}

async function refreshBackendChapterAccess(){
  const requestStore = store;
  const client = getSupabase();
  const userId = authState.user?.id || null;
  if (!client || backendState.loading) return null;
  const stories = D.STORIES || [];
  // Fetch all catalogs before changing any state; a network error is not a lock.
  const catalogs = await Promise.all(stories.map(story => runBackendRequest("chapter access", () => client.rpc("get_chapter_catalog", { target_story_id:story.id }), { timeoutMs:10000, retries:0 })));
  if (store !== requestStore || (authState.user?.id || null) !== userId || D.STORIES !== stories) return false;
  let changed = false;
  stories.forEach((story, index) => {
    const rows = new Map((catalogs[index] || []).map(row => [row.id, row]));
    story.chapters.forEach(ch => {
      const row = rows.get(ch.id);
      const next = row ? normalizeBackendChapter(row, story) : { state:"unavailable", can_read_backend:false, access_state_backend:"unavailable" };
      const keys = [
        "state", "is_nsfw", "maturePassWindow", "can_read_backend", "access_state_backend",
        "required_tier_id", "required_tier_name", "required_tier_slug", "required_tier_rank", "tier",
        "reading_position", "display_number", "release_behavior",
        "next_unlock_at", "next_unlock_tier_id", "next_unlock_tier_name", "next_unlock_tier_rank"
      ];
      if (keys.some(key => ch[key] !== next[key])) changed = true;
      keys.forEach(key => { ch[key] = next[key]; });
      if (ch.is_nsfw) { ch.preview = []; ch.excerpt = ""; ch.external_url = next.external_url || ""; }
      if (!next.can_read_backend) ch.content = null;
    });
    if (story.chapters.length > 1) {
      story.chapters.sort((a, b) => (Number(a.reading_position || 0) - Number(b.reading_position || 0)) || String(a.id).localeCompare(String(b.id)));
    }
  });
  D.UPDATES = buildBackendUpdates(stories);
  return changed;
}
async function loadReaderChapterFromBackend(chapterId){
  const requestStore = store;
  const client = getSupabase();
  const found = byId(chapterId);
  if (!client || !found || !found.ch.backend) return false;
  if (found.ch.content || found.ch.contentLoading) return !!found.ch.content;
  const contentRevision = (found.ch.contentRevision || 0) + 1;
  found.ch.contentRevision = contentRevision;
  found.ch.contentLoading = true;
  found.ch.contentError = null;
  found.ch.contentErrorCode = null;
  const userId = authState.user?.id || null;
  try {
    const fetchChapter = () => runBackendRequest("secure chapter text", () => client.rpc("get_reader_chapter", { target_chapter_id: chapterId }), { timeoutMs:15000 });
    let data = await fetchChapter();
    let row = Array.isArray(data) ? data[0] : data;
    if (row && row.access_state === "temporarily_unavailable") {
      if (store !== requestStore || found.ch.contentRevision !== contentRevision || (authState.user?.id || null) !== userId) return false;
      found.ch.can_read_backend = false;
      found.ch.access_state_backend = "temporarily_unavailable";
      found.ch.state = "temporarily_unavailable";
      found.ch.content = null;
      found.ch.contentError = "This chapter is temporarily unavailable.";
      found.ch.contentErrorCode = "temporarily_unavailable";
      return false;
    }
    if (row && !row.can_read && userId && (authState.user?.id || null) === userId
      && !(authState.entitlements || []).some(e => e.source === "test_override")) {
      // One silent recovery attempt, with per-provider cooldown and no redirects.
      const refreshed = await refreshConnectedProviderAccess({ force:true });
      if (refreshed && (authState.user?.id || null) === userId) {
        data = await fetchChapter();
        row = Array.isArray(data) ? data[0] : data;
      }
    }
    if (store !== requestStore || found.ch.contentRevision !== contentRevision || (authState.user?.id || null) !== userId) return false;
    if (row && row.access_state === "temporarily_unavailable") {
      found.ch.can_read_backend = false;
      found.ch.access_state_backend = "temporarily_unavailable";
      found.ch.state = "temporarily_unavailable";
      found.ch.content = null;
      found.ch.contentError = "This chapter is temporarily unavailable.";
      found.ch.contentErrorCode = "temporarily_unavailable";
      return false;
    }
    if (!row || !row.can_read) {
      found.ch.can_read_backend = false;
      found.ch.access_state_backend = row?.access_state || "unavailable";
      found.ch.state = row ? backendStateToAether(row) : "unavailable";
      if (row) {
        found.ch.next_unlock_at = row.next_unlock_at || null;
        found.ch.next_unlock_tier_id = row.next_unlock_tier_id || null;
        found.ch.next_unlock_tier_name = row.next_unlock_tier_name || null;
        found.ch.next_unlock_tier_rank = row.next_unlock_tier_rank != null ? Number(row.next_unlock_tier_rank) : null;
      }
      throw new Error(row ? (row.required_tier_name ? `Requires ${row.required_tier_name} or higher.` : "Your current access does not include this chapter.") : "This chapter is no longer available.");
    }
    found.ch.is_nsfw = !!row.is_nsfw;
    found.ch.external_url = row.external_url || found.ch.external_url || "";
    found.ch.views = Number(row.views || found.ch.views || 0);
    if (row.reading_position != null) found.ch.reading_position = Number(row.reading_position);
    if (Object.prototype.hasOwnProperty.call(row, "display_number")) {
      found.ch.display_number = row.display_number != null && String(row.display_number).trim() !== "" ? String(row.display_number).trim() : null;
    }
    if (row.release_behavior) found.ch.release_behavior = row.release_behavior;
    if (row.required_tier_slug != null) found.ch.required_tier_slug = row.required_tier_slug || "";
    if (row.required_tier_rank != null) found.ch.required_tier_rank = Number(row.required_tier_rank);
    found.ch.next_unlock_at = row.next_unlock_at || null;
    found.ch.next_unlock_tier_id = row.next_unlock_tier_id || null;
    found.ch.next_unlock_tier_name = row.next_unlock_tier_name || null;
    found.ch.next_unlock_tier_rank = row.next_unlock_tier_rank != null ? Number(row.next_unlock_tier_rank) : null;
    if (!row.content) throw new Error("This chapter is still locked for this account.");
    found.ch.content = textToBlocks(row.content);
    found.ch.state = row.access_state === "free" ? "free" : "unlocked";
    found.ch.can_read_backend = true;
    found.ch.access_state_backend = row.access_state || "unlocked";
    return true;
  } catch (err) {
    if (store !== requestStore || found.ch.contentRevision !== contentRevision || (authState.user?.id || null) !== userId) return false;
    const friendly = backendFriendlyError(err, "secure chapter text");
    const message = friendly.message || "Unable to load chapter content.";
    found.ch.contentError = message;
    found.ch.contentErrorCode = friendly.code || "reader_request_failed";
    return false;
  } finally {
    if (found.ch.contentRevision === contentRevision) found.ch.contentLoading = false;
  }
}

async function incrementChapterViews(chapterId) {
  const client = getSupabase();
  if (!client) return;
  try {
    await client.rpc("increment_chapter_views", { target_chapter_id: chapterId });
  } catch (err) {
    console.warn("Failed to increment chapter views:", err);
  }
}

const directChapterProbeCache = {};
async function probeDirectReaderChapter(chapterId){
  const id = String(chapterId || "").trim();
  if (!id) return { status: "not_found" };
  const existing = directChapterProbeCache[id];
  if (existing && (existing.status === "loading" || (Date.now() - existing.ts) < 15000)) {
    return existing;
  }
  const client = getSupabase();
  if (!client) {
    directChapterProbeCache[id] = { status: "not_found", ts: Date.now() };
    return directChapterProbeCache[id];
  }
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(id)) {
    directChapterProbeCache[id] = { status: "not_found", ts: Date.now() };
    return directChapterProbeCache[id];
  }
  directChapterProbeCache[id] = { status: "loading", ts: Date.now() };
  try {
    const data = await runBackendRequest("chapter status", () => client.rpc("get_reader_chapter", { target_chapter_id: id }), { timeoutMs: 10000, retries: 0 });
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      // 0 rows -> virgin draft or unknown chapter: treat identically as normal notFound (never leak drafts).
      directChapterProbeCache[id] = { status: "not_found", ts: Date.now() };
      return directChapterProbeCache[id];
    }
    if (row.access_state === "temporarily_unavailable") {
      directChapterProbeCache[id] = {
        status: "temporarily_unavailable",
        story_id: row.story_id || null,
        reading_position: row.reading_position != null ? Number(row.reading_position) : null,
        display_number: row.display_number != null && String(row.display_number).trim() !== "" ? String(row.display_number).trim() : null,
        ts: Date.now()
      };
      return directChapterProbeCache[id];
    }
    // Chapter was published after initial catalog load; refresh library so normal reader flow opens it.
    directChapterProbeCache[id] = { status: "found", story_id: row.story_id || null, ts: Date.now() };
    await loadBackendLibrary({ force: true }).catch(() => false);
    return directChapterProbeCache[id];
  } catch (_) {
    directChapterProbeCache[id] = { status: "not_found", ts: Date.now() };
    return directChapterProbeCache[id];
  }
}

/* ============ Gallery & Voting Bridge ============ */
async function fetchGalleryVotes(imageIds) {
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  if (!imageIds || !imageIds.length) return {};
  const client = getSupabase();
  if (!client) return {};
  try {
    const { data, error } = await client
      .from("image_votes")
      .select("image_id, user_id, vote_value")
      .in("image_id", imageIds);
    if (error) throw error;
    if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return {};
    const voteMap = {};
    const uid = authState.user ? authState.user.id : null;
    (data || []).forEach(row => {
      if (!voteMap[row.image_id]) voteMap[row.image_id] = { score: 0, userVote: 0 };
      voteMap[row.image_id].score += Number(row.vote_value || 0);
      if (uid && row.user_id === uid) {
        voteMap[row.image_id].userVote = Number(row.vote_value || 0);
      }
    });
    imageIds.forEach(id => {
      if (!voteMap[id]) voteMap[id] = { score: 0, userVote: 0 };
      State.imageVotes[id] = voteMap[id];
    });
    return voteMap;
  } catch (err) {
    console.warn("Unable to fetch gallery image votes:", err);
    return {};
  }
}

async function submitGalleryVote(imageId, value) {
  const requestStore = store;
  const client = getSupabase();
  if (!client || !authState.user) {
    throw new Error("Please sign in to vote on artwork.");
  }
  const uid = authState.user.id;
  const current = State.imageVotes[imageId] || { score: 0, userVote: 0 };
  const targetValue = current.userVote === value ? 0 : value;

  try {
    if (targetValue === 0) {
      const { error } = await client
        .from("image_votes")
        .delete()
        .eq("image_id", imageId)
        .eq("user_id", uid);
      if (error) throw error;
    } else {
      const { error } = await client
        .from("image_votes")
        .upsert(
          { user_id: uid, image_id: imageId, vote_value: targetValue },
          { onConflict: "user_id, image_id" }
        );
      if (error) throw error;
    }
    if (store !== requestStore || authState.user?.id !== uid) return null;
    await fetchGalleryVotes([imageId]);
    if (store !== requestStore || authState.user?.id !== uid) return null;
    return State.imageVotes[imageId];
  } catch (err) {
    console.error("Failed to submit vote:", err);
    throw err;
  }
}

async function loadCharacterGalleryImages(charId) {
  const client = getSupabase();
  if (client) {
    try {
      const { data, error } = await client
        .from("character_gallery_images")
        .select("id, character_id, image_url, caption, image_tags, is_published, sort_order, created_at")
        .eq("character_id", charId)
        .eq("is_published", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });
      if (!error && data) {
        const charObj = D.CHARACTERS.find(c => c.id === charId) || {};
        return data.map(r => ({
          id: r.id,
          character_id: r.character_id,
          image_url: r.image_url || "",
          caption: r.caption || "",
          image_tags: Array.isArray(r.image_tags) ? r.image_tags : [],
          sort_order: Number(r.sort_order || 0),
          created_at: r.created_at || "",
          character: charObj
        }));
      }
    } catch (e) {
      console.warn("Remote character gallery fetch failed, falling back to local dataset.", e);
    }
  }
  return D.GALLERY_IMAGES.filter(img => img.character_id === charId);
}

/* ============ Media Posts backend (Phase 2) ============ */
let mediaLinksUntil = 0;
let mediaLinkHardRefreshAt = 0;
let mediaLinkRefreshTimer = 0;
let mediaFeedFallbackPromise = null;
let hasExtraSignedMedia = false;
function noteSignedMediaRows(rows) {
  const managed = Array.isArray(rows) && rows.some(post => post?.items?.some(item => item?.studio_private));
  if (!managed || !window.MediaStorage) return false;
  hasExtraSignedMedia = true;
  const nextUntil = Date.now() + ((window.MediaStorage.lifetimeSeconds - 90) * 1000);
  if (!mediaLinksUntil || nextUntil < mediaLinksUntil) {
    mediaLinksUntil = nextUntil;
    mediaLinkHardRefreshAt = mediaLinksUntil + 60000;
  }
  return true;
}
function setMediaFeedRows(rows) {
  D.MEDIA_POSTS = rows;
  const managed = Array.isArray(rows) && rows.some(post => post.items?.some(item => item.studio_private));
  if (managed && window.MediaStorage) {
    mediaLinksUntil = Date.now() + ((window.MediaStorage.lifetimeSeconds - 90) * 1000);
    mediaLinkHardRefreshAt = mediaLinksUntil + 60000;
  } else if (!hasExtraSignedMedia || (typeof route !== "undefined" && route.name !== "read")) {
    hasExtraSignedMedia = false;
    mediaLinksUntil = 0;
    mediaLinkHardRefreshAt = 0;
  }
  if (typeof route !== "undefined" && route.name === "read" && typeof document !== "undefined" && window.ChapterMediaEmbed && typeof window.ChapterMediaEmbed.mountAll === "function") {
    const prose = document.getElementById("prose");
    if (prose && prose.querySelector('.chapter-media-embed[data-state="omitted"], .chapter-media-embed:not(:has(.cme-carousel))')) {
      window.setTimeout(() => {
        if (typeof route !== "undefined" && route.name === "read" && window.ChapterMediaEmbed && typeof window.ChapterMediaEmbed.mountAll === "function") {
          window.ChapterMediaEmbed.mountAll();
        }
      }, 0);
    }
  }
}
function scheduleMediaFeedRefresh() {
  clearTimeout(mediaLinkRefreshTimer);
  const inRead = route.name === "read";
  const hasManagedSource = !!D.MEDIA_POSTS?.length || (inRead && hasExtraSignedMedia);
  if (!mediaLinksUntil || !hasManagedSource || !["home","media","read"].includes(route.name)) return;
  const delay = Math.max(500, mediaLinksUntil - Date.now());
  mediaLinkRefreshTimer = setTimeout(async () => {
    const activeVideos = [...document.querySelectorAll(".mp-tile-media, #mp-fs-stage video, .cme-real-video")];
    if (document.visibilityState === "hidden" || (Date.now() < mediaLinkHardRefreshAt && activeVideos.some(el => el.tagName === "VIDEO" && !el.paused))) {
      mediaLinksUntil = Date.now() + 15000;
      scheduleMediaFeedRefresh();
      return;
    }
    const activeStore = store;
    const userId = authState.user?.id || null;
    const previousRows = D.MEDIA_POSTS;
    const rows = await loadMediaPostsFeed(null,40,0);
    if (store !== activeStore || (authState.user?.id || null) !== userId || D.MEDIA_POSTS !== previousRows) return;
    setMediaFeedRows(rows);
    if (typeof window.resetMediaStreamData === "function") window.resetMediaStreamData(false);
    if (route.name === "read") {
      if (window.ChapterMediaEmbed && typeof window.ChapterMediaEmbed.refreshSignedUrls === "function") {
        await Promise.resolve(window.ChapterMediaEmbed.refreshSignedUrls()).catch(() => {});
      }
      if (!mediaLinksUntil && hasExtraSignedMedia && window.MediaStorage && document.querySelector('.chapter-media-embed[data-embed-kind="media_post"]')) {
        mediaLinksUntil = Date.now() + ((window.MediaStorage.lifetimeSeconds - 90) * 1000);
        mediaLinkHardRefreshAt = mediaLinksUntil + 60000;
      }
      scheduleMediaFeedRefresh();
    } else if (["home","media"].includes(route.name)) {
      render({preserveScroll:true,noTransition:true});
    }
  }, delay);
}
async function refreshGatedMediaInBackground(){
  const requestStore = store;
  const requestUserId = authState.user?.id || null;
  const client = getSupabase();
  if (!client || backendState.loading) return false;
  try {
    const [galleryRows, mediaPosts] = await Promise.all([
      loadOptionalBackendRows("gallery images", () => client
        .from("character_gallery_images")
        .select("id, character_id, image_url, caption, image_tags, sort_order, created_at, characters!inner(id, story_id, name, role_title, profile_image_url)")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(500)),
      typeof loadMediaPostsFeed === "function" ? loadMediaPostsFeed(null, 40, 0).catch(() => null) : Promise.resolve(null)
    ]);
    if (store !== requestStore || (authState.user?.id || null) !== requestUserId) return false;
    const castById = new Map((D.CHARACTERS || []).map(c => [c.id, c]));
    if (Array.isArray(galleryRows) && galleryRows.length) {
      D.GALLERY_IMAGES = galleryRows.map(row => {
        const joinedCharacter = Array.isArray(row.characters) ? row.characters[0] : row.characters;
        const character = castById.get(row.character_id) || joinedCharacter || {};
        return {
          id: row.id,
          character_id: row.character_id,
          story_id: character.story_id || "",
          image_url: row.image_url || "",
          caption: row.caption || "",
          image_tags: Array.isArray(row.image_tags) ? row.image_tags : [],
          sort_order: Number(row.sort_order || 0),
          created_at: row.created_at || "",
          character: {
            id: character.id || row.character_id,
            name: character.name || "Character",
            role_title: character.role_title || "",
            profile_image_url: character.profile_image_url || ""
          }
        };
      }).filter(row => row.image_url);
    }
    if (Array.isArray(mediaPosts)) {
      setMediaFeedRows(mediaPosts);
      if (typeof window !== "undefined" && typeof window.resetMediaStreamData === "function") window.resetMediaStreamData(false);
    }
    return true;
  } catch (err) {
    console.warn("Background gated media refresh skipped", err);
    return false;
  }
}
async function loadMediaPostsByIdsBackend(ids){
  const client = getSupabase();
  if (!client || !Array.isArray(ids) || !ids.length) return [];
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const cleanIds = [...new Set(ids.map(s => String(s || "").trim()).filter(s => uuidRe.test(s)))].slice(0, 20);
  if (!cleanIds.length) return [];
  const wanted = new Set(cleanIds.map(id => id.toLowerCase()));
  const fallbackToFeed = async () => {
    if (!mediaFeedFallbackPromise) {
      mediaFeedFallbackPromise = loadMediaPostsFeed(null, 40, 0)
        .then(feed => (Array.isArray(feed) ? feed : []))
        .catch(() => [])
        .finally(() => { mediaFeedFallbackPromise = null; });
    }
    const feed = await mediaFeedFallbackPromise;
    if (feed.length) setMediaFeedRows(feed);
    return feed.filter(row => row && wanted.has(String(row.id || "").toLowerCase()));
  };
  try {
    const { data, error } = await client.rpc("get_media_posts_by_ids", { p_ids: cleanIds });
    if (error) {
      // Gracefully fall back to the feed RPC when the optional migration is missing or fails
      return await fallbackToFeed();
    }
    if (!Array.isArray(data) || !data.length) {
      return await fallbackToFeed();
    }
    const signed = window.MediaStorage ? await window.MediaStorage.signFeed(client, data) : data;
    if (noteSignedMediaRows(signed)) scheduleMediaFeedRefresh();
    if (Array.isArray(D.MEDIA_POSTS)) {
      const existing = new Map(D.MEDIA_POSTS.map((p, i) => [p.id, i]));
      signed.forEach(row => {
        if (existing.has(row.id)) D.MEDIA_POSTS[existing.get(row.id)] = row;
      });
    }
    const resolvedIds = new Set(signed.map(row => String(row?.id || "").toLowerCase()));
    if (cleanIds.some(id => !resolvedIds.has(id.toLowerCase()))) {
      const fromFeed = await fallbackToFeed();
      fromFeed.forEach(row => {
        if (!resolvedIds.has(String(row?.id || "").toLowerCase())) signed.push(row);
      });
    }
    return signed;
  } catch (_) {
    return await fallbackToFeed();
  }
}
async function loadMediaPostsFeed(storyId = null, limit = 40, offset = 0){
  const client = getSupabase();
  if (!client) return [];
  try {
    const { data, error } = await client.rpc("get_media_post_feed", {
      p_story_id: storyId || null,
      p_limit: limit,
      p_offset: offset
    });
    if (error || !Array.isArray(data)) return [];
    return await window.MediaStorage.signFeed(client, data);
  } catch (_) {
    return [];
  }
}

async function toggleMediaPostLikeBackend(postId){
  const client = getSupabase();
  if (!client) throw new Error("Supabase unavailable.");
  await ensureMediaGuestSession();
  const { data, error } = await client.rpc("toggle_media_post_like", { p_post_id: postId });
  if (error) throw error;
  return data;
}

async function loadMediaPostComments(postId){
  const client = getSupabase();
  if (!client || !postId) return [];
  const { data, error } = await client.rpc("get_media_post_comments", { p_post_id: postId });
  if (error) throw error;
  return (data || []).map(row => ({
    id: row.id,
    author: row.is_guest ? "Guest" : (row.author_label || "Reader"),
    is_guest: !!row.is_guest,
    source: row.source || "web",
    text: row.content || "",
    created_at: row.created_at || ""
  }));
}

async function postMediaPostComment(postId, text){
  const client = getSupabase();
  if (!client) throw new Error("Supabase unavailable.");
  await ensureMediaGuestSession();
  const { error } = await client.rpc("post_media_post_comment", {
    p_post_id: postId,
    p_content: text
  });
  if (error) throw error;
  return loadMediaPostComments(postId);
}

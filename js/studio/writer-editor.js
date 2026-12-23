/* EvilArchives Author Studio — Manuscript Quill 1.3.6 Engine
   Custom Blots (SystemMessageBlot, SoftBreakBlot, SceneBreakBlot, compact 1-row MediaPostEmbedBlot),
   Media Post picker popover, slash commands (/media, /scene, /clean, /image),
   live caret bracket-source editing, paste normalization, immutable chapter-images upload,
   3-format exports (stripping .chapter-media-embed), and Censorship Dictionary modal. */
(function () {
  'use strict';

  var IMAGE_UPLOAD_CONFIG = {
    bucket: 'chapter-images',
    maxBytes: 4 * 1024 * 1024,
    allowedTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    cacheControlSeconds: '31536000'
  };

  var DEFAULT_CENSOR_PRESETS = ['lvl 1', 'lvl 2'];
  var DEFAULT_CENSOR_DICTIONARY = [
    { word: 'dick', replacement: 'd*ck', presets: ['lvl 1', 'lvl 2'] },
    { word: 'cock', replacement: 'c*ck', presets: ['lvl 1', 'lvl 2'] },
    { word: 'pussy', replacement: 'p*ssy', presets: ['lvl 1', 'lvl 2'] },
    { word: 'cunt', replacement: 'c*nt', presets: ['lvl 1', 'lvl 2'] },
    { word: 'fuck', replacement: 'f*ck', presets: ['lvl 1', 'lvl 2'] },
    { word: 'fucking', replacement: 'f*cking', presets: ['lvl 1', 'lvl 2'] },
    { word: 'titties', replacement: 't*tties', presets: ['lvl 1', 'lvl 2'] },
    { word: 'tits', replacement: 't*ts', presets: ['lvl 1', 'lvl 2'] },
    { word: 'asshole', replacement: 'a**hole', presets: ['lvl 1', 'lvl 2'] },
    { word: 'blowjob', replacement: 'bl*wjob', presets: ['lvl 1', 'lvl 2'] },
    { word: 'handjob', replacement: 'h*ndjob', presets: ['lvl 1', 'lvl 2'] },
    { word: 'cum', replacement: 'c*m', presets: ['lvl 1', 'lvl 2'] },
    { word: 'suck', replacement: 's*ck', presets: ['lvl 2'] },
    { word: 'sucking', replacement: 's*cking', presets: ['lvl 2'] },
    { word: 'crotch', replacement: 'cr*tch', presets: ['lvl 2'] },
    { word: 'boobs', replacement: 'b*obs', presets: ['lvl 2'] },
    { word: 'vagina', replacement: 'v*gina', presets: ['lvl 2'] },
    { word: 'clitoris', replacement: 'cl*toris', presets: ['lvl 2'] },
    { word: 'nipple', replacement: 'n*pple', presets: ['lvl 2'] },
    { word: 'nipples', replacement: 'n*pples', presets: ['lvl 2'] },
    { word: 'breast', replacement: 'br*ast', presets: ['lvl 2'] },
    { word: 'orgasm', replacement: 'org*sm', presets: ['lvl 2'] },
    { word: 'penetrate', replacement: 'pen*trate', presets: ['lvl 2'] },
    { word: 'penetration', replacement: 'pen*tration', presets: ['lvl 2'] },
    { word: 'masturbate', replacement: 'mast*rbate', presets: ['lvl 2'] },
    { word: 'naked', replacement: 'nak*d', presets: ['lvl 2'] },
    { word: 'nude', replacement: 'n*de', presets: ['lvl 2'] },
    { word: 'ejaculate', replacement: 'ej*culate', presets: ['lvl 2'] },
    { word: 'moan', replacement: 'm*an', presets: ['lvl 2'] },
    { word: 'moaning', replacement: 'm*aning', presets: ['lvl 2'] },
    { word: 'bitch', replacement: 'b*tch', presets: ['lvl 2'] },
    { word: 'shit', replacement: 'sh*t', presets: ['lvl 2'] }
  ];

  var UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  var blotsRegistered = false;
  var mediaPostsCache = new Map();
  var mediaPostsCacheStoryId = '';
  var galleryImagesCache = new Map();
  var galleryImagesCacheStoryId = '';
  var expandedEmbedKeys = new Set();
  var activeQuill = null;
  var isNormalizingSystemMessages = false;
  var commandRunning = false;
  var slashMenuEl = null;
  var slashMenuIndex = 0;
  var slashMatches = [];
  var slashRangeInfo = null;
  var lastEmbedActionHandler = null;
  var lastMediaPickerHandler = null;
  var lastGalleryPickerHandler = null;
  var censorState = { dictionary: null, presets: null, activePreset: 'None' };

  function escapeHtml(value) {
    return window.StudioUI ? window.StudioUI.escapeHtml(value) : String(value == null ? '' : value);
  }

  function svg(name, size) {
    return window.StudioIcons ? window.StudioIcons.svg(name, size || 14) : '';
  }

  // --------------------------------------------------------------------------
  // Quill 1.3.6 Custom Blots (registered lazily once Quill is available)
  // --------------------------------------------------------------------------
  function ensureBlotsRegistered() {
    if (blotsRegistered) return true;
    if (typeof window.Quill !== 'function') return false;

    var Quill = window.Quill;
    var Block = Quill.import('blots/block');
    var Embed = Quill.import('blots/embed');
    var BlockEmbed = Quill.import('blots/block/embed');

    // 1. SystemMessageBlot
    function SystemMessageBlot() {
      return Reflect.construct(Block, arguments, SystemMessageBlot);
    }
    SystemMessageBlot.prototype = Object.create(Block.prototype);
    SystemMessageBlot.prototype.constructor = SystemMessageBlot;
    Object.setPrototypeOf(SystemMessageBlot, Block);
    SystemMessageBlot.create = function (value) {
      var node = Block.create.call(this, value);
      node.classList.add('sys-msg-box');
      return node;
    };
    SystemMessageBlot.formats = function (node) {
      return node.classList.contains('sys-msg-box') ? true : undefined;
    };
    SystemMessageBlot.prototype.format = function (name, value) {
      if (name === SystemMessageBlot.blotName) {
        if (value) this.domNode.classList.add('sys-msg-box');
        else this.domNode.classList.remove('sys-msg-box');
      } else {
        Block.prototype.format.call(this, name, value);
      }
    };
    SystemMessageBlot.blotName = 'system-message';
    SystemMessageBlot.tagName = 'div';
    Quill.register(SystemMessageBlot, true);

    // 2. SoftBreakBlot (never register as 'break'!)
    function SoftBreakBlot() {
      return Reflect.construct(Embed, arguments, SoftBreakBlot);
    }
    SoftBreakBlot.prototype = Object.create(Embed.prototype);
    SoftBreakBlot.prototype.constructor = SoftBreakBlot;
    Object.setPrototypeOf(SoftBreakBlot, Embed);
    SoftBreakBlot.create = function (value) {
      return Embed.create.call(this, value);
    };
    SoftBreakBlot.blotName = 'soft-break';
    SoftBreakBlot.tagName = 'span';
    SoftBreakBlot.className = 'sys-soft-break';
    Quill.register(SoftBreakBlot, true);

    // 3. SceneBreakBlot
    function SceneBreakBlot() {
      return Reflect.construct(Embed, arguments, SceneBreakBlot);
    }
    SceneBreakBlot.prototype = Object.create(Embed.prototype);
    SceneBreakBlot.prototype.constructor = SceneBreakBlot;
    Object.setPrototypeOf(SceneBreakBlot, Embed);
    SceneBreakBlot.create = function (value) {
      var node = Embed.create.call(this, value);
      node.classList.add('scene-break');
      return node;
    };
    SceneBreakBlot.blotName = 'scene-break';
    SceneBreakBlot.tagName = 'hr';
    Quill.register(SceneBreakBlot, true);

    // 4. Compact 1-row dual-kind MediaPostEmbedBlot (UUID-only storage contract)
    // Supports BOTH media_post (data-media-post-id) and gallery (data-gallery-ids + optional data-gallery-label)
    function MediaPostEmbedBlot() {
      return Reflect.construct(BlockEmbed, arguments, MediaPostEmbedBlot);
    }
    MediaPostEmbedBlot.prototype = Object.create(BlockEmbed.prototype);
    MediaPostEmbedBlot.prototype.constructor = MediaPostEmbedBlot;
    Object.setPrototypeOf(MediaPostEmbedBlot, BlockEmbed);
    MediaPostEmbedBlot.create = function (value) {
      var node = BlockEmbed.create.call(this, value);
      node.className = 'chapter-media-embed';
      node.setAttribute('contenteditable', 'false');
      if (value && typeof value === 'object' && value.kind === 'gallery') {
        var ids = sanitizeGalleryIds(value.ids);
        var label = sanitizeGalleryLabel(value.label);
        node.removeAttribute('data-media-post-id');
        node.setAttribute('data-gallery-ids', ids.join(','));
        if (label) node.setAttribute('data-gallery-label', label);
        else node.removeAttribute('data-gallery-label');
        populateMediaEmbedChip(node, { kind: 'gallery', ids: ids, label: label });
      } else {
        var postId = typeof value === 'string' ? value : (value && value.id) || '';
        node.removeAttribute('data-gallery-ids');
        node.removeAttribute('data-gallery-label');
        node.setAttribute('data-media-post-id', postId);
        populateMediaEmbedChip(node, postId);
      }
      return node;
    };
    MediaPostEmbedBlot.value = function (node) {
      var rawGallery = node.getAttribute('data-gallery-ids') || '';
      if (rawGallery) {
        return {
          kind: 'gallery',
          ids: sanitizeGalleryIds(rawGallery),
          label: sanitizeGalleryLabel(node.getAttribute('data-gallery-label') || '')
        };
      }
      return node.getAttribute('data-media-post-id') || '';
    };
    MediaPostEmbedBlot.blotName = 'media-post-embed';
    MediaPostEmbedBlot.tagName = 'div';
    MediaPostEmbedBlot.className = 'chapter-media-embed';
    Quill.register(MediaPostEmbedBlot, true);

    blotsRegistered = true;
    return true;
  }

  function sanitizeGalleryIds(raw) {
    var list = Array.isArray(raw) ? raw : String(raw || '').split(',');
    var seen = new Set();
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var id = String(list[i] || '').trim();
      if (!UUID_RE.test(id)) continue;
      var key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(id);
      if (out.length >= 24) break;
    }
    return out;
  }

  function sanitizeGalleryLabel(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  function safeThumbUrl(url) {
    return /^https?:\/\//i.test(String(url || '')) ? String(url) : '';
  }

  function fmtDurationShort(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function embedKeyForValue(valueOrId) {
    if (valueOrId && typeof valueOrId === 'object' && valueOrId.kind === 'gallery') {
      return 'gallery:' + sanitizeGalleryIds(valueOrId.ids).join(',');
    }
    var id = typeof valueOrId === 'string' ? valueOrId : (valueOrId && valueOrId.id) || '';
    return 'media:' + String(id || '').trim();
  }

  function buildMediaPostStripHtml(post) {
    var items = (post && Array.isArray(post.items)) ? post.items : [];
    if (!items.length) {
      return '<p class="chapter-media-embed-note">No items attached to this media post yet.</p>';
    }
    var cells = items.map(function (it, idx) {
      var src = safeThumbUrl(it.thumb_url);
      var itemTitle = (post.title || 'Media') + ' · #' + (idx + 1) + (it.is_video ? ' (video)' : '');
      var badges = '';
      if (it.is_video) {
        badges += '<span class="chapter-media-embed-strip-badge">▶ ' + escapeHtml(fmtDurationShort(it.duration_seconds)) + '</span>';
      } else {
        badges += '<span class="chapter-media-embed-strip-badge">' + (idx + 1) + '</span>';
      }
      if (it.content_label && it.content_label !== 'sfw') {
        badges += '<span class="chapter-media-embed-strip-badge is-nsfw">NSFW</span>';
      }
      var media = src
        ? '<img src="' + escapeHtml(src) + '" alt="' + escapeHtml(itemTitle) + '" loading="eager" decoding="async">'
        : '<span style="padding:0 18px">' + svg('media', 20) + '</span>';
      return '<button type="button" class="chapter-media-embed-strip-item" ' +
        (src ? 'data-embed-preview-src="' + escapeHtml(src) + '" data-embed-preview-title="' + escapeHtml(itemTitle) + '"' : 'disabled') +
        ' title="' + escapeHtml(itemTitle) + '">' + media + badges + '</button>';
    }).join('');
    var noteHtml = post && post.caption
      ? '<p class="chapter-media-embed-note">' + escapeHtml(post.caption) + '</p>'
      : '';
    return '<div class="chapter-media-embed-strip">' + cells + '</div>' + noteHtml;
  }

  function buildGalleryStripHtml(ids) {
    var cleanIds = sanitizeGalleryIds(ids);
    if (!cleanIds.length) return '';
    var cells = cleanIds.map(function (id, idx) {
      var img = galleryImagesCache.get(id) || null;
      var src = img ? safeThumbUrl(img.image_url) : '';
      var itemTitle = (img && (img.caption || img.character_name)) || ('Slide ' + (idx + 1));
      var media = src
        ? '<img src="' + escapeHtml(src) + '" alt="' + escapeHtml(itemTitle) + '" loading="eager" decoding="async">'
        : '<span style="padding:0 18px">' + svg('gallery', 20) + '</span>';
      return '<button type="button" class="chapter-media-embed-strip-item" ' +
        (src ? 'data-embed-preview-src="' + escapeHtml(src) + '" data-embed-preview-title="' + escapeHtml(itemTitle) + '"' : 'disabled') +
        ' title="' + escapeHtml(itemTitle) + '">' +
        media +
        '<span class="chapter-media-embed-strip-badge is-order">' + (idx + 1) + '</span>' +
      '</button>';
    }).join('');
    return '<div class="chapter-media-embed-strip">' + cells + '</div>';
  }

  function openEmbedQuickView(src, title) {
    var safe = safeThumbUrl(src);
    if (!safe || !window.StudioUI) return;
    var h = window.StudioUI.h;
    window.StudioUI.openModal({
      title: title || 'Preview',
      wide: true,
      bodyNode: h('img', { src: safe, alt: title || 'Preview', className: 'embed-quickview-img' }),
      buttons: [
        function (finish) {
          return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(true); } }, 'Close');
        }
      ]
    });
  }

  function populateMediaEmbedChip(node, valueOrId) {
    if (!node) return;
    var isGallery = Boolean(valueOrId && typeof valueOrId === 'object' && valueOrId.kind === 'gallery');
    var embedKey = embedKeyForValue(valueOrId);
    var isExpanded = expandedEmbedKeys.has(embedKey);
    var thumbHtml = '';
    var tagHtml = '';
    var title = '';
    var countText = '';
    var statusHtml = '';
    var editTitle = '';
    var previewInnerHtml = '';

    if (isGallery) {
      var ids = sanitizeGalleryIds(valueOrId.ids);
      var firstImg = null;
      var loadedCount = 0;
      for (var i = 0; i < ids.length; i++) {
        var found = galleryImagesCache.get(ids[i]);
        if (found) {
          loadedCount += 1;
          if (!firstImg && found.image_url) firstImg = found;
        }
      }
      var galLabel = sanitizeGalleryLabel(valueOrId.label) || (firstImg && firstImg.character_name) || 'Gallery Carousel';
      var galThumb = firstImg ? safeThumbUrl(firstImg.image_url) : '';
      thumbHtml = galThumb ? '<img class="chapter-media-embed-thumb" src="' + escapeHtml(galThumb) + '" alt="">' : '';
      tagHtml = '<span class="chapter-media-embed-tag is-gallery">' + svg('gallery', 12) + ' GALLERY</span>';
      title = galLabel;
      countText = ids.length + (ids.length === 1 ? ' image' : ' images');
      statusHtml = loadedCount > 0
        ? '<span class="status-pill" data-live="true" data-status="published">' + loadedCount + '/' + ids.length + ' ready</span>'
        : '<span class="status-pill" data-status="pending">IDs</span>';
      editTitle = 'Edit gallery selection';
      if (isExpanded) {
        previewInnerHtml = loadedCount > 0
          ? buildGalleryStripHtml(ids)
          : '<p class="chapter-media-embed-note">Loading gallery thumbnails…</p>';
      }
    } else {
      var postId = typeof valueOrId === 'string' ? valueOrId : (valueOrId && valueOrId.id) || '';
      var post = mediaPostsCache.get(postId) || null;
      var postThumb = post ? safeThumbUrl(post.preview_url) : '';
      thumbHtml = postThumb ? '<img class="chapter-media-embed-thumb" src="' + escapeHtml(postThumb) + '" alt="">' : '';
      tagHtml = '<span class="chapter-media-embed-tag">' + svg('media', 12) + ' MEDIA</span>';
      title = post ? post.title : (UUID_RE.test(postId) ? 'Media post ' + postId.slice(0, 8) + '…' : 'Embedded media post');
      countText = post ? (post.item_count + (post.item_count === 1 ? ' item' : ' items') + (post.video_count ? ' · ' + post.video_count + ' vid' : '')) : 'ID only';
      statusHtml = post
        ? '<span class="status-pill" data-live="' + String(Boolean(post.is_published)) + '" data-status="' + (post.is_published ? 'published' : 'draft') + '">' + (post.is_published ? 'Live' : 'Draft') + '</span>'
        : '<span class="status-pill" data-status="pending">Unloaded</span>';
      editTitle = 'Edit in Media Studio';
      if (isExpanded) {
        previewInnerHtml = post
          ? buildMediaPostStripHtml(post)
          : '<p class="chapter-media-embed-note">Post metadata not loaded yet. Click Edit ↗ or reload to sign thumbnails.</p>';
      }
    }

    node.classList.toggle('is-expanded', isExpanded);
    node.innerHTML =
      '<div class="chapter-media-embed-bar">' +
        '<div class="chapter-media-embed-main" data-embed-action="toggle-preview" title="Toggle expanded image preview">' +
          thumbHtml +
          tagHtml +
          '<span class="chapter-media-embed-title" title="' + escapeHtml(title) + '">' + escapeHtml(title) + '</span>' +
          '<span class="chapter-media-embed-meta">' + escapeHtml(countText) + '</span>' +
          statusHtml +
        '</div>' +
        '<div class="chapter-media-embed-actions" contenteditable="false">' +
          '<button type="button" data-embed-action="toggle-preview" aria-expanded="' + String(isExpanded) + '" title="' + (isExpanded ? 'Collapse preview' : 'Expand image preview') + '">' + (isExpanded ? 'Hide ▴' : 'Preview ▾') + '</button>' +
          '<button type="button" data-embed-action="up" title="Move up" aria-label="Move embed up">↑</button>' +
          '<button type="button" data-embed-action="down" title="Move down" aria-label="Move embed down">↓</button>' +
          '<button type="button" data-embed-action="edit" title="' + escapeHtml(editTitle) + '" aria-label="' + escapeHtml(editTitle) + '">Edit ↗</button>' +
          '<button type="button" class="danger" data-embed-action="remove" title="Remove embed" aria-label="Remove embed">×</button>' +
        '</div>' +
      '</div>' +
      (isExpanded ? '<div class="chapter-media-embed-preview" contenteditable="false">' + previewInnerHtml + '</div>' : '');
  }

  function refreshAllMediaEmbedChips(root) {
    var target = root || (activeQuill && activeQuill.root);
    if (!target) return;
    target.querySelectorAll('.chapter-media-embed').forEach(function (node) {
      var rawGallery = node.getAttribute('data-gallery-ids') || '';
      if (rawGallery) {
        populateMediaEmbedChip(node, {
          kind: 'gallery',
          ids: sanitizeGalleryIds(rawGallery),
          label: sanitizeGalleryLabel(node.getAttribute('data-gallery-label') || '')
        });
      } else {
        populateMediaEmbedChip(node, node.getAttribute('data-media-post-id') || '');
      }
    });
  }

  async function loadMediaPostsForStory(storyId, force) {
    if (!window.StudioDB || typeof window.StudioDB.getMediaPostsLookup !== 'function') return [];
    if (!force && storyId === mediaPostsCacheStoryId && mediaPostsCache.size) {
      return Array.from(mediaPostsCache.values());
    }
    var rows = await window.StudioDB.getMediaPostsLookup(storyId || '');
    mediaPostsCacheStoryId = storyId || '';
    mediaPostsCache.clear();
    rows.forEach(function (r) { mediaPostsCache.set(r.id, r); });
    refreshAllMediaEmbedChips();
    return rows;
  }

  async function loadGalleryImagesForStory(storyId, force) {
    if (!window.StudioDB || typeof window.StudioDB.getGalleryImagesLookup !== 'function') return [];
    if (!force && storyId === galleryImagesCacheStoryId && galleryImagesCache.size) {
      return Array.from(galleryImagesCache.values());
    }
    var rows = await window.StudioDB.getGalleryImagesLookup(storyId || '');
    galleryImagesCacheStoryId = storyId || '';
    galleryImagesCache.clear();
    rows.forEach(function (r) { galleryImagesCache.set(r.id, r); });
    refreshAllMediaEmbedChips();
    return rows;
  }

  // --------------------------------------------------------------------------
  // Censorship Dictionary & Presets (persisted via StudioState.KEYS)
  // --------------------------------------------------------------------------
  function initCensorship() {
    var st = window.StudioState;
    if (!st) {
      censorState.dictionary = DEFAULT_CENSOR_DICTIONARY.slice();
      censorState.presets = DEFAULT_CENSOR_PRESETS.slice();
      censorState.activePreset = 'None';
      return censorState;
    }
    var storedDict = st.storageGetJson(st.KEYS.censorDictionary, null);
    if (Array.isArray(storedDict)) {
      censorState.dictionary = storedDict;
    } else {
      censorState.dictionary = DEFAULT_CENSOR_DICTIONARY.map(function (e) {
        return { word: e.word, replacement: e.replacement, presets: e.presets.slice() };
      });
      st.storageSetJson(st.KEYS.censorDictionary, censorState.dictionary);
    }

    var storedPresets = st.storageGetJson(st.KEYS.censorPresets, null);
    if (Array.isArray(storedPresets) && storedPresets.length) {
      censorState.presets = storedPresets;
    } else {
      censorState.presets = DEFAULT_CENSOR_PRESETS.slice();
      st.storageSetJson(st.KEYS.censorPresets, censorState.presets);
    }

    censorState.activePreset = st.storageGet(st.KEYS.censorActivePreset, 'None') || 'None';
    if (censorState.activePreset !== 'None' && !censorState.presets.includes(censorState.activePreset)) {
      censorState.activePreset = 'None';
    }
    return censorState;
  }

  function ensureCensorReady() {
    if (!censorState.dictionary) initCensorship();
    return censorState;
  }

  function getCensorPresets() {
    return ensureCensorReady().presets.slice();
  }

  function getCensorDictionary() {
    return ensureCensorReady().dictionary.slice();
  }

  function getActiveCensorPreset() {
    return ensureCensorReady().activePreset || 'None';
  }

  function setActiveCensorPreset(preset) {
    ensureCensorReady();
    var value = preset || 'None';
    censorState.activePreset = value;
    if (window.StudioState) window.StudioState.storageSet(window.StudioState.KEYS.censorActivePreset, value);
    if (window.StudioState) window.StudioState.emit('censorChange', value);
    return value;
  }

  function replacePreservingCase(text, word, replacement) {
    if (!word) return text;
    var escaped = String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var regex = new RegExp('\\b' + escaped + '\\b', 'gi');
    return String(text).replace(regex, function (match) {
      if (match === match.toUpperCase()) return String(replacement).toUpperCase();
      if (match.charAt(0) === match.charAt(0).toUpperCase()) {
        return String(replacement).charAt(0).toUpperCase() + String(replacement).slice(1);
      }
      return replacement;
    });
  }

  function applyCensorship(text, isHtml) {
    ensureCensorReady();
    var activePreset = censorState.activePreset || 'None';
    if (activePreset === 'None') return text;
    var activeReplacements = (censorState.dictionary || []).filter(function (entry) {
      return Array.isArray(entry.presets) && entry.presets.includes(activePreset);
    });
    if (!activeReplacements.length) return text;

    if (isHtml) {
      var template = document.createElement('template');
      template.innerHTML = String(text || '');
      var walk = function (node) {
        if (node.nodeType === Node.TEXT_NODE) {
          var val = node.nodeValue || '';
          for (var i = 0; i < activeReplacements.length; i++) {
            val = replacePreservingCase(val, activeReplacements[i].word, activeReplacements[i].replacement);
          }
          node.nodeValue = val;
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          for (var j = 0; j < node.childNodes.length; j++) walk(node.childNodes[j]);
        }
      };
      walk(template.content);
      return template.innerHTML;
    }
    var out = String(text || '');
    for (var k = 0; k < activeReplacements.length; k++) {
      out = replacePreservingCase(out, activeReplacements[k].word, activeReplacements[k].replacement);
    }
    return out;
  }

  function openCensorModal(onClose) {
    if (!window.StudioUI) return;
    ensureCensorReady();
    var h = window.StudioUI.h;
    var searchTerm = '';

    var body = h('div', { style: { display: 'grid', gap: '16px' } });
    var presetRow = h('div', { style: { display: 'grid', gap: '8px' } });
    var presetListEl = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } });
    var newPresetInput = h('input', { type: 'text', className: 'studio-input', placeholder: 'New preset name (e.g. royalroad)' });
    var addPresetBtn = h('button', { type: 'button', className: 'btn sm' }, 'Add preset');
    presetRow.appendChild(h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
      h('strong', { style: { fontSize: '12.5px' } }, 'Export censorship presets'),
      h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, 'Active: ' + censorState.activePreset)
    ));
    presetRow.appendChild(presetListEl);
    presetRow.appendChild(h('div', { style: { display: 'flex', gap: '8px' } }, newPresetInput, addPresetBtn));

    var dictSection = h('div', { style: { display: 'grid', gap: '10px', borderTop: '1px solid var(--line)', paddingTop: '14px' } });
    var searchInput = h('input', { type: 'search', className: 'studio-input', placeholder: 'Filter dictionary rules…' });
    var newWordInput = h('input', { type: 'text', className: 'studio-input', placeholder: 'Word' });
    var newReplInput = h('input', { type: 'text', className: 'studio-input', placeholder: 'Replacement (e.g. f*ck)' });
    var checksWrap = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' } });
    var addWordBtn = h('button', { type: 'button', className: 'btn story sm' }, 'Add rule');
    var tableBody = h('tbody');
    var tableShell = h('div', { className: 'table-shell', style: { maxHeight: '280px', overflowY: 'auto' } },
      h('table', { className: 'studio-table' },
        h('thead', null, h('tr', null,
          h('th', null, 'Word'),
          h('th', null, 'Replacement'),
          h('th', null, 'Presets'),
          h('th', { className: 'col-right' }, 'Action')
        )),
        tableBody
      )
    );

    dictSection.appendChild(h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px', alignItems: 'center' } }, newWordInput, newReplInput, addWordBtn));
    dictSection.appendChild(checksWrap);
    dictSection.appendChild(searchInput);
    dictSection.appendChild(tableShell);

    body.appendChild(presetRow);
    body.appendChild(dictSection);

    function persist() {
      if (window.StudioState) {
        window.StudioState.storageSetJson(window.StudioState.KEYS.censorDictionary, censorState.dictionary);
        window.StudioState.storageSetJson(window.StudioState.KEYS.censorPresets, censorState.presets);
        window.StudioState.storageSet(window.StudioState.KEYS.censorActivePreset, censorState.activePreset);
        window.StudioState.emit('censorChange', censorState.activePreset);
      }
    }

    function renderPresets() {
      presetListEl.innerHTML = '';
      var nonePill = h('button', {
        type: 'button',
        className: 'btn sm ' + (censorState.activePreset === 'None' ? 'gold' : 'ghost'),
        onClick: function () { setActiveCensorPreset('None'); renderPresets(); }
      }, 'None (Off)');
      presetListEl.appendChild(nonePill);

      censorState.presets.forEach(function (preset) {
        var isSystem = preset === 'lvl 1' || preset === 'lvl 2';
        var chip = h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '2px' } },
          h('button', {
            type: 'button',
            className: 'btn sm ' + (censorState.activePreset === preset ? 'gold' : 'ghost'),
            onClick: function () { setActiveCensorPreset(preset); renderPresets(); }
          }, preset + (isSystem ? '' : ' (custom)')),
          !isSystem ? h('button', {
            type: 'button',
            className: 'icon-btn danger',
            title: 'Delete preset ' + preset,
            html: svg('trash', 12),
            onClick: async function () {
              var ok = await window.StudioUI.confirm({
                title: 'Delete preset',
                message: 'Delete preset "' + preset + '" and unassign all dictionary entries from it?',
                confirmLabel: 'Delete preset',
                danger: true
              });
              if (!ok) return;
              censorState.presets = censorState.presets.filter(function (p) { return p !== preset; });
              censorState.dictionary.forEach(function (entry) {
                entry.presets = (entry.presets || []).filter(function (p) { return p !== preset; });
              });
              if (censorState.activePreset === preset) censorState.activePreset = 'None';
              persist();
              renderPresets();
              renderChecks();
              renderDict();
              window.StudioUI.toast('Preset deleted.', 'info');
            }
          }) : null
        );
        presetListEl.appendChild(chip);
      });
    }

    function renderChecks() {
      checksWrap.innerHTML = '';
      censorState.presets.forEach(function (preset) {
        var cb = h('input', { type: 'checkbox', value: preset, name: 'studio-censor-preset-cb', checked: preset === censorState.activePreset });
        checksWrap.appendChild(h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: 'var(--text-soft)', cursor: 'pointer' } }, cb, preset));
      });
    }

    function renderDict() {
      tableBody.innerHTML = '';
      var q = searchTerm.trim().toLowerCase();
      var rows = censorState.dictionary.map(function (entry, idx) {
        return { entry: entry, idx: idx };
      }).filter(function (item) {
        if (!q) return true;
        return String(item.entry.word || '').toLowerCase().includes(q) ||
               String(item.entry.replacement || '').toLowerCase().includes(q);
      });
      if (!rows.length) {
        tableBody.appendChild(h('tr', null, h('td', { colSpan: 4, style: { textAlign: 'center', color: 'var(--muted)', padding: '20px' } }, 'No dictionary entries match.')));
        return;
      }
      rows.forEach(function (item) {
        var e = item.entry;
        var presetCells = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } });
        censorState.presets.forEach(function (p) {
          var assigned = Array.isArray(e.presets) && e.presets.includes(p);
          presetCells.appendChild(h('button', {
            type: 'button',
            className: 'status-pill',
            dataset: { status: assigned ? 'accepted' : '' },
            style: { border: '1px solid ' + (assigned ? 'rgba(117,231,199,0.35)' : 'var(--line)'), cursor: 'pointer', background: assigned ? 'var(--good-soft)' : 'transparent', color: assigned ? 'var(--good)' : 'var(--muted)' },
            title: assigned ? 'Remove from ' + p : 'Assign to ' + p,
            onClick: function () {
              if (!Array.isArray(e.presets)) e.presets = [];
              if (assigned) e.presets = e.presets.filter(function (x) { return x !== p; });
              else e.presets.push(p);
              persist();
              renderDict();
            }
          }, p));
        });
        tableBody.appendChild(h('tr', null,
          h('td', { className: 'col-num', style: { color: 'var(--text)' } }, e.word),
          h('td', { className: 'col-num' }, e.replacement),
          h('td', null, presetCells),
          h('td', { className: 'col-right' }, h('button', {
            type: 'button',
            className: 'icon-btn danger',
            title: 'Delete rule',
            html: svg('trash', 13),
            onClick: function () {
              censorState.dictionary.splice(item.idx, 1);
              persist();
              renderDict();
            }
          }))
        ));
      });
    }

    addPresetBtn.addEventListener('click', function () {
      var name = newPresetInput.value.trim().toLowerCase();
      if (!name) return window.StudioUI.toast('Enter a preset name.', 'error');
      if (name === 'none') return window.StudioUI.toast('Cannot name a preset "none".', 'error');
      if (censorState.presets.includes(name)) return window.StudioUI.toast('Preset already exists.', 'error');
      censorState.presets.push(name);
      newPresetInput.value = '';
      persist();
      renderPresets();
      renderChecks();
      renderDict();
      window.StudioUI.toast('Preset "' + name + '" created.', 'success');
    });

    addWordBtn.addEventListener('click', function () {
      var word = newWordInput.value.trim().toLowerCase();
      var repl = newReplInput.value.trim();
      if (!word || !repl) return window.StudioUI.toast('Enter both a word and replacement.', 'error');
      var selectedPresets = Array.from(checksWrap.querySelectorAll('input[type="checkbox"]:checked')).map(function (c) { return c.value; });
      if (!selectedPresets.length && censorState.activePreset !== 'None') selectedPresets.push(censorState.activePreset);
      var existing = censorState.dictionary.find(function (e) { return e.word.toLowerCase() === word; });
      if (existing) {
        existing.replacement = repl;
        existing.presets = Array.from(new Set((existing.presets || []).concat(selectedPresets)));
        window.StudioUI.toast('Updated rule for "' + word + '".', 'success');
      } else {
        censorState.dictionary.unshift({ word: word, replacement: repl, presets: selectedPresets });
        window.StudioUI.toast('Added rule for "' + word + '".', 'success');
      }
      newWordInput.value = '';
      newReplInput.value = '';
      persist();
      renderDict();
    });

    searchInput.addEventListener('input', function () {
      searchTerm = searchInput.value;
      renderDict();
    });

    renderPresets();
    renderChecks();
    renderDict();

    window.StudioUI.openModal({
      title: 'Censorship Dictionary',
      wide: true,
      bodyNode: body,
      onResolve: function () { if (typeof onClose === 'function') onClose(); },
      buttons: [
        function (finish) {
          return h('button', { type: 'button', className: 'btn story sm', onClick: function () { finish(true); } }, 'Done');
        }
      ]
    });
  }

  // --------------------------------------------------------------------------
  // HTML Normalization & Paste Helpers
  // --------------------------------------------------------------------------
  function legacyBracketSystemToHtml(value) {
    var raw = String(value || '');
    if (!raw.trim()) return '';
    var hasHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
    if (!hasHtml) {
      return raw
        .replace(/\r\n?/g, '\n')
        .split(/\n{2,}|\n/g)
        .map(function (part) {
          var trimmed = part.trim();
          if (!trimmed) return '';
          var bracket = trimmed.match(/^\[([\s\S]+)\]$/);
          return bracket
            ? '<div class="sys-msg-box">' + escapeHtml(bracket[1].trim()).replace(/\n/g, '<br>') + '</div>'
            : '<p>' + escapeHtml(trimmed) + '</p>';
        })
        .join('');
    }
    var template = document.createElement('template');
    template.innerHTML = raw;
    template.content.querySelectorAll('p, div').forEach(function (node) {
      if (node.classList.contains('sys-msg-box') || node.classList.contains('chapter-media-embed')) return;
      var bracket = (node.textContent || '').trim().match(/^\[([\s\S]+)\]$/);
      if (!bracket) return;
      var box = document.createElement('div');
      box.className = 'sys-msg-box';
      box.innerHTML = escapeHtml(bracket[1].trim()).replace(/\n/g, '<br>');
      node.replaceWith(box);
    });
    template.content.querySelectorAll('.sys-msg-box br').forEach(function (br) {
      var softBreak = document.createElement('span');
      softBreak.className = 'sys-soft-break';
      br.replaceWith(softBreak);
    });
    Array.from(template.content.querySelectorAll('.sys-msg-box')).forEach(function (box) {
      if (!template.content.contains(box)) return;
      var next = box.nextElementSibling;
      while (next && next.classList.contains('sys-msg-box')) {
        var softBreak = document.createElement('span');
        softBreak.className = 'sys-soft-break';
        box.appendChild(softBreak);
        while (next.firstChild) box.appendChild(next.firstChild);
        var merged = next;
        next = next.nextElementSibling;
        merged.remove();
      }
    });
    // Ensure media & gallery embeds stay empty UUID-only markers during hydration (Blot.create populates live chip)
    template.content.querySelectorAll('.chapter-media-embed').forEach(function (embed) {
      var rawGallery = embed.getAttribute('data-gallery-ids') || '';
      if (rawGallery) {
        var ids = sanitizeGalleryIds(rawGallery);
        var label = sanitizeGalleryLabel(embed.getAttribute('data-gallery-label') || '');
        embed.innerHTML = '';
        embed.removeAttribute('data-media-post-id');
        embed.setAttribute('data-gallery-ids', ids.join(','));
        if (label) embed.setAttribute('data-gallery-label', label);
        else embed.removeAttribute('data-gallery-label');
        embed.setAttribute('contenteditable', 'false');
      } else {
        var id = embed.getAttribute('data-media-post-id') || '';
        embed.innerHTML = '';
        embed.removeAttribute('data-gallery-ids');
        embed.removeAttribute('data-gallery-label');
        embed.setAttribute('data-media-post-id', id);
        embed.setAttribute('contenteditable', 'false');
      }
    });
    return template.innerHTML;
  }

  function cleanChapterEditorHtml(value) {
    var template = document.createElement('template');
    template.innerHTML = value || '';

    // Storage contract: UUID-only, fail-closed media & gallery embeds (never persist chip UI or signed URLs)
    template.content.querySelectorAll('.chapter-media-embed').forEach(function (embed) {
      var rawGallery = (embed.getAttribute('data-gallery-ids') || '').trim();
      if (rawGallery) {
        var ids = sanitizeGalleryIds(rawGallery);
        if (!ids.length) {
          embed.remove();
          return;
        }
        var label = sanitizeGalleryLabel(embed.getAttribute('data-gallery-label') || '');
        var cleanGal = document.createElement('div');
        cleanGal.className = 'chapter-media-embed';
        cleanGal.setAttribute('data-gallery-ids', ids.join(','));
        if (label) cleanGal.setAttribute('data-gallery-label', label);
        cleanGal.setAttribute('contenteditable', 'false');
        embed.replaceWith(cleanGal);
        return;
      }
      var id = (embed.getAttribute('data-media-post-id') || '').trim();
      if (!UUID_RE.test(id)) {
        embed.remove();
        return;
      }
      var clean = document.createElement('div');
      clean.className = 'chapter-media-embed';
      clean.setAttribute('data-media-post-id', id);
      clean.setAttribute('contenteditable', 'false');
      embed.replaceWith(clean);
    });

    template.content.querySelectorAll('p, div').forEach(function (node) {
      if (node.classList.contains('chapter-media-embed')) return;
      var text = (node.textContent || '').replace(/\u00a0/g, ' ').trim();
      var isSystem = node.classList.contains('sys-msg-box');
      if (isSystem) {
        node.classList.remove(
          'sys-msg-editing',
          'is-source',
          'sys-msg-group-single',
          'sys-msg-group-start',
          'sys-msg-group-middle',
          'sys-msg-group-end'
        );
        node.classList.toggle('sys-msg-caption', Boolean(node.querySelector('a[href]')));
      }
      if (!isSystem && text === '--') {
        var hr = document.createElement('hr');
        hr.className = 'scene-break';
        node.replaceWith(hr);
        return;
      }
      if (!isSystem && !text && !node.querySelector('img, iframe, video, .chapter-media-embed')) {
        node.remove();
      }
    });

    template.content.querySelectorAll('br').forEach(function (br) {
      var next = br.nextSibling;
      while (next && next.nodeType === Node.TEXT_NODE && !next.textContent.trim()) next = next.nextSibling;
      if (next && next.nodeName === 'BR') br.remove();
    });

    template.content.querySelectorAll('.sys-soft-break').forEach(function (softBreak) {
      softBreak.replaceWith(document.createElement('br'));
    });

    Array.from(template.content.querySelectorAll('.sys-msg-box')).forEach(function (box) {
      if (!template.content.contains(box)) return;
      var next = box.nextElementSibling;
      while (next && next.classList.contains('sys-msg-box')) {
        box.appendChild(document.createElement('br'));
        while (next.firstChild) box.appendChild(next.firstChild);
        var merged = next;
        next = next.nextElementSibling;
        merged.remove();
      }
    });

    return template.innerHTML.trim();
  }

  function stripMediaEmbedsFromHtml(html) {
    var template = document.createElement('template');
    template.innerHTML = String(html || '');
    template.content.querySelectorAll('.chapter-media-embed').forEach(function (el) { el.remove(); });
    return template.innerHTML;
  }

  function looksLikeMarkdown(text) {
    var value = String(text || '').trim();
    if (!value) return false;
    return /(^#{1,6}\s+)|(^>\s+)|(^[-*+]\s+)|(^\d+\.\s+)|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(__[^_]+__)|(~~[^~]+~~)|(```)|(^\s*--\s*$)|(^\[.+\]$)|(\[[^\]]+\]\([^)]+\))/m.test(value);
  }

  function richHtmlLooksUseful(html) {
    return /<(h[1-6]|strong|b|em|i|u|s|blockquote|pre|code|ul|ol|li|a|img|table|thead|tbody|tr|td|th)\b/i.test(html || '');
  }

  function sanitizeEditorHtml(html) {
    var template = document.createElement('template');
    template.innerHTML = html || '';
    template.content.querySelectorAll('script, style, iframe, object, embed').forEach(function (n) { n.remove(); });
    template.content.querySelectorAll('*').forEach(function (node) {
      Array.from(node.attributes).forEach(function (attr) {
        var name = attr.name.toLowerCase();
        var value = attr.value || '';
        if (name.startsWith('on')) node.removeAttribute(attr.name);
        if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(value)) node.removeAttribute(attr.name);
      });
    });
    return template.innerHTML;
  }

  function unwrapFencedSystemMessageHtml(markdown) {
    return String(markdown || '').replace(
      /^([ \t]*)(`{3,}|~{3,})[ \t]*(?:html)?[ \t]*\r?\n([\s\S]*?)^\1\2[ \t]*$/gmi,
      function (fence, indent, marker, body) {
        var lines = body.replace(/\r\n?/g, '\n').split('\n').filter(function (l) { return l.trim(); });
        var isSystemDiv = /^\s*<div\s+class\s*=\s*(["'])sys-msg-box\1\s*>.*<\/div>\s*$/i;
        if (!lines.length || !lines.every(function (l) { return isSystemDiv.test(l); })) return fence;
        return '\n\n' + lines.map(function (l) { return l.trim(); }).join('\n') + '\n\n';
      }
    );
  }

  function markdownToEditorHtml(markdown) {
    var md = String(markdown || '');
    md = md.replace(/^\s*--\s*$/gm, '<hr class="scene-break">');
    md = md.replace(/^\[([^\n]+)\]$/gm, function (full, content) {
      return '<div class="sys-msg-box">' + escapeHtml(content.trim()) + '</div>';
    });
    var parsed = typeof window.marked === 'function'
      ? window.marked(md)
      : (window.marked && typeof window.marked.parse === 'function' ? window.marked.parse(md) : '<p>' + escapeHtml(md).replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>') + '</p>');
    return sanitizeEditorHtml(parsed);
  }

  // --------------------------------------------------------------------------
  // System Message Box Mechanics
  // --------------------------------------------------------------------------
  function mergeAdjacentSystemMessageBlocks(quill) {
    var q = quill || activeQuill;
    if (!q || isNormalizingSystemMessages || typeof window.Quill !== 'function') return false;
    var lines = q.getLines();
    var newlineIndexes = [];
    for (var i = 0; i < lines.length - 1; i++) {
      var line = lines[i];
      var nextLine = lines[i + 1];
      if (
        line && line.domNode && line.domNode.classList && line.domNode.classList.contains('sys-msg-box') &&
        nextLine && nextLine.domNode && nextLine.domNode.classList && nextLine.domNode.classList.contains('sys-msg-box')
      ) {
        newlineIndexes.push(q.getIndex(line) + line.length() - 1);
      }
    }
    if (!newlineIndexes.length) return false;
    var Delta = window.Quill.import('delta');
    var change = new Delta();
    var sourceCursor = 0;
    newlineIndexes.forEach(function (newlineIndex) {
      change.retain(newlineIndex - sourceCursor).delete(1).insert({ 'soft-break': true });
      sourceCursor = newlineIndex + 1;
    });
    isNormalizingSystemMessages = true;
    try {
      q.updateContents(change, 'silent');
    } finally {
      isNormalizingSystemMessages = false;
    }
    return true;
  }

  function updateSystemMessageVariants(root) {
    var target = root || (activeQuill && activeQuill.root);
    if (!target) return;
    mergeAdjacentSystemMessageBlocks(activeQuill);
    var boxes = Array.from(target.querySelectorAll('.sys-msg-box'));
    boxes.forEach(function (box) {
      box.classList.toggle('sys-msg-caption', Boolean(box.querySelector('a[href]')));
      box.classList.remove('sys-msg-group-single', 'sys-msg-group-start', 'sys-msg-group-middle', 'sys-msg-group-end');
    });
    boxes.forEach(function (box) {
      var hasPrev = Boolean(box.previousElementSibling && box.previousElementSibling.classList.contains('sys-msg-box'));
      var hasNext = Boolean(box.nextElementSibling && box.nextElementSibling.classList.contains('sys-msg-box'));
      var cls = !hasPrev && !hasNext ? 'sys-msg-group-single'
        : !hasPrev ? 'sys-msg-group-start'
        : !hasNext ? 'sys-msg-group-end'
        : 'sys-msg-group-middle';
      box.classList.add(cls);
    });
  }

  function refreshSystemMessageEditingState(range) {
    var q = activeQuill;
    if (!q) return;
    var r = range !== undefined ? range : q.getSelection();
    q.root.querySelectorAll('.sys-msg-editing').forEach(function (b) { b.classList.remove('sys-msg-editing'); });
    var renderingEnabled = !window.StudioState || window.StudioState.systemMessageRenderingEnabled !== false;
    var activeSystemLine = null;
    if (r && renderingEnabled) {
      var lineTuple = q.getLine(r.index);
      var line = lineTuple && lineTuple[0];
      if (line && line.domNode && line.domNode.classList && line.domNode.classList.contains('sys-msg-box')) {
        activeSystemLine = line;
        var box = line.domNode;
        var group = [box];
        var prev = box.previousElementSibling;
        var next = box.nextElementSibling;
        while (prev && prev.classList.contains('sys-msg-box')) { group.unshift(prev); prev = prev.previousElementSibling; }
        while (next && next.classList.contains('sys-msg-box')) { group.push(next); next = next.nextElementSibling; }
        group.forEach(function (el) { el.classList.add('sys-msg-editing'); });
      }
    }
    var btn = document.querySelector('[data-editor-action="system-message"]');
    if (btn) {
      btn.classList.toggle('ql-active', Boolean(activeSystemLine));
      btn.setAttribute('aria-pressed', String(Boolean(activeSystemLine)));
    }
  }

  function applySystemMessageRenderingPreference() {
    if (!activeQuill) return;
    var enabled = !window.StudioState || window.StudioState.systemMessageRenderingEnabled !== false;
    activeQuill.root.classList.toggle('system-box-rendering-off', !enabled);
    var btn = document.querySelector('[data-editor-action="system-preview"]');
    if (btn) {
      btn.classList.toggle('ql-active', enabled);
      btn.setAttribute('aria-pressed', String(enabled));
      btn.setAttribute('title', enabled ? 'Rendered system boxes on (click for bracket source)' : 'Bracket source view on (click to render boxes)');
      btn.innerHTML = svg(enabled ? 'eye' : 'eyeOff', 14);
    }
    refreshSystemMessageEditingState();
  }

  function toggleSystemMessageRendering() {
    if (!window.StudioState) return;
    var next = !window.StudioState.systemMessageRenderingEnabled;
    window.StudioState.systemMessageRenderingEnabled = next;
    window.StudioState.storageSet(window.StudioState.KEYS.systemMessageRendering, String(next));
    applySystemMessageRenderingPreference();
    if (window.StudioUI) {
      window.StudioUI.toast(next ? 'System box rendering enabled.' : 'System boxes shown as bracket source.', 'info');
    }
  }

  function wrapSelectionAsSingleSystemMessage(range, onMutate) {
    if (!activeQuill || !range || !range.length) return;
    commandRunning = true;
    try {
      activeQuill.formatLine(range.index, range.length, 'system-message', true, 'user');
      activeQuill.setSelection(range.index, range.length, 'silent');
    } finally {
      commandRunning = false;
    }
    updateSystemMessageVariants();
    refreshSystemMessageEditingState(activeQuill.getSelection());
    if (typeof onMutate === 'function') onMutate();
  }

  function unwrapSystemMessageLines(lines, onMutate) {
    if (!activeQuill) return;
    var unique = Array.from(new Set(lines)).filter(function (line) {
      return line && line.domNode && line.domNode.classList && line.domNode.classList.contains('sys-msg-box');
    });
    if (!unique.length) return;
    var selection = activeQuill.getSelection();
    commandRunning = true;
    try {
      unique.forEach(function (line) {
        var idx = activeQuill.getIndex(line);
        var len = Math.max(line.length(), 1);
        activeQuill.formatLine(idx, len, 'system-message', false, 'user');
        line.domNode.classList.remove('sys-msg-caption', 'sys-msg-editing', 'sys-msg-group-single', 'sys-msg-group-start', 'sys-msg-group-middle', 'sys-msg-group-end');
      });
      if (selection) activeQuill.setSelection(selection.index, selection.length, 'silent');
    } finally {
      commandRunning = false;
    }
    updateSystemMessageVariants();
    refreshSystemMessageEditingState(activeQuill.getSelection());
    if (typeof onMutate === 'function') onMutate();
  }

  function toggleSelectedSystemMessage(onMutate) {
    if (!activeQuill) return;
    var range = activeQuill.getSelection(true);
    if (!range) return;
    var lines = activeQuill.getLines(range.index, Math.max(range.length, 1));
    var sysLines = lines.filter(function (l) { return l && l.domNode && l.domNode.classList && l.domNode.classList.contains('sys-msg-box'); });
    if (sysLines.length) {
      unwrapSystemMessageLines(sysLines, onMutate);
      if (window.StudioUI) window.StudioUI.toast(sysLines.length === 1 ? 'System dialogue removed.' : 'System dialogues removed.', 'success');
      return;
    }
    if (range.length) {
      wrapSelectionAsSingleSystemMessage(range, onMutate);
      if (window.StudioUI) window.StudioUI.toast('Selection combined into one system dialogue.', 'success');
      return;
    }
    var lineTuple = activeQuill.getLine(range.index);
    if (!lineTuple || !lineTuple[0]) return;
    activeQuill.formatLine(range.index, 1, 'system-message', true, 'user');
    updateSystemMessageVariants();
    refreshSystemMessageEditingState(activeQuill.getSelection());
    if (typeof onMutate === 'function') onMutate();
    if (window.StudioUI) window.StudioUI.toast('Paragraph converted to system dialogue.', 'success');
  }

  function deleteCurrentSystemMessage(onMutate) {
    if (!activeQuill) return false;
    var range = activeQuill.getSelection();
    if (!range) return false;
    var lineTuple = activeQuill.getLine(range.index);
    var line = lineTuple && lineTuple[0];
    if (!line || !line.domNode || !line.domNode.classList || !line.domNode.classList.contains('sys-msg-box')) {
      return false;
    }
    var idx = activeQuill.getIndex(line);
    var len = line.length();
    activeQuill.deleteText(idx, len, 'user');
    activeQuill.setSelection(Math.max(0, idx), 0, 'silent');
    updateSystemMessageVariants();
    if (typeof onMutate === 'function') onMutate();
    return true;
  }

  function insertSceneBreak(onMutate) {
    if (!activeQuill) return;
    var range = activeQuill.getSelection(true) || { index: activeQuill.getLength() - 1, length: 0 };
    commandRunning = true;
    try {
      activeQuill.insertText(range.index, '\n', 'user');
      activeQuill.insertEmbed(range.index + 1, 'scene-break', true, 'user');
      activeQuill.insertText(range.index + 2, '\n', 'user');
      activeQuill.setSelection(range.index + 3, 0, 'silent');
    } finally {
      commandRunning = false;
    }
    if (typeof onMutate === 'function') onMutate();
  }

  function removeExtraLineBreaks(onMutate) {
    if (!activeQuill) return 0;
    var html = activeQuill.root.innerHTML;
    var cleaned = cleanChapterEditorHtml(html);
    if (cleaned === html) return 0;
    var sel = activeQuill.getSelection();
    commandRunning = true;
    try {
      activeQuill.clipboard.dangerouslyPasteHTML(legacyBracketSystemToHtml(cleaned), 'silent');
      updateSystemMessageVariants();
      refreshAllMediaEmbedChips();
      if (sel) activeQuill.setSelection(Math.min(sel.index, activeQuill.getLength() - 1), 0, 'silent');
    } finally {
      commandRunning = false;
    }
    if (typeof onMutate === 'function') onMutate();
    if (window.StudioUI) window.StudioUI.toast('Removed extra blank line breaks.', 'success');
    return 1;
  }

  // --------------------------------------------------------------------------
  // Media Post & Gallery Embed Actions (Insert Start/Cursor/End, Move, Edit, Remove)
  // --------------------------------------------------------------------------
  function resolveInsertIndex(placement, explicitIndex) {
    var mode = placement || 'cursor';
    var docLen = Math.max(0, activeQuill.getLength() - 1);
    if (mode === 'start') return 0;
    if (mode === 'end') return docLen;
    if (typeof explicitIndex === 'number' && Number.isFinite(explicitIndex)) {
      return Math.max(0, Math.min(Math.floor(explicitIndex), docLen));
    }
    var range = activeQuill.getSelection(true);
    return range ? range.index : docLen;
  }

  function insertMediaPostEmbed(postId, placement, onMutate, explicitIndex) {
    if (!activeQuill || !UUID_RE.test(String(postId || ''))) return false;
    var mode = placement || 'cursor';
    var insertAt = resolveInsertIndex(mode, explicitIndex);

    commandRunning = true;
    try {
      if (mode === 'end' && insertAt > 0) {
        activeQuill.insertText(insertAt, '\n', 'user');
        insertAt += 1;
      }
      activeQuill.insertEmbed(insertAt, 'media-post-embed', postId, 'user');
      activeQuill.insertText(insertAt + 1, '\n', 'user');
      activeQuill.setSelection(insertAt + 2, 0, 'silent');
    } finally {
      commandRunning = false;
    }
    refreshAllMediaEmbedChips();
    if (typeof onMutate === 'function') onMutate();
    if (window.StudioUI) window.StudioUI.toast('Media post embed inserted.', 'success');
    return true;
  }

  function insertGalleryEmbed(ids, label, placement, onMutate, explicitIndex) {
    var cleanIds = sanitizeGalleryIds(ids);
    if (!activeQuill || !cleanIds.length) return false;
    var cleanLabel = sanitizeGalleryLabel(label);
    var mode = placement || 'cursor';
    var insertAt = resolveInsertIndex(mode, explicitIndex);

    commandRunning = true;
    try {
      if (mode === 'end' && insertAt > 0) {
        activeQuill.insertText(insertAt, '\n', 'user');
        insertAt += 1;
      }
      activeQuill.insertEmbed(insertAt, 'media-post-embed', { kind: 'gallery', ids: cleanIds, label: cleanLabel }, 'user');
      activeQuill.insertText(insertAt + 1, '\n', 'user');
      activeQuill.setSelection(insertAt + 2, 0, 'silent');
    } finally {
      commandRunning = false;
    }
    refreshAllMediaEmbedChips();
    if (typeof onMutate === 'function') onMutate();
    if (window.StudioUI) window.StudioUI.toast('Gallery carousel inserted (' + cleanIds.length + ' image' + (cleanIds.length === 1 ? '' : 's') + ').', 'success');
    return true;
  }

  function readEmbedValue(embedEl) {
    var rawGallery = (embedEl && embedEl.getAttribute('data-gallery-ids')) || '';
    if (rawGallery) {
      return {
        kind: 'gallery',
        ids: sanitizeGalleryIds(rawGallery),
        label: sanitizeGalleryLabel(embedEl.getAttribute('data-gallery-label') || '')
      };
    }
    return (embedEl && embedEl.getAttribute('data-media-post-id')) || '';
  }

  function handleEmbedChipAction(embedEl, action) {
    if (!activeQuill || !embedEl) return;
    var value = readEmbedValue(embedEl);
    var isGallery = Boolean(value && typeof value === 'object' && value.kind === 'gallery');
    if (action === 'toggle-preview') {
      var key = embedKeyForValue(value);
      if (expandedEmbedKeys.has(key)) expandedEmbedKeys.delete(key);
      else expandedEmbedKeys.add(key);
      populateMediaEmbedChip(embedEl, value);
      return;
    }
    if (action === 'edit') {
      if (isGallery) {
        openGalleryPickerModal({
          storyId: (window.StudioState && window.StudioState.activeStoryId) || '',
          initialIds: value.ids,
          initialLabel: value.label,
          editEl: embedEl,
          onMutate: lastEmbedActionHandler
        });
      } else if (window.StudioRouter && UUID_RE.test(String(value || ''))) {
        window.StudioRouter.navigate('#/writer/media/' + encodeURIComponent(value));
      }
      return;
    }
    var Quill = window.Quill;
    var blot = Quill && Quill.find(embedEl);
    if (!blot) return;
    var index = activeQuill.getIndex(blot);
    var length = blot.length();

    if (action === 'remove') {
      commandRunning = true;
      try {
        activeQuill.deleteText(index, length, 'user');
      } finally {
        commandRunning = false;
      }
      if (typeof lastEmbedActionHandler === 'function') lastEmbedActionHandler();
      return;
    }

    if (action === 'up' && index > 0) {
      var prevLineTuple = activeQuill.getLine(index - 1);
      var prevLine = prevLineTuple && prevLineTuple[0];
      var targetIdx = prevLine ? activeQuill.getIndex(prevLine) : Math.max(0, index - 1);
      commandRunning = true;
      try {
        activeQuill.deleteText(index, length, 'user');
        activeQuill.insertEmbed(targetIdx, 'media-post-embed', value, 'user');
        activeQuill.setSelection(targetIdx + 1, 0, 'silent');
      } finally {
        commandRunning = false;
      }
      refreshAllMediaEmbedChips();
      if (typeof lastEmbedActionHandler === 'function') lastEmbedActionHandler();
      return;
    }

    if (action === 'down') {
      var afterIdx = index + length;
      if (afterIdx >= activeQuill.getLength() - 1) return;
      var nextLineTuple = activeQuill.getLine(afterIdx);
      var nextLine = nextLineTuple && nextLineTuple[0];
      var insertAfter = nextLine ? (activeQuill.getIndex(nextLine) + nextLine.length() - length) : afterIdx;
      commandRunning = true;
      try {
        activeQuill.deleteText(index, length, 'user');
        activeQuill.insertEmbed(Math.max(0, Math.min(insertAfter, activeQuill.getLength() - 1)), 'media-post-embed', value, 'user');
      } finally {
        commandRunning = false;
      }
      refreshAllMediaEmbedChips();
      if (typeof lastEmbedActionHandler === 'function') lastEmbedActionHandler();
    }
  }

  function makePlacementControl(initialPlacement, onChange) {
    var h = window.StudioUI.h;
    var seg = h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Insert placement' });
    ['start', 'cursor', 'end'].forEach(function (pos) {
      var btn = h('button', {
        type: 'button',
        className: pos === initialPlacement ? 'is-active' : '',
        onClick: function () {
          seg.querySelectorAll('button').forEach(function (b) { b.classList.remove('is-active'); });
          btn.classList.add('is-active');
          onChange(pos);
        }
      }, pos === 'start' ? 'At Start' : pos === 'end' ? 'At End' : 'At Cursor');
      seg.appendChild(btn);
    });
    return seg;
  }

  // Visual Media Post Picker Modal (thumbnails + count + Live/Draft + placement)
  function openMediaPostPickerModal(opts) {
    var options = opts || {};
    var h = window.StudioUI.h;
    var storyId = options.storyId || (window.StudioState && window.StudioState.activeStoryId) || '';
    var onMutate = options.onMutate || lastEmbedActionHandler;
    var cursorIndex = typeof options.cursorIndex === 'number'
      ? options.cursorIndex
      : (activeQuill && activeQuill.getSelection() ? activeQuill.getSelection().index : undefined);
    var placement = 'cursor';
    var selectedId = '';
    var allPosts = [];
    var insertBtnEl = null;

    var searchInput = h('input', {
      type: 'search',
      className: 'studio-input embed-picker-search',
      placeholder: 'Search media posts by title…',
      'aria-label': 'Search media posts'
    });
    var placementSeg = makePlacementControl(placement, function (pos) { placement = pos; });
    var grid = h('div', { className: 'embed-picker-grid' },
      h('p', { className: 'studio-muted', style: { gridColumn: '1 / -1', margin: '18px 4px', fontSize: '13px' } }, 'Loading media posts & preview thumbnails…')
    );
    var previewShelf = h('div', { className: 'embed-modal-preview', hidden: true });
    var summaryEl = h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, 'Select a post to preview and embed');

    var body = h('div', { className: 'embed-modal-body' },
      h('div', { className: 'embed-picker-toolbar' }, searchInput, placementSeg),
      grid,
      previewShelf,
      h('div', { className: 'embed-picker-summary' },
        summaryEl,
        h('button', {
          type: 'button',
          className: 'btn ghost sm',
          onClick: function () {
            if (modalRef) modalRef.close(false);
            if (window.StudioRouter) window.StudioRouter.navigate('#/writer/media');
          }
        }, 'Open Media Studio ↗')
      )
    );

    function renderPreviewShelf(post) {
      if (!post) {
        previewShelf.hidden = true;
        previewShelf.innerHTML = '';
        return;
      }
      previewShelf.hidden = false;
      previewShelf.innerHTML =
        '<div class="embed-modal-preview-head">' +
          '<strong>' + escapeHtml(post.title) + '</strong>' +
          '<span class="studio-muted">' + escapeHtml(post.item_count + ' item' + (post.item_count === 1 ? '' : 's') + (post.video_count ? ' · ' + post.video_count + ' vid' : '')) + '</span>' +
        '</div>' +
        buildMediaPostStripHtml(post);
    }

    previewShelf.addEventListener('click', function (ev) {
      var thumbBtn = ev.target.closest('[data-embed-preview-src]');
      if (!thumbBtn) return;
      ev.preventDefault();
      openEmbedQuickView(thumbBtn.getAttribute('data-embed-preview-src'), thumbBtn.getAttribute('data-embed-preview-title'));
    });

    function syncInsertBtn() {
      if (!insertBtnEl) return;
      insertBtnEl.disabled = !selectedId;
      var post = allPosts.find(function (p) { return p.id === selectedId; });
      summaryEl.textContent = post
        ? 'Selected: ' + post.title + ' (' + post.item_count + ' item' + (post.item_count === 1 ? '' : 's') + ')'
        : 'Select a post to embed';
      renderPreviewShelf(post || null);
    }

    function commitInsert(postId, finish) {
      var id = postId || selectedId;
      if (!id) return;
      insertMediaPostEmbed(id, placement, onMutate, cursorIndex);
      if (typeof finish === 'function') finish(true);
    }

    function renderGrid(finish) {
      grid.innerHTML = '';
      var q = searchInput.value.trim().toLowerCase();
      var filtered = allPosts.filter(function (p) {
        return !q || String(p.title || '').toLowerCase().includes(q) || String(p.caption_preview || '').toLowerCase().includes(q);
      });
      if (!filtered.length) {
        grid.appendChild(h('p', { className: 'studio-muted', style: { gridColumn: '1 / -1', margin: '18px 4px', fontSize: '13px' } },
          allPosts.length ? 'No matching media posts.' : 'No media posts found for this story yet. Create one in Media Studio.'));
        return;
      }
      filtered.forEach(function (post) {
        var thumbSrc = safeThumbUrl(post.preview_url);
        var card = h('button', {
          type: 'button',
          className: 'embed-picker-card' + (post.id === selectedId ? ' is-selected' : ''),
          onClick: function () {
            selectedId = post.id;
            grid.querySelectorAll('.embed-picker-card').forEach(function (c) { c.classList.remove('is-selected'); });
            card.classList.add('is-selected');
            syncInsertBtn();
          },
          onDblClick: function () {
            selectedId = post.id;
            commitInsert(post.id, finish);
          }
        },
          h('div', { className: 'embed-picker-thumb' },
            thumbSrc
              ? h('img', { src: thumbSrc, alt: post.title, loading: 'lazy' })
              : h('span', { html: svg('media', 24) }),
            post.video_count ? h('span', { className: 'embed-video-badge' }, '▶ ' + post.video_count + ' VID') : null
          ),
          h('div', { className: 'embed-picker-card-body' },
            h('span', { className: 'embed-picker-card-title', title: post.title }, post.title),
            h('div', { className: 'embed-picker-card-meta' },
              h('span', null, post.item_count + ' item' + (post.item_count === 1 ? '' : 's') + (post.is_nsfw ? ' · NSFW' : '')),
              h('span', { className: 'status-pill', dataset: { live: String(post.is_published), status: post.is_published ? 'published' : 'draft' } }, post.is_published ? 'Live' : 'Draft')
            )
          )
        );
        grid.appendChild(card);
      });
    }

    var modalRef = window.StudioUI.openModal({
      title: 'Embed Media Post',
      wide: true,
      bodyNode: body,
      focusTarget: searchInput,
      buttons: [
        function (finish) {
          return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel');
        },
        function (finish) {
          insertBtnEl = h('button', {
            type: 'button',
            className: 'btn story sm',
            disabled: true,
            onClick: function () { commitInsert(selectedId, finish); }
          }, 'Insert Media Post');
          return insertBtnEl;
        }
      ]
    });
    if (modalRef && modalRef.dialog) modalRef.dialog.classList.add('embed-modal-xl');

    searchInput.addEventListener('input', function () { renderGrid(modalRef.close); });

    loadMediaPostsForStory(storyId, true).then(function (rows) {
      allPosts = rows || [];
      if (allPosts.length === 1) selectedId = allPosts[0].id;
      renderGrid(modalRef.close);
      syncInsertBtn();
    }).catch(function (err) {
      grid.innerHTML = '';
      grid.appendChild(h('p', { className: 'studio-muted', style: { gridColumn: '1 / -1', margin: '18px 4px', color: 'var(--bad)', fontSize: '13px' } },
        (err && err.message) || 'Could not load media posts.'));
    });
  }

  // Visual Multi-Select Gallery Picker Modal (numbered order badges 1, 2, 3...)
  function openGalleryPickerModal(opts) {
    var options = opts || {};
    var h = window.StudioUI.h;
    var storyId = options.storyId || (window.StudioState && window.StudioState.activeStoryId) || '';
    var onMutate = options.onMutate || lastEmbedActionHandler;
    var editEl = options.editEl || null;
    var cursorIndex = typeof options.cursorIndex === 'number'
      ? options.cursorIndex
      : (activeQuill && activeQuill.getSelection() ? activeQuill.getSelection().index : undefined);
    var placement = 'cursor';
    var selectedIds = sanitizeGalleryIds(options.initialIds || []);
    var allImages = [];
    var insertBtnEl = null;

    var charSelect = h('select', { className: 'studio-select', 'aria-label': 'Filter by character' },
      h('option', { value: '' }, 'All characters')
    );
    var searchInput = h('input', {
      type: 'search',
      className: 'studio-input embed-picker-search',
      placeholder: 'Search caption or tag…',
      'aria-label': 'Search gallery images'
    });
    var labelInput = h('input', {
      type: 'text',
      className: 'studio-input',
      placeholder: 'Optional carousel heading (defaults to character)',
      value: sanitizeGalleryLabel(options.initialLabel || ''),
      maxLength: 80,
      'aria-label': 'Optional carousel heading'
    });
    var toolbarNodes = [charSelect, searchInput];
    if (!editEl) {
      toolbarNodes.push(makePlacementControl(placement, function (pos) { placement = pos; }));
    }

    var grid = h('div', { className: 'embed-picker-grid is-gallery' },
      h('p', { className: 'studio-muted', style: { gridColumn: '1 / -1', margin: '18px 4px', fontSize: '13px' } }, 'Loading character gallery images…')
    );
    var summaryEl = h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, '');

    var body = h('div', { className: 'embed-modal-body' },
      h('div', { className: 'embed-picker-toolbar' }, toolbarNodes),
      h('div', { className: 'embed-picker-toolbar' }, labelInput),
      grid,
      h('div', { className: 'embed-picker-summary' },
        summaryEl,
        h('button', {
          type: 'button',
          className: 'btn ghost sm',
          onClick: function () {
            selectedIds = [];
            refreshSelectionBadges();
          }
        }, 'Clear selection')
      )
    );

    function refreshSelectionBadges() {
      var orderMap = new Map();
      selectedIds.forEach(function (id, idx) { orderMap.set(id, idx + 1); });
      grid.querySelectorAll('.embed-picker-card').forEach(function (card) {
        var id = card.getAttribute('data-gallery-id') || '';
        var ord = orderMap.get(id) || 0;
        card.classList.toggle('is-selected', ord > 0);
        var existingBadge = card.querySelector('.embed-order-badge');
        if (ord > 0) {
          if (existingBadge) existingBadge.textContent = String(ord);
          else card.appendChild(h('span', { className: 'embed-order-badge', text: String(ord) }));
        } else if (existingBadge) {
          existingBadge.remove();
        }
      });
      summaryEl.textContent = selectedIds.length
        ? selectedIds.length + ' selected (click in the order you want slides to appear · max 24)'
        : 'Click images to select slides in order (multi-select up to 24)';
      if (insertBtnEl) {
        insertBtnEl.disabled = !selectedIds.length;
        insertBtnEl.textContent = (editEl ? 'Update Carousel (' : 'Insert Carousel (') + selectedIds.length + ')';
      }
    }

    function renderGrid() {
      grid.innerHTML = '';
      var charFilter = charSelect.value;
      var q = searchInput.value.trim().toLowerCase();
      var filtered = allImages.filter(function (img) {
        if (!img.image_url) return false;
        if (charFilter && img.character_id !== charFilter) return false;
        if (!q) return true;
        var hay = (img.character_name + ' ' + img.caption + ' ' + (img.image_tags || []).join(' ')).toLowerCase();
        return hay.includes(q);
      });
      if (!filtered.length) {
        grid.appendChild(h('p', { className: 'studio-muted', style: { gridColumn: '1 / -1', margin: '18px 4px', fontSize: '13px' } },
          allImages.length ? 'No matching gallery images.' : 'No gallery images found for this story yet.'));
        return;
      }
      filtered.forEach(function (img, idx) {
        var title = img.caption || img.character_name || 'Gallery image';
        var ord = selectedIds.indexOf(img.id) + 1;
        var card = h('button', {
          type: 'button',
          className: 'embed-picker-card' + (ord > 0 ? ' is-selected' : ''),
          dataset: { galleryId: img.id },
          onClick: function () {
            var pos = selectedIds.indexOf(img.id);
            if (pos >= 0) {
              selectedIds.splice(pos, 1);
            } else {
              if (selectedIds.length >= 24) {
                if (window.StudioUI) window.StudioUI.toast('Maximum 24 images per inline carousel.', 'warn');
                return;
              }
              selectedIds.push(img.id);
            }
            refreshSelectionBadges();
          }
        },
          ord > 0 ? h('span', { className: 'embed-order-badge', text: String(ord) }) : null,
          h('div', { className: 'embed-picker-thumb' },
            h('img', { src: img.image_url, alt: title, loading: idx < 16 ? 'eager' : 'lazy', decoding: 'async' })
          ),
          h('div', { className: 'embed-picker-card-body' },
            h('span', { className: 'embed-picker-card-title', title: title }, title),
            h('div', { className: 'embed-picker-card-meta' },
              h('span', null, img.character_name),
              !img.is_published ? h('span', { className: 'status-pill', dataset: { status: 'draft' } }, 'Draft') : null
            )
          )
        );
        grid.appendChild(card);
      });
      refreshSelectionBadges();
    }

    var modalRef = window.StudioUI.openModal({
      title: editEl ? 'Edit Gallery Carousel' : 'Embed Gallery Carousel',
      wide: true,
      bodyNode: body,
      focusTarget: searchInput,
      buttons: [
        function (finish) {
          return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel');
        },
        function (finish) {
          insertBtnEl = h('button', {
            type: 'button',
            className: 'btn story sm',
            disabled: !selectedIds.length,
            onClick: function () {
              if (!selectedIds.length) return;
              var finalLabel = sanitizeGalleryLabel(labelInput.value);
              if (editEl) {
                var Quill = window.Quill;
                var blot = Quill && Quill.find(editEl);
                if (blot && activeQuill) {
                  var idx = activeQuill.getIndex(blot);
                  var len = blot.length();
                  commandRunning = true;
                  try {
                    activeQuill.deleteText(idx, len, 'user');
                    activeQuill.insertEmbed(idx, 'media-post-embed', { kind: 'gallery', ids: selectedIds.slice(), label: finalLabel }, 'user');
                    activeQuill.setSelection(idx + 1, 0, 'silent');
                  } finally {
                    commandRunning = false;
                  }
                  refreshAllMediaEmbedChips();
                  if (typeof onMutate === 'function') onMutate();
                  window.StudioUI.toast('Gallery carousel updated (' + selectedIds.length + ' image' + (selectedIds.length === 1 ? '' : 's') + ').', 'success');
                }
              } else {
                insertGalleryEmbed(selectedIds, finalLabel, placement, onMutate, cursorIndex);
              }
              finish(true);
            }
          }, (editEl ? 'Update Carousel (' : 'Insert Carousel (') + selectedIds.length + ')');
          return insertBtnEl;
        }
      ]
    });
    if (modalRef && modalRef.dialog) modalRef.dialog.classList.add('embed-modal-xl');

    charSelect.addEventListener('change', renderGrid);
    searchInput.addEventListener('input', renderGrid);

    loadGalleryImagesForStory(storyId, true).then(function (rows) {
      allImages = rows || [];
      var chars = new Map();
      allImages.forEach(function (r) {
        if (r.character_id && !chars.has(r.character_id)) chars.set(r.character_id, r.character_name);
      });
      chars.forEach(function (name, id) {
        charSelect.appendChild(h('option', { value: id }, name));
      });
      renderGrid();
    }).catch(function (err) {
      grid.innerHTML = '';
      grid.appendChild(h('p', { className: 'studio-muted', style: { gridColumn: '1 / -1', margin: '18px 4px', color: 'var(--bad)', fontSize: '13px' } },
        (err && err.message) || 'Could not load gallery images.'));
    });

    return modalRef;
  }

  function populateMediaPickerPopover(menuEl, opts) {
    var options = opts || {};
    var storyId = options.storyId || (window.StudioState && window.StudioState.activeStoryId) || '';
    var onInsert = options.onInsert || function () {};
    var onClose = options.onClose || function () {};
    var h = window.StudioUI.h;
    var placement = 'cursor';

    menuEl.className = 'studio-popover embed-picker-popover is-down';
    menuEl.innerHTML = '';

    var head = h('div', { className: 'embed-picker-head' },
      h('strong', null, 'Insert media post'),
      h('div', { className: 'studio-seg compact' },
        ['start', 'cursor', 'end'].map(function (pos) {
          var b = h('button', {
            type: 'button',
            className: pos === placement ? 'is-active' : '',
            onClick: function () {
              placement = pos;
              head.querySelectorAll('button').forEach(function (btn) { btn.classList.remove('is-active'); });
              b.classList.add('is-active');
            }
          }, pos === 'start' ? 'Start' : pos === 'end' ? 'End' : 'Cursor');
          return b;
        })
      )
    );
    var search = h('input', { type: 'search', className: 'studio-input', placeholder: 'Search media posts…', style: { minHeight: '32px', fontSize: '12px' } });
    var list = h('div', { className: 'embed-picker-list' }, h('p', { className: 'studio-muted', style: { margin: '8px', fontSize: '12px' } }, 'Loading media posts…'));
    var foot = h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px', borderTop: '1px solid var(--line)' } },
      h('span', { className: 'studio-muted', style: { fontSize: '11px' } }, 'UUID-only live marker'),
      h('button', {
        type: 'button',
        className: 'btn ghost sm',
        onClick: function () {
          onClose();
          if (window.StudioRouter) window.StudioRouter.navigate('#/writer/media');
        }
      }, 'Open Media Studio')
    );

    menuEl.appendChild(head);
    menuEl.appendChild(search);
    menuEl.appendChild(list);
    menuEl.appendChild(foot);

    var allPosts = [];
    function renderList() {
      list.innerHTML = '';
      var q = search.value.trim().toLowerCase();
      var filtered = allPosts.filter(function (p) {
        return !q || String(p.title || '').toLowerCase().includes(q);
      });
      if (!filtered.length) {
        list.appendChild(h('p', { className: 'studio-muted', style: { margin: '10px 6px', fontSize: '12px' } }, allPosts.length ? 'No matching media posts.' : 'No media posts for this story yet.'));
        return;
      }
      filtered.forEach(function (post) {
        var btn = h('button', {
          type: 'button',
          className: 'embed-picker-item',
          onClick: function () {
            onInsert(post.id, placement);
            onClose();
          }
        },
          h('span', { html: svg('media', 15), style: { color: 'var(--brand)', flex: 'none' } }),
          h('span', { style: { minWidth: '0', flex: '1', display: 'grid', gap: '1px' } },
            h('span', { style: { fontSize: '12.5px', fontWeight: '600', color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, post.title),
            h('span', { style: { fontSize: '11px', color: 'var(--muted)' } }, post.item_count + ' item' + (post.item_count === 1 ? '' : 's') + (post.is_nsfw ? ' · NSFW' : ''))
          ),
          h('span', { className: 'status-pill', dataset: { live: String(post.is_published), status: post.is_published ? 'published' : 'draft' } }, post.is_published ? 'Live' : 'Draft')
        );
        list.appendChild(btn);
      });
    }

    search.addEventListener('input', renderList);
    loadMediaPostsForStory(storyId, true).then(function (rows) {
      allPosts = rows || [];
      renderList();
      setTimeout(function () { try { search.focus(); } catch (_) {} }, 20);
    }).catch(function (err) {
      list.innerHTML = '';
      list.appendChild(h('p', { className: 'studio-muted', style: { margin: '8px', color: 'var(--bad)', fontSize: '12px' } }, (err && err.message) || 'Could not load media posts.'));
    });
  }

  // --------------------------------------------------------------------------
  // Immutable chapter-images upload (zero base64 fallback, race guard)
  // --------------------------------------------------------------------------
  function pickAndInsertInlineImage(opts) {
    var options = opts || {};
    var getContext = options.getContext || function () {
      return {
        storyId: window.StudioState && window.StudioState.activeStoryId,
        chapterId: window.StudioState && window.StudioState.activeChapterId
      };
    };
    var onMutate = options.onMutate;
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = IMAGE_UPLOAD_CONFIG.allowedTypes.join(',');
    input.addEventListener('change', async function () {
      var file = input.files && input.files[0];
      if (!file) return;
      if (!IMAGE_UPLOAD_CONFIG.allowedTypes.includes(file.type)) {
        return window.StudioUI.toast('Allowed image formats: PNG, JPEG, WebP, or GIF.', 'error');
      }
      if (file.size > IMAGE_UPLOAD_CONFIG.maxBytes) {
        return window.StudioUI.toast('Chapter images must be 4 MB or smaller.', 'error');
      }
      var startCtx = getContext();
      if (!startCtx || !startCtx.storyId || !startCtx.chapterId) {
        return window.StudioUI.toast('Save or open a chapter before inserting images.', 'error');
      }
      var st = window.StudioState;
      if (st && st.imageUploadInFlight) {
        return window.StudioUI.toast('An image upload is already in progress.', 'warn');
      }
      if (st) st.imageUploadInFlight = true;
      window.StudioUI.toast('Uploading image to chapter-images…', 'info', 2400);
      try {
        var uploaded = await window.StudioDB.uploadChapterImage(startCtx.storyId, startCtx.chapterId, file);
        var currentCtx = getContext();
        if (!currentCtx || currentCtx.storyId !== startCtx.storyId || currentCtx.chapterId !== startCtx.chapterId) {
          window.StudioUI.toast('Upload finished after switching chapters — image was not inserted.', 'warn', 4500);
          return;
        }
        if (!activeQuill || !uploaded || !uploaded.publicUrl) {
          throw new Error('Upload succeeded without a public URL; nothing was inserted.');
        }
        var range = activeQuill.getSelection(true) || { index: Math.max(0, activeQuill.getLength() - 1), length: 0 };
        commandRunning = true;
        try {
          activeQuill.insertEmbed(range.index, 'image', uploaded.publicUrl, 'user');
          activeQuill.setSelection(range.index + 1, 0, 'silent');
        } finally {
          commandRunning = false;
        }
        if (typeof onMutate === 'function') onMutate();
        window.StudioUI.toast('Image inserted.', 'success');
      } catch (err) {
        window.StudioUI.toast((err && err.message) || 'Image upload failed. Nothing was inserted.', 'error');
      } finally {
        if (st) st.imageUploadInFlight = false;
      }
    });
    input.click();
  }

  // --------------------------------------------------------------------------
  // Slash Commands (/media, /gallery, /scene, /image, /clean)
  // --------------------------------------------------------------------------
  var SLASH_COMMANDS = [
    { id: 'media', label: '/media', title: 'Media Post', desc: 'Visual picker to embed a Media Post', keywords: 'media post video note', icon: 'media' },
    { id: 'gallery', label: '/gallery', title: 'Gallery', desc: 'Multi-select Character Gallery carousel', keywords: 'gallery image art character carousel', icon: 'gallery' },
    { id: 'scene', label: '/scene', title: 'Scene Break', desc: 'Insert a horizontal scene break', keywords: 'scene break hr divider', icon: 'scene' },
    { id: 'image', label: '/image', title: 'Image Upload', desc: 'Upload an inline chapter image', keywords: 'upload image photo file', icon: 'upload' },
    { id: 'clean', label: '/clean', title: 'Clean Formatting', desc: 'Remove extra blank line breaks', keywords: 'clean blank spacing format', icon: 'clean' }
  ];

  function hideSlashMenu() {
    if (slashMenuEl) slashMenuEl.remove();
    slashMenuEl = null;
    slashRangeInfo = null;
    slashMatches = [];
    slashMenuIndex = 0;
  }

  function updateSlashMenu(opts) {
    if (!activeQuill) return hideSlashMenu();
    var range = activeQuill.getSelection();
    if (!range || range.length > 0) return hideSlashMenu();
    var lineTuple = activeQuill.getLine(range.index);
    var line = lineTuple && lineTuple[0];
    var offset = lineTuple ? lineTuple[1] : 0;
    if (!line || (line.domNode && line.domNode.classList && line.domNode.classList.contains('sys-msg-box'))) {
      return hideSlashMenu();
    }
    var beforeCaret = activeQuill.getText(range.index - offset, offset);
    var match = beforeCaret.match(/(?:^|\s)(\/[a-z]*)$/i);
    if (!match) return hideSlashMenu();

    var query = match[1].slice(1).toLowerCase();
    slashMatches = SLASH_COMMANDS.filter(function (c) {
      return !query || c.id.startsWith(query) || c.title.toLowerCase().includes(query) || c.keywords.includes(query);
    });
    if (!slashMatches.length) return hideSlashMenu();

    slashRangeInfo = { start: range.index - match[1].length, length: match[1].length };
    slashMenuIndex = Math.max(0, Math.min(slashMenuIndex, slashMatches.length - 1));

    if (!slashMenuEl) {
      slashMenuEl = document.createElement('div');
      slashMenuEl.className = 'studio-popover is-open is-floating slash-menu-popover';
      slashMenuEl.setAttribute('role', 'listbox');
      slashMenuEl.setAttribute('aria-label', 'Insert command');
      document.body.appendChild(slashMenuEl);
    }
    var h = window.StudioUI.h;
    slashMenuEl.innerHTML = '';
    slashMenuEl.appendChild(h('div', { className: 'slash-menu-head' }, 'Insert block · Enter or Tab'));
    slashMatches.forEach(function (cmd, idx) {
      var btn = h('button', {
        type: 'button',
        role: 'option',
        'aria-selected': String(idx === slashMenuIndex),
        className: idx === slashMenuIndex ? 'is-active' : '',
        onMouseDown: function (ev) {
          ev.preventDefault();
          runSlashCommand(cmd.id, opts);
        }
      },
        h('span', { html: svg(cmd.icon, 15), style: { color: 'var(--brand)', flex: 'none' } }),
        h('span', { style: { display: 'grid', gap: '1px', textAlign: 'left', minWidth: '0' } },
          h('span', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('strong', { style: { fontSize: '12.5px', fontWeight: '600', color: 'var(--text)' } }, cmd.title),
            h('span', { style: { fontFamily: 'var(--mono)', fontSize: '10.5px', color: 'var(--muted)' } }, cmd.label)
          ),
          h('span', { style: { fontSize: '11px', color: 'var(--muted)' } }, cmd.desc)
        )
      );
      slashMenuEl.appendChild(btn);
    });

    var bounds = activeQuill.getBounds(range.index);
    var rootRect = activeQuill.root.getBoundingClientRect();
    var left = Math.max(8, Math.min(rootRect.left + bounds.left, window.innerWidth - 288));
    var top = Math.max(8, Math.min(rootRect.top + bounds.bottom + 6, window.innerHeight - 250));
    slashMenuEl.style.left = left + 'px';
    slashMenuEl.style.top = top + 'px';
  }

  function runSlashCommand(cmdId, opts) {
    var options = opts || {};
    var info = slashRangeInfo;
    hideSlashMenu();
    if (!activeQuill || !info) return;
    var cursorIndex = info.start;
    commandRunning = true;
    try {
      activeQuill.deleteText(info.start, info.length, 'user');
      activeQuill.setSelection(info.start, 0, 'silent');
    } finally {
      commandRunning = false;
    }
    if (cmdId === 'scene') insertSceneBreak(options.onMutate);
    else if (cmdId === 'clean') removeExtraLineBreaks(options.onMutate);
    else if (cmdId === 'image') pickAndInsertInlineImage({ getContext: options.getContext, onMutate: options.onMutate });
    else if (cmdId === 'media') {
      if (typeof options.onOpenMediaPicker === 'function') options.onOpenMediaPicker(cursorIndex);
      else openMediaPostPickerModal({ cursorIndex: cursorIndex, onMutate: options.onMutate });
    } else if (cmdId === 'gallery') {
      if (typeof options.onOpenGalleryPicker === 'function') options.onOpenGalleryPicker(cursorIndex);
      else openGalleryPickerModal({ cursorIndex: cursorIndex, onMutate: options.onMutate });
    }
  }

  // --------------------------------------------------------------------------
  // Export Helpers (Markdown, Plain Text, Rich Text — all strip .chapter-media-embed)
  // --------------------------------------------------------------------------
  function formatSystemMessagesForRichExport(value) {
    var template = document.createElement('template');
    template.innerHTML = String(value || '');
    template.content.querySelectorAll('.sys-msg-box').forEach(function (box) {
      box.prepend(document.createTextNode('['));
      box.querySelectorAll('br').forEach(function (br) {
        br.before(document.createTextNode(']'));
        br.after(document.createTextNode('['));
      });
      box.append(document.createTextNode(']'));
    });
    return template.innerHTML.trim();
  }

  function richExportPlainText(value) {
    var template = document.createElement('template');
    template.innerHTML = String(value || '');
    var blockTags = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DIV', 'DL', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR', 'UL']);
    var readNode = function (node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      if (node.classList && node.classList.contains('chapter-media-embed')) return '';
      if (node.nodeName === 'BR') return '\n';
      var content = Array.from(node.childNodes).map(readNode).join('');
      return blockTags.has(node.nodeName) ? content + '\n' : content;
    };
    return Array.from(template.content.childNodes)
      .map(readNode)
      .join('')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function exportChapterMarkdown(rawHtml) {
    var html = stripMediaEmbedsFromHtml(cleanChapterEditorHtml(rawHtml));
    html = applyCensorship(html, true);
    if (typeof window.TurndownService !== 'function') {
      return richExportPlainText(html);
    }
    var td = new window.TurndownService({
      headingStyle: 'atx',
      emDelimiter: '*',
      strongDelimiter: '**',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      fence: '```'
    });
    td.addRule('mediaEmbedStrip', {
      filter: function (node) { return node.classList && node.classList.contains('chapter-media-embed'); },
      replacement: function () { return ''; }
    });
    td.addRule('imageStrip', {
      filter: function (node) {
        if (!node || !node.nodeName) return false;
        var tag = node.nodeName.toUpperCase();
        if (tag === 'IMG' || tag === 'PICTURE') return true;
        if (tag === 'FIGURE' && typeof node.querySelector === 'function' && node.querySelector('img')) return true;
        return false;
      },
      replacement: function () { return ''; }
    });
    td.addRule('systemMessage', {
      filter: function (node) { return node.nodeName === 'DIV' && node.classList.contains('sys-msg-box'); },
      replacement: function (content) {
        var body = String(content || '')
          .replace(/\r\n?/g, '\n')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        return body ? '\n\n[' + body + ']\n\n' : '';
      }
    });
    td.addRule('strikethrough', {
      filter: ['del', 's', 'strike'],
      replacement: function (content) { return '~~' + content + '~~'; }
    });
    td.addRule('sceneBreak', {
      filter: function (node) { return node.nodeName === 'HR'; },
      replacement: function () { return '\n\n---\n\n'; }
    });
    td.addRule('lineBreak', {
      filter: 'br',
      replacement: function () { return '\n'; }
    });
    return td.turndown(html).replace(/\n{3,}/g, '\n\n').trim();
  }

  function exportChapterPlainText(rawHtml) {
    var html = stripMediaEmbedsFromHtml(cleanChapterEditorHtml(rawHtml));
    html = applyCensorship(html, true);
    return richExportPlainText(html);
  }

  function exportChapterRichText(rawHtml) {
    var html = stripMediaEmbedsFromHtml(cleanChapterEditorHtml(rawHtml));
    html = applyCensorship(html, true);
    html = formatSystemMessagesForRichExport(html);
    return { html: html, plain: richExportPlainText(html) };
  }

  async function copyExport(format, rawHtml) {
    var html = rawHtml != null ? rawHtml : (activeQuill ? activeQuill.root.innerHTML : '');
    if (format === 'markdown') {
      var md = exportChapterMarkdown(html);
      var okMd = await window.StudioUI.copyToClipboard(md);
      window.StudioUI.toast(okMd ? 'Copied as Markdown.' : 'Clipboard access denied.', okMd ? 'success' : 'error');
      return md;
    }
    if (format === 'text') {
      var txt = exportChapterPlainText(html);
      var okTxt = await window.StudioUI.copyToClipboard(txt);
      window.StudioUI.toast(okTxt ? 'Copied as Plain Text.' : 'Clipboard access denied.', okTxt ? 'success' : 'error');
      return txt;
    }
    var rich = exportChapterRichText(html);
    var okRich = await window.StudioUI.copyToClipboard(rich.plain, rich.html);
    window.StudioUI.toast(okRich ? 'Copied as Rich Text.' : 'Clipboard access denied.', okRich ? 'success' : 'error');
    return rich;
  }

  // --------------------------------------------------------------------------
  // Quill Instance Mount / Unmount
  // --------------------------------------------------------------------------
  function mountQuill(containerEl, opts) {
    if (!containerEl) return null;
    if (!ensureBlotsRegistered()) {
      containerEl.innerHTML = '<div class="studio-empty">Quill 1.3.6 did not load. Reload Studio to edit chapters.</div>';
      return null;
    }
    var options = opts || {};
    var onMutate = options.onMutate || function () {};
    var onSelectionChange = options.onSelectionChange || function () {};
    var getContext = options.getContext || function () { return {}; };
    var onOpenMediaPicker = options.onOpenMediaPicker || function () {};
    var onOpenGalleryPicker = options.onOpenGalleryPicker || function () {};
    lastEmbedActionHandler = onMutate;
    lastMediaPickerHandler = onOpenMediaPicker;
    lastGalleryPickerHandler = onOpenGalleryPicker;

    var quill = new window.Quill(containerEl, {
      theme: 'snow',
      placeholder: 'Begin writing… Type / for Media Post, Gallery & commands, -- for a scene break, [text] for a system message.',
      modules: {
        toolbar: false,
        keyboard: {
          bindings: {
            slashEnter: {
              key: 13,
              handler: function () {
                if (slashMenuEl && slashMatches.length) {
                  var picked = slashMatches[slashMenuIndex] || slashMatches[0];
                  if (picked) runSlashCommand(picked.id, { onMutate: onMutate, getContext: getContext, onOpenMediaPicker: onOpenMediaPicker, onOpenGalleryPicker: onOpenGalleryPicker });
                  return false;
                }
                return true;
              }
            },
            slashTab: {
              key: 9,
              handler: function () {
                if (slashMenuEl && slashMatches.length) {
                  var picked = slashMatches[slashMenuIndex] || slashMatches[0];
                  if (picked) runSlashCommand(picked.id, { onMutate: onMutate, getContext: getContext, onOpenMediaPicker: onOpenMediaPicker, onOpenGalleryPicker: onOpenGalleryPicker });
                  return false;
                }
                return true;
              }
            },
            slashEsc: {
              key: 27,
              handler: function () {
                if (slashMenuEl) { hideSlashMenu(); return false; }
                return true;
              }
            },
            slashDown: {
              key: 40,
              handler: function () {
                if (slashMenuEl && slashMatches.length) {
                  slashMenuIndex = (slashMenuIndex + 1) % slashMatches.length;
                  updateSlashMenu({ onMutate: onMutate, getContext: getContext, onOpenMediaPicker: onOpenMediaPicker, onOpenGalleryPicker: onOpenGalleryPicker });
                  return false;
                }
                return true;
              }
            },
            slashUp: {
              key: 38,
              handler: function () {
                if (slashMenuEl && slashMatches.length) {
                  slashMenuIndex = (slashMenuIndex - 1 + slashMatches.length) % slashMatches.length;
                  updateSlashMenu({ onMutate: onMutate, getContext: getContext, onOpenMediaPicker: onOpenMediaPicker, onOpenGalleryPicker: onOpenGalleryPicker });
                  return false;
                }
                return true;
              }
            },
            systemEnter: {
              key: 13,
              handler: function (range) {
                var lt = this.quill.getLine(range.index);
                var line = lt && lt[0];
                if (line && line.domNode && line.domNode.classList && line.domNode.classList.contains('sys-msg-box')) {
                  if (range.length) this.quill.deleteText(range.index, range.length, 'user');
                  this.quill.insertEmbed(range.index, 'soft-break', true, 'user');
                  this.quill.setSelection(range.index + 1, 0, 'silent');
                  return false;
                }
                return true;
              }
            },
            systemTab: {
              key: 9,
              handler: function (range) {
                var lt = this.quill.getLine(range.index);
                var line = lt && lt[0];
                if (line && line.domNode && line.domNode.classList && line.domNode.classList.contains('sys-msg-box')) {
                  if (range.length) this.quill.deleteText(range.index, range.length, 'user');
                  var lineIndex = this.quill.getIndex(line);
                  var insertAt = lineIndex + line.length();
                  this.quill.insertText(insertAt, '\n', 'user');
                  this.quill.formatLine(insertAt, 1, 'system-message', false, 'user');
                  this.quill.setSelection(insertAt + 1, 0, 'silent');
                  return false;
                }
                return true;
              }
            },
            systemBackspace: {
              key: 8,
              collapsed: true,
              handler: function (range) {
                var lt = this.quill.getLine(range.index);
                var line = lt && lt[0];
                var offset = lt ? lt[1] : -1;
                if (offset === 0 && line && line.domNode && line.domNode.classList && line.domNode.classList.contains('sys-msg-box')) {
                  unwrapSystemMessageLines([line], onMutate);
                  return false;
                }
                return true;
              }
            }
          }
        }
      }
    });

    activeQuill = quill;
    ensureCensorReady();

    function handleCustomInputs() {
      var range = quill.getSelection();
      if (!range || range.length > 0) return;
      var lt = quill.getLine(range.index);
      var line = lt && lt[0];
      if (!line) return;
      var isSystem = Boolean(line.domNode && line.domNode.classList && line.domNode.classList.contains('sys-msg-box'));
      if (isSystem) return;

      var lineIdx = quill.getIndex(line);
      var lineText = quill.getText(lineIdx, Math.max(0, line.length() - 1));
      var trimmed = lineText.trim();

      if (trimmed === '--') {
        commandRunning = true;
        try {
          quill.deleteText(lineIdx, line.length() - 1, 'user');
          quill.insertEmbed(lineIdx, 'scene-break', true, 'user');
          quill.insertText(lineIdx + 1, '\n', 'user');
          quill.setSelection(lineIdx + 2, 0, 'silent');
        } finally {
          commandRunning = false;
        }
        return;
      }

      if (/^\[[^\[\]]+\]$/.test(trimmed) && lineText.endsWith(']')) {
        commandRunning = true;
        try {
          quill.formatLine(lineIdx, 1, 'system-message', true, 'user');
        } finally {
          commandRunning = false;
        }
        updateSystemMessageVariants();
        refreshSystemMessageEditingState(quill.getSelection());
      }
    }

    quill.on('text-change', function (delta, oldDelta, source) {
      updateSystemMessageVariants();
      var slashOpts = { onMutate: onMutate, getContext: getContext, onOpenMediaPicker: onOpenMediaPicker, onOpenGalleryPicker: onOpenGalleryPicker };
      if (options.isHydrating && options.isHydrating()) {
        updateSlashMenu(slashOpts);
        return;
      }
      if (commandRunning) {
        updateSlashMenu(slashOpts);
        return;
      }
      if (source === 'user') {
        handleCustomInputs();
        onMutate();
      }
      updateSlashMenu(slashOpts);
    });

    quill.on('selection-change', function (range) {
      refreshSystemMessageEditingState(range);
      onSelectionChange(range);
      if (!range) hideSlashMenu();
    });

    // Capture-phase paste inside system message box keeps multiline plain text with soft breaks
    quill.root.addEventListener('paste', function (event) {
      var range = quill.getSelection();
      var clipboard = event.clipboardData;
      if (!range || !clipboard) return;
      var lt = quill.getLine(range.index);
      var line = lt && lt[0];
      if (!line || !line.domNode || !line.domNode.classList || !line.domNode.classList.contains('sys-msg-box')) return;
      var text = clipboard.getData('text/plain');
      if (!text || !/[\r\n]/.test(text)) return;

      event.preventDefault();
      event.stopPropagation();
      var lines = text.replace(/\r\n?/g, '\n').split('\n');
      var cursor = range.index;
      commandRunning = true;
      try {
        if (range.length) quill.deleteText(cursor, range.length, 'user');
        lines.forEach(function (part, idx) {
          if (part) { quill.insertText(cursor, part, 'user'); cursor += part.length; }
          if (idx < lines.length - 1) { quill.insertEmbed(cursor, 'soft-break', true, 'user'); cursor += 1; }
        });
        quill.setSelection(cursor, 0, 'silent');
      } finally {
        commandRunning = false;
      }
      updateSystemMessageVariants();
      onMutate();
    }, true);

    // Bubble-phase Markdown / AI Studio HTML code-fence paste unwrap
    quill.root.addEventListener('paste', function (event) {
      var clipboard = event.clipboardData || (event.originalEvent && event.originalEvent.clipboardData);
      if (!clipboard) return;
      var html = clipboard.getData('text/html') || '';
      var text = clipboard.getData('text/plain') || '';
      var normalizedText = text ? unwrapFencedSystemMessageHtml(text) : text;
      if (normalizedText === text && html && richHtmlLooksUseful(html)) return;
      if (normalizedText && (normalizedText !== text || looksLikeMarkdown(normalizedText))) {
        event.preventDefault();
        var editorHtml = markdownToEditorHtml(normalizedText);
        var range = quill.getSelection(true) || { index: Math.max(0, quill.getLength() - 1), length: 0 };
        quill.clipboard.dangerouslyPasteHTML(range.index, editorHtml, 'user');
        quill.setSelection(range.index + 1, 0, 'silent');
        updateSystemMessageVariants();
        onMutate();
        if (window.StudioUI) window.StudioUI.toast('Markdown pasted as rich text.', 'success');
      }
    });

    // Delegated clicks inside compact / expandable Media Post & Gallery embed chips
    quill.root.addEventListener('click', function (event) {
      var previewThumb = event.target.closest('[data-embed-preview-src]');
      if (previewThumb) {
        event.preventDefault();
        event.stopPropagation();
        openEmbedQuickView(previewThumb.getAttribute('data-embed-preview-src'), previewThumb.getAttribute('data-embed-preview-title'));
        return;
      }
      var actionBtn = event.target.closest('[data-embed-action]');
      if (!actionBtn) return;
      event.preventDefault();
      event.stopPropagation();
      var embedEl = actionBtn.closest('.chapter-media-embed');
      handleEmbedChipAction(embedEl, actionBtn.getAttribute('data-embed-action'));
    });

    applySystemMessageRenderingPreference();
    return quill;
  }

  function unmountQuill() {
    hideSlashMenu();
    activeQuill = null;
    lastEmbedActionHandler = null;
    lastMediaPickerHandler = null;
    lastGalleryPickerHandler = null;
  }

  function setHtml(rawHtml) {
    if (!activeQuill) return;
    var hydrated = legacyBracketSystemToHtml(rawHtml || '');
    commandRunning = true;
    try {
      activeQuill.setContents([], 'silent');
      if (hydrated) activeQuill.clipboard.dangerouslyPasteHTML(0, hydrated, 'silent');
      updateSystemMessageVariants();
      refreshAllMediaEmbedChips();
    } finally {
      commandRunning = false;
    }
  }

  function getCleanHtml() {
    return activeQuill ? cleanChapterEditorHtml(activeQuill.root.innerHTML) : '';
  }

  window.StudioWriterEditor = {
    IMAGE_UPLOAD_CONFIG: IMAGE_UPLOAD_CONFIG,
    ensureBlotsRegistered: ensureBlotsRegistered,
    mountQuill: mountQuill,
    unmountQuill: unmountQuill,
    getQuill: function () { return activeQuill; },
    setHtml: setHtml,
    getCleanHtml: getCleanHtml,
    legacyBracketSystemToHtml: legacyBracketSystemToHtml,
    cleanChapterEditorHtml: cleanChapterEditorHtml,
    stripMediaEmbedsFromHtml: stripMediaEmbedsFromHtml,
    unwrapFencedSystemMessageHtml: unwrapFencedSystemMessageHtml,
    mergeAdjacentSystemMessageBlocks: mergeAdjacentSystemMessageBlocks,
    updateSystemMessageVariants: updateSystemMessageVariants,
    refreshSystemMessageEditingState: refreshSystemMessageEditingState,
    applySystemMessageRenderingPreference: applySystemMessageRenderingPreference,
    toggleSystemMessageRendering: toggleSystemMessageRendering,
    toggleSelectedSystemMessage: toggleSelectedSystemMessage,
    wrapSelectionAsSingleSystemMessage: wrapSelectionAsSingleSystemMessage,
    unwrapSystemMessageLines: unwrapSystemMessageLines,
    deleteCurrentSystemMessage: deleteCurrentSystemMessage,
    insertSceneBreak: insertSceneBreak,
    removeExtraLineBreaks: removeExtraLineBreaks,
    insertMediaPostEmbed: insertMediaPostEmbed,
    insertGalleryEmbed: insertGalleryEmbed,
    populateMediaPickerPopover: populateMediaPickerPopover,
    openMediaPostPickerModal: openMediaPostPickerModal,
    openGalleryPickerModal: openGalleryPickerModal,
    loadMediaPostsForStory: loadMediaPostsForStory,
    loadGalleryImagesForStory: loadGalleryImagesForStory,
    refreshAllMediaEmbedChips: refreshAllMediaEmbedChips,
    pickAndInsertInlineImage: pickAndInsertInlineImage,
    initCensorship: initCensorship,
    getCensorPresets: getCensorPresets,
    getCensorDictionary: getCensorDictionary,
    getActiveCensorPreset: getActiveCensorPreset,
    setActiveCensorPreset: setActiveCensorPreset,
    applyCensorship: applyCensorship,
    openCensorModal: openCensorModal,
    exportChapterMarkdown: exportChapterMarkdown,
    exportChapterPlainText: exportChapterPlainText,
    exportChapterRichText: exportChapterRichText,
    copyExport: copyExport
  };
}());

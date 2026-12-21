/* EvilArchives Author Studio — Unified Supabase Data & Safety Contract Layer
   Zero mock DB fallbacks. Every column/RPC matches live schema & migrations. */
(function () {
  'use strict';

  var client = null;
  var isActiveFn = function () { return false; };
  var currentUser = null;

  var UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  var WORD_FIRST = 'Blue Red Gold Dark Soft Wild Calm Pale Warm Cool Deep Bold Rare Mint Pink Gray Jade Rose Fine Tiny Fast Slow Shy Hot Cold Full New Old Big Tall High Low Fair Kind Wise Pure Keen Rich Clear Swift'.split(' ');
  var WORD_NOUNS = 'Moon Star Rain Sky Dawn Tide Lake Fox Owl Wolf Bear Deer Bird Duck Sun Sea Wind Tree Rock Leaf Snow Fire Ash Cloud Peak Hill Bay Pine Oak Mist Kite Cat Dog Lion Swan Seal Ship Bell Drum Book Sage Rune Sand Ice Wave Isle King Gem Gate Pond'.split(' ');

  function init(opts) {
    var cfg = opts || {};
    client = cfg.client || null;
    isActiveFn = typeof cfg.isActive === 'function' ? cfg.isActive : function () { return Boolean(client); };
    currentUser = cfg.user || null;
  }

  function ensureClient() {
    if (!client) throw new Error('StudioDB is not initialized.');
    if (!isActiveFn()) {
      var err = new Error('Account changed. Reload Studio before continuing.');
      err.code = 'author_session_changed';
      throw err;
    }
    return client;
  }

  function getClient() { return client; }
  function getUser() { return currentUser; }
  function isActive() { return Boolean(isActiveFn()); }

  function supabaseConfig() {
    var cfg = window.SUBSCRIPTION_SITE_CONFIG && window.SUBSCRIPTION_SITE_CONFIG.supabase;
    if (!cfg || !cfg.url || !cfg.anonKey) {
      throw new Error('Supabase configuration is missing.');
    }
    return cfg;
  }

  function withWriterDeadline(promise, ms, label) {
    var timeoutMs = Number(ms) > 0 ? Number(ms) : 20000;
    var name = label || 'Request';
    var timer;
    return Promise.race([
      Promise.resolve(promise),
      new Promise(function (_, reject) {
        timer = setTimeout(function () {
          var err = new Error(name + ' timed out. Check your connection and retry.');
          err.code = 'writer_deadline_exceeded';
          reject(err);
        }, timeoutMs);
      })
    ]).finally(function () { clearTimeout(timer); });
  }

  function uncertainError(label, cause) {
    var err = new Error((label || 'Write') + ' was not confirmed. The server may have completed it; copy your work and verify the row before retrying.');
    err.code = 'writer_save_uncertain';
    err.cause = cause || null;
    return err;
  }

  async function runWriterMutation(fnOrQuery, opts) {
    var options = opts || {};
    var timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 30000;
    var label = options.label || 'Save';
    ensureClient();
    if (window.StudioState && window.StudioState.saveOutcomeUncertain) {
      throw uncertainError(label, new Error('Previous write outcome is still unconfirmed.'));
    }

    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    try {
      var targetPromise;
      if (typeof fnOrQuery === 'function') {
        targetPromise = fnOrQuery(controller.signal);
      } else if (fnOrQuery && typeof fnOrQuery.abortSignal === 'function') {
        targetPromise = fnOrQuery.abortSignal(controller.signal);
      } else {
        throw new Error('Invalid mutation passed to runWriterMutation.');
      }
      var result = await withWriterDeadline(targetPromise, timeoutMs + 1000, label);
      if (controller.signal.aborted || !isActiveFn()) {
        var abortErr = uncertainError(label);
        if (window.StudioState) window.StudioState.markSaveUncertain(abortErr);
        throw abortErr;
      }
      return result;
    } catch (error) {
      var msg = String((error && error.message) || '');
      var ambiguous =
        controller.signal.aborted ||
        !isActiveFn() ||
        error?.code === 'writer_save_uncertain' ||
        error?.code === 'writer_deadline_exceeded' ||
        error?.name === 'AbortError' ||
        /timed out|aborted|network|failed to fetch|load failed/i.test(msg);
      if (ambiguous) {
        var u = error?.code === 'writer_save_uncertain' ? error : uncertainError(label, error);
        if (window.StudioState) window.StudioState.markSaveUncertain(u);
        throw u;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function unwrap(res) {
    if (res && res.error) throw res.error;
    return res ? res.data : null;
  }

  function stripHtmlForCount(html) {
    return String(html || '')
      .replace(/<div[^>]*class="[^"]*chapter-media-embed[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .trim();
  }

  function countWords(html) {
    var plain = stripHtmlForCount(html);
    return plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  }

  // --------------------------------------------------------------------------
  // Stories, Tiers, Chapters & Scratchpads
  // --------------------------------------------------------------------------
  async function loadWorkspace() {
    var sb = ensureClient();
    var results = await withWriterDeadline(Promise.all([
      sb.from('stories').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
      sb.from('reader_access_tiers').select('*').order('tier_rank', { ascending: true })
    ]), 20000, 'Studio workspace');
    var stories = unwrap(results[0]) || [];
    var tiers = unwrap(results[1]) || [];
    if (window.StudioState) {
      window.StudioState.stories = stories;
      window.StudioState.tiers = tiers;
    }
    return { stories: stories, tiers: tiers };
  }

  var GUARDED_CHAPTER_FIELDS = ['is_published', 'required_tier_id', 'release_behavior', 'reading_position'];

  function stripGuardedChapterFields(record) {
    var copy = Object.assign({}, record);
    for (var i = 0; i < GUARDED_CHAPTER_FIELDS.length; i++) {
      delete copy[GUARDED_CHAPTER_FIELDS[i]];
    }
    return copy;
  }

  async function listChapters(storyId) {
    var sb = ensureClient();
    if (!storyId) return [];
    var res = await withWriterDeadline(
      sb.from('chapters')
        .select('*')
        .eq('story_id', storyId)
        .order('reading_position', { ascending: true })
        .order('id', { ascending: true }),
      20000, 'Chapter index'
    );
    var rows = unwrap(res) || [];
    if (window.StudioState && storyId === window.StudioState.activeStoryId) {
      window.StudioState.chapters = rows;
    }
    return rows;
  }

  async function saveChapter(id, record) {
    var sb = ensureClient();
    var base = id ? stripGuardedChapterFields(record || {}) : Object.assign({}, record || {});
    var payload = Object.assign({}, base, {
      word_count: countWords((record && record.content) || ''),
      updated_at: new Date().toISOString()
    });
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('chapters').update(payload).eq('id', id).select().single()
        : sb.from('chapters').insert(payload).select().single();
      return q.abortSignal(signal);
    }, { label: id ? 'Chapter save' : 'Chapter creation' });
    return unwrap(res);
  }

  async function updateChapterFields(id, fields) {
    var sb = ensureClient();
    var safeFields = stripGuardedChapterFields(fields || {});
    var payload = Object.assign({}, safeFields, { updated_at: new Date().toISOString() });
    var res = await runWriterMutation(function (signal) {
      return sb.from('chapters').update(payload).eq('id', id).select().single().abortSignal(signal);
    }, { label: 'Chapter update' });
    return unwrap(res);
  }

  async function bulkUpdateChapterNsfw(storyId, ids, flag) {
    if (!storyId || !Array.isArray(ids) || !ids.length) return [];
    var changes = ids.map(function (chId) {
      return { chapter_id: chId, is_nsfw: Boolean(flag) };
    });
    var res = await applyChapterReleaseBatch(storyId, {
      mode: 'manual',
      changes: changes,
      announce_discord: false,
      summary_label: (flag ? 'Mark NSFW' : 'Clear NSFW') + ' (' + ids.length + ' chapters)'
    });
    if (!res || res.ok === false) {
      throw new Error((res && res.message) || 'Bulk mature access update failed.');
    }
    await listChapters(storyId);
    return Array.isArray(res.chapter_movements) ? res.chapter_movements : [];
  }

  async function bulkUpdateChapterTier(storyId, ids, tierId) {
    if (!storyId || !Array.isArray(ids) || !ids.length) return [];
    var changes = ids.map(function (chId) {
      return { chapter_id: chId, required_tier_id: tierId || null };
    });
    var res = await applyChapterReleaseBatch(storyId, {
      mode: 'manual',
      changes: changes,
      announce_discord: false,
      summary_label: 'Manual bulk tier update (' + ids.length + ' chapters)'
    });
    if (!res || res.ok === false) {
      throw new Error((res && res.message) || 'Bulk tier update failed.');
    }
    await listChapters(storyId);
    return Array.isArray(res.chapter_movements) ? res.chapter_movements : [];
  }

  async function deleteChapter(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('chapters').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Chapter deletion' });
    unwrap(res);
    return true;
  }

  async function updateStoryMatureThreshold() {
    throw new Error('stories.mature_code_max_chapter is retired. Set Mature Access Pass directly on chapters via the Release Engine.');
  }

  async function saveStory(id, record) {
    var sb = ensureClient();
    var payload = Object.assign({}, record, { updated_at: new Date().toISOString() });
    // Repo-managed appearance boundaries and retired cutoff: never write these from Studio.
    delete payload.theme_color;
    delete payload.loader_theme;
    delete payload.mature_code_max_chapter;
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('stories').update(payload).eq('id', id).select().single()
        : sb.from('stories').insert(payload).select().single();
      return q.abortSignal(signal);
    }, { label: id ? 'Story save' : 'Story creation' });
    return unwrap(res);
  }

  async function getStoryChildCounts(storyId) {
    var sb = ensureClient();
    var tables = ['chapters', 'characters', 'story_wallpapers'];
    var res = await withWriterDeadline(Promise.all(tables.map(function (t) {
      return sb.from(t).select('id', { count: 'exact', head: true }).eq('story_id', storyId);
    })), 20000, 'Story dependency counts');
    return {
      chapters: res[0].count || 0,
      characters: res[1].count || 0,
      story_wallpapers: res[2].count || 0
    };
  }

  async function deleteStory(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('stories').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Story deletion' });
    unwrap(res);
    return true;
  }

  async function listScratchpads(chapterIds) {
    var sb = ensureClient();
    if (!Array.isArray(chapterIds) || !chapterIds.length) return [];
    var res = await withWriterDeadline(
      sb.from('scratchpads').select('*').in('chapter_id', chapterIds).order('created_at', { ascending: true }),
      20000, 'Chapter notes'
    );
    return unwrap(res) || [];
  }

  async function saveScratchpad(id, record) {
    var sb = ensureClient();
    var payload = Object.assign({}, record, { updated_at: new Date().toISOString() });
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('scratchpads').update(payload).eq('id', id).select().single()
        : sb.from('scratchpads').insert(payload).select().single();
      return q.abortSignal(signal);
    }, { label: id ? 'Chapter-note save' : 'Chapter-note creation' });
    return unwrap(res);
  }

  async function deleteScratchpad(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('scratchpads').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Chapter-note deletion' });
    unwrap(res);
    return true;
  }

  // --------------------------------------------------------------------------
  // Context Blocks & Atomic Presets (uses writer_context_blocks.block_type!)
  // --------------------------------------------------------------------------
  async function loadContextWorkspace(storyId) {
    var sb = ensureClient();
    if (!storyId) return { blocks: [], presets: [], presetItems: [] };
    var results = await withWriterDeadline(Promise.all([
      sb.from('writer_context_blocks').select('*').eq('story_id', storyId).order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
      sb.from('writer_context_presets').select('*').eq('story_id', storyId).order('name', { ascending: true })
    ]), 20000, 'Context workspace');
    var blocks = unwrap(results[0]) || [];
    var presets = unwrap(results[1]) || [];
    var presetItems = [];
    if (presets.length) {
      var itemRes = await withWriterDeadline(
        sb.from('writer_context_preset_items').select('*').in('preset_id', presets.map(function (p) { return p.id; })).order('position', { ascending: true }),
        20000, 'Context preset items'
      );
      presetItems = unwrap(itemRes) || [];
    }
    return { blocks: blocks, presets: presets, presetItems: presetItems };
  }

  async function saveContextBlock(id, record) {
    var sb = ensureClient();
    var payload = Object.assign({}, record, { updated_at: new Date().toISOString() });
    // Enforce live column name: block_type (never a stray "section" field)
    if (Object.prototype.hasOwnProperty.call(payload, 'section')) {
      if (!payload.block_type) payload.block_type = payload.section;
      delete payload.section;
    }
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('writer_context_blocks').update(payload).eq('id', id).select().single()
        : sb.from('writer_context_blocks').insert(payload).select().single();
      return q.abortSignal(signal);
    }, { label: id ? 'Context block save' : 'Context block creation' });
    return unwrap(res);
  }

  async function reorderContextBlocks(orderedIds) {
    var sb = ensureClient();
    var now = new Date().toISOString();
    var out = [];
    for (var i = 0; i < orderedIds.length; i++) {
      var id = orderedIds[i];
      var res = await runWriterMutation(function (signal) {
        return sb.from('writer_context_blocks')
          .update({ sort_order: i, updated_at: now })
          .eq('id', id)
          .select('id,sort_order')
          .single()
          .abortSignal(signal);
      }, { label: 'Context reorder' });
      out.push(unwrap(res));
    }
    return out;
  }

  async function deleteContextBlock(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('writer_context_blocks').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Context block deletion' });
    unwrap(res);
    return true;
  }

  async function saveWriterContextPreset(payload) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('save_writer_context_preset', {
        p_preset_id: payload.p_preset_id || null,
        p_story_id: payload.p_story_id,
        p_name: String(payload.p_name || '').trim(),
        p_mode: payload.p_mode || 'simple',
        p_section_order: payload.p_section_order || [],
        p_token_budget: Number(payload.p_token_budget) || 32000,
        p_active_section: payload.p_active_section || 'writing_style',
        p_items: payload.p_items || []
      }).single().abortSignal(signal);
    }, { label: 'Preset save' });
    var saved = unwrap(res);
    if (!saved || !saved.id) {
      var err = uncertainError('Preset save', new Error('Preset RPC returned no row.'));
      if (window.StudioState) window.StudioState.markSaveUncertain(err);
      throw err;
    }
    return saved;
  }

  async function renameContextPreset(id, name) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('writer_context_presets')
        .update({ name: String(name || '').trim(), updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single()
        .abortSignal(signal);
    }, { label: 'Preset rename' });
    return unwrap(res);
  }

  async function deleteContextPreset(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('writer_context_presets').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Preset deletion' });
    unwrap(res);
    return true;
  }

  // --------------------------------------------------------------------------
  // Media Posts & Gallery Lookups (for Editor visual thumbnail picker modals & readiness checks)
  // --------------------------------------------------------------------------
  async function getMediaPostsLookup(storyId) {
    var sb = ensureClient();
    var query = sb.from('media_posts')
      .select('id,title,caption,story_id,is_published,is_nsfw,required_tier_id,studio_managed,updated_at,media_post_items(id,media_type,media_url,poster_url,blur_thumb_url,sort_order,duration_seconds,content_label,studio_audience,required_tier_id,has_tier_override)')
      .order('updated_at', { ascending: false })
      .limit(80);
    if (storyId) query = query.or('story_id.eq.' + storyId + ',story_id.is.null');
    var res = await withWriterDeadline(query, 20000, 'Media posts lookup');
    var rows = unwrap(res) || [];

    var bucket = (window.MediaStorage && window.MediaStorage.bucket) || 'studio-media';
    var pathsToSign = [];
    var prepared = rows.map(function (row) {
      var rawItems = (Array.isArray(row.media_post_items) ? row.media_post_items.slice() : [])
        .sort(function (a, b) { return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0); });
      var mappedItems = rawItems.map(function (it) {
        var isVid = it.media_type === 'video';
        var rawThumb = isVid
          ? (it.poster_url || it.blur_thumb_url || it.media_url || '')
          : (it.media_url || it.blur_thumb_url || '');
        var needsSign = Boolean(rawThumb && !/^https?:\/\//i.test(rawThumb));
        if (needsSign) pathsToSign.push(rawThumb);
        return {
          id: it.id,
          media_type: isVid ? 'video' : 'image',
          is_video: isVid,
          duration_seconds: Number(it.duration_seconds) || 0,
          content_label: it.content_label || (row.is_nsfw ? 'nsfw' : 'sfw'),
          audience: it.studio_audience || 'public',
          studio_audience: it.studio_audience || 'public',
          required_tier_id: it.required_tier_id || null,
          has_tier_override: Boolean(it.has_tier_override),
          _thumb_raw: rawThumb,
          _needs_sign: needsSign,
          thumb_url: needsSign ? '' : rawThumb
        };
      });
      var first = mappedItems[0] || null;
      var fullCap = String(row.caption || '').trim();
      var flatCap = fullCap.replace(/\s+/g, ' ');
      return {
        id: row.id,
        title: row.title || 'Untitled post',
        caption: fullCap,
        caption_preview: flatCap.length > 90 ? flatCap.slice(0, 89) + '…' : flatCap,
        story_id: row.story_id,
        is_published: Boolean(row.is_published),
        is_nsfw: Boolean(row.is_nsfw),
        required_tier_id: row.required_tier_id || null,
        studio_managed: Boolean(row.studio_managed),
        updated_at: row.updated_at,
        item_count: mappedItems.length,
        video_count: mappedItems.filter(function (i) { return i.is_video; }).length,
        preview_url: first ? first.thumb_url : '',
        preview_is_video: Boolean(first && first.is_video),
        items: mappedItems
      };
    });

    if (pathsToSign.length) {
      var uniquePaths = Array.from(new Set(pathsToSign));
      var signedMap = new Map();
      for (var i = 0; i < uniquePaths.length; i += 100) {
        try {
          var signRes = await sb.storage.from(bucket).createSignedUrls(uniquePaths.slice(i, i + 100), 900);
          var signedData = (signRes && signRes.data) || [];
          for (var j = 0; j < signedData.length; j++) {
            var s = signedData[j];
            if (s && s.path && /^https?:\/\//i.test(s.signedUrl || '')) {
              signedMap.set(s.path, s.signedUrl);
            }
          }
        } catch (_) { /* Never leak raw storage paths on sign failure */ }
      }
      prepared.forEach(function (entry) {
        entry.items.forEach(function (it) {
          if (it._needs_sign) it.thumb_url = signedMap.get(it._thumb_raw) || '';
        });
        entry.preview_url = entry.items[0] ? entry.items[0].thumb_url : '';
      });
    }

    return prepared.map(function (entry) {
      entry.items = entry.items.map(function (it) {
        delete it._thumb_raw;
        delete it._needs_sign;
        return it;
      });
      return entry;
    });
  }

  async function getGalleryImagesLookup(storyId) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.from('character_gallery_images')
        .select('id,character_id,image_url,caption,image_tags,is_published,sort_order,created_at,characters(id,story_id,name)')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(300),
      20000,
      'Gallery images lookup'
    );
    return (unwrap(res) || []).filter(function (row) {
      return !storyId || !row.characters || !row.characters.story_id || row.characters.story_id === storyId;
    }).map(function (row) {
      return {
        id: row.id,
        character_id: row.character_id || '',
        character_name: (row.characters && row.characters.name) || 'Unassigned',
        image_url: /^https?:\/\//i.test(row.image_url || '') ? row.image_url : '',
        caption: String(row.caption || '').trim(),
        image_tags: Array.isArray(row.image_tags) ? row.image_tags : [],
        is_published: Boolean(row.is_published),
        sort_order: Number(row.sort_order) || 0,
        created_at: row.created_at || ''
      };
    });
  }

  // --------------------------------------------------------------------------
  // AI Chat (threads, messages, OpenRouter models, SSE Edge Function)
  // --------------------------------------------------------------------------
  async function listAiThreads(storyId) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.from('writer_ai_chat_threads').select('*').eq('story_id', storyId).order('updated_at', { ascending: false }),
      20000, 'AI chat threads'
    );
    return unwrap(res) || [];
  }

  async function saveAiThread(id, record) {
    var sb = ensureClient();
    var payload = Object.assign({}, record, { updated_at: new Date().toISOString() });
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('writer_ai_chat_threads').update(payload).eq('id', id).select().single()
        : sb.from('writer_ai_chat_threads').insert(payload).select().single();
      return q.abortSignal(signal);
    }, { label: id ? 'AI thread update' : 'AI thread creation' });
    return unwrap(res);
  }

  async function deleteAiThread(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('writer_ai_chat_threads').delete().eq('id', id).abortSignal(signal);
    }, { label: 'AI thread deletion' });
    unwrap(res);
    return true;
  }

  async function listAiMessages(threadId) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.from('writer_ai_chat_messages').select('*').eq('thread_id', threadId).order('sequence', { ascending: true }),
      20000, 'AI chat messages'
    );
    return unwrap(res) || [];
  }

  async function insertAiMessage(record) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('writer_ai_chat_messages').insert(record).select().single().abortSignal(signal);
    }, { label: 'AI message save' });
    return unwrap(res);
  }

  async function fetchOpenRouterModels(forceRefresh) {
    var cacheKey = window.StudioState ? window.StudioState.KEYS.aiOpenRouterModels : 'ea-writer-ai-openrouter-models';
    var cached = window.StudioState ? window.StudioState.storageGetJson(cacheKey, null) : null;
    if (!forceRefresh && cached && Array.isArray(cached.models) && cached.savedAt && (Date.now() - cached.savedAt < 86400000)) {
      return cached.models;
    }
    var response = await withWriterDeadline(
      fetch('https://openrouter.ai/api/v1/models?output_modalities=text'),
      8000, 'Model catalog'
    );
    if (!response.ok) throw new Error('OpenRouter model catalog failed (' + response.status + ').');
    var payload = await response.json();
    var models = Array.isArray(payload.data) ? payload.data : [];
    if (window.StudioState) {
      window.StudioState.storageSetJson(cacheKey, { savedAt: Date.now(), models: models });
    }
    return models;
  }

  async function streamOpenRouterChat(params) {
    var sb = ensureClient();
    var cfg = supabaseConfig();
    var sessionRes = await withWriterDeadline(sb.auth.getSession(), 20000, 'Writer session');
    var session = sessionRes && sessionRes.data && sessionRes.data.session;
    if (!session || !session.access_token) throw new Error('Your Studio session expired. Sign in again.');

    var response = await fetch(cfg.url + '/functions/v1/writer-openrouter-chat', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        apikey: cfg.anonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: params.model,
        messages: params.messages || [],
        temperature: params.temperature != null ? params.temperature : 0.7,
        max_tokens: params.max_tokens != null ? params.max_tokens : 4096
      }),
      signal: params.signal
    });
    var generationId = response.headers.get('X-Generation-Id') || '';
    if (!response.ok || !response.body) {
      var errPayload = await response.json().catch(function () { return {}; });
      throw new Error(errPayload.error || ('Writer AI request failed (' + response.status + ').'));
    }
    if (typeof params.onOpen === 'function') params.onOpen({ generationId: generationId });

    var reader = response.body.getReader();
    var decoder = new TextDecoder();
    var buffer = '';
    var text = '';
    while (true) {
      var chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      var lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line.startsWith('data:')) continue;
        var dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          var json = JSON.parse(dataStr);
          var delta = json.choices && json.choices[0] && json.choices[0].delta && json.choices[0].delta.content;
          if (typeof delta === 'string' && delta) {
            text += delta;
            if (typeof params.onChunk === 'function') params.onChunk(delta, text);
          }
        } catch (_) {}
      }
    }
    return { text: text, generationId: generationId };
  }

  // --------------------------------------------------------------------------
  // Summaries (writer_summary_details + writer-generate-summary Edge Function)
  // --------------------------------------------------------------------------
  async function loadSummaryWorkspace(storyId) {
    var sb = ensureClient();
    if (!storyId) return { blocks: [], details: [] };
    var res = await withWriterDeadline(Promise.all([
      sb.from('writer_context_blocks').select('*').eq('story_id', storyId).in('block_type', ['chapter_summary', 'long_summary', 'writing_style']).order('sort_order', { ascending: true }),
      sb.from('writer_summary_details').select('*')
    ]), 20000, 'Summary workspace');
    return {
      blocks: unwrap(res[0]) || [],
      details: unwrap(res[1]) || []
    };
  }

  async function saveSummaryDetails(record) {
    var sb = ensureClient();
    var payload = Object.assign({}, record, { updated_at: new Date().toISOString() });
    var res = await runWriterMutation(function (signal) {
      return sb.from('writer_summary_details')
        .upsert(payload, { onConflict: 'context_block_id' })
        .select()
        .single()
        .abortSignal(signal);
    }, { label: 'Summary details save' });
    return unwrap(res);
  }

  async function generateSummary(payload, opts) {
    var sb = ensureClient();
    var cfg = supabaseConfig();
    var options = opts || {};
    var controller = new AbortController();
    var externalSignal = options.signal;
    function onAbort() { controller.abort(externalSignal.reason); }
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort(externalSignal.reason);
      else externalSignal.addEventListener('abort', onAbort, { once: true });
    }
    var timeout = setTimeout(function () {
      controller.abort(new Error('Summary generation timed out. Retry when the connection is stable.'));
    }, 120000);
    try {
      var sessionRes = await withWriterDeadline(sb.auth.getSession(), 20000, 'Writer session');
      var session = sessionRes && sessionRes.data && sessionRes.data.session;
      if (!session || !session.access_token) throw new Error('Your Studio session expired. Sign in again.');
      var response = await fetch(cfg.url + '/functions/v1/writer-generate-summary', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + session.access_token,
          apikey: cfg.anonKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      var result = await withWriterDeadline(response.json().catch(function () { return {}; }), 30000, 'Summary response');
      if (!response.ok) throw new Error(result.error || ('Summary generation failed (' + response.status + ').'));
      return result;
    } finally {
      clearTimeout(timeout);
      if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
    }
  }

  // --------------------------------------------------------------------------
  // Writer Test Account RPCs
  // --------------------------------------------------------------------------
  async function getTestAccountTier() {
    var sb = ensureClient();
    var res = await withWriterDeadline(sb.rpc('get_writer_test_account_tier'), 20000, 'Test account access');
    return unwrap(res);
  }

  async function setTestAccountTier(slug) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('set_writer_test_account_tier', { selected_slug: slug || null }).abortSignal(signal);
    }, { label: 'Test account override' });
    return unwrap(res);
  }

  // --------------------------------------------------------------------------
  // Admin Readers CRM (server-pushed UUID/username/display_name filtering)
  // Note: public.profiles has id, username, display_name, avatar_url, role, bio
  // (no email column on public.profiles).
  // --------------------------------------------------------------------------
  async function searchProfiles(query, limit) {
    var sb = ensureClient();
    var lim = Number(limit) > 0 ? Number(limit) : 100;
    var q = String(query || '').trim();
    var builder = sb.from('profiles').select('*');
    if (q) {
      if (UUID_RE.test(q)) {
        builder = builder.eq('id', q);
      } else {
        var safe = q.replace(/[%,()]/g, ' ').trim();
        if (safe) {
          builder = builder.or('username.ilike.%' + safe + '%,display_name.ilike.%' + safe + '%');
        }
      }
    }
    var res = await withWriterDeadline(builder.order('created_at', { ascending: false }).limit(lim), 20000, 'Reader directory');
    return unwrap(res) || [];
  }

  async function getEntitlements(readerId) {
    var sb = ensureClient();
    var q = sb.from('user_entitlements')
      .select('*, profiles(id, username, display_name), reader_access_tiers(name, slug, tier_rank)');
    if (UUID_RE.test(readerId || '')) q = q.eq('user_id', readerId);
    var res = await withWriterDeadline(q.order('created_at', { ascending: false }).limit(100), 20000, 'Entitlements');
    return unwrap(res) || [];
  }

  async function grantEntitlement(record) {
    var sb = ensureClient();
    if (String(record.provider || '').toLowerCase() === 'patreon') {
      throw new Error('Patreon entitlements are managed exclusively by the server-side reconciler.');
    }
    var res = await runWriterMutation(function (signal) {
      return sb.from('user_entitlements').insert(record).select().single().abortSignal(signal);
    }, { label: 'Manual entitlement grant' });
    return unwrap(res);
  }

  async function revokeEntitlement(id, provider) {
    var sb = ensureClient();
    if (String(provider || '').toLowerCase() === 'patreon') {
      throw new Error('Patreon entitlements are managed automatically by the reconciler and cannot be revoked directly here.');
    }
    var res = await runWriterMutation(function (signal) {
      return sb.from('user_entitlements')
        .update({ status: 'revoked', valid_until: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single()
        .abortSignal(signal);
    }, { label: 'Entitlement revoke' });
    return unwrap(res);
  }

  async function getProviderConnections(readerId) {
    var sb = ensureClient();
    var q = sb.from('provider_connections').select('*, profiles(display_name, username)');
    if (UUID_RE.test(readerId || '')) q = q.eq('user_id', readerId);
    var res = await withWriterDeadline(q.order('updated_at', { ascending: false }).limit(100), 20000, 'Provider connections');
    return unwrap(res) || [];
  }

  async function getAccessRedemptions(readerId) {
    var sb = ensureClient();
    var q = sb.from('access_key_redemptions').select('*, access_keys(key_prefix, campaign, label)');
    if (UUID_RE.test(readerId || '')) q = q.eq('user_id', readerId);
    var res = await withWriterDeadline(q.order('redeemed_at', { ascending: false }).limit(100), 20000, 'Key redemptions');
    return unwrap(res) || [];
  }

  async function getEntitlementAuditLog(readerId) {
    var sb = ensureClient();
    var q = sb.from('entitlement_audit_log').select('*');
    if (UUID_RE.test(readerId || '')) q = q.eq('user_id', readerId);
    var res = await withWriterDeadline(q.order('created_at', { ascending: false }).limit(100), 20000, 'Entitlement audit log');
    return unwrap(res) || [];
  }

  async function getReaderDossier(readerId) {
    if (!UUID_RE.test(readerId || '')) throw new Error('Invalid reader ID.');
    var sb = ensureClient();
    var res = await Promise.all([
      withWriterDeadline(sb.from('profiles').select('*').eq('id', readerId).maybeSingle(), 20000, 'Reader profile'),
      getEntitlements(readerId),
      getProviderConnections(readerId),
      getAccessRedemptions(readerId),
      getEntitlementAuditLog(readerId)
    ]);
    return {
      profile: unwrap(res[0]),
      entitlements: res[1],
      connections: res[2],
      redemptions: res[3],
      audit: res[4]
    };
  }

  // --------------------------------------------------------------------------
  // Patreon Edge Diagnostics (sanitized request_id handling)
  // --------------------------------------------------------------------------
  function sanitizeRequestId(value) {
    return UUID_RE.test(String(value || '')) ? String(value) : '';
  }

  async function lookupPatreonCreatorTier(connectionId) {
    var sb = ensureClient();
    var res = await sb.functions.invoke('sync-provider-entitlements', {
      body: {
        provider: 'admin_patreon_creator_lookup',
        admin_creator_lookup_connection_id: connectionId
      },
      timeout: 30000
    });
    var result = res.error ? await res.error.context?.clone?.().json().catch(function () { return null; }) : res.data;
    var requestId = sanitizeRequestId(result && result.request_id);
    var refText = requestId ? ' Reference: ' + requestId + '.' : '';
    if (!res.error && result && result.status === 'member_found' && Array.isArray(result.tiers)) {
      var names = result.tiers.map(function (t) { return t.title || ('Tier #' + t.id); }).join(', ');
      var labels = { active_patron: 'Active patron', declined_patron: 'Payment declined', former_patron: 'Former patron' };
      var statusText = labels[result.patron_status] || 'No paid patron status reported';
      return {
        ok: true,
        status: 'member_found',
        request_id: requestId,
        tiers: result.tiers,
        patron_status: result.patron_status,
        message: 'Patreon reports: ' + (names || 'no currently entitled tier') + '. ' + statusText + '. No access changed.' + refText
      };
    }
    var messages = {
      member_not_found: 'Patreon did not list this linked account in the campaign. This lookup does not change access.',
      creator_not_configured: 'The creator token or campaign ID is not configured in Supabase.',
      creator_access_denied: 'Patreon rejected the creator token or denied access to this campaign.',
      patreon_unavailable: 'Patreon did not return membership data.',
      lookup_incomplete: 'Patreon response could not verify this membership. No access changed.',
      connection_not_found: 'This active Patreon connection was not found. Refresh the CRM.',
      unauthorized: 'An active admin session is required.',
      forbidden: 'An active admin session is required.'
    };
    return {
      ok: false,
      status: (result && result.status) || 'unknown_error',
      request_id: requestId,
      message: (messages[result && result.status] || 'The creator lookup could not be verified. Check the Edge Function deployment or logs.') + refText
    };
  }

  async function recheckPatreon(connectionId) {
    // Live contract (2026-12-19 Phase 4 reconciler): manual admin_patreon_recheck is retired in admin.html.
    return {
      ok: false,
      status: 'retired',
      connection_id: connectionId || '',
      request_id: '',
      message: 'Recheck Patreon is retired. Use read-only Look up Patreon tier; Patreon access is managed automatically by the reconciler.'
    };
  }

  // --------------------------------------------------------------------------
  // Access Policies, Tiers, Provider Mappings & SHA-256 2-Word Access Keys
  // --------------------------------------------------------------------------
  async function getStoryAccessPolicy(storyId) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.from('story_access_policies').select('*').eq('story_id', storyId).maybeSingle(),
      20000, 'Story access policy'
    );
    var row = unwrap(res);
    if (window.StudioState && storyId === window.StudioState.activeStoryId) {
      window.StudioState.storyPolicy = row;
    }
    return row;
  }

  async function saveStoryAccessPolicy(storyId, rules, enabled) {
    var sb = ensureClient();
    var existing = await getStoryAccessPolicy(storyId).catch(function () { return null; });
    var record = { story_id: storyId, rules: rules, enabled: enabled !== false, updated_at: new Date().toISOString() };
    var res = await runWriterMutation(function (signal) {
      var q = existing && existing.id
        ? sb.from('story_access_policies').update(record).eq('id', existing.id).select().single()
        : sb.from('story_access_policies').insert(record).select().single();
      return q.abortSignal(signal);
    }, { label: 'Rolling access policy save' });
    return unwrap(res);
  }

  // --------------------------------------------------------------------------
  // Authoritative Chapter Release Engine, Arrangement, Schedules & Discord RPCs
  // --------------------------------------------------------------------------
  async function computeStoryReleaseFingerprint(storyId) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.rpc('compute_story_release_fingerprint', { p_story_id: storyId }),
      20000, 'Story release fingerprint'
    );
    return unwrap(res);
  }

  async function previewChapterRelease(storyId, request) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.rpc('preview_chapter_release', {
        p_story_id: storyId,
        p_request: request || {}
      }),
      20000, 'Chapter release preview'
    );
    var data = unwrap(res);
    if (window.StudioState) window.StudioState.releasePreviewState = data;
    return data;
  }

  async function applyChapterReleaseBatch(storyId, request, expectedFingerprint, idempotencyKey) {
    var sb = ensureClient();
    var idem = idempotencyKey || makeUniqueId();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('apply_chapter_release_batch', {
        p_story_id: storyId,
        p_request: request || {},
        p_expected_fingerprint: expectedFingerprint || null,
        p_idempotency_key: idem
      }).abortSignal(signal);
    }, { label: 'Apply chapter release' });
    return unwrap(res);
  }

  async function unpublishChapters(storyId, chapterIds, idempotencyKey) {
    var sb = ensureClient();
    var idem = idempotencyKey || makeUniqueId();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('unpublish_chapters', {
        p_story_id: storyId,
        p_chapter_ids: Array.isArray(chapterIds) ? chapterIds : [],
        p_idempotency_key: idem
      }).abortSignal(signal);
    }, { label: 'Unpublish chapter' });
    return unwrap(res);
  }

  async function undoChapterReleaseBatch(storyId, batchId, idempotencyKey) {
    var sb = ensureClient();
    var idem = idempotencyKey || makeUniqueId();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('undo_chapter_release_batch', {
        p_story_id: storyId,
        p_batch_id: batchId,
        p_idempotency_key: idem
      }).abortSignal(signal);
    }, { label: 'Undo release batch' });
    return unwrap(res);
  }

  async function updateReleaseBatchPostingStatus(batchIds, status) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('update_release_batch_posting_status', {
        p_batch_ids: Array.isArray(batchIds) ? batchIds : [],
        p_status: status
      }).abortSignal(signal);
    }, { label: 'Update release posting status' });
    return unwrap(res);
  }

  async function reorderStoryChapters(storyId, orderedChapterIds, renumberMode, options, expectedFingerprint) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('reorder_story_chapters', {
        p_story_id: storyId,
        p_ordered_chapter_ids: Array.isArray(orderedChapterIds) ? orderedChapterIds : [],
        p_renumber_mode: renumberMode || 'preserve',
        p_options: options || {},
        p_expected_fingerprint: expectedFingerprint || null
      }).abortSignal(signal);
    }, { label: 'Reorder story chapters' });
    return unwrap(res);
  }

  async function insertChapterAtPosition(storyId, anchorChapterId, placement, title, expectedFingerprint, displayNumber, options) {
    var sb = ensureClient();
    var cleanDisp = displayNumber != null && String(displayNumber).trim() !== '' ? String(displayNumber).trim() : null;
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('insert_chapter_at_position', {
        p_story_id: storyId,
        p_anchor_chapter_id: anchorChapterId || null,
        p_placement: placement || 'after',
        p_title: title || 'Untitled Chapter',
        p_expected_fingerprint: expectedFingerprint || null,
        p_display_number: cleanDisp,
        p_options: options || {}
      }).abortSignal(signal);
    }, { label: 'Insert chapter' });
    return unwrap(res);
  }

  async function listReleaseBatches(storyId, limit) {
    var sb = ensureClient();
    if (!storyId) return [];
    var lim = Number(limit) > 0 ? Number(limit) : 50;
    var res = await withWriterDeadline(
      sb.from('chapter_release_batches')
        .select('*, chapter_release_batch_items(*), discord_announcements(*)')
        .eq('story_id', storyId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(lim),
      20000, 'Release history'
    );
    var rows = unwrap(res) || [];
    if (window.StudioState && storyId === window.StudioState.activeStoryId) {
      window.StudioState.releaseBatches = rows;
    }
    return rows;
  }

  async function listChapterSchedules(storyId) {
    var sb = ensureClient();
    if (!storyId) return [];
    var res = await withWriterDeadline(
      sb.from('chapter_release_schedules')
        .select('*')
        .eq('story_id', storyId)
        .order('release_at', { ascending: true }),
      20000, 'Chapter release schedules'
    );
    var rows = unwrap(res) || [];
    if (window.StudioState && storyId === window.StudioState.activeStoryId) {
      window.StudioState.chapterSchedules = rows;
    }
    return rows;
  }

  async function upsertChapterReleaseSchedule(params) {
    var sb = ensureClient();
    var p = params || {};
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('upsert_chapter_release_schedule', {
        p_story_id: p.story_id,
        p_chapter_id: p.chapter_id,
        p_schedule_kind: p.schedule_kind,
        p_target_tier_id: p.target_tier_id || null,
        p_release_at: p.release_at,
        p_advance_mode: p.advance_mode || 'none',
        p_show_reader_timer: p.show_reader_timer !== false,
        p_announce_discord: p.announce_discord !== false,
        p_schedule_id: p.schedule_id || null
      }).abortSignal(signal);
    }, { label: 'Save chapter schedule' });
    return unwrap(res);
  }

  async function cancelChapterReleaseSchedule(scheduleId) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('cancel_chapter_release_schedule', {
        p_schedule_id: scheduleId
      }).abortSignal(signal);
    }, { label: 'Cancel chapter schedule' });
    return unwrap(res);
  }

  async function requestDiscordAnnouncementAction(announcementId, action) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.rpc('request_discord_announcement_action', {
        p_announcement_id: announcementId,
        p_action: action
      }).abortSignal(signal);
    }, { label: 'Discord announcement ' + (action || 'action') });
    return unwrap(res);
  }

  async function invokeChapterReleaseDispatcher(payload) {
    var sb = ensureClient();
    var cfg = supabaseConfig();
    var sessionRes = await withWriterDeadline(sb.auth.getSession(), 20000, 'Studio session');
    var session = sessionRes && sessionRes.data && sessionRes.data.session;
    if (!session || !session.access_token) {
      return { ok: false, error: 'unauthorized', message: 'Your Studio session expired. Sign in again.' };
    }
    try {
      var response = await withWriterDeadline(fetch(cfg.url + '/functions/v1/chapter-release-dispatcher', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + session.access_token,
          apikey: cfg.anonKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload || {})
      }), 20000, 'Chapter release dispatcher');
      var body = await response.json().catch(function () { return null; });
      if (response.status === 404) {
        return {
          ok: false,
          not_deployed: true,
          status: 404,
          message: 'Discord dispatcher Edge Function is not deployed yet.'
        };
      }
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          error: (body && body.error) || ('http_' + response.status),
          message: (body && body.message) || ('Dispatcher returned HTTP ' + response.status + '.')
        };
      }
      return Object.assign({ ok: true }, body || {});
    } catch (err) {
      return {
        ok: false,
        not_deployed: true,
        error: 'dispatcher_unavailable',
        message: (err && err.message) || 'Could not reach chapter-release-dispatcher (may not be deployed yet).'
      };
    }
  }

  async function recalculateStoryAccess() {
    throw new Error('Legacy sequential rolling access recalculation is retired. Use Writer -> Chapters -> Advance +1 (Chapter Release Engine) instead.');
  }

  async function listAccessTiers() {
    var sb = ensureClient();
    var res = await withWriterDeadline(sb.from('reader_access_tiers').select('*').order('tier_rank', { ascending: true }), 20000, 'Access tiers');
    return unwrap(res) || [];
  }

  async function saveAccessTier(id, record) {
    var sb = ensureClient();
    var payload = Object.assign({}, record, { updated_at: new Date().toISOString() });
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('reader_access_tiers').update(payload).eq('id', id).select().single()
        : sb.from('reader_access_tiers').insert(payload).select().single();
      return q.abortSignal(signal);
    }, { label: 'Access tier save' });
    return unwrap(res);
  }

  async function deleteAccessTier(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('reader_access_tiers').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Access tier deletion' });
    unwrap(res);
    return true;
  }

  async function listProviderMappings() {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.from('provider_tier_mappings').select('*, reader_access_tiers(name, slug, tier_rank)').order('provider', { ascending: true }),
      20000, 'Provider mappings'
    );
    return unwrap(res) || [];
  }

  async function saveProviderMapping(id, record) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('provider_tier_mappings').update(record).eq('id', id).select().single()
        : sb.from('provider_tier_mappings').insert(record).select().single();
      return q.abortSignal(signal);
    }, { label: 'Provider mapping save' });
    return unwrap(res);
  }

  async function listAccessKeys(tierId) {
    var sb = ensureClient();
    var q = sb.from('access_keys').select('*, reader_access_tiers(name, slug, tier_rank)');
    if (tierId) q = q.eq('tier_id', tierId);
    var res = await withWriterDeadline(q.order('created_at', { ascending: false }), 20000, 'Access keys');
    return unwrap(res) || [];
  }

  function generateTwoWordCode() {
    var pick = function (words) {
      var arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return words[arr[0] % words.length];
    };
    return pick(WORD_FIRST) + pick(WORD_NOUNS);
  }

  async function sha256Hex(value) {
    var bytes = new TextEncoder().encode(String(value || ''));
    var digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  async function createTwoWordAccessKey(opts) {
    var sb = ensureClient();
    var cfg = opts || {};
    if (!cfg.tier_id) throw new Error('A tier_id is required to create an access key.');
    var code = '';
    var saved = null;
    for (var attempt = 0; attempt < 5; attempt++) {
      code = generateTwoWordCode();
      var hash = await sha256Hex(code.toUpperCase());
      var row = {
        key_hash: hash,
        key_prefix: code.slice(0, 4).toUpperCase(),
        tier_id: cfg.tier_id,
        label: cfg.label || 'Webnovel lifetime',
        campaign: cfg.campaign || 'Webnovel',
        max_uses: Math.max(1, parseInt(cfg.max_uses, 10) || 1),
        entitlement_duration_days: cfg.entitlement_duration_days == null ? null : cfg.entitlement_duration_days,
        valid_until: cfg.valid_until || null,
        created_by: (currentUser && currentUser.id) || null
      };
      var res = await runWriterMutation(function (signal) {
        return sb.from('access_keys').insert(row).select().single().abortSignal(signal);
      }, { label: 'Generate access code' });
      if (!res.error) {
        saved = res.data;
        break;
      }
      if (res.error.code !== '23505' || attempt === 4) throw res.error;
    }
    return { code: code, key: saved };
  }

  async function revokeAccessKey(id, tierId) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      var q = sb.from('access_keys').update({ status: 'revoked', updated_at: new Date().toISOString() }).eq('id', id);
      if (tierId) q = q.eq('tier_id', tierId);
      return q.select('id,status').single().abortSignal(signal);
    }, { label: 'Revoke access code' });
    return unwrap(res);
  }

  // --------------------------------------------------------------------------
  // Gallery, Characters & Wallpapers
  // --------------------------------------------------------------------------
  async function listCharacters(storyId) {
    var sb = ensureClient();
    var q = sb.from('characters').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true });
    if (storyId) q = q.eq('story_id', storyId);
    var res = await withWriterDeadline(q, 20000, 'Characters');
    return unwrap(res) || [];
  }

  async function saveCharacter(id, record) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('characters').update(record).eq('id', id).select().single()
        : sb.from('characters').insert(record).select().single();
      return q.abortSignal(signal);
    }, { label: 'Character save' });
    return unwrap(res);
  }

  async function deleteCharacter(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('characters').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Character deletion' });
    unwrap(res);
    return true;
  }

  async function listGalleryImages(storyId) {
    var sb = ensureClient();
    var q = storyId
      ? sb.from('character_gallery_images').select('*, characters!inner(id, name, story_id)').eq('characters.story_id', storyId)
      : sb.from('character_gallery_images').select('*, characters(id, name, story_id)');
    var res = await withWriterDeadline(q.order('sort_order', { ascending: true }).order('created_at', { ascending: false }), 20000, 'Gallery images');
    return unwrap(res) || [];
  }

  async function saveGalleryImage(id, record) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('character_gallery_images').update(record).eq('id', id).select().single()
        : sb.from('character_gallery_images').insert(record).select().single();
      return q.abortSignal(signal);
    }, { label: 'Gallery image save' });
    return unwrap(res);
  }

  async function deleteGalleryImage(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('character_gallery_images').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Gallery image deletion' });
    unwrap(res);
    return true;
  }

  async function listStoryWallpapers(storyId) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.from('story_wallpapers').select('*').eq('story_id', storyId).order('sort_order', { ascending: true }),
      20000, 'Story wallpapers'
    );
    return unwrap(res) || [];
  }

  async function saveStoryWallpaper(id, record) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      var q = id
        ? sb.from('story_wallpapers').update(record).eq('id', id).select().single()
        : sb.from('story_wallpapers').insert(record).select().single();
      return q.abortSignal(signal);
    }, { label: 'Wallpaper save' });
    return unwrap(res);
  }

  async function deleteStoryWallpaper(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('story_wallpapers').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Wallpaper deletion' });
    unwrap(res);
    return true;
  }

  // --------------------------------------------------------------------------
  // Community (Comments & Chapter Reactions)
  // --------------------------------------------------------------------------
  async function listCommunityComments(limit) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.from('comments').select('*').order('created_at', { ascending: false }).limit(Number(limit) || 150),
      20000, 'Community comments'
    );
    return unwrap(res) || [];
  }

  async function deleteComment(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('comments').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Comment deletion' });
    unwrap(res);
    return true;
  }

  async function listReactionTotals(limit) {
    var sb = ensureClient();
    var res = await withWriterDeadline(
      sb.from('chapter_reactions').select('chapter_id,reaction,chapters(title)').limit(Number(limit) || 1000),
      20000, 'Chapter reactions'
    );
    return unwrap(res) || [];
  }

  // --------------------------------------------------------------------------
  // Site Settings, Reader Behavior & Author Profile
  // --------------------------------------------------------------------------
  async function listSiteSettings() {
    var sb = ensureClient();
    var res = await withWriterDeadline(sb.from('site_settings').select('*').order('setting_key', { ascending: true }), 20000, 'Site settings');
    return unwrap(res) || [];
  }

  async function upsertSettingByKey(settingKey, settingValue) {
    var sb = ensureClient();
    var existingRes = await withWriterDeadline(
      sb.from('site_settings').select('id').eq('setting_key', settingKey).maybeSingle(),
      20000, 'Setting lookup'
    );
    var existing = unwrap(existingRes);
    var record = { setting_key: settingKey, setting_value: settingValue };
    var res = await runWriterMutation(function (signal) {
      var q = existing && existing.id
        ? sb.from('site_settings').update(record).eq('id', existing.id).select().single()
        : sb.from('site_settings').insert(record).select().single();
      return q.abortSignal(signal);
    }, { label: 'Site setting save' });
    return unwrap(res);
  }

  async function saveReaderBehavior(partial) {
    var all = await listSiteSettings();
    var existing = all.find(function (row) { return row.setting_key === 'reader_behavior'; });
    var base = (existing && existing.setting_value && typeof existing.setting_value === 'object') ? existing.setting_value : {};
    var merged = Object.assign({}, base, partial);
    return upsertSettingByKey('reader_behavior', merged);
  }

  async function deleteSiteSetting(id) {
    var sb = ensureClient();
    var res = await runWriterMutation(function (signal) {
      return sb.from('site_settings').delete().eq('id', id).abortSignal(signal);
    }, { label: 'Site setting deletion' });
    unwrap(res);
    return true;
  }

  async function updateAuthorProfile(fields) {
    var sb = ensureClient();
    if (!currentUser || !currentUser.id) throw new Error('Signed-in admin user required.');
    var allowed = {};
    ['display_name', 'username', 'bio', 'avatar_url'].forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(fields, k)) allowed[k] = fields[k];
    });
    allowed.updated_at = new Date().toISOString();
    var res = await runWriterMutation(function (signal) {
      return sb.from('profiles').update(allowed).eq('id', currentUser.id).select().single().abortSignal(signal);
    }, { label: 'Author profile save' });
    return unwrap(res);
  }

  // --------------------------------------------------------------------------
  // Storage Uploads (cacheControl: 31536000, zero base64 fallback!)
  // --------------------------------------------------------------------------
  var ALLOWED_BUCKETS = new Set(['chapter-images', 'covers', 'backgrounds', 'characters', 'author']);

  async function uploadAsset(bucket, path, fileOrBlob, opts) {
    var sb = ensureClient();
    if (!ALLOWED_BUCKETS.has(bucket)) throw new Error('Unsupported storage bucket: ' + bucket);
    if (!fileOrBlob) throw new Error('Upload file is missing.');
    var options = opts || {};
    var contentType = options.contentType || fileOrBlob.type || 'application/octet-stream';
    var uploadRes = await withWriterDeadline(
      sb.storage.from(bucket).upload(path, fileOrBlob, {
        cacheControl: '31536000',
        upsert: false,
        contentType: contentType
      }),
      60000, 'Asset upload'
    );
    if (uploadRes.error) throw uploadRes.error;
    var pub = sb.storage.from(bucket).getPublicUrl(path);
    var url = pub && pub.data && pub.data.publicUrl;
    if (!url) throw new Error('Upload succeeded but no public URL was returned.');
    return { path: path, publicUrl: url };
  }

  function safeFileBase(name) {
    return String(name || 'asset')
      .replace(/\.[^/.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'asset';
  }

  function makeUniqueId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  async function uploadChapterImage(storyId, chapterId, file) {
    if (!file) throw new Error('No image selected.');
    if (file.size > 4 * 1024 * 1024) throw new Error('Chapter images must be 4 MB or smaller.');
    var allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(String(file.type || '').toLowerCase())) {
      throw new Error('Allowed image formats: PNG, JPEG, WebP, or GIF.');
    }
    var ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'image/gif' ? 'gif' : 'jpg';
    var path = storyId + '/' + chapterId + '/' + safeFileBase(file.name) + '-' + makeUniqueId() + '.' + ext;
    return uploadAsset('chapter-images', path, file, { contentType: file.type });
  }

  window.StudioDB = {
    init: init,
    getClient: getClient,
    getUser: getUser,
    isActive: isActive,
    withWriterDeadline: withWriterDeadline,
    runWriterMutation: runWriterMutation,
    countWords: countWords,

    loadWorkspace: loadWorkspace,
    listChapters: listChapters,
    saveChapter: saveChapter,
    updateChapterFields: updateChapterFields,
    bulkUpdateChapterNsfw: bulkUpdateChapterNsfw,
    bulkUpdateChapterTier: bulkUpdateChapterTier,
    deleteChapter: deleteChapter,
    updateStoryMatureThreshold: updateStoryMatureThreshold,
    saveStory: saveStory,
    getStoryChildCounts: getStoryChildCounts,
    deleteStory: deleteStory,

    listScratchpads: listScratchpads,
    saveScratchpad: saveScratchpad,
    deleteScratchpad: deleteScratchpad,

    loadContextWorkspace: loadContextWorkspace,
    saveContextBlock: saveContextBlock,
    reorderContextBlocks: reorderContextBlocks,
    deleteContextBlock: deleteContextBlock,
    saveWriterContextPreset: saveWriterContextPreset,
    renameContextPreset: renameContextPreset,
    deleteContextPreset: deleteContextPreset,

    getMediaPostsLookup: getMediaPostsLookup,
    getGalleryImagesLookup: getGalleryImagesLookup,

    listAiThreads: listAiThreads,
    saveAiThread: saveAiThread,
    deleteAiThread: deleteAiThread,
    listAiMessages: listAiMessages,
    insertAiMessage: insertAiMessage,
    fetchOpenRouterModels: fetchOpenRouterModels,
    streamOpenRouterChat: streamOpenRouterChat,

    loadSummaryWorkspace: loadSummaryWorkspace,
    saveSummaryDetails: saveSummaryDetails,
    generateSummary: generateSummary,

    getTestAccountTier: getTestAccountTier,
    setTestAccountTier: setTestAccountTier,

    searchProfiles: searchProfiles,
    getEntitlements: getEntitlements,
    grantEntitlement: grantEntitlement,
    revokeEntitlement: revokeEntitlement,
    getProviderConnections: getProviderConnections,
    getAccessRedemptions: getAccessRedemptions,
    getEntitlementAuditLog: getEntitlementAuditLog,
    getReaderDossier: getReaderDossier,

    lookupPatreonCreatorTier: lookupPatreonCreatorTier,
    recheckPatreon: recheckPatreon,

    getStoryAccessPolicy: getStoryAccessPolicy,
    saveStoryAccessPolicy: saveStoryAccessPolicy,
    recalculateStoryAccess: recalculateStoryAccess,
    computeStoryReleaseFingerprint: computeStoryReleaseFingerprint,
    previewChapterRelease: previewChapterRelease,
    applyChapterReleaseBatch: applyChapterReleaseBatch,
    unpublishChapters: unpublishChapters,
    undoChapterReleaseBatch: undoChapterReleaseBatch,
    updateReleaseBatchPostingStatus: updateReleaseBatchPostingStatus,
    reorderStoryChapters: reorderStoryChapters,
    insertChapterAtPosition: insertChapterAtPosition,
    listReleaseBatches: listReleaseBatches,
    listChapterSchedules: listChapterSchedules,
    upsertChapterReleaseSchedule: upsertChapterReleaseSchedule,
    cancelChapterReleaseSchedule: cancelChapterReleaseSchedule,
    requestDiscordAnnouncementAction: requestDiscordAnnouncementAction,
    invokeChapterReleaseDispatcher: invokeChapterReleaseDispatcher,
    listAccessTiers: listAccessTiers,
    saveAccessTier: saveAccessTier,
    deleteAccessTier: deleteAccessTier,
    listProviderMappings: listProviderMappings,
    saveProviderMapping: saveProviderMapping,
    listAccessKeys: listAccessKeys,
    generateTwoWordCode: generateTwoWordCode,
    sha256Hex: sha256Hex,
    createTwoWordAccessKey: createTwoWordAccessKey,
    revokeAccessKey: revokeAccessKey,

    listCharacters: listCharacters,
    saveCharacter: saveCharacter,
    deleteCharacter: deleteCharacter,
    listGalleryImages: listGalleryImages,
    saveGalleryImage: saveGalleryImage,
    deleteGalleryImage: deleteGalleryImage,
    listStoryWallpapers: listStoryWallpapers,
    saveStoryWallpaper: saveStoryWallpaper,
    deleteStoryWallpaper: deleteStoryWallpaper,

    listCommunityComments: listCommunityComments,
    deleteComment: deleteComment,
    listReactionTotals: listReactionTotals,

    listSiteSettings: listSiteSettings,
    upsertSettingByKey: upsertSettingByKey,
    saveReaderBehavior: saveReaderBehavior,
    deleteSiteSetting: deleteSiteSetting,
    updateAuthorProfile: updateAuthorProfile,

    uploadAsset: uploadAsset,
    uploadChapterImage: uploadChapterImage,
    safeFileBase: safeFileBase,
    makeUniqueId: makeUniqueId
  };
}());

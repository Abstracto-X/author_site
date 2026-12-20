/* EvilArchives Author Studio — Reusable Writer Workbench Helpers
   Access-list Patreon HTML+MD formatter (matching writer.html & tests/writer-access-list.test.js),
   Chapter Notes (scratchpads) helpers, Markdown/Plain cache (stripping images & .chapter-media-embed),
   OpenRouter 24h model catalog cache, and Test Account tier override modal. */
(function () {
  'use strict';

  var markdownCache = new Map();

  function rankOf(tier) {
    return Number((tier && (tier.tier_rank != null ? tier.tier_rank : tier.rank)) || 0);
  }

  function readerBaseUrl() {
    var cfg = window.SUBSCRIPTION_SITE_CONFIG;
    if (cfg && cfg.publicBaseUrl) {
      try {
        var u = new URL('index.html', String(cfg.publicBaseUrl).replace(/\/?$/, '/'));
        return u.href;
      } catch (_) {}
    }
    try {
      return new URL('index.html', window.location.href).href;
    } catch (_) {
      return 'index.html';
    }
  }

  function buildReaderChapterUrl(chapterId) {
    var u = new URL(readerBaseUrl());
    u.hash = '/read/' + encodeURIComponent(chapterId);
    return u.href;
  }

  function writerAudience(chapter, tiers, threshold) {
    var cutoff = Number(threshold) || 0;
    if (chapter.is_nsfw && cutoff > 0 && chapter.chapter_order != null && Number(chapter.chapter_order) <= cutoff) {
      return { audience: 'Mature Access Pass and paid tiers', tierRank: 5, groupKey: '__mature__' };
    }
    if (!chapter.is_nsfw && (!chapter.required_tier_id || Date.parse(chapter.public_release_at) <= Date.now())) {
      return { audience: 'everyone', tierRank: -Infinity, groupKey: '__free__' };
    }
    var tier = (tiers || []).find(function (t) { return t.id === chapter.required_tier_id; });
    if (!tier || tier.is_active === false || (chapter.is_nsfw && rankOf(tier) < 10)) {
      return { blocked: true, audience: 'Unavailable' };
    }
    var higher = (tiers || []).some(function (other) { return other.is_active !== false && rankOf(other) > rankOf(tier); });
    return {
      audience: tier.name + (higher ? ' and higher tiers' : ''),
      tierRank: rankOf(tier),
      groupKey: String(tier.id)
    };
  }

  function chapterAccessListEntries(chapters, tiers, baseUrl, threshold) {
    var targetBase = baseUrl || readerBaseUrl();
    var cutoff = Number(threshold) || 0;
    return (chapters || [])
      .slice()
      .sort(function (a, b) { return Number(b.chapter_order || 0) - Number(a.chapter_order || 0); })
      .map(function (chapter) {
        var access = writerAudience(chapter, tiers || [], cutoff);
        if (access.blocked) {
          throw new Error('Access tier is missing for ' + (chapter.title || 'a chapter') + '. Set a paid tier or adjust the cutoff before copying.');
        }
        var rawTitle = String(chapter.title || '').replace(/\s+/g, ' ').trim();
        var displayTitle = /^chapter\b/i.test(rawTitle)
          ? rawTitle
          : 'Chapter ' + (chapter.chapter_order || '?') + (rawTitle ? ': ' + rawTitle : '');
        var url = new URL(targetBase);
        url.hash = '/read/' + encodeURIComponent(chapter.id);
        return Object.assign({ title: displayTitle, url: url.href }, access);
      });
  }

  function chapterAccessListGroups(entries) {
    var groups = [];
    var byKey = new Map();
    (entries || []).forEach(function (entry) {
      var key = entry.groupKey || entry.audience;
      var group = byKey.get(key);
      if (!group) {
        group = { audience: entry.audience, tierRank: entry.tierRank != null ? entry.tierRank : -Infinity, entries: [] };
        byKey.set(key, group);
        groups.push(group);
      }
      group.entries.push(entry);
    });
    return groups.sort(function (a, b) { return b.tierRank - a.tierRank; });
  }

  function chapterAccessListText(entries) {
    return chapterAccessListGroups(entries).map(function (group) {
      var lines = group.entries.map(function (e) {
        var markdownTitle = e.title.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
        return '- [' + markdownTitle + '](' + e.url + ')';
      });
      return 'Unlocked for ' + group.audience + ':\n' + lines.join('\n');
    }).join('\n\n');
  }

  function chapterAccessListHtml(entries) {
    var esc = function (value) {
      return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    };
    return chapterAccessListGroups(entries).map(function (group) {
      var items = group.entries.map(function (e) {
        return '<li><a href="' + esc(e.url) + '">' + esc(e.title) + '</a></li>';
      }).join('');
      return '<p><strong>Unlocked for ' + esc(group.audience) + ':</strong></p><ul>' + items + '</ul>';
    }).join('');
  }

  async function copyChapterAccessList(chapters, tiers, threshold) {
    var published = (chapters || []).filter(function (c) { return c.is_published; });
    if (!published.length) {
      window.StudioUI.toast('Select at least one published chapter first.', 'warn');
      return false;
    }
    try {
      var entries = chapterAccessListEntries(published, tiers || [], readerBaseUrl(), threshold || 0);
      var plain = chapterAccessListText(entries);
      var html = chapterAccessListHtml(entries);
      var ok = await window.StudioUI.copyToClipboard(plain, html);
      window.StudioUI.toast(ok ? 'Copied access list for ' + entries.length + ' chapter' + (entries.length === 1 ? '' : 's') + '.' : 'Clipboard access denied.', ok ? 'success' : 'error');
      return ok;
    } catch (err) {
      window.StudioUI.toast((err && err.message) || 'Could not format access list.', 'error', 4800);
      return false;
    }
  }

  // --------------------------------------------------------------------------
  // Date/Time & Text / Turndown Lazy Markdown Cache
  // --------------------------------------------------------------------------
  function toDatetimeLocal(value) {
    if (!value) return '';
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function estimateTokens(text) {
    return Math.ceil(String(text || '').length / 4);
  }

  function countWords(text) {
    var clean = String(text || '')
      .replace(/<div[^>]*class="[^"]*chapter-media-embed[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .trim();
    return clean ? clean.split(/\s+/).filter(Boolean).length : 0;
  }

  function plainFromHtml(value) {
    var template = document.createElement('template');
    template.innerHTML = String(value || '');
    template.content.querySelectorAll('.chapter-media-embed').forEach(function (el) { el.remove(); });
    var blockTags = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DIV', 'DL', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR', 'UL']);
    var readNode = function (node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return Array.from(node.childNodes).map(readNode).join('');
      }
      if (node.tagName === 'BR') return '\n';
      if (node.tagName === 'HR') return '\n---\n';
      var content = Array.from(node.childNodes).map(readNode).join('');
      var prefix = node.tagName === 'LI' ? '- ' : '';
      return blockTags.has(node.tagName) ? prefix + content + '\n' : content;
    };
    return readNode(template.content)
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function htmlToMarkdownCached(cacheKey, rawHtml) {
    var html = String(rawHtml || '').trim();
    if (!html) return '';
    if (cacheKey && markdownCache.has(cacheKey)) {
      var hit = markdownCache.get(cacheKey);
      if (hit.html === html) return hit.md;
    }
    var md = '';
    if (typeof window.TurndownService !== 'function') {
      md = plainFromHtml(html);
    } else {
      var td = new window.TurndownService({
        headingStyle: 'atx',
        emDelimiter: '*',
        strongDelimiter: '**',
        bulletListMarker: '-',
        codeBlockStyle: 'fenced',
        fence: '```'
      });
      td.addRule('stripMediaEmbed', {
        filter: function (node) { return node.classList && node.classList.contains('chapter-media-embed'); },
        replacement: function () { return ''; }
      });
      td.addRule('contextImage', {
        filter: 'img',
        replacement: function () { return ''; }
      });
      td.addRule('contextSystemBox', {
        filter: function (node) { return node.nodeName === 'DIV' && node.classList.contains('sys-msg-box'); },
        replacement: function (content) {
          var body = String(content || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
          return body ? '\n\n[' + body + ']\n\n' : '';
        }
      });
      td.addRule('contextUnderline', {
        filter: 'u',
        replacement: function (content) { return '<u>' + content + '</u>'; }
      });
      td.addRule('contextStrikethrough', {
        filter: ['del', 's', 'strike'],
        replacement: function (content) { return '~~' + content + '~~'; }
      });
      td.addRule('contextLineBreak', {
        filter: 'br',
        replacement: function () { return '\n'; }
      });
      td.addRule('contextSceneBreak', {
        filter: 'hr',
        replacement: function () { return '\n\n---\n\n'; }
      });
      md = td.turndown(html).replace(/\n{3,}/g, '\n\n').trim();
    }
    if (cacheKey) markdownCache.set(cacheKey, { html: html, md: md });
    return md;
  }

  function clearMarkdownCache() {
    markdownCache.clear();
  }

  function plainToHtml(value) {
    return String(value || '')
      .split(/\n{2,}/)
      .map(function (paragraph) {
        return '<p>' + window.StudioUI.escapeHtml(paragraph).replace(/\n/g, '<br>') + '</p>';
      })
      .join('');
  }

  // --------------------------------------------------------------------------
  // OpenRouter Model Catalog (24h local cache, 8s deadline)
  // --------------------------------------------------------------------------
  async function loadOpenRouterModels(forceRefresh) {
    try {
      var list = await window.StudioDB.fetchOpenRouterModels(Boolean(forceRefresh));
      return (list || [])
        .filter(function (m) { return m && m.id; })
        .map(function (m) { return { id: m.id, name: m.name || m.id }; })
        .sort(function (a, b) { return a.name.localeCompare(b.name); });
    } catch (_) {
      return [
        { id: 'openrouter/auto', name: 'OpenRouter Auto' },
        { id: 'openrouter/free', name: 'OpenRouter Free Router' }
      ];
    }
  }

  // --------------------------------------------------------------------------
  // Webnovel Lifetime Access Keys (2-word SHA-256 via StudioDB)
  // --------------------------------------------------------------------------
  function getWebnovelPassTier(tiers) {
    var list = tiers || (window.StudioState && window.StudioState.tiers) || [];
    return list.find(function (t) { return t.slug === 'webnovel-pass'; }) || null;
  }

  async function generateMaturePassCode(opts) {
    var tier = getWebnovelPassTier();
    if (!tier) throw new Error('The Mature Access Pass tier (webnovel-pass) is not configured.');
    return window.StudioDB.createTwoWordAccessKey({
      tier_id: tier.id,
      label: (opts && opts.label) || 'Webnovel lifetime',
      campaign: (opts && opts.campaign) || 'Webnovel',
      max_uses: Math.max(1, parseInt(opts && opts.max_uses, 10) || 1),
      entitlement_duration_days: null
    });
  }

  // --------------------------------------------------------------------------
  // Test Account Override Modal (get_writer_test_account_tier / set_writer_test_account_tier)
  // --------------------------------------------------------------------------
  function openTestAccountModal() {
    var cfg = window.SUBSCRIPTION_SITE_CONFIG && window.SUBSCRIPTION_SITE_CONFIG.writerTestAccount;
    var h = window.StudioUI.h;
    if (!cfg || !cfg.enabled) {
      window.StudioUI.toast('Test account tools are not enabled for this site.', 'info');
      return;
    }

    var labels = Object.assign({}, cfg.tiers || {}, { 'webnovel-pass': 'Mature Access Pass' });
    var currentVal = h('strong', null, 'Loading…');
    var normalVal = h('strong', null, 'Loading…');
    var statusEl = h('p', { className: 'studio-muted', style: { margin: '0', fontSize: '12px' } }, 'Checking current access…');
    var select = h('select', { className: 'studio-select', disabled: true });
    Object.keys(labels).forEach(function (slug) {
      select.appendChild(h('option', { value: slug }, labels[slug]));
    });

    var saveBtn = h('button', { type: 'button', className: 'btn story sm', disabled: true }, 'Apply tier');
    var restoreBtn = h('button', { type: 'button', className: 'btn ghost sm', disabled: true }, 'Restore normal');
    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { style: { display: 'grid', gap: '3px' } },
        h('span', { style: { fontWeight: '600', color: 'var(--text)' } }, cfg.label || 'Testing account'),
        h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, cfg.accountEmail || '')
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '12px', borderRadius: 'var(--r-md)', background: 'var(--elev-1)', border: '1px solid var(--line)' } },
        h('div', { style: { display: 'grid', gap: '2px' } }, h('span', { className: 'studio-muted', style: { fontSize: '11px' } }, 'Effective tier'), currentVal),
        h('div', { style: { display: 'grid', gap: '2px' } }, h('span', { className: 'studio-muted', style: { fontSize: '11px' } }, 'Normal membership'), normalVal)
      ),
      h('label', { className: 'field-label' }, 'Preview reader as tier', select),
      statusEl
    );

    var busy = false;
    var data = null;

    function sync() {
      currentVal.textContent = data ? (labels[data.effective_slug] || data.effective_slug || 'Unknown') : 'Unavailable';
      normalVal.textContent = data ? (labels[data.normal_slug] || data.normal_slug || 'Unknown') : 'Unavailable';
      if (data && data.effective_slug) select.value = data.effective_slug;
      select.disabled = busy || !data;
      saveBtn.disabled = busy || !data;
      restoreBtn.disabled = busy || !(data && data.override_active);
    }

    async function load() {
      busy = true;
      sync();
      try {
        var res = await window.StudioDB.getTestAccountTier();
        if (!res || (cfg.accountEmail && res.account_email !== cfg.accountEmail)) {
          throw new Error('Testing account verification failed.');
        }
        data = res;
        statusEl.style.color = 'var(--muted)';
        statusEl.textContent = data.override_active ? 'Test tier override is active.' : 'Using normal membership access.';
      } catch (err) {
        data = null;
        statusEl.style.color = 'var(--bad)';
        statusEl.textContent = (err && (err.code === 'PGRST202' || err.code === '42883'))
          ? 'Unavailable until the test account migration is applied.'
          : ((err && err.message) || 'Could not load test account access.');
      } finally {
        busy = false;
        sync();
      }
    }

    async function applySlug(slug) {
      if (busy || !data) return;
      if (window.StudioState && window.StudioState.saveOutcomeUncertain) {
        window.StudioUI.toast('Save unconfirmed — reload Studio before changing test account tier.', 'error');
        return;
      }
      busy = true;
      statusEl.style.color = 'var(--muted)';
      statusEl.textContent = slug ? 'Applying tier override…' : 'Restoring normal tier…';
      sync();
      try {
        var res = await window.StudioDB.setTestAccountTier(slug);
        if (res && typeof res === 'object') data = res;
        else await load();
        window.StudioUI.toast(slug ? 'Test account set to ' + (labels[slug] || slug) + '.' : 'Test account restored to normal access.', 'success');
        statusEl.textContent = slug ? 'Test tier override is active.' : 'Using normal membership access.';
      } catch (err) {
        statusEl.style.color = 'var(--bad)';
        statusEl.textContent = (err && err.message) || 'Could not update test account tier.';
        window.StudioUI.toast(statusEl.textContent, 'error');
      } finally {
        busy = false;
        sync();
      }
    }

    saveBtn.addEventListener('click', function () { applySlug(select.value); });
    restoreBtn.addEventListener('click', function () { applySlug(null); });

    window.StudioUI.openModal({
      title: 'Test Account Tier Override',
      bodyNode: body,
      buttons: [
        function (finish) {
          return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Close');
        },
        function () { return restoreBtn; },
        function () { return saveBtn; }
      ]
    });

    load();
  }

  // --------------------------------------------------------------------------
  // Chapter Scratchpad Save / Delete helpers with revision & single-flight lock
  // --------------------------------------------------------------------------
  async function saveScratchpadNote(noteId, payload, startRevision) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) throw new Error('Save unconfirmed — reload Studio before saving notes.');
    if (st.notesSaveInFlight) throw new Error('A note save is already in progress.');
    st.notesSaveInFlight = true;
    try {
      var saved = await window.StudioDB.saveScratchpad(noteId || null, payload);
      var idx = st.scratchpads.findIndex(function (n) { return n.id === saved.id; });
      if (idx >= 0) st.scratchpads[idx] = saved;
      else st.scratchpads.push(saved);
      var stale = startRevision != null && st.notesRevision !== startRevision;
      st.notesDirty = stale;
      return { saved: saved, stale: stale };
    } finally {
      st.notesSaveInFlight = false;
    }
  }

  async function deleteScratchpadNote(noteId) {
    var st = window.StudioState;
    if (st.saveOutcomeUncertain) throw new Error('Save unconfirmed — reload Studio before deleting notes.');
    if (st.notesSaveInFlight) throw new Error('Wait for the current note save to finish before deleting.');
    await window.StudioDB.deleteScratchpad(noteId);
    st.scratchpads = st.scratchpads.filter(function (n) { return n.id !== noteId; });
    st.notesDirty = false;
    return true;
  }

  // --------------------------------------------------------------------------
  // Ensure Chapters + Scratchpads are loaded for the active story
  // --------------------------------------------------------------------------
  async function loadStoryChaptersAndNotes(storyId) {
    var st = window.StudioState;
    if (!storyId) {
      st.chapters = [];
      st.scratchpads = [];
      return { chapters: [], scratchpads: [] };
    }
    var rev = ++st.storyLoadRevision;
    var chapters = await window.StudioDB.listChapters(storyId);
    if (rev !== st.storyLoadRevision || storyId !== st.activeStoryId) {
      return { chapters: st.chapters, scratchpads: st.scratchpads, stale: true };
    }
    var ids = chapters.map(function (c) { return c.id; });
    var scratchpads = ids.length ? await window.StudioDB.listScratchpads(ids) : [];
    if (rev !== st.storyLoadRevision || storyId !== st.activeStoryId) {
      return { chapters: st.chapters, scratchpads: st.scratchpads, stale: true };
    }
    st.chapters = chapters;
    st.scratchpads = scratchpads;
    return { chapters: chapters, scratchpads: scratchpads, stale: false };
  }

  function applyCensorshipIfReady(text, isHtml) {
    if (window.StudioWriterEditor && typeof window.StudioWriterEditor.applyCensorship === 'function') {
      return window.StudioWriterEditor.applyCensorship(text, isHtml);
    }
    return text;
  }

  window.StudioWriterWorkbench = {
    rankOf: rankOf,
    readerBaseUrl: readerBaseUrl,
    buildReaderChapterUrl: buildReaderChapterUrl,
    writerAudience: writerAudience,
    chapterAccessListEntries: chapterAccessListEntries,
    chapterAccessListGroups: chapterAccessListGroups,
    chapterAccessListText: chapterAccessListText,
    chapterAccessListHtml: chapterAccessListHtml,
    copyChapterAccessList: copyChapterAccessList,
    toDatetimeLocal: toDatetimeLocal,
    estimateTokens: estimateTokens,
    countWords: countWords,
    plainFromHtml: plainFromHtml,
    htmlToMarkdownCached: htmlToMarkdownCached,
    clearMarkdownCache: clearMarkdownCache,
    plainToHtml: plainToHtml,
    loadOpenRouterModels: loadOpenRouterModels,
    getWebnovelPassTier: getWebnovelPassTier,
    generateMaturePassCode: generateMaturePassCode,
    openTestAccountModal: openTestAccountModal,
    saveScratchpadNote: saveScratchpadNote,
    deleteScratchpadNote: deleteScratchpadNote,
    loadStoryChaptersAndNotes: loadStoryChaptersAndNotes,
    applyCensorship: applyCensorshipIfReady
  };
}());

/* EvilArchives Author Studio — Admin View: Community Moderation & Reactions
   Route: #/admin/community
   Tabs: Comments | Reactions
   Note: public.profiles has NO email column (id, username, display_name, avatar_url only). */
(function () {
  'use strict';

  var UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  var mounted = false;
  var rootEl = null;
  var loadSeq = 0;

  var viewState = {
    activeTab: 'comments',
    storyFilter: 'all',
    chapterFilter: 'all',
    search: '',
    loading: false,
    error: '',
    comments: [],
    reactions: [],
    storiesById: new Map(),
    chaptersById: new Map(),
    profilesById: new Map()
  };

  async function loadCommunityData() {
    var seq = ++loadSeq;
    viewState.loading = true;
    viewState.error = '';
    renderBody();
    try {
      var sb = window.StudioDB.getClient();
      var stories = (window.StudioState && window.StudioState.stories) || [];
      var storiesMap = new Map();
      stories.forEach(function (s) { storiesMap.set(s.id, s); });

      var results = await Promise.all([
        window.StudioDB.listCommunityComments(200),
        window.StudioDB.listReactionTotals(2000),
        window.StudioDB.withWriterDeadline(
          sb.from('chapters').select('id,title,story_id,chapter_order').order('chapter_order', { ascending: true }),
          20000, 'Chapters lookup'
        )
      ]);
      if (seq !== loadSeq || !mounted) return;

      var comments = results[0] || [];
      var reactions = results[1] || [];
      var chaptersRes = results[2];
      var chaptersMap = new Map();
      if (chaptersRes && !chaptersRes.error && Array.isArray(chaptersRes.data)) {
        chaptersRes.data.forEach(function (ch) { chaptersMap.set(ch.id, ch); });
      }

      // Batched profile resolution for real commenter names (never selects email)
      var userIds = Array.from(new Set(
        comments.map(function (c) { return c.user_id; }).filter(function (id) { return UUID_RE.test(id || ''); })
      ));
      var profilesMap = new Map();
      for (var i = 0; i < userIds.length; i += 80) {
        var slice = userIds.slice(i, i + 80);
        var pRes = await window.StudioDB.withWriterDeadline(
          sb.from('profiles').select('id,username,display_name,avatar_url').in('id', slice),
          15000, 'Commenter profiles'
        ).catch(function () { return null; });
        if (pRes && !pRes.error && Array.isArray(pRes.data)) {
          pRes.data.forEach(function (p) { profilesMap.set(p.id, p); });
        }
      }
      if (seq !== loadSeq || !mounted) return;

      viewState.comments = comments;
      viewState.reactions = reactions;
      viewState.storiesById = storiesMap;
      viewState.chaptersById = chaptersMap;
      viewState.profilesById = profilesMap;
    } catch (err) {
      if (seq !== loadSeq || !mounted) return;
      viewState.error = err.message || 'Failed to load community data.';
    } finally {
      if (seq === loadSeq && mounted) {
        viewState.loading = false;
        renderBody();
      }
    }
  }

  function resolveCommentAuthor(comment) {
    var p = comment.user_id ? viewState.profilesById.get(comment.user_id) : null;
    if (p) return p.display_name || p.username || comment.user_id.slice(0, 8);
    var meta = comment.metadata && typeof comment.metadata === 'object' ? comment.metadata : {};
    return meta.display_name || meta.username || (comment.user_id ? comment.user_id.slice(0, 8) : 'Guest');
  }

  function buildCommentsTab() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var q = viewState.search.trim().toLowerCase();

    var filtered = viewState.comments.filter(function (c) {
      var ch = viewState.chaptersById.get(c.target_id);
      if (viewState.storyFilter !== 'all') {
        if (!ch || ch.story_id !== viewState.storyFilter) return false;
      }
      if (viewState.chapterFilter !== 'all') {
        if (c.target_id !== viewState.chapterFilter) return false;
      }
      if (q) {
        var author = resolveCommentAuthor(c);
        var hay = [c.content, author, ch && ch.title, c.target_type, c.user_id].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      return h('div', { className: 'studio-empty' }, 'No reader comments match the current filters.');
    }

    return h('div', { className: 'table-shell' },
      filtered.map(function (c) {
        var ch = viewState.chaptersById.get(c.target_id);
        var story = ch ? viewState.storiesById.get(ch.story_id) : null;
        var authorLabel = resolveCommentAuthor(c);
        var hasUserId = UUID_RE.test(c.user_id || '');

        return h('div', { className: 'comment-row' },
          h('div', { className: 'comment-row-head' },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
              hasUserId
                ? h('button', {
                    type: 'button',
                    className: 'btn gold sm',
                    style: { minHeight: '26px', padding: '2px 9px', fontSize: '12px' },
                    title: 'Open Reader Dossier',
                    onClick: function () {
                      window.StudioRouter.navigate('#/admin/readers/' + encodeURIComponent(c.user_id));
                    }
                  }, authorLabel)
                : h('strong', { style: { color: 'var(--text)' } }, authorLabel),
              story ? h('span', { className: 'status-pill' }, story.title) : null,
              ch
                ? h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, 'Ch. ' + (ch.chapter_order || 0) + ' · ' + ch.title)
                : h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11px' } }, (c.target_type || 'target') + ': ' + (c.target_id ? String(c.target_id).slice(0, 8) : '—')),
              h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, UI.formatRelativeTime(c.created_at))
            ),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
              ch
                ? h('a', {
                    className: 'btn ghost sm',
                    href: 'index.html#/read/' + encodeURIComponent(ch.id),
                    target: '_blank',
                    rel: 'noopener',
                    style: { minHeight: '26px', padding: '2px 8px', fontSize: '11.5px' }
                  }, 'Reader ↗')
                : null,
              h('button', {
                type: 'button',
                className: 'btn ghost sm',
                style: { minHeight: '26px', padding: '2px 8px', fontSize: '11.5px' },
                onClick: async function () {
                  await UI.copyToClipboard(c.id);
                  UI.toast('Comment ID copied.', 'success', 2000);
                }
              }, 'Copy ID'),
              h('button', {
                type: 'button',
                className: 'btn danger-ghost sm',
                style: { minHeight: '26px', padding: '2px 8px', fontSize: '11.5px' },
                onClick: async function () {
                  var ok = await UI.confirm({
                    title: 'Delete comment',
                    message: 'Permanently delete this comment by ' + authorLabel + '? "' + String(c.content || '').slice(0, 140) + '"',
                    confirmLabel: 'Delete comment',
                    danger: true
                  });
                  if (!ok) return;
                  try {
                    await window.StudioDB.deleteComment(c.id);
                    viewState.comments = viewState.comments.filter(function (row) { return row.id !== c.id; });
                    UI.toast('Comment deleted.', 'success');
                    renderBody();
                  } catch (err) {
                    UI.toast(err.message || 'Could not delete comment.', 'error');
                  }
                }
              }, 'Delete')
            )
          ),
          h('div', { className: 'comment-row-body' }, c.content || '')
        );
      })
    );
  }

  function buildReactionsTab() {
    var h = window.StudioUI.h;
    var q = viewState.search.trim().toLowerCase();
    var map = new Map();

    viewState.reactions.forEach(function (r) {
      var ch = viewState.chaptersById.get(r.chapter_id);
      if (viewState.storyFilter !== 'all') {
        if (!ch || ch.story_id !== viewState.storyFilter) return;
      }
      if (viewState.chapterFilter !== 'all') {
        if (r.chapter_id !== viewState.chapterFilter) return;
      }
      var story = ch ? viewState.storiesById.get(ch.story_id) : null;
      var chTitle = (r.chapters && r.chapters.title) || (ch && ch.title) || r.chapter_id;
      var key = r.chapter_id + '::' + (r.reaction || 'react');
      if (!map.has(key)) {
        map.set(key, {
          chapterId: r.chapter_id,
          chapterOrder: ch ? (ch.chapter_order || 0) : 0,
          storyTitle: story ? story.title : '—',
          chapterTitle: chTitle,
          reaction: r.reaction || '—',
          count: 0
        });
      }
      map.get(key).count += 1;
    });

    var rows = Array.from(map.values()).filter(function (entry) {
      if (!q) return true;
      return [entry.storyTitle, entry.chapterTitle, entry.reaction].join(' ').toLowerCase().includes(q);
    }).sort(function (a, b) {
      return b.count - a.count;
    });

    if (!rows.length) {
      return h('div', { className: 'studio-empty' }, 'No chapter reactions match the current filters.');
    }

    var maxCount = rows.reduce(function (m, r) { return Math.max(m, r.count); }, 1);
    return h('div', { className: 'table-shell' },
      h('table', { className: 'studio-table' },
        h('thead', null,
          h('tr', null,
            h('th', null, 'Story'),
            h('th', null, 'Chapter'),
            h('th', null, 'Reaction'),
            h('th', { className: 'col-right' }, 'Total'),
            h('th', { className: 'col-right' }, 'Link')
          )
        ),
        h('tbody', null, rows.map(function (entry) {
          var pct = Math.min(100, Math.round((entry.count / maxCount) * 100));
          return h('tr', null,
            h('td', { className: 'studio-muted', style: { fontSize: '12px' } }, entry.storyTitle),
            h('td', null,
              h('strong', { style: { fontSize: '12.5px' } }, (entry.chapterOrder ? 'Ch. ' + entry.chapterOrder + ': ' : '') + entry.chapterTitle)
            ),
            h('td', null, h('span', { className: 'status-pill' }, entry.reaction)),
            h('td', { className: 'col-right' },
              h('div', { style: { display: 'inline-grid', justifyItems: 'end', gap: '3px' } },
                h('span', { className: 'reaction-count' }, String(entry.count)),
                h('div', { className: 'usage-bar-track', style: { marginTop: 0 } },
                  h('div', { className: 'usage-bar-fill', style: { width: pct + '%' } })
                )
              )
            ),
            h('td', { className: 'col-right' },
              h('a', {
                className: 'btn ghost sm',
                href: 'index.html#/read/' + encodeURIComponent(entry.chapterId),
                target: '_blank',
                rel: 'noopener',
                style: { minHeight: '26px', padding: '2px 8px', fontSize: '11.5px' }
              }, 'Reader ↗')
            )
          );
        }))
      )
    );
  }

  function renderChapterOptions(selectEl) {
    var h = window.StudioUI.h;
    selectEl.innerHTML = '';
    selectEl.appendChild(h('option', { value: 'all', selected: viewState.chapterFilter === 'all' }, 'All chapters'));
    var list = Array.from(viewState.chaptersById.values()).filter(function (ch) {
      return viewState.storyFilter === 'all' || ch.story_id === viewState.storyFilter;
    }).sort(function (a, b) {
      return (Number(b.chapter_order) || 0) - (Number(a.chapter_order) || 0);
    });
    list.forEach(function (ch) {
      selectEl.appendChild(h('option', {
        value: ch.id,
        selected: viewState.chapterFilter === ch.id
      }, 'Ch. ' + (ch.chapter_order || 0) + ' · ' + (ch.title || 'Untitled')));
    });
  }

  function renderBody() {
    if (!rootEl) return;
    var slot = rootEl.querySelector('#community-body-slot');
    var countSlot = rootEl.querySelector('#community-count-meta');
    var seg = rootEl.querySelector('#community-tab-seg');
    var chapterSelect = rootEl.querySelector('#community-chapter-filter');

    if (seg) {
      seg.querySelectorAll('button[data-tab]').forEach(function (btn) {
        var active = btn.dataset.tab === viewState.activeTab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });
    }
    if (chapterSelect) renderChapterOptions(chapterSelect);
    if (countSlot) {
      countSlot.textContent = viewState.loading
        ? 'Loading…'
        : viewState.comments.length + ' comments · ' + viewState.reactions.length + ' reactions';
    }
    if (!slot) return;
    slot.innerHTML = '';
    var h = window.StudioUI.h;

    if (viewState.error) {
      slot.appendChild(h('div', { className: 'warn-banner', style: { marginBottom: '12px' } }, viewState.error));
    }
    if (viewState.loading && !viewState.comments.length && !viewState.reactions.length) {
      slot.appendChild(h('div', { className: 'studio-empty' }, 'Loading community activity…'));
      return;
    }
    if (viewState.activeTab === 'reactions') slot.appendChild(buildReactionsTab());
    else slot.appendChild(buildCommentsTab());
  }

  function renderShell() {
    var h = window.StudioUI.h;
    var stories = (window.StudioState && window.StudioState.stories) || [];

    var seg = h('div', { id: 'community-tab-seg', className: 'studio-seg', role: 'tablist', 'aria-label': 'Community sections' },
      [
        { key: 'comments', label: 'Comments' },
        { key: 'reactions', label: 'Reactions' }
      ].map(function (t) {
        return h('button', {
          type: 'button',
          dataset: { tab: t.key },
          role: 'tab',
          'aria-selected': String(viewState.activeTab === t.key),
          className: viewState.activeTab === t.key ? 'is-active' : '',
          onClick: function () {
            viewState.activeTab = t.key;
            renderBody();
          }
        }, t.label);
      })
    );

    var storySelect = h('select', {
      className: 'studio-select',
      style: { width: 'auto', minWidth: '150px', height: '34px', minHeight: '34px', padding: '0 10px' },
      'aria-label': 'Filter by story',
      onChange: function (e) {
        viewState.storyFilter = e.target.value;
        viewState.chapterFilter = 'all';
        renderBody();
      }
    },
      h('option', { value: 'all' }, 'All stories'),
      stories.map(function (s) {
        return h('option', { value: s.id, selected: viewState.storyFilter === s.id }, s.title || s.slug);
      })
    );

    var chapterSelect = h('select', {
      id: 'community-chapter-filter',
      className: 'studio-select',
      style: { width: 'auto', maxWidth: '220px', minWidth: '140px', height: '34px', minHeight: '34px', padding: '0 10px' },
      'aria-label': 'Filter by chapter',
      onChange: function (e) {
        viewState.chapterFilter = e.target.value;
        renderBody();
      }
    }, h('option', { value: 'all' }, 'All chapters'));

    var searchInput = h('input', {
      type: 'search',
      placeholder: 'Search comments, reader…',
      value: viewState.search,
      'aria-label': 'Search community items',
      onInput: function (e) {
        viewState.search = e.target.value;
        renderBody();
      }
    });

    rootEl.innerHTML = '';
    rootEl.appendChild(h('div', { className: 'ws-pad' },
      h('div', { className: 'filter-bar' },
        h('div', { className: 'filter-bar-left' },
          seg,
          h('span', { id: 'community-count-meta', className: 'header-meta-inline' }, 'Loading…')
        ),
        h('div', { className: 'filter-bar-right' },
          h('div', { className: 'search-input-wrap' },
            h('span', { html: window.StudioIcons ? window.StudioIcons.svg('search', 14) : '', style: { display: 'contents' } }),
            searchInput
          ),
          storySelect,
          chapterSelect,
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            html: (window.StudioIcons ? window.StudioIcons.svg('refresh', 14) : '') + '<span>Refresh</span>',
            onClick: function () { loadCommunityData(); }
          })
        )
      ),
      h('div', { id: 'community-body-slot' })
    ));
  }

  async function mount(container, route) {
    mounted = true;
    rootEl = container;
    var titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = 'Community';
    if (route && route.subroute === 'reactions') viewState.activeTab = 'reactions';
    renderShell();
    await loadCommunityData();
  }

  function unmount() {
    mounted = false;
    rootEl = null;
  }

  if (window.StudioRouter) {
    window.StudioRouter.registerView('admin/community', {
      mount: mount,
      unmount: unmount
    });
  }
}());

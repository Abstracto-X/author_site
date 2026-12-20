/* EvilArchives Author Studio — Admin View: Stories Metadata & Media
   Route: #/admin/stories
   Repo-managed boundaries: theme_color & loader_theme are read-only from SUBSCRIPTION_SITE_CONFIG. */
(function () {
  'use strict';

  var mounted = false;
  var rootEl = null;
  var viewState = {
    stories: [],
    loading: false,
    error: ''
  };

  function getStoryPresentation(storyId) {
    var cfg = window.SUBSCRIPTION_SITE_CONFIG || {};
    var siteKey = cfg.siteKey || 'evilarchives';
    var profile = cfg.siteProfiles && cfg.siteProfiles[siteKey];
    if (profile && profile.storyPresentation && profile.storyPresentation[storyId]) {
      return profile.storyPresentation[storyId];
    }
    if (cfg.storyPresentation && cfg.storyPresentation[storyId]) {
      return cfg.storyPresentation[storyId];
    }
    return {};
  }

  async function loadStories() {
    viewState.loading = true;
    viewState.error = '';
    renderBody();
    try {
      var ws = await window.StudioDB.loadWorkspace();
      if (!mounted) return;
      viewState.stories = ws.stories || [];
    } catch (err) {
      if (!mounted) return;
      viewState.error = err.message || 'Failed to load stories.';
    } finally {
      if (mounted) {
        viewState.loading = false;
        renderBody();
      }
    }
  }

  async function getExactCascadeCounts(storyId) {
    var sb = window.StudioDB.getClient();
    var base = await window.StudioDB.getStoryChildCounts(storyId);
    var galleryCount = 0;
    var commentCount = 0;

    try {
      var gRes = await window.StudioDB.withWriterDeadline(
        sb.from('character_gallery_images')
          .select('id, characters!inner(story_id)', { count: 'exact', head: true })
          .eq('characters.story_id', storyId),
        15000, 'Gallery count'
      );
      if (gRes && !gRes.error) galleryCount = gRes.count || 0;
    } catch (_) {}

    try {
      var chRes = await window.StudioDB.withWriterDeadline(
        sb.from('chapters').select('id').eq('story_id', storyId),
        15000, 'Story chapter IDs'
      );
      var chIds = (chRes && !chRes.error && Array.isArray(chRes.data))
        ? chRes.data.map(function (c) { return c.id; })
        : [];
      if (chIds.length) {
        var total = 0;
        for (var i = 0; i < chIds.length; i += 80) {
          var slice = chIds.slice(i, i + 80);
          var cRes = await window.StudioDB.withWriterDeadline(
            sb.from('comments')
              .select('id', { count: 'exact', head: true })
              .eq('target_type', 'chapter')
              .in('target_id', slice),
            15000, 'Comment count'
          );
          if (cRes && !cRes.error) total += (cRes.count || 0);
        }
        commentCount = total;
      }
    } catch (_) {}

    return {
      chapters: base.chapters || 0,
      characters: base.characters || 0,
      gallery_images: galleryCount,
      comments: commentCount,
      story_wallpapers: base.story_wallpapers || 0
    };
  }

  async function confirmDeleteStory(story) {
    var UI = window.StudioUI;
    try {
      UI.toast('Counting linked chapters, comments, and gallery items…', 'info', 2000);
      var counts = await getExactCascadeCounts(story.id);
      var msg = 'Permanently delete "' + (story.title || 'Untitled story') + '"? Linked rows affected: ' +
        counts.chapters + ' chapters, ' +
        counts.comments + ' chapter comments, ' +
        counts.characters + ' characters, ' +
        counts.gallery_images + ' gallery images, and ' +
        counts.story_wallpapers + ' wallpapers.';
      var ok = await UI.confirm({
        title: 'Delete story',
        message: msg,
        confirmLabel: 'Delete permanently',
        danger: true
      });
      if (!ok) return;
      await window.StudioDB.deleteStory(story.id);
      UI.toast('Story deleted.', 'success');
      await loadStories();
    } catch (err) {
      UI.toast(err.message || 'Could not delete story.', 'error');
    }
  }

  function buildImageField(label, initialUrl, bucket, maxDim, fileState) {
    var h = window.StudioUI.h;
    var urlInput = h('input', {
      type: 'url',
      className: 'studio-input',
      value: initialUrl || '',
      placeholder: 'https://…'
    });
    var preview = h('div', {
      className: 'story-preview-box ' + (bucket === 'covers' ? 'cover' : 'bg')
    },
      initialUrl ? h('img', { src: initialUrl, alt: '' }) : h('span', null, bucket === 'covers' ? 'No cover' : 'No background')
    );

    function refreshPreview(src) {
      preview.innerHTML = '';
      if (src) preview.appendChild(h('img', { src: src, alt: '' }));
      else preview.appendChild(h('span', null, bucket === 'covers' ? 'No cover' : 'No background'));
    }

    urlInput.addEventListener('change', function () {
      if (!fileState.file) refreshPreview(urlInput.value.trim());
    });

    var fileInput = h('input', {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp',
      className: 'studio-sr'
    });
    var fileLabelText = h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, 'Converts to WebP (' + maxDim + 'px max, 1yr cache)');
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      fileState.file = f || null;
      if (f) {
        fileLabelText.textContent = 'Ready: ' + f.name + ' (will convert to WebP on save)';
        try {
          var blobUrl = URL.createObjectURL(f);
          refreshPreview(blobUrl);
        } catch (_) {}
      } else {
        fileLabelText.textContent = 'Converts to WebP (' + maxDim + 'px max, 1yr cache)';
        refreshPreview(urlInput.value.trim());
      }
    });

    var wrap = h('div', { style: { display: 'grid', gap: '8px' } },
      h('label', { className: 'field-label' }, label, urlInput),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
        h('label', { className: 'btn ghost sm', style: { cursor: 'pointer' } },
          fileInput,
          'Upload ' + (bucket === 'covers' ? 'cover' : 'background')
        ),
        fileLabelText
      ),
      preview
    );
    return { wrap: wrap, urlInput: urlInput };
  }

  function openStoryModal(story) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var editing = Boolean(story && story.id);
    var presentation = editing ? getStoryPresentation(story.id) : {};
    var themeColor = presentation.accent || (story && story.theme_color) || '';
    var loaderTheme = presentation.loaderTheme || (story && story.loader_theme) || 'lightsaber';

    var coverState = { file: null };
    var bgState = { file: null };

    var titleInput = h('input', { type: 'text', className: 'studio-input', value: (story && story.title) || '', placeholder: 'Story title' });
    var slugInput = h('input', { type: 'text', className: 'studio-input', value: (story && story.slug) || '', placeholder: 'story-slug' });
    var genreInput = h('input', { type: 'text', className: 'studio-input', value: (story && story.genre) || '', placeholder: 'Survival Horror / Dark Fantasy' });
    var statusSelect = h('select', { className: 'studio-select' },
      ['ongoing', 'completed', 'hiatus', 'draft'].map(function (st) {
        return h('option', { value: st, selected: ((story && story.status) || 'ongoing') === st }, st);
      })
    );
    var worldTitleInput = h('input', { type: 'text', className: 'studio-input', value: (story && story.world_title) || '', placeholder: 'Optional world label' });
    var cutoffInput = h('input', {
      type: 'number',
      min: '0',
      step: '1',
      className: 'studio-input',
      value: String((story && story.mature_code_max_chapter) != null ? story.mature_code_max_chapter : 0)
    });
    var shortDescInput = h('textarea', { className: 'studio-textarea', rows: 2, placeholder: 'One-line card summary…' });
    shortDescInput.value = (story && story.short_description) || '';
    var synopsisInput = h('textarea', { className: 'studio-textarea', rows: 4, placeholder: 'Full story synopsis…' });
    synopsisInput.value = (story && story.synopsis) || '';
    var pubCheck = h('input', { type: 'checkbox', checked: Boolean(story && story.is_published) });

    var coverField = buildImageField('Cover image URL', story && story.cover_image_url, 'covers', 2200, coverState);
    var bgField = buildImageField('Background image URL', story && story.background_image_url, 'backgrounds', 3200, bgState);

    var repoChips = h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' } },
      h('div', { className: 'repo-lock-chip', title: 'Managed in js/subscription/site-config.js (siteProfiles)' },
        themeColor
          ? h('span', { className: 'color-swatch', style: { background: themeColor } })
          : null,
        'theme_color: ' + (themeColor || 'repo default')
      ),
      h('div', { className: 'repo-lock-chip', title: 'Managed in js/subscription/site-config.js (siteProfiles)' },
        'loader_theme: ' + loaderTheme
      )
    );

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Title', titleInput),
        h('label', { className: 'field-label' }, 'Slug', slugInput)
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Genre', genreInput),
        h('label', { className: 'field-label' }, 'Status', statusSelect),
        h('label', { className: 'field-label' }, 'Mature code cutoff', cutoffInput)
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '10px', alignItems: 'end' } },
        h('label', { className: 'field-label' }, 'World title', worldTitleInput),
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', minHeight: '36px', cursor: 'pointer' } }, pubCheck, 'Published')
      ),
      h('label', { className: 'field-label' }, 'Short description', shortDescInput),
      h('label', { className: 'field-label' }, 'Synopsis', synopsisInput),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' } }, coverField.wrap, bgField.wrap),
      h('div', { style: { display: 'grid', gap: '6px', paddingTop: '6px', borderTop: '1px solid var(--line)' } },
        h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, 'Repository-managed appearance (read-only; edit siteProfiles in site-config.js):'),
        repoChips
      )
    );

    UI.openModal({
      title: editing ? 'Edit story metadata' : 'Create story',
      wide: true,
      bodyNode: body,
      focusTarget: titleInput,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              var btn = this;
              var title = titleInput.value.trim();
              if (!title) {
                UI.toast('Story title is required.', 'error');
                return;
              }
              btn.disabled = true;
              btn.textContent = 'Saving…';
              try {
                var coverUrl = coverField.urlInput.value.trim();
                var bgUrl = bgField.urlInput.value.trim();

                if (coverState.file) {
                  btn.textContent = 'Uploading cover…';
                  var covWebp = await UI.convertImageToWebp(coverState.file, 2200, 0.84);
                  var covPath = window.StudioDB.safeFileBase(coverState.file.name) + '-' + window.StudioDB.makeUniqueId() + '.' + covWebp.extension;
                  var covUp = await window.StudioDB.uploadAsset('covers', covPath, covWebp.blob, { contentType: covWebp.contentType });
                  coverUrl = covUp.publicUrl;
                }
                if (bgState.file) {
                  btn.textContent = 'Uploading background…';
                  var bgWebp = await UI.convertImageToWebp(bgState.file, 3200, 0.84);
                  var bgPath = window.StudioDB.safeFileBase(bgState.file.name) + '-' + window.StudioDB.makeUniqueId() + '.' + bgWebp.extension;
                  var bgUp = await window.StudioDB.uploadAsset('backgrounds', bgPath, bgWebp.blob, { contentType: bgWebp.contentType });
                  bgUrl = bgUp.publicUrl;
                }

                var record = {
                  title: title,
                  slug: slugInput.value.trim() || UI.slugify(title),
                  genre: genreInput.value.trim() || null,
                  status: statusSelect.value,
                  world_title: worldTitleInput.value.trim() || null,
                  short_description: shortDescInput.value.trim(),
                  synopsis: synopsisInput.value.trim(),
                  cover_image_url: coverUrl || null,
                  background_image_url: bgUrl || null,
                  is_published: pubCheck.checked,
                  mature_code_max_chapter: Math.max(0, parseInt(cutoffInput.value, 10) || 0)
                };

                await window.StudioDB.saveStory(editing ? story.id : null, record);
                finish(true);
                UI.toast('Story saved.', 'success');
                await loadStories();
              } catch (err) {
                btn.disabled = false;
                btn.textContent = 'Save story';
                UI.toast(err.message || 'Could not save story.', 'error');
              }
            }
          }, 'Save story');
        }
      ]
    });
  }

  function renderBody() {
    if (!rootEl) return;
    var slot = rootEl.querySelector('#stories-body-slot');
    var countSlot = rootEl.querySelector('#stories-count-meta');
    if (countSlot) countSlot.textContent = viewState.loading ? 'Loading…' : viewState.stories.length + ' total';
    if (!slot) return;
    slot.innerHTML = '';
    var h = window.StudioUI.h;

    if (viewState.error) {
      slot.appendChild(h('div', { className: 'warn-banner', style: { marginBottom: '12px' } }, viewState.error));
    }
    if (viewState.loading && !viewState.stories.length) {
      slot.appendChild(h('div', { className: 'studio-empty' }, 'Loading stories…'));
      return;
    }
    if (!viewState.stories.length) {
      slot.appendChild(h('div', { className: 'studio-empty' }, 'No stories found. Create your first story to begin publishing.'));
      return;
    }

    var grid = h('div', { className: 'admin-form-grid' }, viewState.stories.map(function (story) {
      var pres = getStoryPresentation(story.id);
      var accent = pres.accent || story.theme_color || '';
      var loader = pres.loaderTheme || story.loader_theme || 'lightsaber';
      var isActive = window.StudioState && window.StudioState.activeStoryId === story.id;

      return h('div', { className: 'admin-panel' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' } },
          h('div', { style: { minWidth: 0 } },
            h('h2', { style: { fontSize: '16px', marginBottom: '4px' } }, story.title || 'Untitled story'),
            h('div', { className: 'studio-mono studio-muted', style: { fontSize: '11.5px' } }, story.slug || story.id)
          ),
          h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
            h('span', { className: 'status-pill', dataset: { status: story.is_published ? 'published' : 'draft' } },
              story.is_published ? 'Published' : 'Draft'
            ),
            story.status ? h('span', { className: 'status-pill' }, story.status) : null
          )
        ),
        h('div', { className: 'story-media-previews' },
          h('div', { className: 'story-preview-box cover' },
            story.cover_image_url ? h('img', { src: story.cover_image_url, alt: '', loading: 'lazy' }) : h('span', null, 'No cover')
          ),
          h('div', { className: 'story-preview-box bg' },
            story.background_image_url ? h('img', { src: story.background_image_url, alt: '', loading: 'lazy' }) : h('span', null, 'No background')
          )
        ),
        story.short_description
          ? h('p', { style: { margin: 0, fontSize: '12.5px', color: 'var(--text-soft)', lineHeight: '1.5' } }, story.short_description)
          : null,
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
          h('span', { className: 'status-pill', style: { fontFamily: 'var(--mono)' } },
            'Cutoff: Ch. ' + (story.mature_code_max_chapter != null ? story.mature_code_max_chapter : 0)
          ),
          h('span', { className: 'repo-lock-chip', style: { padding: '3px 8px', fontSize: '11px' }, title: 'Repo-managed theme_color' },
            accent ? h('span', { className: 'color-swatch', style: { background: accent, width: '11px', height: '11px' } }) : null,
            accent || 'repo accent'
          ),
          h('span', { className: 'repo-lock-chip', style: { padding: '3px 8px', fontSize: '11px' }, title: 'Repo-managed loader_theme' },
            loader
          )
        ),
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', paddingTop: '8px', borderTop: '1px solid var(--line)' } },
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h('button', { type: 'button', className: 'btn story sm', onClick: function () { openStoryModal(story); } }, 'Edit metadata'),
            h('button', {
              type: 'button',
              className: 'btn ghost sm',
              onClick: function () {
                if (window.StudioState) window.StudioState.setActiveStoryId(story.id);
                window.StudioRouter.navigate('#/writer/chapters');
              }
            }, isActive ? 'Open chapters' : 'Switch & open chapters')
          ),
          h('button', {
            type: 'button',
            className: 'btn danger-ghost sm',
            onClick: function () { confirmDeleteStory(story); }
          }, 'Delete')
        )
      );
    }));
    slot.appendChild(grid);
  }

  function renderShell() {
    var h = window.StudioUI.h;
    rootEl.innerHTML = '';
    rootEl.appendChild(h('div', { className: 'ws-pad' },
      h('div', { className: 'filter-bar' },
        h('div', { className: 'filter-bar-left' },
          h('span', { id: 'stories-count-meta', className: 'header-meta-inline' }, 'Loading…')
        ),
        h('div', { className: 'filter-bar-right' },
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            html: (window.StudioIcons ? window.StudioIcons.svg('refresh', 14) : '') + '<span>Refresh</span>',
            onClick: function () { loadStories(); }
          }),
          h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: function () { openStoryModal(null); }
          }, '+ New story')
        )
      ),
      h('div', { id: 'stories-body-slot' })
    ));
  }

  async function mount(container) {
    mounted = true;
    rootEl = container;
    var titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = 'Stories';
    renderShell();
    await loadStories();
  }

  function unmount() {
    mounted = false;
    rootEl = null;
  }

  if (window.StudioRouter) {
    window.StudioRouter.registerView('admin/stories', {
      mount: mount,
      unmount: unmount
    });
  }
}());

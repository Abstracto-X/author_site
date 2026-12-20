/* EvilArchives Author Studio — Admin Gallery, Characters & Wallpapers View
   Zero mock DB fallbacks. Zero native browser dialogs. Zero Inter. */
(function () {
  'use strict';

  var MATURE_TAGS = new Set(['r18', 'mature', 'nsfw', '18+']);
  var WALLPAPER_PREF_KEY = 'ea-studio-wallpaper-pref';

  var containerEl = null;
  var mounted = false;
  var loadToken = 0;
  var activeTab = 'gallery'; // 'gallery' | 'characters' | 'wallpapers'
  var storyFilter = ''; // '' means All stories on Gallery/Characters; Wallpapers defaults to active story
  var characterFilter = 'all';
  var poolFilter = 'published'; // 'published' | 'hidden' | 'all'
  var nsfwFilter = 'all'; // 'all' | 'sfw' | 'nsfw'
  var tagFilter = '';
  var searchQuery = '';
  var uploadCharId = '';
  var uploadPublished = true;
  var uploadNsfw = false;
  var busyUpload = false;
  var wallpaperPref = { enabled: false, id: '', url: '' };

  var stories = [];
  var characters = [];
  var allCharacters = [];
  var galleryImages = [];
  var wallpapers = [];
  var allTags = [];

  function ui() { return window.StudioUI; }
  function db() { return window.StudioDB; }
  function state() { return window.StudioState; }
  function icons() { return window.StudioIcons; }

  function h(tag, attrs) {
    return ui().h.apply(null, arguments);
  }

  function svg(name, size) {
    return icons() ? icons().svg(name, size || 15) : '';
  }

  function safeUrl(value) {
    var s = String(value || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  function isMatureTag(tag) {
    return MATURE_TAGS.has(String(tag || '').trim().toLowerCase());
  }

  function isImageNsfw(img) {
    return Array.isArray(img && img.image_tags) && img.image_tags.some(isMatureTag);
  }

  function isImagePublished(img) {
    return !img || img.is_published !== false;
  }

  function normalizeTag(raw) {
    return String(raw || '').trim().replace(/\s+/g, ' ');
  }

  function normalizeTags(list, forceNsfw) {
    var seen = new Set();
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (t) {
      var clean = normalizeTag(t);
      if (!clean) return;
      if (isMatureTag(clean)) return;
      var key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(clean);
    });
    if (forceNsfw) out.push('NSFW');
    return out;
  }

  function userTagsOnly(img) {
    return (Array.isArray(img && img.image_tags) ? img.image_tags : []).filter(function (t) {
      var clean = normalizeTag(t);
      return clean && !isMatureTag(clean);
    });
  }

  function collectAllTags(rows) {
    var seen = new Map();
    (rows || []).forEach(function (row) {
      (row.image_tags || []).forEach(function (t) {
        var clean = normalizeTag(t);
        if (!clean || isMatureTag(clean)) return;
        var key = clean.toLowerCase();
        if (!seen.has(key)) seen.set(key, clean);
      });
    });
    return Array.from(seen.values()).sort(function (a, b) {
      return a.localeCompare(b);
    });
  }

  function storyTitle(storyId) {
    var found = stories.find(function (s) { return s.id === storyId; });
    return found ? found.title : 'Unassigned';
  }

  function characterName(charId, img) {
    if (img && img.characters && img.characters.name) return img.characters.name;
    var found = allCharacters.find(function (c) { return c.id === charId; });
    return found ? found.name : 'Unassigned';
  }

  function loadWallpaperPref() {
    if (!state()) return;
    var saved = state().storageGetJson(WALLPAPER_PREF_KEY, null);
    if (saved && typeof saved === 'object') {
      wallpaperPref = {
        enabled: Boolean(saved.enabled),
        id: String(saved.id || ''),
        url: safeUrl(saved.url)
      };
    }
    applyWallpaperPref();
  }

  function saveWallpaperPref(next) {
    wallpaperPref = {
      enabled: Boolean(next && next.enabled),
      id: String((next && next.id) || ''),
      url: safeUrl(next && next.url)
    };
    if (state()) state().storageSetJson(WALLPAPER_PREF_KEY, wallpaperPref);
    applyWallpaperPref();
  }

  function applyWallpaperPref() {
    var host = document.querySelector('.studio-host');
    if (!host) return;
    if (wallpaperPref.enabled && wallpaperPref.url) {
      host.style.backgroundImage = 'linear-gradient(180deg, rgba(16,16,20,0.88), rgba(16,16,20,0.95)), url("' + wallpaperPref.url.replace(/"/g, '%22') + '")';
      host.style.backgroundSize = 'cover';
      host.style.backgroundPosition = 'center';
      host.style.backgroundAttachment = 'fixed';
    } else {
      host.style.backgroundImage = '';
      host.style.backgroundSize = '';
      host.style.backgroundPosition = '';
      host.style.backgroundAttachment = '';
    }
  }

  function makeStoragePath(prefix, scopeId, fileName, ext) {
    var base = db().safeFileBase(fileName);
    var uid = db().makeUniqueId();
    return prefix + '/' + (scopeId || 'general') + '/' + base + '-' + uid + '.' + (ext || 'webp');
  }

  function setPageTitle(text) {
    var titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = text;
  }

  function getActiveStoryIdForWrite() {
    if (storyFilter) return storyFilter;
    var active = state() && state().getActiveStory && state().getActiveStory();
    return (active && active.id) || (stories[0] && stories[0].id) || '';
  }

  async function refreshAll() {
    var token = ++loadToken;
    if (!db() || !db().getClient()) {
      render();
      return;
    }
    try {
      var ws = await db().loadWorkspace();
      if (!mounted || token !== loadToken) return;
      stories = Array.isArray(ws && ws.stories) ? ws.stories : [];
      if (activeTab === 'wallpapers' && !storyFilter && stories.length) {
        storyFilter = getActiveStoryIdForWrite();
      }
      var targetWpStory = getActiveStoryIdForWrite();
      var results = await Promise.all([
        db().listCharacters(storyFilter || ''),
        db().listCharacters(''),
        db().listGalleryImages(storyFilter || ''),
        targetWpStory ? db().listStoryWallpapers(targetWpStory) : Promise.resolve([])
      ]);
      if (!mounted || token !== loadToken) return;
      characters = results[0] || [];
      allCharacters = results[1] || [];
      galleryImages = results[2] || [];
      wallpapers = results[3] || [];
      allTags = collectAllTags(galleryImages);

      if (characterFilter !== 'all' && !characters.some(function (c) { return c.id === characterFilter; })) {
        characterFilter = 'all';
      }
      if (!uploadCharId || !characters.some(function (c) { return c.id === uploadCharId; })) {
        uploadCharId = (characterFilter !== 'all' ? characterFilter : '') || (characters[0] && characters[0].id) || '';
      }
      render();
    } catch (err) {
      if (!mounted || token !== loadToken) return;
      ui().toast((err && err.message) || 'Could not load gallery workspace.', 'error');
      render(err);
    }
  }

  async function refreshGalleryOnly() {
    var token = ++loadToken;
    try {
      var rows = await db().listGalleryImages(storyFilter || '');
      if (!mounted || token !== loadToken) return;
      galleryImages = rows || [];
      allTags = collectAllTags(galleryImages);
      render();
    } catch (err) {
      if (!mounted || token !== loadToken) return;
      ui().toast((err && err.message) || 'Failed to refresh gallery.', 'error');
    }
  }

  function filteredGallery() {
    var q = searchQuery.trim().toLowerCase();
    var tf = tagFilter.trim().toLowerCase();
    return galleryImages.filter(function (img) {
      if (characterFilter !== 'all' && img.character_id !== characterFilter) return false;
      var pub = isImagePublished(img);
      if (poolFilter === 'published' && !pub) return false;
      if (poolFilter === 'hidden' && pub) return false;
      var nsfw = isImageNsfw(img);
      if (nsfwFilter === 'nsfw' && !nsfw) return false;
      if (nsfwFilter === 'sfw' && nsfw) return false;
      if (tf) {
        var hasTag = (img.image_tags || []).some(function (t) { return normalizeTag(t).toLowerCase() === tf; });
        if (!hasTag) return false;
      }
      if (q) {
        var hay = [
          img.caption || '',
          characterName(img.character_id, img),
          (img.image_tags || []).join(' ')
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function createTagEditor(initialTags, onChange) {
    var tags = normalizeTags(initialTags, false);
    var wrap = h('div', { style: { display: 'grid', gap: '6px' } });
    var chipRow = h('div', { className: 'gallery-tags-line' });
    var input = h('input', {
      type: 'text',
      className: 'studio-input',
      placeholder: 'Add tag and press Enter…'
    });
    var suggestions = h('div', { className: 'gallery-tags-line' });

    function notify() {
      if (typeof onChange === 'function') onChange(tags.slice());
    }

    function addTag(raw) {
      var clean = normalizeTag(raw);
      if (!clean) return;
      if (isMatureTag(clean)) {
        ui().toast('Use the NSFW / R18 toggle to manage mature tags.', 'warn');
        input.value = '';
        return;
      }
      if (tags.some(function (t) { return t.toLowerCase() === clean.toLowerCase(); })) {
        input.value = '';
        return;
      }
      tags.push(clean);
      input.value = '';
      renderChips();
      notify();
    }

    function renderChips() {
      chipRow.replaceChildren();
      if (!tags.length) {
        chipRow.appendChild(h('span', { className: 'studio-muted' }, 'No custom tags'));
      } else {
        tags.forEach(function (t, idx) {
          var chip = h('span', { className: 'tag-chip' },
            t,
            h('button', {
              type: 'button',
              'aria-label': 'Remove tag ' + t,
              onClick: function () {
                tags.splice(idx, 1);
                renderChips();
                notify();
              }
            }, '×')
          );
          chipRow.appendChild(chip);
        });
      }
      renderSuggestions();
    }

    function renderSuggestions() {
      suggestions.replaceChildren();
      var q = input.value.trim().toLowerCase();
      var matches = allTags.filter(function (t) {
        if (tags.some(function (ex) { return ex.toLowerCase() === t.toLowerCase(); })) return false;
        return !q || t.toLowerCase().includes(q);
      }).slice(0, 12);
      if (!matches.length) return;
      matches.forEach(function (t) {
        suggestions.appendChild(h('button', {
          type: 'button',
          className: 'tag-chip',
          style: { cursor: 'pointer', background: 'var(--elev-1)' },
          onClick: function () { addTag(t); }
        }, '+ ' + t));
      });
    }

    input.addEventListener('input', renderSuggestions);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        addTag(input.value.replace(/,$/, ''));
      }
    });

    wrap.append(chipRow, input, suggestions);
    renderChips();
    return {
      el: wrap,
      getTags: function () {
        if (input.value.trim()) addTag(input.value.replace(/,$/, ''));
        return tags.slice();
      }
    };
  }

  function openImagePreviewModal(src, title) {
    var url = safeUrl(src);
    if (!url) return;
    var body = h('div', { style: { display: 'grid', placeItems: 'center', background: 'var(--chrome)', borderRadius: 'var(--r-md)', padding: '8px' } },
      h('img', {
        src: url,
        alt: title || 'Preview',
        style: { maxWidth: '100%', maxHeight: '66dvh', borderRadius: 'var(--r-sm)', objectFit: 'contain' }
      })
    );
    ui().openModal({
      title: title || 'Image preview',
      wide: true,
      bodyNode: body,
      buttons: [
        function (finish) {
          return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(); } }, 'Close');
        }
      ]
    });
  }

  async function uploadGalleryBatch(fileList) {
    var files = Array.from(fileList || []).filter(function (f) { return f && /^image\//i.test(f.type || ''); });
    if (!files.length) {
      ui().toast('Select one or more image files to upload.', 'warn');
      return;
    }
    var targetCharId = uploadCharId || (characterFilter !== 'all' ? characterFilter : '') || (characters[0] && characters[0].id) || '';
    if (!targetCharId) {
      ui().toast('Create a character first before uploading gallery images.', 'warn');
      activeTab = 'characters';
      render();
      return;
    }
    if (busyUpload) return;
    busyUpload = true;
    render();
    var okCount = 0;
    var failed = 0;
    try {
      for (var i = 0; i < files.length; i++) {
        var file = files[i];
        ui().toast('Converting & uploading ' + (i + 1) + ' of ' + files.length + '…', 'info', 1800);
        try {
          var payload = await ui().convertImageToWebp(file, 2560, 0.85);
          var path = makeStoragePath('gallery', targetCharId, file.name, payload.extension);
          var uploaded = await db().uploadAsset('characters', path, payload.blob, { contentType: payload.contentType });
          var record = {
            character_id: targetCharId,
            image_url: uploaded.publicUrl,
            caption: '',
            image_tags: normalizeTags([], uploadNsfw),
            is_published: uploadPublished,
            sort_order: galleryImages.length + okCount
          };
          await db().saveGalleryImage(null, record);
          okCount++;
        } catch (err) {
          failed++;
          ui().toast('Upload failed for ' + file.name + ': ' + ((err && err.message) || 'Unknown error'), 'error');
        }
      }
      if (okCount) {
        ui().toast('Uploaded ' + okCount + ' image' + (okCount === 1 ? '' : 's') + (failed ? ' (' + failed + ' failed).' : '.'), 'success');
      }
    } finally {
      busyUpload = false;
      await refreshGalleryOnly();
    }
  }

  function openGalleryImageModal(img) {
    var editing = Boolean(img && img.id);
    var row = img || {
      character_id: uploadCharId || (characterFilter !== 'all' ? characterFilter : '') || (characters[0] && characters[0].id) || '',
      image_url: '',
      caption: '',
      image_tags: [],
      is_published: poolFilter !== 'hidden',
      sort_order: galleryImages.length
    };
    var charSelect = h('select', { className: 'studio-select' },
      characters.map(function (c) {
        var opt = h('option', { value: c.id }, c.name + (storyFilter ? '' : ' · ' + storyTitle(c.story_id)));
        if (c.id === row.character_id) opt.selected = true;
        return opt;
      })
    );
    var captionInput = h('input', { type: 'text', className: 'studio-input', value: row.caption || '', placeholder: 'Optional caption…' });
    var sortInput = h('input', { type: 'number', className: 'studio-input', value: String(Number.isFinite(row.sort_order) ? row.sort_order : 0) });
    var urlInput = h('input', { type: 'url', className: 'studio-input', value: row.image_url || '', placeholder: 'https://…' });
    var fileInput = h('input', { type: 'file', className: 'studio-input', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: !editing });
    var publishedCb = h('input', { type: 'checkbox' });
    publishedCb.checked = isImagePublished(row);
    var nsfwCb = h('input', { type: 'checkbox' });
    nsfwCb.checked = isImageNsfw(row);
    var tagEditor = createTagEditor(userTagsOnly(row));

    var preview = h('div', { style: { display: safeUrl(row.image_url) ? 'block' : 'none', maxHeight: '220px', overflow: 'hidden', borderRadius: 'var(--r-md)', border: '1px solid var(--line)', background: 'var(--chrome)' } });
    var previewImg = h('img', { src: safeUrl(row.image_url), alt: 'Preview', style: { width: '100%', maxHeight: '220px', objectFit: 'contain', display: 'block' } });
    preview.appendChild(previewImg);
    urlInput.addEventListener('input', function () {
      var u = safeUrl(urlInput.value);
      preview.style.display = u ? 'block' : 'none';
      if (u) previewImg.src = u;
    });

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      preview,
      h('label', { className: 'field-label' }, editing ? 'Replace image (WebP)' : 'Upload image(s) (WebP)', fileInput),
      h('label', { className: 'field-label' }, 'Image URL', urlInput),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 110px', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Character', charSelect),
        h('label', { className: 'field-label' }, 'Sort order', sortInput)
      ),
      h('label', { className: 'field-label' }, 'Caption', captionInput),
      h('div', { className: 'field-label' }, 'Tags', tagEditor.el),
      h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12.5px' } }, publishedCb, 'Published on reader frontend (uncheck for Hidden Pool)'),
      h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12.5px', color: 'var(--bad)' } }, nsfwCb, 'NSFW / R18 content (gates row behind active subscription RLS)')
    );

    var modalRef;
    var saving = false;
    var buttons = [];
    if (editing) {
      buttons.push(function (finish) {
        return h('button', {
          type: 'button',
          className: 'btn danger-ghost sm',
          style: { marginRight: 'auto' },
          onClick: async function () {
            var ok = await ui().confirm({
              title: 'Delete gallery image?',
              message: 'This removes the image entry from the gallery database.',
              confirmLabel: 'Delete',
              danger: true
            });
            if (!ok) return;
            try {
              await db().deleteGalleryImage(row.id);
              finish();
              ui().toast('Gallery image deleted.', 'success');
              await refreshGalleryOnly();
            } catch (err) {
              ui().toast((err && err.message) || 'Delete failed.', 'error');
            }
          }
        }, 'Delete');
      });
    }
    buttons.push(function (finish) {
      return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(); } }, 'Cancel');
    });
    buttons.push(function (finish) {
      return h('button', {
        type: 'button',
        className: 'btn story sm',
        onClick: async function () {
          if (saving) return;
          var charId = charSelect.value;
          if (!charId) { ui().toast('Choose a character first.', 'warn'); return; }
          var files = Array.from(fileInput.files || []);
          var urlVal = urlInput.value.trim();
          if (!files.length && !safeUrl(urlVal)) {
            ui().toast('Upload an image file or provide a valid https:// URL.', 'warn');
            return;
          }
          saving = true;
          try {
            var tags = normalizeTags(tagEditor.getTags(), nsfwCb.checked);
            var baseSort = parseInt(sortInput.value, 10) || 0;
            if (files.length) {
              for (var i = 0; i < files.length; i++) {
                var converted = await ui().convertImageToWebp(files[i], 2560, 0.85);
                var path = makeStoragePath('gallery', charId, files[i].name, converted.extension);
                var up = await db().uploadAsset('characters', path, converted.blob, { contentType: converted.contentType });
                await db().saveGalleryImage(editing && i === 0 ? row.id : null, {
                  character_id: charId,
                  image_url: up.publicUrl,
                  caption: captionInput.value.trim(),
                  image_tags: tags,
                  is_published: publishedCb.checked,
                  sort_order: baseSort + i
                });
              }
            } else {
              await db().saveGalleryImage(editing ? row.id : null, {
                character_id: charId,
                image_url: urlVal,
                caption: captionInput.value.trim(),
                image_tags: tags,
                is_published: publishedCb.checked,
                sort_order: baseSort
              });
            }
            finish();
            ui().toast(editing ? 'Gallery image saved.' : 'Gallery image(s) added.', 'success');
            await refreshGalleryOnly();
          } catch (err) {
            ui().toast((err && err.message) || 'Could not save gallery image.', 'error');
          } finally {
            saving = false;
          }
        }
      }, editing ? 'Save' : 'Upload & Save');
    });

    modalRef = ui().openModal({
      title: editing ? 'Edit gallery image' : 'Add gallery image(s)',
      wide: true,
      bodyNode: body,
      buttons: buttons
    });
    return modalRef;
  }

  function openCharacterModal(charRow) {
    var editing = Boolean(charRow && charRow.id);
    var row = charRow || {
      story_id: getActiveStoryIdForWrite(),
      name: '',
      role_title: '',
      biography: '',
      profile_image_url: '',
      sort_order: characters.length
    };
    var storySelect = h('select', { className: 'studio-select' },
      stories.map(function (s) {
        var opt = h('option', { value: s.id }, s.title);
        if (s.id === row.story_id) opt.selected = true;
        return opt;
      })
    );
    var nameInput = h('input', { type: 'text', className: 'studio-input', value: row.name || '', placeholder: 'Character name' });
    var roleInput = h('input', { type: 'text', className: 'studio-input', value: row.role_title || '', placeholder: 'e.g., Protagonist, Antagonist' });
    var sortInput = h('input', { type: 'number', className: 'studio-input', value: String(Number.isFinite(row.sort_order) ? row.sort_order : 0) });
    var bioInput = h('textarea', { className: 'studio-textarea', rows: 4, placeholder: 'Character biography…' }, row.biography || '');
    var urlInput = h('input', { type: 'url', className: 'studio-input', value: row.profile_image_url || '', placeholder: 'https://…' });
    var fileInput = h('input', { type: 'file', className: 'studio-input', accept: 'image/png,image/jpeg,image/webp,image/gif' });

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 110px', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Story', storySelect),
        h('label', { className: 'field-label' }, 'Sort order', sortInput)
      ),
      h('label', { className: 'field-label' }, 'Name *', nameInput),
      h('label', { className: 'field-label' }, 'Role / Title', roleInput),
      h('label', { className: 'field-label' }, 'Biography', bioInput),
      h('label', { className: 'field-label' }, 'Portrait upload (WebP)', fileInput),
      h('label', { className: 'field-label' }, 'Portrait URL', urlInput)
    );

    var buttons = [];
    if (editing) {
      buttons.push(function (finish) {
        return h('button', {
          type: 'button',
          className: 'btn danger-ghost sm',
          style: { marginRight: 'auto' },
          onClick: async function () {
            await confirmDeleteCharacter(row, finish);
          }
        }, 'Delete');
      });
    }
    buttons.push(function (finish) {
      return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(); } }, 'Cancel');
    });
    var saving = false;
    buttons.push(function (finish) {
      return h('button', {
        type: 'button',
        className: 'btn story sm',
        onClick: async function () {
          if (saving) return;
          var name = nameInput.value.trim();
          var sid = storySelect.value;
          if (!name) { ui().toast('Enter a character name.', 'warn'); nameInput.focus(); return; }
          if (!sid) { ui().toast('Choose a story.', 'warn'); return; }
          saving = true;
          try {
            var portraitUrl = urlInput.value.trim();
            var file = fileInput.files && fileInput.files[0];
            if (file) {
              var conv = await ui().convertImageToWebp(file, 1800, 0.84);
              var path = makeStoragePath('portraits', sid, file.name, conv.extension);
              var up = await db().uploadAsset('characters', path, conv.blob, { contentType: conv.contentType });
              portraitUrl = up.publicUrl;
            }
            await db().saveCharacter(editing ? row.id : null, {
              story_id: sid,
              name: name,
              role_title: roleInput.value.trim(),
              biography: bioInput.value.trim(),
              profile_image_url: portraitUrl,
              sort_order: parseInt(sortInput.value, 10) || 0
            });
            finish();
            ui().toast(editing ? 'Character updated.' : 'Character created.', 'success');
            await refreshAll();
          } catch (err) {
            ui().toast((err && err.message) || 'Could not save character.', 'error');
          } finally {
            saving = false;
          }
        }
      }, editing ? 'Save' : 'Create character');
    });

    ui().openModal({
      title: editing ? 'Edit character' : 'Add character',
      wide: true,
      bodyNode: body,
      focusTarget: nameInput,
      buttons: buttons
    });
  }

  async function confirmDeleteCharacter(row, onDone) {
    var linkedCount = galleryImages.filter(function (img) { return img.character_id === row.id; }).length;
    var ok = await ui().confirm({
      title: 'Delete character?',
      message: linkedCount
        ? 'Delete ' + row.name + '? ' + linkedCount + ' gallery image' + (linkedCount === 1 ? ' is' : 's are') + ' linked to this character.'
        : 'Delete ' + row.name + '?',
      confirmLabel: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      await db().deleteCharacter(row.id);
      if (typeof onDone === 'function') onDone();
      ui().toast('Character deleted.', 'success');
      await refreshAll();
    } catch (err) {
      ui().toast((err && err.message) || 'Could not delete character.', 'error');
    }
  }

  async function uploadWallpaperBatch(fileList) {
    var files = Array.from(fileList || []).filter(function (f) { return f && /^image\//i.test(f.type || ''); });
    if (!files.length) return;
    var sid = getActiveStoryIdForWrite();
    if (!sid) {
      ui().toast('Select a story before uploading wallpapers.', 'warn');
      return;
    }
    if (busyUpload) return;
    busyUpload = true;
    render();
    var okCount = 0;
    try {
      for (var i = 0; i < files.length; i++) {
        ui().toast('Converting & uploading wallpaper ' + (i + 1) + ' of ' + files.length + '…', 'info', 1800);
        var conv = await ui().convertImageToWebp(files[i], 3200, 0.84);
        var path = makeStoragePath('wallpapers', sid, files[i].name, conv.extension);
        var up = await db().uploadAsset('backgrounds', path, conv.blob, { contentType: conv.contentType });
        await db().saveStoryWallpaper(null, {
          story_id: sid,
          image_url: up.publicUrl,
          label: files[i].name.replace(/\.[^/.]+$/, '').slice(0, 80),
          sort_order: wallpapers.length + okCount
        });
        okCount++;
      }
      ui().toast('Uploaded ' + okCount + ' wallpaper' + (okCount === 1 ? '' : 's') + '.', 'success');
    } catch (err) {
      ui().toast((err && err.message) || 'Wallpaper upload failed.', 'error');
    } finally {
      busyUpload = false;
      await refreshAll();
    }
  }

  function openWallpaperModal(wp) {
    var editing = Boolean(wp && wp.id);
    var row = wp || {
      story_id: getActiveStoryIdForWrite(),
      image_url: '',
      label: '',
      sort_order: wallpapers.length
    };
    var storySelect = h('select', { className: 'studio-select' },
      stories.map(function (s) {
        var opt = h('option', { value: s.id }, s.title);
        if (s.id === row.story_id) opt.selected = true;
        return opt;
      })
    );
    var labelInput = h('input', { type: 'text', className: 'studio-input', value: row.label || '', placeholder: 'Wallpaper label' });
    var sortInput = h('input', { type: 'number', className: 'studio-input', value: String(Number.isFinite(row.sort_order) ? row.sort_order : 0) });
    var urlInput = h('input', { type: 'url', className: 'studio-input', value: row.image_url || '', placeholder: 'https://…' });
    var fileInput = h('input', { type: 'file', className: 'studio-input', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: !editing });

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 110px', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Story', storySelect),
        h('label', { className: 'field-label' }, 'Sort order', sortInput)
      ),
      h('label', { className: 'field-label' }, 'Label', labelInput),
      h('label', { className: 'field-label' }, editing ? 'Replace image (WebP)' : 'Upload image(s) (WebP)', fileInput),
      h('label', { className: 'field-label' }, 'Image URL', urlInput)
    );

    var buttons = [];
    if (editing) {
      buttons.push(function (finish) {
        return h('button', {
          type: 'button',
          className: 'btn danger-ghost sm',
          style: { marginRight: 'auto' },
          onClick: async function () {
            var ok = await ui().confirm({
              title: 'Delete wallpaper?',
              message: 'Remove this wallpaper from the story?',
              confirmLabel: 'Delete',
              danger: true
            });
            if (!ok) return;
            try {
              await db().deleteStoryWallpaper(row.id);
              if (wallpaperPref.id === row.id) saveWallpaperPref({ enabled: false, id: '', url: '' });
              finish();
              ui().toast('Wallpaper deleted.', 'success');
              await refreshAll();
            } catch (err) {
              ui().toast((err && err.message) || 'Delete failed.', 'error');
            }
          }
        }, 'Delete');
      });
    }
    buttons.push(function (finish) {
      return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(); } }, 'Cancel');
    });
    var saving = false;
    buttons.push(function (finish) {
      return h('button', {
        type: 'button',
        className: 'btn story sm',
        onClick: async function () {
          if (saving) return;
          var sid = storySelect.value;
          if (!sid) { ui().toast('Choose a story.', 'warn'); return; }
          var files = Array.from(fileInput.files || []);
          var urlVal = urlInput.value.trim();
          if (!files.length && !safeUrl(urlVal)) {
            ui().toast('Upload an image or provide a valid https:// URL.', 'warn');
            return;
          }
          saving = true;
          try {
            var baseSort = parseInt(sortInput.value, 10) || 0;
            if (files.length) {
              for (var i = 0; i < files.length; i++) {
                var conv = await ui().convertImageToWebp(files[i], 3200, 0.84);
                var path = makeStoragePath('wallpapers', sid, files[i].name, conv.extension);
                var up = await db().uploadAsset('backgrounds', path, conv.blob, { contentType: conv.contentType });
                await db().saveStoryWallpaper(editing && i === 0 ? row.id : null, {
                  story_id: sid,
                  image_url: up.publicUrl,
                  label: labelInput.value.trim() || files[i].name.replace(/\.[^/.]+$/, '').slice(0, 80),
                  sort_order: baseSort + i
                });
              }
            } else {
              await db().saveStoryWallpaper(editing ? row.id : null, {
                story_id: sid,
                image_url: urlVal,
                label: labelInput.value.trim(),
                sort_order: baseSort
              });
            }
            finish();
            ui().toast(editing ? 'Wallpaper saved.' : 'Wallpaper(s) added.', 'success');
            await refreshAll();
          } catch (err) {
            ui().toast((err && err.message) || 'Could not save wallpaper.', 'error');
          } finally {
            saving = false;
          }
        }
      }, editing ? 'Save' : 'Upload & Save');
    });

    ui().openModal({
      title: editing ? 'Edit wallpaper' : 'Add wallpaper',
      wide: true,
      bodyNode: body,
      buttons: buttons
    });
  }

  function renderTabs() {
    var pubCount = galleryImages.filter(isImagePublished).length;
    var hidCount = galleryImages.length - pubCount;
    var tabList = [
      { id: 'gallery', label: 'Gallery (' + galleryImages.length + ')', title: pubCount + ' published, ' + hidCount + ' hidden' },
      { id: 'characters', label: 'Characters (' + characters.length + ')' },
      { id: 'wallpapers', label: 'Wallpapers (' + wallpapers.length + ')' }
    ];
    var seg = h('div', { className: 'studio-seg', role: 'tablist', 'aria-label': 'Gallery sections' },
      tabList.map(function (t) {
        return h('button', {
          type: 'button',
          role: 'tab',
          title: t.title || '',
          className: activeTab === t.id ? 'is-active' : '',
          'aria-selected': String(activeTab === t.id),
          onClick: function () {
            if (activeTab === t.id) return;
            activeTab = t.id;
            if (activeTab === 'wallpapers' && !storyFilter && stories.length) {
              storyFilter = getActiveStoryIdForWrite();
              void refreshAll();
            } else {
              render();
            }
          }
        }, t.label);
      })
    );

    var primaryAction;
    if (activeTab === 'gallery') {
      primaryAction = h('button', {
        type: 'button',
        className: 'btn story sm',
        html: svg('plus', 14) + ' Add Images',
        onClick: function () {
          if (!characters.length) {
            ui().toast('Add a character first before adding gallery images.', 'warn');
            activeTab = 'characters';
            render();
            return;
          }
          openGalleryImageModal(null);
        }
      });
    } else if (activeTab === 'characters') {
      primaryAction = h('button', {
        type: 'button',
        className: 'btn story sm',
        html: svg('plus', 14) + ' Add Character',
        onClick: function () { openCharacterModal(null); }
      });
    } else {
      primaryAction = h('button', {
        type: 'button',
        className: 'btn story sm',
        html: svg('plus', 14) + ' Add Wallpaper',
        onClick: function () { openWallpaperModal(null); }
      });
    }

    return h('div', { className: 'filter-bar', style: { marginBottom: '16px' } },
      h('div', { className: 'filter-bar-left' }, seg),
      h('div', { className: 'filter-bar-right' }, primaryAction)
    );
  }

  function renderStorySelect(includeAll) {
    var sel = h('select', {
      className: 'studio-select',
      'aria-label': 'Filter by story',
      style: { width: 'auto', minWidth: '170px', maxWidth: '100%' },
      onChange: function (e) {
        storyFilter = e.target.value;
        if (storyFilter && state()) state().setActiveStoryId(storyFilter);
        characterFilter = 'all';
        uploadCharId = '';
        void refreshAll();
      }
    });
    if (includeAll) {
      var allOpt = h('option', { value: '' }, 'All stories');
      if (!storyFilter) allOpt.selected = true;
      sel.appendChild(allOpt);
    }
    stories.forEach(function (s) {
      var opt = h('option', { value: s.id }, s.title);
      if (s.id === (storyFilter || (!includeAll ? getActiveStoryIdForWrite() : ''))) opt.selected = true;
      sel.appendChild(opt);
    });
    return sel;
  }

  function renderGalleryTab() {
    var wrap = h('div', { style: { display: 'grid', gap: '12px' } });
    var pubTotal = galleryImages.filter(function (i) { return (characterFilter === 'all' || i.character_id === characterFilter) && isImagePublished(i); }).length;
    var hidTotal = galleryImages.filter(function (i) { return (characterFilter === 'all' || i.character_id === characterFilter) && !isImagePublished(i); }).length;

    var charSelect = h('select', {
      className: 'studio-select',
      'aria-label': 'Filter by character',
      style: { width: 'auto', minWidth: '150px', maxWidth: '100%' },
      onChange: function (e) {
        characterFilter = e.target.value;
        if (characterFilter !== 'all') uploadCharId = characterFilter;
        render();
      }
    }, h('option', { value: 'all' }, 'All characters'));
    characters.forEach(function (c) {
      var opt = h('option', { value: c.id }, c.name);
      if (c.id === characterFilter) opt.selected = true;
      charSelect.appendChild(opt);
    });

    var tagSelect = h('select', {
      className: 'studio-select',
      'aria-label': 'Filter by tag',
      style: { width: 'auto', minWidth: '128px', maxWidth: '100%' },
      onChange: function (e) { tagFilter = e.target.value; render(); }
    }, h('option', { value: '' }, 'All tags'));
    allTags.forEach(function (t) {
      var opt = h('option', { value: t }, t);
      if (t.toLowerCase() === tagFilter.toLowerCase()) opt.selected = true;
      tagSelect.appendChild(opt);
    });

    var nsfwSelect = h('select', {
      className: 'studio-select',
      'aria-label': 'Filter by rating',
      style: { width: 'auto', minWidth: '112px', maxWidth: '100%' },
      onChange: function (e) { nsfwFilter = e.target.value; render(); }
    },
      h('option', { value: 'all', selected: nsfwFilter === 'all' }, 'All ratings'),
      h('option', { value: 'sfw', selected: nsfwFilter === 'sfw' }, 'SFW only'),
      h('option', { value: 'nsfw', selected: nsfwFilter === 'nsfw' }, 'NSFW / R18')
    );

    var searchInput = h('input', {
      type: 'search',
      placeholder: 'Search caption or tag…',
      value: searchQuery,
      'data-gallery-search': '1',
      'aria-label': 'Search gallery',
      onInput: function (e) {
        searchQuery = e.target.value;
        var selStart = e.target.selectionStart;
        clearTimeout(render._gallerySearchTimer);
        render._gallerySearchTimer = setTimeout(function () {
          if (!mounted) return;
          render();
          var next = containerEl && containerEl.querySelector('input[data-gallery-search="1"]');
          if (next) {
            next.focus();
            try { if (typeof selStart === 'number') next.setSelectionRange(selStart, selStart); } catch (_) {}
          }
        }, 180);
      }
    });

    var poolSeg = h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Visibility pool' },
      [
        { id: 'published', label: 'Published (' + pubTotal + ')' },
        { id: 'hidden', label: 'Hidden Pool (' + hidTotal + ')' },
        { id: 'all', label: 'All (' + (pubTotal + hidTotal) + ')' }
      ].map(function (p) {
        return h('button', {
          type: 'button',
          className: poolFilter === p.id ? 'is-active' : '',
          onClick: function () { poolFilter = p.id; render(); }
        }, p.label);
      })
    );

    wrap.appendChild(h('div', { className: 'filter-bar' },
      h('div', { className: 'filter-bar-left' },
        renderStorySelect(true),
        charSelect,
        tagSelect,
        nsfwSelect
      ),
      h('div', { className: 'filter-bar-right' },
        poolSeg,
        h('div', { className: 'search-input-wrap', html: svg('search', 14) }, searchInput)
      )
    ));

    // Multi-file WebP upload drop bar
    var dropFileInput = h('input', {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp,image/gif',
      multiple: true,
      style: { display: 'none' },
      onChange: function (e) {
        var files = e.target.files;
        if (files && files.length) void uploadGalleryBatch(files);
        e.target.value = '';
      }
    });
    var dropCharSel = h('select', {
      className: 'studio-select',
      'aria-label': 'Upload target character',
      style: { width: 'auto', minWidth: '140px', minHeight: '32px', padding: '4px 9px', fontSize: '12px' },
      onChange: function (e) { uploadCharId = e.target.value; }
    });
    characters.forEach(function (c) {
      var opt = h('option', { value: c.id }, c.name);
      if (c.id === uploadCharId) opt.selected = true;
      dropCharSel.appendChild(opt);
    });
    var dropNsfwCb = h('input', { type: 'checkbox' });
    dropNsfwCb.checked = uploadNsfw;
    dropNsfwCb.addEventListener('change', function () { uploadNsfw = dropNsfwCb.checked; });

    var dropPoolBtn = h('button', {
      type: 'button',
      className: 'btn ghost sm',
      onClick: function () { uploadPublished = !uploadPublished; render(); }
    }, uploadPublished ? 'Target: Published' : 'Target: Hidden Pool');

    var dropBar = h('div', { className: 'gallery-drop-bar' },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
        dropFileInput,
        h('button', {
          type: 'button',
          className: 'btn sm',
          disabled: busyUpload || !characters.length,
          html: svg('upload', 14) + (busyUpload ? ' Uploading…' : ' Upload WebP'),
          onClick: function () { dropFileInput.click(); }
        }),
        h('span', null, characters.length
          ? 'Drop images here to auto-convert to WebP (2560px · 1yr cache)'
          : 'Add a character on the Characters tab first.')
      ),
      characters.length ? h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        dropCharSel,
        dropPoolBtn,
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', cursor: 'pointer', color: uploadNsfw ? 'var(--bad)' : 'var(--muted)' } }, dropNsfwCb, 'NSFW')
      ) : null
    );
    ['dragover', 'dragleave', 'drop'].forEach(function (evName) {
      dropBar.addEventListener(evName, function (e) {
        if (evName === 'dragleave') {
          if (!dropBar.contains(e.relatedTarget)) dropBar.classList.remove('is-over');
          return;
        }
        e.preventDefault();
        dropBar.classList.toggle('is-over', evName === 'dragover' && !busyUpload);
        if (evName === 'drop' && e.dataTransfer && e.dataTransfer.files) {
          void uploadGalleryBatch(e.dataTransfer.files);
        }
      });
    });
    wrap.appendChild(dropBar);

    var items = filteredGallery();
    if (!items.length) {
      wrap.appendChild(h('p', { className: 'studio-empty' },
        galleryImages.length
          ? 'No gallery images match the active filters.'
          : (characters.length ? 'No gallery images yet. Drop images above or click Add Images.' : 'No characters exist for this story yet.')
      ));
      return wrap;
    }

    var grid = h('div', { className: 'gallery-masonry' });
    items.forEach(function (img) {
      var pub = isImagePublished(img);
      var nsfw = isImageNsfw(img);
      var url = safeUrl(img.image_url);
      var thumb = h('div', {
        className: 'gallery-thumb',
        style: { cursor: url ? 'pointer' : 'default' },
        onClick: function () { if (url) openImagePreviewModal(url, img.caption || characterName(img.character_id, img)); }
      },
        url
          ? h('img', { src: url, alt: img.caption || characterName(img.character_id, img), loading: 'lazy', decoding: 'async' })
          : h('div', { className: 'gallery-thumb-art' }, 'Image unavailable'),
        h('span', { className: 'gallery-idx-chip' }, '#' + (Number.isFinite(img.sort_order) ? img.sort_order : 0)),
        nsfw ? h('div', {
          style: {
            position: 'absolute',
            top: '8px',
            right: '8px',
            padding: '2px 6px',
            borderRadius: 'var(--r-xs)',
            background: 'rgba(127, 29, 29, 0.9)',
            color: '#fecaca',
            font: '700 10px/1 var(--mono)'
          }
        }, 'NSFW') : null
      );

      var capInput = h('input', {
        type: 'text',
        className: 'studio-input',
        value: img.caption || '',
        placeholder: 'Caption…',
        'aria-label': 'Image caption',
        style: { minHeight: '30px', padding: '4px 8px', fontSize: '12px' }
      });
      capInput.addEventListener('change', async function () {
        var next = capInput.value.trim();
        if (next === (img.caption || '')) return;
        try {
          await db().saveGalleryImage(img.id, { caption: next });
          img.caption = next;
          ui().toast('Caption saved.', 'success', 1600);
        } catch (err) {
          capInput.value = img.caption || '';
          ui().toast((err && err.message) || 'Could not update caption.', 'error');
        }
      });

      var sortInput = h('input', {
        type: 'number',
        className: 'studio-input',
        value: String(Number.isFinite(img.sort_order) ? img.sort_order : 0),
        'aria-label': 'Sort order',
        style: { width: '58px', minHeight: '28px', padding: '3px 6px', fontSize: '11.5px', fontFamily: 'var(--mono)' }
      });
      sortInput.addEventListener('change', async function () {
        var next = parseInt(sortInput.value, 10) || 0;
        try {
          await db().saveGalleryImage(img.id, { sort_order: next });
          img.sort_order = next;
          ui().toast('Sort order updated.', 'success', 1500);
          render();
        } catch (err) {
          sortInput.value = String(img.sort_order || 0);
          ui().toast((err && err.message) || 'Could not update sort order.', 'error');
        }
      });

      var rowCharSel = h('select', {
        className: 'studio-select',
        'aria-label': 'Assigned character',
        style: { minHeight: '28px', padding: '3px 6px', fontSize: '11.5px', flex: '1', minWidth: '0' }
      });
      allCharacters.forEach(function (c) {
        var opt = h('option', { value: c.id }, c.name);
        if (c.id === img.character_id) opt.selected = true;
        rowCharSel.appendChild(opt);
      });
      rowCharSel.addEventListener('change', async function () {
        var nextId = rowCharSel.value;
        try {
          await db().saveGalleryImage(img.id, { character_id: nextId });
          img.character_id = nextId;
          var found = allCharacters.find(function (c) { return c.id === nextId; });
          if (found) img.characters = { id: found.id, name: found.name, story_id: found.story_id };
          ui().toast('Character updated.', 'success', 1600);
          render();
        } catch (err) {
          rowCharSel.value = img.character_id;
          ui().toast((err && err.message) || 'Could not reassign character.', 'error');
        }
      });

      var tagLine = h('div', { className: 'gallery-tags-line' });
      var customTags = userTagsOnly(img);
      if (nsfw) {
        tagLine.appendChild(h('span', { className: 'tag-chip is-nsfw' }, 'NSFW'));
      }
      customTags.forEach(function (t) {
        tagLine.appendChild(h('span', { className: 'tag-chip' },
          t,
          h('button', {
            type: 'button',
            'aria-label': 'Remove tag ' + t,
            onClick: async function () {
              var nextTags = normalizeTags(customTags.filter(function (x) { return x !== t; }), nsfw);
              try {
                await db().saveGalleryImage(img.id, { image_tags: nextTags });
                img.image_tags = nextTags;
                allTags = collectAllTags(galleryImages);
                render();
              } catch (err) {
                ui().toast((err && err.message) || 'Could not remove tag.', 'error');
              }
            }
          }, '×')
        ));
      });
      tagLine.appendChild(h('button', {
        type: 'button',
        className: 'tag-chip',
        style: { cursor: 'pointer', background: 'transparent', borderStyle: 'dashed', color: 'var(--muted)' },
        onClick: function () { openGalleryImageModal(img); }
      }, '+ Tag'));

      var foot = h('div', { className: 'gallery-tile-foot' },
        capInput,
        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, rowCharSel, sortInput),
        tagLine,
        h('div', { className: 'gallery-tile-actions' },
          h('button', {
            type: 'button',
            className: 'status-pill',
            dataset: { status: pub ? 'published' : 'draft' },
            style: { border: '0', cursor: 'pointer' },
            title: pub ? 'Click to move to Hidden Pool' : 'Click to publish',
            onClick: async function () {
              try {
                await db().saveGalleryImage(img.id, { is_published: !pub });
                img.is_published = !pub;
                ui().toast(!pub ? 'Published to reader gallery.' : 'Moved to Hidden Pool.', 'success', 1800);
                render();
              } catch (err) {
                ui().toast((err && err.message) || 'Could not toggle visibility.', 'error');
              }
            }
          }, pub ? 'Published' : 'Hidden'),
          h('button', {
            type: 'button',
            className: 'status-pill',
            dataset: { status: nsfw ? 'nsfw' : '' },
            style: { border: '0', cursor: 'pointer' },
            title: 'Toggle NSFW / R18 structural tag',
            onClick: async function () {
              var nextTags = normalizeTags(userTagsOnly(img), !nsfw);
              try {
                await db().saveGalleryImage(img.id, { image_tags: nextTags });
                img.image_tags = nextTags;
                ui().toast(!nsfw ? 'Tagged NSFW / R18.' : 'Removed NSFW / R18 tag.', 'success', 1800);
                render();
              } catch (err) {
                ui().toast((err && err.message) || 'Could not toggle NSFW.', 'error');
              }
            }
          }, nsfw ? 'NSFW' : 'SFW'),
          h('div', { className: 'gallery-tile-icon-pair' },
            h('button', {
              type: 'button',
              className: 'icon-btn',
              title: 'Edit image & tags',
              html: svg('editor', 13),
              onClick: function () { openGalleryImageModal(img); }
            }),
            h('button', {
              type: 'button',
              className: 'icon-btn danger',
              title: 'Delete image',
              html: svg('trash', 13),
              onClick: async function () {
                var ok = await ui().confirm({
                  title: 'Delete gallery image?',
                  message: 'Remove this image from the gallery permanently?',
                  confirmLabel: 'Delete',
                  danger: true
                });
                if (!ok) return;
                try {
                  await db().deleteGalleryImage(img.id);
                  galleryImages = galleryImages.filter(function (x) { return x.id !== img.id; });
                  allTags = collectAllTags(galleryImages);
                  ui().toast('Gallery image deleted.', 'success');
                  render();
                } catch (err) {
                  ui().toast((err && err.message) || 'Delete failed.', 'error');
                }
              }
            })
          )
        )
      );

      grid.appendChild(h('article', { className: 'gallery-tile' }, thumb, foot));
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function renderCharactersTab() {
    var wrap = h('div', { style: { display: 'grid', gap: '14px' } });
    wrap.appendChild(h('div', { className: 'filter-bar' },
      h('div', { className: 'filter-bar-left' }, renderStorySelect(true)),
      h('div', { className: 'filter-bar-right' },
        h('span', { className: 'studio-muted' }, characters.length + ' character' + (characters.length === 1 ? '' : 's'))
      )
    ));
    if (!characters.length) {
      wrap.appendChild(h('p', { className: 'studio-empty' }, 'No characters yet for this selection. Use Add Character to create one.'));
      return wrap;
    }
    var grid = h('div', { className: 'admin-form-grid' });
    characters.forEach(function (c) {
      var imgCount = galleryImages.filter(function (i) { return i.character_id === c.id; }).length;
      var portrait = safeUrl(c.profile_image_url);
      var card = h('article', { className: 'admin-panel' },
        h('div', { style: { display: 'flex', gap: '14px', alignItems: 'flex-start' } },
          h('div', { className: 'reader-avatar lg', style: { width: '68px', height: '84px', borderRadius: 'var(--r-md)' } },
            portrait ? h('img', { src: portrait, alt: c.name }) : (c.name || '?').slice(0, 2).toUpperCase()
          ),
          h('div', { style: { flex: '1', minWidth: '0', display: 'grid', gap: '4px' } },
            h('h2', { style: { fontSize: '15px' } }, c.name || 'Unnamed'),
            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
              c.role_title ? h('span', { className: 'status-pill' }, c.role_title) : null,
              h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, storyTitle(c.story_id) + ' · ' + imgCount + ' img')
            ),
            c.biography ? h('p', { style: { margin: '4px 0 0', fontSize: '12.5px', color: 'var(--text-soft)', lineHeight: '1.5' } }, c.biography.slice(0, 180) + (c.biography.length > 180 ? '…' : '')) : null
          )
        ),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            onClick: function () {
              characterFilter = c.id;
              activeTab = 'gallery';
              render();
            }
          }, 'View gallery'),
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            onClick: function () { openCharacterModal(c); }
          }, 'Edit'),
          h('button', {
            type: 'button',
            className: 'btn danger-ghost sm',
            onClick: function () { void confirmDeleteCharacter(c); }
          }, 'Delete')
        )
      );
      grid.appendChild(card);
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function renderWallpapersTab() {
    var wrap = h('div', { style: { display: 'grid', gap: '14px' } });
    var bgToggle = h('input', { type: 'checkbox' });
    bgToggle.checked = wallpaperPref.enabled && Boolean(wallpaperPref.url);
    bgToggle.addEventListener('change', function () {
      var fallback = wallpapers[0] && safeUrl(wallpapers[0].image_url);
      if (bgToggle.checked && !wallpaperPref.url && fallback) {
        saveWallpaperPref({ enabled: true, id: wallpapers[0].id, url: fallback });
      } else {
        saveWallpaperPref({ enabled: bgToggle.checked, id: wallpaperPref.id, url: wallpaperPref.url });
      }
      render();
    });

    wrap.appendChild(h('div', { className: 'filter-bar' },
      h('div', { className: 'filter-bar-left' }, renderStorySelect(false)),
      h('div', { className: 'filter-bar-right' },
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer', color: 'var(--text-soft)' } },
          bgToggle,
          'Show selected wallpaper as Studio background'
        )
      )
    ));

    var wpInput = h('input', {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp,image/gif',
      multiple: true,
      style: { display: 'none' },
      onChange: function (e) {
        if (e.target.files && e.target.files.length) void uploadWallpaperBatch(e.target.files);
        e.target.value = '';
      }
    });
    var dropBar = h('div', { className: 'gallery-drop-bar' },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
        wpInput,
        h('button', {
          type: 'button',
          className: 'btn sm',
          disabled: busyUpload,
          html: svg('upload', 14) + (busyUpload ? ' Uploading…' : ' Upload Wallpaper WebP'),
          onClick: function () { wpInput.click(); }
        }),
        h('span', null, 'Auto-converts to WebP (3200px) in the backgrounds bucket (1yr cache).')
      )
    );
    ['dragover', 'dragleave', 'drop'].forEach(function (evName) {
      dropBar.addEventListener(evName, function (e) {
        if (evName === 'dragleave') {
          if (!dropBar.contains(e.relatedTarget)) dropBar.classList.remove('is-over');
          return;
        }
        e.preventDefault();
        dropBar.classList.toggle('is-over', evName === 'dragover' && !busyUpload);
        if (evName === 'drop' && e.dataTransfer && e.dataTransfer.files) {
          void uploadWallpaperBatch(e.dataTransfer.files);
        }
      });
    });
    wrap.appendChild(dropBar);

    if (!wallpapers.length) {
      wrap.appendChild(h('p', { className: 'studio-empty' }, 'No wallpapers for this story yet. Drop an image above or click Add Wallpaper.'));
      return wrap;
    }

    var grid = h('div', { className: 'admin-form-grid' });
    wallpapers.forEach(function (wp) {
      var url = safeUrl(wp.image_url);
      var isBg = wallpaperPref.enabled && wallpaperPref.id === wp.id;
      var wpLabelInput = h('input', {
        type: 'text',
        className: 'studio-input',
        value: wp.label || '',
        placeholder: 'Wallpaper label…',
        'aria-label': 'Wallpaper label',
        style: { minHeight: '30px', padding: '4px 8px', fontSize: '12.5px', flex: '1', minWidth: '0' }
      });
      wpLabelInput.addEventListener('change', async function () {
        var next = wpLabelInput.value.trim();
        if (next === (wp.label || '')) return;
        try {
          await db().saveStoryWallpaper(wp.id, { label: next });
          wp.label = next;
          ui().toast('Wallpaper label saved.', 'success', 1600);
        } catch (err) {
          wpLabelInput.value = wp.label || '';
          ui().toast((err && err.message) || 'Could not update label.', 'error');
        }
      });
      var wpSortInput = h('input', {
        type: 'number',
        className: 'studio-input',
        value: String(Number.isFinite(wp.sort_order) ? wp.sort_order : 0),
        'aria-label': 'Wallpaper sort order',
        style: { width: '64px', minHeight: '30px', padding: '4px 6px', fontSize: '12px', fontFamily: 'var(--mono)' }
      });
      wpSortInput.addEventListener('change', async function () {
        var next = parseInt(wpSortInput.value, 10) || 0;
        try {
          await db().saveStoryWallpaper(wp.id, { sort_order: next });
          wp.sort_order = next;
          ui().toast('Sort order updated.', 'success', 1600);
          render();
        } catch (err) {
          wpSortInput.value = String(wp.sort_order || 0);
          ui().toast((err && err.message) || 'Could not update sort order.', 'error');
        }
      });
      var card = h('article', { className: 'admin-panel' },
        h('div', {
          className: 'story-preview-box bg',
          style: { height: '164px', width: '100%', cursor: url ? 'pointer' : 'default' },
          onClick: function () { if (url) openImagePreviewModal(url, wp.label || 'Wallpaper'); }
        }, url ? h('img', { src: url, alt: wp.label || 'Wallpaper', loading: 'lazy' }) : 'Image unavailable'),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          wpLabelInput,
          wpSortInput
        ),
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, storyTitle(wp.story_id)),
          isBg ? h('span', { className: 'status-pill', dataset: { status: 'active' } }, 'Studio BG') : null
        ),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            onClick: function () {
              if (isBg) saveWallpaperPref({ enabled: false, id: '', url: '' });
              else saveWallpaperPref({ enabled: true, id: wp.id, url: url });
              render();
            }
          }, isBg ? 'Clear Studio BG' : 'Use as Studio BG'),
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            onClick: function () { openWallpaperModal(wp); }
          }, 'Edit'),
          h('button', {
            type: 'button',
            className: 'btn danger-ghost sm',
            onClick: async function () {
              var ok = await ui().confirm({
                title: 'Delete wallpaper?',
                message: 'Remove "' + (wp.label || 'this wallpaper') + '" from the story?',
                confirmLabel: 'Delete',
                danger: true
              });
              if (!ok) return;
              try {
                await db().deleteStoryWallpaper(wp.id);
                if (wallpaperPref.id === wp.id) saveWallpaperPref({ enabled: false, id: '', url: '' });
                wallpapers = wallpapers.filter(function (x) { return x.id !== wp.id; });
                ui().toast('Wallpaper deleted.', 'success');
                render();
              } catch (err) {
                ui().toast((err && err.message) || 'Delete failed.', 'error');
              }
            }
          }, 'Delete')
        )
      );
      grid.appendChild(card);
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function render(error) {
    if (!mounted || !containerEl) return;
    containerEl.replaceChildren();
    var root = h('div', { className: 'ws-pad' });
    root.appendChild(renderTabs());
    if (error) {
      root.appendChild(h('p', { className: 'studio-empty' }, 'Could not load Gallery & Cast: ' + (error.message || 'Unknown error')));
    } else if (activeTab === 'gallery') {
      root.appendChild(renderGalleryTab());
    } else if (activeTab === 'characters') {
      root.appendChild(renderCharactersTab());
    } else {
      root.appendChild(renderWallpapersTab());
    }
    containerEl.appendChild(root);
  }

  async function mount(container) {
    containerEl = container || document.getElementById('studio-view-root');
    mounted = true;
    loadWallpaperPref();
    setPageTitle('Gallery & Cast');
    if (containerEl) {
      containerEl.hidden = false;
      containerEl.replaceChildren(h('div', { className: 'ws-pad' }, h('p', { className: 'studio-muted' }, 'Loading Gallery & Cast…')));
    }
    await refreshAll();
  }

  function unmount() {
    mounted = false;
    loadToken++;
    clearTimeout(render._gallerySearchTimer);
    if (ui()) ui().closeAllPopovers();
    if (containerEl) containerEl.replaceChildren();
  }

  var view = {
    mount: mount,
    unmount: unmount,
    isDirty: function () { return busyUpload; },
    flush: function () {
      if (busyUpload) {
        ui().toast('Wait for the active image upload to finish before leaving.', 'warn');
        return Promise.resolve(false);
      }
      return Promise.resolve(true);
    }
  };

  window.StudioGalleryView = view;
  if (window.StudioRouter && typeof window.StudioRouter.registerView === 'function') {
    window.StudioRouter.registerView('admin/gallery', view);
  }
}());

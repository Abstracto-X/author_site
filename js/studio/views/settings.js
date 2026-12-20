/* EvilArchives Author Studio — Admin View: Settings & Author Profile
   Route: #/admin/settings
   Includes: Repo identity/appearance (read-only), site_settings.reader_behavior merge save,
   6-card ADMIN_SITE_CONFIG provider flags, opt-in Test Account override, Author Profile editor
   (1024px WebP upload to author bucket), raw site_settings JSON CRUD, Export Legacy Local Drafts. */
(function () {
  'use strict';

  var mounted = false;
  var rootEl = null;
  var loadSeq = 0;

  var viewState = {
    loading: false,
    error: '',
    settings: [],
    testAccount: null,
    testAccountError: '',
    profile: null
  };

  function getSiteConfig() {
    var cfg = window.SUBSCRIPTION_SITE_CONFIG || {};
    var key = cfg.siteKey || 'evilarchives';
    var profile = (cfg.siteProfiles && cfg.siteProfiles[key]) || {};
    return {
      raw: cfg,
      profile: profile,
      identity: Object.assign({}, cfg.identity || {}, profile.identity || {}),
      appearance: Object.assign({}, cfg.appearance || {}, profile.appearance || {}),
      links: Object.assign({}, cfg.links || {}, profile.links || {}),
      writerTestAccount: profile.writerTestAccount || null,
      providers: cfg.providers || {},
      features: cfg.features || {},
      auth: cfg.auth || {}
    };
  }

  async function loadAll() {
    var seq = ++loadSeq;
    viewState.loading = true;
    viewState.error = '';
    viewState.testAccountError = '';
    renderBody();
    try {
      var res = await Promise.all([
        window.StudioDB.listSiteSettings(),
        window.StudioDB.getTestAccountTier().catch(function (err) {
          viewState.testAccountError = err.message || 'Test account override RPC unavailable.';
          return null;
        }),
        (function () {
          var sb = window.StudioDB.getClient();
          var user = window.StudioDB.getUser();
          if (!sb || !user || !user.id) return Promise.resolve(null);
          return window.StudioDB.withWriterDeadline(
            sb.from('profiles').select('id,username,display_name,bio,avatar_url,role').eq('id', user.id).maybeSingle(),
            15000, 'Author profile'
          ).then(function (r) { return r && !r.error ? r.data : null; }).catch(function () { return null; });
        }())
      ]);
      if (seq !== loadSeq || !mounted) return;
      viewState.settings = res[0] || [];
      viewState.testAccount = res[1] || null;
      viewState.profile = res[2] || (window.StudioState && window.StudioState.profile) || null;
    } catch (err) {
      if (seq !== loadSeq || !mounted) return;
      viewState.error = err.message || 'Failed to load settings.';
    } finally {
      if (seq === loadSeq && mounted) {
        viewState.loading = false;
        renderBody();
      }
    }
  }

  function buildIdentityPanel(site) {
    var h = window.StudioUI.h;
    var siteName = site.identity.siteName || site.raw.siteName || 'EvilArchives';
    var tagline = site.identity.siteTagline || site.raw.siteTagline || '';
    var metaDesc = site.identity.metaDescription || site.raw.metaDescription || '';
    return h('div', { className: 'admin-panel' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('h2', null, 'Reader Identity & Appearance'),
        h('span', { className: 'repo-lock-chip', style: { padding: '3px 8px', fontSize: '11px' } }, 'Repository-managed')
      ),
      h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12px' } },
        'Read-only snapshot from siteProfiles in js/subscription/site-config.js. Edit and deploy the repo to change identity or appearance.'
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Site name', h('input', { className: 'studio-input', value: siteName, readonly: true, disabled: true })),
        h('label', { className: 'field-label' }, 'Browser title', h('input', { className: 'studio-input', value: siteName, readonly: true, disabled: true }))
      ),
      h('label', { className: 'field-label' }, 'Tagline', h('input', { className: 'studio-input', value: tagline, readonly: true, disabled: true })),
      metaDesc ? h('label', { className: 'field-label' }, 'Meta description', h('textarea', { className: 'studio-textarea', rows: 2, readonly: true, disabled: true }, metaDesc)) : null,
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('span', { className: 'repo-lock-chip', style: { fontSize: '11px', padding: '4px 9px' } },
          'enableAppBackground: ' + String(site.appearance.enableAppBackground !== false)
        ),
        h('span', { className: 'repo-lock-chip', style: { fontSize: '11px', padding: '4px 9px' } },
          'ornateDialogAfter: Ch. ' + (site.appearance.ornateSystemDialogAfterChapter != null ? site.appearance.ornateSystemDialogAfterChapter : 70)
        )
      )
    );
  }

  function buildBehaviorPanel(site) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var row = viewState.settings.find(function (s) { return s.setting_key === 'reader_behavior'; });
    var rawVal = (row && row.setting_value && typeof row.setting_value === 'object') ? row.setting_value : {};
    var merged = Object.assign({}, rawVal, site.appearance || {});

    var guidesCheck = h('input', { type: 'checkbox', checked: rawVal.enableReaderGuides !== false });
    var extUrlInput = h('input', { type: 'url', className: 'studio-input', value: rawVal.globalExternalUrl || '', placeholder: 'https://…' });
    var noteInput = h('textarea', { className: 'studio-textarea', rows: 3, placeholder: 'Provider/settings display note…' });
    noteInput.value = rawVal.providerNote || 'Provider entitlements are managed by Edge Functions and provider tier mappings.';

    var saveBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      onClick: async function () {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';
        try {
          await window.StudioDB.saveReaderBehavior({
            enableReaderGuides: guidesCheck.checked,
            globalExternalUrl: extUrlInput.value.trim(),
            providerNote: noteInput.value.trim()
          });
          UI.toast('Reader behavior defaults saved.', 'success');
          await loadAll();
        } catch (err) {
          UI.toast(err.message || 'Could not save reader behavior.', 'error');
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save behavior defaults';
        }
      }
    }, 'Save behavior defaults');

    return h('div', { className: 'admin-panel' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('h2', null, 'Subscription Behavior Defaults'),
        h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11px' } }, 'site_settings.reader_behavior')
      ),
      h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer' } },
        guidesCheck,
        'Enable reader guide / onboarding hints'
      ),
      h('label', { className: 'field-label' }, 'Global external fallback URL (optional)', extUrlInput),
      h('label', { className: 'field-label' }, 'Provider display note', noteInput),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', opacity: 0.72 } },
        h('label', { className: 'field-label' }, 'Reader background URL (repo-managed)',
          h('input', { className: 'studio-input', disabled: true, value: merged.appBackgroundUrl || '' })
        ),
        h('label', { className: 'field-label' }, 'Ornate dialogue cutoff (repo-managed)',
          h('input', { className: 'studio-input', disabled: true, value: String(merged.ornateSystemDialogAfterChapter != null ? merged.ornateSystemDialogAfterChapter : 70) })
        )
      ),
      h('div', { style: { display: 'flex', justifyContent: 'flex-end' } }, saveBtn)
    );
  }

  function buildProviderFlagsPanel(site) {
    var h = window.StudioUI.h;
    var cards = [
      { label: 'Patreon Provider', on: Boolean(site.providers.patreon) },
      { label: 'Patreon Connect', on: Boolean(site.features.enablePatreonConnect) },
      { label: 'Boosty Provider', on: Boolean(site.providers.boosty) },
      { label: 'Boosty Discord', on: Boolean(site.features.enableBoostyDiscordConnect) },
      { label: 'Google Sign-in', on: Boolean(site.auth.googleEnabled) },
      { label: 'Access Keys', on: site.features.enableAccessKeys !== false }
    ];

    return h('div', { className: 'admin-panel full-span' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('h2', null, 'Provider Flags (site-config.js)'),
        h('button', {
          type: 'button',
          className: 'btn gold sm',
          onClick: function () { window.StudioRouter.navigate('#/admin/access'); }
        }, 'Open Access & Rolling →')
      ),
      h('div', { className: 'flags-grid' }, cards.map(function (c) {
        return h('div', { className: 'flag-card' },
          h('span', { style: { fontWeight: '600', color: 'var(--text-soft)' } }, c.label),
          h('span', { className: 'status-pill', dataset: { status: c.on ? 'active' : 'archived' } }, c.on ? 'On' : 'Off')
        );
      }))
    );
  }

  function buildTestAccountPanel(site) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var taCfg = site.writerTestAccount;
    var currentSlug = '';
    if (viewState.testAccount) {
      if (typeof viewState.testAccount === 'string') currentSlug = viewState.testAccount;
      else if (typeof viewState.testAccount === 'object') {
        currentSlug = viewState.testAccount.selected_slug || viewState.testAccount.tier_slug || viewState.testAccount.slug || '';
      }
    }

    var options = [{ value: '', label: 'Default (use real entitlements)' }];
    if (taCfg && taCfg.tiers && typeof taCfg.tiers === 'object') {
      Object.keys(taCfg.tiers).forEach(function (slug) {
        options.push({ value: slug, label: taCfg.tiers[slug] + ' (' + slug + ')' });
      });
    } else {
      options.push(
        { value: 'free', label: 'Free (mask paid)' },
        { value: 'resident-licker', label: 'Resident Licker' },
        { value: 'resident-tyrant', label: 'Resident Tyrant' },
        { value: 'resident-nemesis', label: 'Resident Nemesis' },
        { value: 'resident-evil', label: 'Resident Evil' },
        { value: 'webnovel-pass', label: 'Mature Access Pass' }
      );
    }

    var selectEl = h('select', { className: 'studio-select' },
      options.map(function (opt) {
        return h('option', { value: opt.value, selected: currentSlug === opt.value }, opt.label);
      })
    );

    var applyBtn = h('button', {
      type: 'button',
      className: 'btn gold sm',
      disabled: Boolean(viewState.testAccountError),
      onClick: async function () {
        applyBtn.disabled = true;
        try {
          var chosen = selectEl.value || null;
          await window.StudioDB.setTestAccountTier(chosen);
          UI.toast(chosen ? 'Test account overridden to ' + chosen + '.' : 'Test account override cleared.', 'success');
          await loadAll();
        } catch (err) {
          UI.toast(err.message || 'Could not update test account override.', 'error');
        } finally {
          applyBtn.disabled = false;
        }
      }
    }, 'Apply override');

    return h('div', { className: 'admin-panel' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('h2', null, 'Test Account Tier Override'),
        h('span', { className: 'status-pill', dataset: { status: currentSlug ? 'pending' : 'active' } },
          currentSlug ? 'Override: ' + currentSlug : 'Real entitlements'
        )
      ),
      h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12px' } },
        'Opt-in override for the configured test reader (' + ((taCfg && taCfg.label) || 'test account') + '). Does not alter real provider grants.'
      ),
      viewState.testAccountError
        ? h('div', { className: 'warn-banner' }, viewState.testAccountError)
        : h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
            h('div', { style: { flex: 1, minWidth: '180px' } }, selectEl),
            applyBtn
          )
    );
  }

  function buildAuthorProfilePanel() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var p = viewState.profile || {};
    var avatarState = { file: null };

    var nameInput = h('input', { type: 'text', className: 'studio-input', value: p.display_name || '', placeholder: 'Display name' });
    var usernameInput = h('input', { type: 'text', className: 'studio-input', value: p.username || '', placeholder: 'username' });
    var bioInput = h('textarea', { className: 'studio-textarea', rows: 3, placeholder: 'Author bio…' });
    bioInput.value = p.bio || '';
    var avatarUrlInput = h('input', { type: 'url', className: 'studio-input', value: p.avatar_url || '', placeholder: 'https://…' });

    var avatarPreview = h('div', { className: 'reader-avatar lg' },
      p.avatar_url ? h('img', { src: p.avatar_url, alt: '' }) : (p.display_name || 'A').slice(0, 2).toUpperCase()
    );

    var fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', className: 'studio-sr' });
    var fileNote = h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, 'Uploads 1024px WebP to author bucket');
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      avatarState.file = f || null;
      if (f) {
        fileNote.textContent = 'Ready: ' + f.name;
        try {
          avatarPreview.innerHTML = '';
          avatarPreview.appendChild(h('img', { src: URL.createObjectURL(f), alt: '' }));
        } catch (_) {}
      }
    });

    var saveBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      onClick: async function () {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';
        try {
          var finalAvatar = avatarUrlInput.value.trim();
          if (avatarState.file) {
            saveBtn.textContent = 'Uploading avatar…';
            var webp = await UI.convertImageToWebp(avatarState.file, 1024, 0.84);
            var path = window.StudioDB.safeFileBase(avatarState.file.name) + '-' + window.StudioDB.makeUniqueId() + '.' + webp.extension;
            var up = await window.StudioDB.uploadAsset('author', path, webp.blob, { contentType: webp.contentType });
            finalAvatar = up.publicUrl;
          }
          var updated = await window.StudioDB.updateAuthorProfile({
            display_name: nameInput.value.trim(),
            username: usernameInput.value.trim() || null,
            bio: bioInput.value.trim(),
            avatar_url: finalAvatar || null
          });
          viewState.profile = updated;
          if (window.StudioState) window.StudioState.profile = updated;
          UI.toast('Author profile saved.', 'success');
          renderBody();
        } catch (err) {
          UI.toast(err.message || 'Could not save author profile.', 'error');
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save profile';
        }
      }
    }, 'Save profile');

    return h('div', { className: 'admin-panel' },
      h('h2', null, 'Author Profile'),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' } },
        avatarPreview,
        h('label', { className: 'btn ghost sm', style: { cursor: 'pointer' } }, fileInput, 'Upload avatar'),
        fileNote
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Display name', nameInput),
        h('label', { className: 'field-label' }, 'Username', usernameInput)
      ),
      h('label', { className: 'field-label' }, 'Avatar URL', avatarUrlInput),
      h('label', { className: 'field-label' }, 'Bio', bioInput),
      h('div', { style: { display: 'flex', justifyContent: 'flex-end' } }, saveBtn)
    );
  }

  function openSettingModal(row) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var editing = Boolean(row && row.id);
    var keyInput = h('input', {
      type: 'text',
      className: 'studio-input studio-mono',
      value: (row && row.setting_key) || '',
      placeholder: 'custom_setting_key'
    });
    var jsonInput = h('textarea', {
      className: 'json-editor',
      spellcheck: 'false',
      placeholder: '{\n  "example": true\n}'
    });
    jsonInput.value = editing ? JSON.stringify(row.setting_value, null, 2) : '{}';
    var errLine = h('div', { style: { fontSize: '12px', color: 'var(--bad)', minHeight: '16px' } });

    jsonInput.addEventListener('input', function () {
      try {
        JSON.parse(jsonInput.value);
        errLine.textContent = '';
      } catch (e) {
        errLine.textContent = 'Invalid JSON: ' + e.message;
      }
    });

    var body = h('div', { style: { display: 'grid', gap: '10px' } },
      h('div', { className: 'warn-banner' }, 'Identity/appearance keys stored here are ignored by the reader (repo-managed via siteProfiles).'),
      h('label', { className: 'field-label' }, 'Setting key', keyInput),
      h('label', { className: 'field-label' }, 'JSON value', jsonInput),
      errLine
    );

    UI.openModal({
      title: editing ? 'Edit site setting' : 'Add site setting',
      wide: true,
      bodyNode: body,
      focusTarget: editing ? jsonInput : keyInput,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              var k = keyInput.value.trim();
              if (!k) {
                UI.toast('Setting key is required.', 'error');
                return;
              }
              var parsed;
              try {
                parsed = JSON.parse(jsonInput.value);
              } catch (e) {
                errLine.textContent = 'Invalid JSON: ' + e.message;
                UI.toast('Fix JSON syntax before saving.', 'error');
                return;
              }
              try {
                await window.StudioDB.upsertSettingByKey(k, parsed);
                finish(true);
                UI.toast('Setting saved.', 'success');
                await loadAll();
              } catch (err) {
                UI.toast(err.message || 'Could not save setting.', 'error');
              }
            }
          }, 'Save setting');
        }
      ]
    });
  }

  function buildRawSettingsPanel() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    return h('div', { className: 'admin-panel full-span' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('h2', null, 'Raw site_settings JSON (' + viewState.settings.length + ')'),
        h('button', { type: 'button', className: 'btn story sm', onClick: function () { openSettingModal(null); } }, '+ Add setting')
      ),
      viewState.settings.length
        ? h('div', { className: 'table-shell' },
            h('table', { className: 'studio-table' },
              h('thead', null,
                h('tr', null,
                  h('th', null, 'Key'),
                  h('th', null, 'Value'),
                  h('th', { className: 'col-right' }, 'Actions')
                )
              ),
              h('tbody', null, viewState.settings.map(function (s) {
                return h('tr', null,
                  h('td', { className: 'studio-mono', style: { fontWeight: '600', color: 'var(--brand)', whiteSpace: 'nowrap' } }, s.setting_key),
                  h('td', null,
                    h('pre', {
                      style: {
                        margin: 0,
                        maxWidth: '520px',
                        maxHeight: '110px',
                        overflow: 'auto',
                        font: '11.5px/1.45 var(--mono)',
                        color: 'var(--text-soft)'
                      }
                    }, JSON.stringify(s.setting_value, null, 2))
                  ),
                  h('td', { className: 'col-right' },
                    h('div', { style: { display: 'inline-flex', gap: '6px' } },
                      h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { openSettingModal(s); } }, 'Edit'),
                      h('button', {
                        type: 'button',
                        className: 'btn danger-ghost sm',
                        onClick: async function () {
                          var ok = await UI.confirm({
                            title: 'Delete site setting',
                            message: 'Delete setting "' + s.setting_key + '"?',
                            confirmLabel: 'Delete',
                            danger: true
                          });
                          if (!ok) return;
                          try {
                            await window.StudioDB.deleteSiteSetting(s.id);
                            UI.toast('Setting deleted.', 'success');
                            await loadAll();
                          } catch (err) {
                            UI.toast(err.message || 'Could not delete setting.', 'error');
                          }
                        }
                      }, 'Delete')
                    )
                  )
                );
              }))
            )
          )
        : h('div', { className: 'studio-empty' }, 'No site_settings rows found.')
    );
  }

  function exportLegacyDrafts() {
    var UI = window.StudioUI;
    try {
      if (!window.SiteStorage || typeof window.SiteStorage.legacyDrafts !== 'function') {
        UI.toast('Legacy draft storage helper is not available on this page.', 'warn');
        return;
      }
      var backup = window.SiteStorage.legacyDrafts();
      UI.downloadFile('private-legacy-drafts.json', JSON.stringify(backup, null, 2), 'application/json');
      UI.toast('Private legacy draft backup downloaded.', 'success', 4500);
    } catch (err) {
      UI.toast(err.message || 'Could not export legacy drafts.', 'error');
    }
  }

  function renderBody() {
    if (!rootEl) return;
    var slot = rootEl.querySelector('#settings-body-slot');
    if (!slot) return;
    slot.innerHTML = '';
    var h = window.StudioUI.h;
    var site = getSiteConfig();

    if (viewState.error) {
      slot.appendChild(h('div', { className: 'warn-banner', style: { marginBottom: '12px' } }, viewState.error));
    }
    if (viewState.loading && !viewState.settings.length) {
      slot.appendChild(h('div', { className: 'studio-empty' }, 'Loading settings…'));
      return;
    }

    slot.appendChild(h('div', { className: 'admin-form-grid' },
      buildIdentityPanel(site),
      buildBehaviorPanel(site),
      buildProviderFlagsPanel(site),
      buildTestAccountPanel(site),
      buildAuthorProfilePanel(),
      buildRawSettingsPanel()
    ));
  }

  function renderShell() {
    var h = window.StudioUI.h;
    rootEl.innerHTML = '';
    rootEl.appendChild(h('div', { className: 'ws-pad' },
      h('div', { className: 'filter-bar' },
        h('div', { className: 'filter-bar-left' },
          h('span', { className: 'header-meta-inline' }, 'Site defaults, author profile & diagnostics')
        ),
        h('div', { className: 'filter-bar-right' },
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            html: (window.StudioIcons ? window.StudioIcons.svg('download', 14) : '') + '<span>Export legacy local drafts</span>',
            onClick: exportLegacyDrafts
          }),
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            html: (window.StudioIcons ? window.StudioIcons.svg('refresh', 14) : '') + '<span>Refresh</span>',
            onClick: function () { loadAll(); }
          })
        )
      ),
      h('div', { id: 'settings-body-slot' })
    ));
  }

  async function mount(container) {
    mounted = true;
    rootEl = container;
    var titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = 'Settings';
    renderShell();
    await loadAll();
  }

  function unmount() {
    mounted = false;
    rootEl = null;
  }

  if (window.StudioRouter) {
    window.StudioRouter.registerView('admin/settings', {
      mount: mount,
      unmount: unmount
    });
  }
}());

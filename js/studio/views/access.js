/* EvilArchives Author Studio — Admin View: Access & Rolling Policy
   Route: #/admin/access
   Tabs: Rolling Policy | Tiers & Mappings | Access Keys */
(function () {
  'use strict';

  var mounted = false;
  var rootEl = null;
  var loadSeq = 0;

  var viewState = {
    activeTab: 'rolling',
    selectedStoryId: '',
    policy: null,
    policyEnabled: true,
    windowDraft: {},
    discordDraft: {
      grace_seconds: 180,
      announcements_paused: false,
      discord_role_id: '',
      hide_mature_titles_in_discord: false
    },
    testingWebhook: false,
    chapters: [],
    tiers: [],
    mappings: [],
    mappingProviderFilter: 'all',
    keys: [],
    keyStatusFilter: 'all',
    keySearch: '',
    generatedCodeBanner: null,
    loading: false,
    error: ''
  };

  function getSelectableTiers() {
    return (viewState.tiers || []).filter(function (t) {
      return t.is_active !== false && t.slug !== 'webnovel-pass' && (Number(t.tier_rank) || 0) >= 10;
    }).sort(function (a, b) {
      return (Number(b.tier_rank) || 0) - (Number(a.tier_rank) || 0);
    });
  }

  function getTierById(id) {
    return (viewState.tiers || []).find(function (t) { return t.id === id; }) || null;
  }

  function buildLiveDistribution() {
    return (viewState.chapters || [])
      .filter(function (c) { return c.is_published; })
      .slice()
      .sort(function (a, b) {
        var posA = a.reading_position != null ? Number(a.reading_position) : Number(a.chapter_order || 0);
        var posB = b.reading_position != null ? Number(b.reading_position) : Number(b.chapter_order || 0);
        return posB - posA;
      })
      .map(function (ch) {
        var tier = ch.required_tier_id ? getTierById(ch.required_tier_id) : null;
        return {
          chapter: ch,
          tier: tier,
          isFixed: ch.release_behavior === 'fixed_audience',
          status: !tier ? 'free' : (tier.slug === 'webnovel-pass' ? 'pass' : 'gated')
        };
      });
  }

  async function loadAllData() {
    var seq = ++loadSeq;
    viewState.loading = true;
    viewState.error = '';
    renderBody();
    try {
      var stories = (window.StudioState && window.StudioState.stories) || [];
      if (!viewState.selectedStoryId && stories.length) {
        viewState.selectedStoryId = (window.StudioState.getActiveStory() && window.StudioState.getActiveStory().id) || stories[0].id;
      }
      var res = await Promise.all([
        window.StudioDB.listAccessTiers(),
        window.StudioDB.listProviderMappings().catch(function () { return []; }),
        window.StudioDB.listAccessKeys().catch(function () { return []; }),
        viewState.selectedStoryId ? window.StudioDB.getStoryAccessPolicy(viewState.selectedStoryId).catch(function () { return null; }) : Promise.resolve(null),
        viewState.selectedStoryId ? window.StudioDB.listChapters(viewState.selectedStoryId).catch(function () { return []; }) : Promise.resolve([])
      ]);
      if (seq !== loadSeq || !mounted) return;
      viewState.tiers = res[0] || [];
      if (window.StudioState) window.StudioState.tiers = viewState.tiers;
      viewState.mappings = res[1] || [];
      viewState.keys = res[2] || [];
      viewState.policy = res[3] || null;
      viewState.chapters = res[4] || [];
      hydrateWindowDraft();
    } catch (err) {
      if (seq !== loadSeq || !mounted) return;
      viewState.error = err.message || 'Failed to load access configuration.';
    } finally {
      if (seq === loadSeq && mounted) {
        viewState.loading = false;
        renderBody();
      }
    }
  }

  function hydrateWindowDraft() {
    viewState.policyEnabled = viewState.policy ? viewState.policy.enabled !== false : true;
    var rules = (viewState.policy && viewState.policy.rules && typeof viewState.policy.rules === 'object')
      ? viewState.policy.rules
      : {};
    var draft = {};
    var windows = Array.isArray(rules.windows) ? rules.windows : [];
    windows.forEach(function (w) {
      if (w.tier_id) draft[w.tier_id] = Math.max(0, parseInt(w.count, 10) || 0);
    });
    viewState.windowDraft = draft;
    viewState.discordDraft = {
      grace_seconds: rules.grace_seconds != null ? Math.max(0, parseInt(rules.grace_seconds, 10) || 0) : 180,
      announcements_paused: Boolean(rules.announcements_paused),
      discord_role_id: rules.discord_role_id ? String(rules.discord_role_id) : '',
      hide_mature_titles_in_discord: Boolean(rules.hide_mature_titles_in_discord)
    };
  }

  async function reloadStoryPolicy(storyId) {
    viewState.selectedStoryId = storyId;
    if (window.StudioState) window.StudioState.setActiveStoryId(storyId);
    viewState.loading = true;
    renderBody();
    try {
      var res = await Promise.all([
        window.StudioDB.getStoryAccessPolicy(storyId).catch(function () { return null; }),
        window.StudioDB.listChapters(storyId).catch(function () { return []; })
      ]);
      if (!mounted) return;
      viewState.policy = res[0] || null;
      viewState.chapters = res[1] || [];
      hydrateWindowDraft();
    } catch (err) {
      window.StudioUI.toast(err.message || 'Failed to load story policy.', 'error');
    } finally {
      viewState.loading = false;
      renderBody();
    }
  }

  function buildRollingTab() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var stories = (window.StudioState && window.StudioState.stories) || [];
    var selectable = getSelectableTiers();
    var topPaidId = selectable.length ? selectable[0].id : null;
    var distribution = buildLiveDistribution();
    var totalWindow = selectable.reduce(function (sum, t) { return sum + (parseInt(viewState.windowDraft[t.id], 10) || 0); }, 0);

    var storySelect = h('select', {
      className: 'studio-select',
      onChange: function (e) { reloadStoryPolicy(e.target.value); }
    }, stories.map(function (s) {
      return h('option', { value: s.id, selected: s.id === viewState.selectedStoryId }, s.title || s.slug || s.id);
    }));

    var enabledCheckbox = h('input', {
      type: 'checkbox',
      checked: viewState.policyEnabled,
      onChange: function (e) {
        viewState.policyEnabled = e.target.checked;
        renderBody();
      }
    });

    var graceInput = h('input', {
      type: 'number',
      min: '0',
      max: '3600',
      className: 'studio-input',
      value: String(viewState.discordDraft.grace_seconds),
      onChange: function (e) {
        viewState.discordDraft.grace_seconds = Math.max(0, Math.min(3600, parseInt(e.target.value, 10) || 0));
      }
    });
    var pausedCheck = h('input', {
      type: 'checkbox',
      checked: Boolean(viewState.discordDraft.announcements_paused),
      onChange: function (e) {
        viewState.discordDraft.announcements_paused = e.target.checked;
        renderBody();
      }
    });
    var roleIdInput = h('input', {
      type: 'text',
      className: 'studio-input',
      placeholder: 'Leave blank for no role ping (recommended)',
      value: viewState.discordDraft.discord_role_id || '',
      onInput: function (e) { viewState.discordDraft.discord_role_id = e.target.value; }
    });
    var hideMatureCheck = h('input', {
      type: 'checkbox',
      checked: Boolean(viewState.discordDraft.hide_mature_titles_in_discord),
      onChange: function (e) { viewState.discordDraft.hide_mature_titles_in_discord = e.target.checked; }
    });

    var saveBtn = h('button', {
      type: 'button',
      className: 'btn story sm',
      disabled: !viewState.selectedStoryId,
      onClick: async function () {
        var windows = selectable
          .map(function (t) { return { tier_id: t.id, count: Math.max(0, parseInt(viewState.windowDraft[t.id], 10) || 0) }; })
          .filter(function (w) { return w.count > 0; });
        var baseRules = (viewState.policy && viewState.policy.rules && typeof viewState.policy.rules === 'object')
          ? Object.assign({}, viewState.policy.rules)
          : {};
        var mergedRules = Object.assign(baseRules, {
          windows: windows,
          grace_seconds: Math.max(0, parseInt(graceInput.value, 10) || 0),
          announcements_paused: Boolean(pausedCheck.checked),
          discord_role_id: roleIdInput.value.trim() || null,
          hide_mature_titles_in_discord: Boolean(hideMatureCheck.checked)
        });
        try {
          await window.StudioDB.saveStoryAccessPolicy(viewState.selectedStoryId, mergedRules, viewState.policyEnabled);
          UI.toast('Target windows & Discord delivery defaults saved.', 'success');
          await reloadStoryPolicy(viewState.selectedStoryId);
        } catch (err) {
          UI.toast(err.message || 'Could not save policy.', 'error');
        }
      }
    }, 'Save policy & Discord defaults');

    var testWebhookBtn = h('button', {
      type: 'button',
      className: 'btn ghost sm',
      disabled: !viewState.selectedStoryId || viewState.testingWebhook,
      onClick: async function () {
        viewState.testingWebhook = true;
        renderBody();
        try {
          var res = await window.StudioDB.invokeChapterReleaseDispatcher({
            action: 'test_webhook',
            story_id: viewState.selectedStoryId
          });
          if (res && res.ok) {
            UI.toast(res.message || 'Test webhook ping succeeded!', 'success', 4500);
          } else if (res && res.not_deployed) {
            UI.toast(res.message || 'chapter-release-dispatcher Edge Function is not deployed yet.', 'info', 4800);
          } else {
            UI.toast((res && res.message) || 'Webhook test failed.', 'error', 4800);
          }
        } catch (err) {
          UI.toast((err && err.message) || 'Webhook test failed.', 'error');
        } finally {
          viewState.testingWebhook = false;
          if (mounted) renderBody();
        }
      }
    }, viewState.testingWebhook ? 'Testing webhook…' : 'Test webhook');

    var tierRows = selectable.map(function (tier) {
      var val = Math.max(0, parseInt(viewState.windowDraft[tier.id], 10) || 0);
      var pct = totalWindow > 0 ? Math.min(100, Math.round((val / Math.max(totalWindow, 1)) * 100)) : 0;
      var isTopSurplus = tier.id === topPaidId;
      var input = h('input', {
        type: 'number',
        min: '0',
        max: '200',
        className: 'studio-input',
        value: String(val),
        'aria-label': tier.name + ' target window',
        onChange: function (e) {
          viewState.windowDraft[tier.id] = Math.max(0, parseInt(e.target.value, 10) || 0);
          renderBody();
        }
      });
      return h('div', { className: 'tier-window-row' },
        h('div', { className: 'tier-window-top' },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
            h('span', { className: 'tier-badge-btn', dataset: { tier: tier.slug || '' } },
              h('span', { className: 'tier-dot' }),
              tier.name
            ),
            h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11px' } },
              'rank ' + (tier.tier_rank || 0) + (isTopSurplus ? ' · variable surplus' : '')
            )
          ),
          h('div', { className: 'stepper-row' },
            h('button', {
              type: 'button',
              className: 'btn ghost sm',
              'aria-label': 'Decrease ' + tier.name,
              onClick: function () {
                viewState.windowDraft[tier.id] = Math.max(0, val - 1);
                renderBody();
              }
            }, '−'),
            input,
            h('button', {
              type: 'button',
              className: 'btn ghost sm',
              'aria-label': 'Increase ' + tier.name,
              onClick: function () {
                viewState.windowDraft[tier.id] = Math.min(200, val + 1);
                renderBody();
              }
            }, '+')
          )
        ),
        h('div', { className: 'tier-window-bar-track' },
          h('div', { className: 'tier-window-bar-fill', style: { width: pct + '%', background: val > 0 ? 'var(--brand)' : 'transparent' } })
        )
      );
    });

    var rulesPanel = h('div', { className: 'admin-panel' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('h2', null, 'Target Windows & Release Defaults'),
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' } },
          enabledCheckbox,
          'Targets enabled'
        )
      ),
      stories.length
        ? h('label', { className: 'field-label' }, 'Story', storySelect)
        : h('div', { className: 'warn-banner' }, 'No stories found.'),
      h('p', { className: 'studio-muted', style: { margin: 0, fontSize: '12px', lineHeight: '1.5' } },
        'Target counts (e.g. 6 / 3 / 3) are reported in the Writer Tally Strip; they are never silently forced. Top paid tier acts as variable surplus (0+). Daily chapter advances happen in Writer → Chapters → Advance +1.'
      ),
      h('div', { style: { display: 'grid', gap: '12px' } }, tierRows),
      h('div', { className: 'discord-settings-block' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('h3', { style: { margin: 0, fontSize: '13px', fontWeight: '600', color: 'var(--text)' } }, 'Discord & Announcement Defaults'),
          testWebhookBtn
        ),
        viewState.discordDraft.announcements_paused
          ? h('div', { className: 'warn-banner', style: { margin: 0 } }, 'Emergency kill-switch active: automatic Discord announcements are PAUSED for this story. Reader chapter access remains 100% live.')
          : null,
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer', color: viewState.discordDraft.announcements_paused ? 'var(--bad)' : 'var(--text-soft)' } },
          pausedCheck,
          'Pause automatic Discord announcements (emergency kill-switch)'
        ),
        h('div', { style: { display: 'grid', gridTemplateColumns: '140px 1fr', gap: '10px' } },
          h('label', { className: 'field-label' }, 'Grace window (sec)', graceInput),
          h('label', { className: 'field-label' }, 'Optional Discord role ID', roleIdInput)
        ),
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer', color: 'var(--text-soft)' } },
          hideMatureCheck,
          'Hide mature (18+) chapter titles in Discord embeds'
        )
      ),
      h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', paddingTop: '6px' } },
        h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11.5px' } }, 'Target advance total: ' + totalWindow + ' chapters'),
        saveBtn
      )
    );

    var matrixCells = distribution.map(function (entry) {
      var ch = entry.chapter;
      var disp = ch.display_number != null && String(ch.display_number).trim() !== ''
        ? String(ch.display_number)
        : String(ch.chapter_order || ch.reading_position || 0);
      var subLabel = (entry.tier ? entry.tier.name : 'Public') + (entry.isFixed ? ' · Fixed' : '');
      var borderCol = ch.is_nsfw
        ? 'rgba(240, 113, 120, 0.36)'
        : entry.tier ? 'rgba(233, 198, 108, 0.30)' : 'var(--line)';
      return h('div', {
        className: 'rolling-matrix-cell',
        style: { borderColor: borderCol },
        title: '#' + (ch.reading_position || '?') + ' · ' + (ch.title || '')
      },
        h('strong', null, 'Ch. ' + disp),
        h('span', {
          style: { color: ch.is_nsfw ? 'var(--bad)' : entry.tier ? 'var(--brand)' : 'var(--good)' }
        }, subLabel)
      );
    });

    var matrixPanel = h('div', { className: 'admin-panel' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('h2', null, 'Current Live Chapter Distribution'),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11.5px' } }, distribution.length + ' published'),
          h('button', {
            type: 'button', className: 'btn ghost sm',
            onClick: function () { window.StudioRouter.navigate('#/writer/chapters'); }
          }, 'Open Writer → Chapters')
        )
      ),
      distribution.length
        ? h('div', { className: 'rolling-matrix', style: { maxHeight: '460px', overflowY: 'auto' } }, matrixCells)
        : h('div', { className: 'studio-empty', style: { padding: '24px 12px' } }, 'No published chapters found for this story.')
    );

    return h('div', { className: 'admin-form-grid' }, rulesPanel, matrixPanel);
  }

  function openTierModal(tier) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var editing = Boolean(tier && tier.id);
    var nameInput = h('input', { type: 'text', className: 'studio-input', value: (tier && tier.name) || '', placeholder: 'Resident Tyrant' });
    var slugInput = h('input', { type: 'text', className: 'studio-input', value: (tier && tier.slug) || '', placeholder: 'resident-tyrant' });
    var rankInput = h('input', { type: 'number', className: 'studio-input', value: String((tier && tier.tier_rank) || 0) });
    var descInput = h('textarea', { className: 'studio-textarea', rows: 2, placeholder: 'Optional description…' });
    descInput.value = (tier && tier.description) || '';
    var activeInput = h('input', { type: 'checkbox', checked: !tier || tier.is_active !== false });

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Name', nameInput),
        h('label', { className: 'field-label' }, 'Slug', slugInput)
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '140px 1fr', gap: '10px', alignItems: 'end' } },
        h('label', { className: 'field-label' }, 'Tier rank', rankInput),
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', minHeight: '36px', cursor: 'pointer' } }, activeInput, 'Active tier')
      ),
      h('label', { className: 'field-label' }, 'Description', descInput)
    );

    UI.openModal({
      title: editing ? 'Edit access tier' : 'Create access tier',
      bodyNode: body,
      focusTarget: nameInput,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              var name = nameInput.value.trim();
              var slug = slugInput.value.trim() || UI.slugify(name);
              if (!name || !slug) {
                UI.toast('Tier name and slug are required.', 'error');
                return;
              }
              try {
                await window.StudioDB.saveAccessTier(editing ? tier.id : null, {
                  name: name,
                  slug: slug,
                  description: descInput.value.trim(),
                  tier_rank: parseInt(rankInput.value, 10) || 0,
                  is_active: activeInput.checked
                });
                finish(true);
                UI.toast('Access tier saved.', 'success');
                await loadAllData();
              } catch (err) {
                UI.toast(err.message || 'Could not save tier.', 'error');
              }
            }
          }, 'Save tier');
        }
      ]
    });
  }

  function openMappingModal(mapping) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var editing = Boolean(mapping && mapping.id);
    var tierOptions = (viewState.tiers || []).filter(function (t) { return t.slug !== 'webnovel-pass'; });
    if (!tierOptions.length) {
      UI.toast('Create an access tier first.', 'error');
      return;
    }

    var providerSelect = h('select', { className: 'studio-select' },
      ['patreon', 'boosty_discord', 'kofi', 'paypal', 'discord', 'manual'].map(function (p) {
        return h('option', { value: p, selected: (mapping && mapping.provider || 'patreon') === p }, p);
      })
    );
    var extIdInput = h('input', { type: 'text', className: 'studio-input', value: (mapping && mapping.provider_tier_id) || '', placeholder: 'Patreon tier ID or Discord role ID' });
    var extLabelInput = h('input', { type: 'text', className: 'studio-input', value: (mapping && mapping.provider_tier_label) || '', placeholder: 'e.g. Resident Tyrant' });
    var tierSelect = h('select', { className: 'studio-select' },
      tierOptions.map(function (t) {
        return h('option', { value: t.id, selected: mapping && mapping.tier_id === t.id }, t.name + ' (rank ' + (t.tier_rank || 0) + ')');
      })
    );
    var priceNoteInput = h('input', {
      type: 'text',
      className: 'studio-input',
      value: (mapping && mapping.metadata && mapping.metadata.price_label) || '',
      placeholder: 'Optional price note, e.g. $10/mo'
    });
    var activeInput = h('input', { type: 'checkbox', checked: !mapping || mapping.is_active !== false });

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Provider', providerSelect),
        h('label', { className: 'field-label' }, 'Internal tier', tierSelect)
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Provider Tier / Role ID', extIdInput),
        h('label', { className: 'field-label' }, 'Provider label', extLabelInput)
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', alignItems: 'end' } },
        h('label', { className: 'field-label' }, 'Price note (metadata)', priceNoteInput),
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', minHeight: '36px', cursor: 'pointer' } }, activeInput, 'Mapping active')
      )
    );

    UI.openModal({
      title: editing ? 'Edit provider mapping' : 'Add provider mapping',
      bodyNode: body,
      focusTarget: extIdInput,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              var extId = extIdInput.value.trim();
              if (!extId) {
                UI.toast('Provider tier/role ID is required.', 'error');
                return;
              }
              var baseMeta = (mapping && mapping.metadata && typeof mapping.metadata === 'object') ? Object.assign({}, mapping.metadata) : {};
              var priceNote = priceNoteInput.value.trim();
              if (priceNote) baseMeta.price_label = priceNote;
              else delete baseMeta.price_label;
              try {
                await window.StudioDB.saveProviderMapping(editing ? mapping.id : null, {
                  provider: providerSelect.value,
                  provider_tier_id: extId,
                  provider_tier_label: extLabelInput.value.trim() || null,
                  tier_id: tierSelect.value,
                  is_active: activeInput.checked,
                  metadata: baseMeta
                });
                finish(true);
                UI.toast('Provider mapping saved.', 'success');
                await loadAllData();
              } catch (err) {
                UI.toast(err.message || 'Could not save provider mapping.', 'error');
              }
            }
          }, 'Save mapping');
        }
      ]
    });
  }

  function buildTiersTab() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var filteredMappings = viewState.mappings.filter(function (m) {
      return viewState.mappingProviderFilter === 'all' || m.provider === viewState.mappingProviderFilter;
    });

    var tiersPanel = h('div', { className: 'admin-panel full-span' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('h2', null, 'Internal Access Tiers (' + viewState.tiers.length + ')'),
        h('button', { type: 'button', className: 'btn story sm', onClick: function () { openTierModal(null); } }, '+ New tier')
      ),
      viewState.tiers.length
        ? h('div', { className: 'table-shell' },
            h('table', { className: 'studio-table' },
              h('thead', null,
                h('tr', null,
                  h('th', null, 'Tier'),
                  h('th', null, 'Slug'),
                  h('th', { className: 'col-right' }, 'Rank'),
                  h('th', null, 'Status'),
                  h('th', { className: 'col-right' }, 'Actions')
                )
              ),
              h('tbody', null, viewState.tiers.map(function (t) {
                return h('tr', null,
                  h('td', null,
                    h('span', { className: 'tier-badge-btn', dataset: { tier: t.slug || '' } },
                      h('span', { className: 'tier-dot' }),
                      t.name
                    )
                  ),
                  h('td', { className: 'studio-mono studio-muted', style: { fontSize: '12px' } }, t.slug),
                  h('td', { className: 'col-num col-right' }, String(t.tier_rank || 0)),
                  h('td', null,
                    h('span', { className: 'status-pill', dataset: { status: t.is_active !== false ? 'active' : 'archived' } },
                      t.is_active !== false ? 'Active' : 'Inactive'
                    )
                  ),
                  h('td', { className: 'col-right' },
                    h('div', { style: { display: 'inline-flex', gap: '6px' } },
                      h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { openTierModal(t); } }, 'Edit'),
                      h('button', {
                        type: 'button',
                        className: 'btn danger-ghost sm',
                        onClick: async function () {
                          var ok = await UI.confirm({
                            title: 'Delete access tier',
                            message: 'Delete "' + t.name + '"? Chapters or entitlements referencing this tier may be affected.',
                            confirmLabel: 'Delete tier',
                            danger: true
                          });
                          if (!ok) return;
                          try {
                            await window.StudioDB.deleteAccessTier(t.id);
                            UI.toast('Tier deleted.', 'success');
                            await loadAllData();
                          } catch (err) {
                            UI.toast(err.message || 'Could not delete tier.', 'error');
                          }
                        }
                      }, 'Delete')
                    )
                  )
                );
              }))
            )
          )
        : h('div', { className: 'studio-empty' }, 'No access tiers configured yet.')
    );

    var mappingsPanel = h('div', { className: 'admin-panel full-span' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
          h('h2', null, 'Provider Tier Mappings (' + filteredMappings.length + ')'),
          h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Filter mappings by provider' },
            [
              { k: 'all', l: 'All' },
              { k: 'patreon', l: 'Patreon' },
              { k: 'boosty_discord', l: 'Boosty / Discord' }
            ].map(function (item) {
              return h('button', {
                type: 'button',
                className: viewState.mappingProviderFilter === item.k ? 'is-active' : '',
                onClick: function () {
                  viewState.mappingProviderFilter = item.k;
                  renderBody();
                }
              }, item.l);
            })
          )
        ),
        h('button', { type: 'button', className: 'btn gold sm', onClick: function () { openMappingModal(null); } }, '+ Add mapping')
      ),
      filteredMappings.length
        ? h('div', { className: 'table-shell' },
            h('table', { className: 'studio-table' },
              h('thead', null,
                h('tr', null,
                  h('th', null, 'Provider'),
                  h('th', null, 'External Tier / Role ID'),
                  h('th', null, 'Label / Price'),
                  h('th', null, 'Internal Tier'),
                  h('th', { className: 'col-right' }, 'Rank'),
                  h('th', null, 'Status'),
                  h('th', { className: 'col-right' }, 'Actions')
                )
              ),
              h('tbody', null, filteredMappings.map(function (m) {
                var tier = m.reader_access_tiers || getTierById(m.tier_id);
                var priceLabel = m.metadata && m.metadata.price_label ? m.metadata.price_label : '';
                return h('tr', null,
                  h('td', null, h('span', { className: 'provider-pill', dataset: { provider: m.provider } }, m.provider)),
                  h('td', { className: 'studio-mono', style: { fontSize: '12px' } }, m.provider_tier_id),
                  h('td', null,
                    h('span', null, m.provider_tier_label || '—'),
                    priceLabel ? h('span', { className: 'studio-muted', style: { marginLeft: '6px', fontSize: '11.5px' } }, priceLabel) : null
                  ),
                  h('td', null,
                    tier
                      ? h('span', { className: 'tier-badge-btn', dataset: { tier: tier.slug || '' } },
                          h('span', { className: 'tier-dot' }),
                          tier.name
                        )
                      : h('span', { className: 'studio-muted' }, m.tier_id)
                  ),
                  h('td', { className: 'col-num col-right' }, tier ? String(tier.tier_rank || 0) : '—'),
                  h('td', null,
                    h('button', {
                      type: 'button',
                      className: 'status-pill',
                      dataset: { status: m.is_active !== false ? 'active' : 'archived' },
                      style: { border: '0', cursor: 'pointer' },
                      title: 'Click to toggle active status',
                      onClick: async function () {
                        try {
                          await window.StudioDB.saveProviderMapping(m.id, {
                            provider: m.provider,
                            provider_tier_id: m.provider_tier_id,
                            provider_tier_label: m.provider_tier_label,
                            tier_id: m.tier_id,
                            is_active: m.is_active === false
                          });
                          UI.toast('Mapping ' + (m.is_active === false ? 'activated' : 'paused') + '.', 'success');
                          await loadAllData();
                        } catch (err) {
                          UI.toast(err.message || 'Could not update mapping.', 'error');
                        }
                      }
                    }, m.is_active !== false ? 'Active' : 'Paused')
                  ),
                  h('td', { className: 'col-right' },
                    h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { openMappingModal(m); } }, 'Edit')
                  )
                );
              }))
            )
          )
        : h('div', { className: 'studio-empty' }, 'No provider mappings found for this filter.')
    );

    return h('div', { className: 'admin-form-grid' }, tiersPanel, mappingsPanel);
  }

  function openGenerateKeyModal() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var tiers = (viewState.tiers || []).filter(function (t) { return t.is_active !== false; });
    if (!tiers.length) {
      UI.toast('Create an access tier first.', 'error');
      return;
    }

    var tierSelect = h('select', { className: 'studio-select' },
      tiers.map(function (t) {
        return h('option', { value: t.id, selected: t.slug === 'webnovel-pass' }, t.name + ' (rank ' + (t.tier_rank || 0) + ')');
      })
    );
    var labelInput = h('input', { type: 'text', className: 'studio-input', value: 'Webnovel lifetime', placeholder: 'Reviewer / Webnovel pass' });
    var campaignInput = h('input', { type: 'text', className: 'studio-input', value: 'Webnovel', placeholder: 'Campaign name' });
    var maxUsesInput = h('input', { type: 'number', min: '1', className: 'studio-input', value: '1' });
    var durationInput = h('input', { type: 'number', min: '1', className: 'studio-input', placeholder: 'Blank = lifetime' });
    var validUntilInput = h('input', { type: 'datetime-local', className: 'studio-input' });

    var body = h('div', { style: { display: 'grid', gap: '12px' } },
      h('div', { className: 'warn-banner' }, 'Generates a 2-word code hashed with SHA-256 (up to 4 collision retries). The plaintext code is shown once after creation.'),
      h('label', { className: 'field-label' }, 'Tier', tierSelect),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Label', labelInput),
        h('label', { className: 'field-label' }, 'Campaign', campaignInput)
      ),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Max uses', maxUsesInput),
        h('label', { className: 'field-label' }, 'Grant duration (days)', durationInput)
      ),
      h('label', { className: 'field-label' }, 'Key expires at (optional)', validUntilInput)
    );

    UI.openModal({
      title: 'Generate 2-word access key',
      bodyNode: body,
      buttons: [
        function (finish) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { finish(false); } }, 'Cancel'); },
        function (finish) {
          return h('button', {
            type: 'button',
            className: 'btn story sm',
            onClick: async function () {
              var btn = this;
              btn.disabled = true;
              btn.textContent = 'Generating…';
              try {
                var duration = durationInput.value.trim() ? parseInt(durationInput.value, 10) : null;
                var validUntil = validUntilInput.value ? new Date(validUntilInput.value).toISOString() : null;
                var out = await window.StudioDB.createTwoWordAccessKey({
                  tier_id: tierSelect.value,
                  label: labelInput.value.trim() || 'Access key',
                  campaign: campaignInput.value.trim() || null,
                  max_uses: Math.max(1, parseInt(maxUsesInput.value, 10) || 1),
                  entitlement_duration_days: duration,
                  valid_until: validUntil
                });
                var tierObj = getTierById(tierSelect.value);
                viewState.generatedCodeBanner = {
                  code: out.code,
                  prefix: out.key && out.key.key_prefix || out.code.slice(0, 4).toUpperCase(),
                  tierName: tierObj ? tierObj.name : 'Selected tier',
                  label: labelInput.value.trim() || 'Access key'
                };
                finish(true);
                UI.toast('Access key created. Copy the plaintext code now.', 'success', 5500);
                await loadAllData();
              } catch (err) {
                btn.disabled = false;
                btn.textContent = 'Generate key';
                UI.toast(err.message || 'Could not generate access key.', 'error');
              }
            }
          }, 'Generate key');
        }
      ]
    });
  }

  function buildKeysTab() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var q = viewState.keySearch.trim().toLowerCase();
    var filtered = viewState.keys.filter(function (k) {
      if (viewState.keyStatusFilter === 'active' && k.status !== 'active') return false;
      if (viewState.keyStatusFilter === 'revoked' && k.status !== 'revoked') return false;
      if (q) {
        var hay = [k.key_prefix, k.label, k.campaign, k.reader_access_tiers && k.reader_access_tiers.name].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    var banner = null;
    if (viewState.generatedCodeBanner) {
      var gb = viewState.generatedCodeBanner;
      banner = h('div', {
        className: 'admin-panel full-span',
        style: { borderColor: 'var(--brand-border)', background: 'var(--brand-soft)' }
      },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' } },
          h('div', { style: { display: 'grid', gap: '3px' } },
            h('strong', { style: { color: 'var(--brand)', fontSize: '12.5px' } }, 'Copy this code now — shown once (only SHA-256 hash is stored)'),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
              h('span', { className: 'studio-mono', style: { fontSize: '20px', fontWeight: '700', color: 'var(--text)', letterSpacing: '0.02em' } }, gb.code),
              h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, gb.tierName + ' · ' + gb.label)
            )
          ),
          h('div', { style: { display: 'flex', gap: '8px' } },
            h('button', {
              type: 'button',
              className: 'btn story sm',
              onClick: async function () {
                await UI.copyToClipboard(gb.code);
                UI.toast('Plaintext key copied to clipboard.', 'success');
              }
            }, 'Copy code'),
            h('button', {
              type: 'button',
              className: 'btn ghost sm',
              onClick: function () {
                viewState.generatedCodeBanner = null;
                renderBody();
              }
            }, 'Dismiss')
          )
        )
      );
    }

    var toolbar = h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
        h('div', { className: 'studio-seg compact', role: 'group', 'aria-label': 'Filter keys' },
          ['all', 'active', 'revoked'].map(function (st) {
            return h('button', {
              type: 'button',
              className: viewState.keyStatusFilter === st ? 'is-active' : '',
              onClick: function () {
                viewState.keyStatusFilter = st;
                renderBody();
              }
            }, st === 'all' ? 'All' : st === 'active' ? 'Active' : 'Revoked');
          })
        ),
        h('div', { className: 'search-input-wrap' },
          h('span', { html: window.StudioIcons ? window.StudioIcons.svg('search', 14) : '', style: { display: 'contents' } }),
          h('input', {
            type: 'search',
            placeholder: 'Filter prefix, label, campaign…',
            value: viewState.keySearch,
            onInput: function (e) {
              viewState.keySearch = e.target.value;
              renderBody();
            }
          })
        )
      ),
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('button', {
          type: 'button',
          className: 'btn ghost sm',
          onClick: function () { window.StudioRouter.navigate('#/admin/readers'); }
        }, 'Grant manually in Readers →'),
        h('button', { type: 'button', className: 'btn story sm', onClick: openGenerateKeyModal }, '+ Generate 2-word key')
      )
    );

    var table = filtered.length
      ? h('div', { className: 'table-shell' },
          h('table', { className: 'studio-table' },
            h('thead', null,
              h('tr', null,
                h('th', null, 'Prefix'),
                h('th', null, 'Tier'),
                h('th', null, 'Label / Campaign'),
                h('th', null, 'Redemptions'),
                h('th', null, 'Duration / Expiry'),
                h('th', null, 'Status'),
                h('th', { className: 'col-right' }, 'Actions')
              )
            ),
            h('tbody', null, filtered.map(function (k) {
              var tier = k.reader_access_tiers || getTierById(k.tier_id);
              var uses = Number(k.uses_count) || 0;
              var max = Math.max(1, Number(k.max_uses) || 1);
              var pct = Math.min(100, Math.round((uses / max) * 100));
              return h('tr', null,
                h('td', { className: 'studio-mono', style: { fontWeight: '600', color: 'var(--brand)' } }, (k.key_prefix || 'KEY') + '••••'),
                h('td', null,
                  tier
                    ? h('span', { className: 'tier-badge-btn', dataset: { tier: tier.slug || '' } },
                        h('span', { className: 'tier-dot' }),
                        tier.name
                      )
                    : '—'
                ),
                h('td', null,
                  h('div', { style: { fontWeight: '600', fontSize: '12.5px' } }, k.label || 'Access key'),
                  k.campaign ? h('div', { className: 'studio-muted', style: { fontSize: '11.5px' } }, k.campaign) : null
                ),
                h('td', null,
                  h('div', { className: 'studio-mono', style: { fontSize: '12px' } }, uses + ' / ' + max),
                  h('div', { className: 'usage-bar-track' },
                    h('div', { className: 'usage-bar-fill', style: { width: pct + '%' } })
                  )
                ),
                h('td', { className: 'col-date' },
                  (k.entitlement_duration_days ? k.entitlement_duration_days + 'd grant' : 'Lifetime') +
                  (k.valid_until ? ' · Exp ' + UI.formatDate(k.valid_until) : '')
                ),
                h('td', null,
                  h('span', { className: 'status-pill', dataset: { status: k.status || 'active' } }, k.status || 'active')
                ),
                h('td', { className: 'col-right' },
                  k.status === 'active'
                    ? h('button', {
                        type: 'button',
                        className: 'btn danger-ghost sm',
                        onClick: async function () {
                          var ok = await UI.confirm({
                            title: 'Revoke access key',
                            message: 'Revoke key ' + (k.key_prefix || '') + '•••• (' + (k.label || 'Access key') + ')? Future redemptions will be blocked.',
                            confirmLabel: 'Revoke key',
                            danger: true
                          });
                          if (!ok) return;
                          try {
                            await window.StudioDB.revokeAccessKey(k.id);
                            UI.toast('Access key revoked.', 'success');
                            await loadAllData();
                          } catch (err) {
                            UI.toast(err.message || 'Could not revoke key.', 'error');
                          }
                        }
                      }, 'Revoke')
                    : h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, '—')
                )
              );
            }))
          )
        )
      : h('div', { className: 'studio-empty' }, 'No access keys match the current filter.');

    return h('div', { style: { display: 'grid', gap: '16px' } }, banner, h('div', null, toolbar, table));
  }

  function renderBody() {
    if (!rootEl) return;
    var slot = rootEl.querySelector('#access-body-slot');
    var seg = rootEl.querySelector('#access-tab-seg');
    if (seg) {
      seg.querySelectorAll('button[data-tab]').forEach(function (btn) {
        var active = btn.dataset.tab === viewState.activeTab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });
    }
    if (!slot) return;
    slot.innerHTML = '';
    var h = window.StudioUI.h;
    if (viewState.error) {
      slot.appendChild(h('div', { className: 'warn-banner', style: { marginBottom: '14px' } }, viewState.error));
    }
    if (viewState.loading && !viewState.tiers.length) {
      slot.appendChild(h('div', { className: 'studio-empty' }, 'Loading access settings…'));
      return;
    }
    if (viewState.activeTab === 'tiers') slot.appendChild(buildTiersTab());
    else if (viewState.activeTab === 'keys') slot.appendChild(buildKeysTab());
    else slot.appendChild(buildRollingTab());
  }

  function renderShell() {
    var h = window.StudioUI.h;
    rootEl.innerHTML = '';
    var seg = h('div', { id: 'access-tab-seg', className: 'studio-seg', role: 'tablist', 'aria-label': 'Access sections' },
      [
        { key: 'rolling', label: 'Rolling Policy' },
        { key: 'tiers', label: 'Tiers & Mappings' },
        { key: 'keys', label: 'Access Keys' }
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

    rootEl.appendChild(h('div', { className: 'ws-pad' },
      h('div', { className: 'filter-bar' },
        h('div', { className: 'filter-bar-left' },
          seg
        ),
        h('div', { className: 'filter-bar-right' },
          h('button', {
            type: 'button',
            className: 'btn ghost sm',
            html: (window.StudioIcons ? window.StudioIcons.svg('refresh', 14) : '') + '<span>Refresh</span>',
            onClick: function () { loadAllData(); }
          })
        )
      ),
      h('div', { id: 'access-body-slot' })
    ));
  }

  async function mount(container, route) {
    mounted = true;
    rootEl = container;
    var titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = 'Access & Rolling';
    if (route && route.subroute && ['rolling', 'tiers', 'keys'].includes(route.subroute)) {
      viewState.activeTab = route.subroute;
    }
    renderShell();
    await loadAllData();
  }

  function unmount() {
    mounted = false;
    rootEl = null;
  }

  if (window.StudioRouter) {
    window.StudioRouter.registerView('admin/access', {
      mount: mount,
      unmount: unmount
    });
  }
}());

/* EvilArchives Author Studio — Admin View: Readers CRM & 480px Dossier Slide-Over
   Route: #/admin/readers and #/admin/readers/<reader_uuid>
   Note: public.profiles has NO email column (id, username, display_name, avatar_url, role, bio).
   Phase 4 Patreon write fence enforced strictly in UI and StudioDB. */
(function () {
  'use strict';

  var UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  var PAGE_STEP = 100;
  var MANUAL_SOURCES = [
    { value: 'manual', label: 'Manual grant' },
    { value: 'gift', label: 'Gift / goodwill' },
    { value: 'support', label: 'Support recovery' },
    { value: 'reviewer', label: 'Reviewer / beta' }
  ];

  var mounted = false;
  var rootEl = null;
  var searchTimer = null;
  var escBound = null;
  var loadSeq = 0;
  var dossierSeq = 0;

  var viewState = {
    query: '',
    tierFilter: 'all',
    providerFilter: 'all',
    limit: PAGE_STEP,
    hasMore: false,
    loading: false,
    error: '',
    profiles: [],
    entitlementsByUser: new Map(),
    connectionsByUser: new Map(),
    dossierReaderId: '',
    dossierTab: 'overview',
    dossierData: null,
    dossierLoading: false,
    dossierError: '',
    showGrantForm: false,
    grantSaving: false,
    lookupOutputs: {}
  };

  function getInitials(name) {
    var clean = String(name || 'R').trim();
    if (!clean) return 'R';
    var parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function formatDisplayName(profile) {
    if (!profile) return 'Unknown reader';
    return profile.display_name || profile.username || (profile.id ? profile.id.slice(0, 8) : 'Reader');
  }

  function renderAvatar(profile, large) {
    var h = window.StudioUI.h;
    var cls = 'reader-avatar' + (large ? ' lg' : '');
    if (profile && profile.avatar_url) {
      var img = h('img', { src: profile.avatar_url, alt: '', loading: 'lazy' });
      img.addEventListener('error', function () {
        img.replaceWith(document.createTextNode(getInitials(formatDisplayName(profile))));
      });
      return h('div', { className: cls }, img);
    }
    return h('div', { className: cls }, getInitials(formatDisplayName(profile)));
  }

  function getTierFromRow(ent) {
    if (!ent) return null;
    if (ent.reader_access_tiers) return ent.reader_access_tiers;
    if (window.StudioState && ent.tier_id) return window.StudioState.getTier(ent.tier_id);
    return null;
  }

  function isEntitlementActive(ent) {
    if (!ent || ent.status !== 'active') return false;
    if (!ent.valid_until) return true;
    var ms = new Date(ent.valid_until).getTime();
    return Number.isNaN(ms) || ms > Date.now();
  }

  function getBestActiveEntitlement(userId) {
    var rows = viewState.entitlementsByUser.get(userId) || [];
    var best = null;
    var bestRank = -1;
    rows.forEach(function (ent) {
      if (!isEntitlementActive(ent)) return;
      var tier = getTierFromRow(ent);
      var rank = tier ? (Number(tier.tier_rank) || 0) : 0;
      if (!best || rank > bestRank) {
        best = ent;
        bestRank = rank;
      }
    });
    return best;
  }

  function getDossierHosts() {
    var backdrop = document.getElementById('dossier-backdrop');
    var dossier = document.getElementById('studio-dossier') || document.getElementById('reader-dossier');
    var host = document.querySelector('.studio-host') || document.body;
    if (!backdrop) {
      backdrop = window.StudioUI.h('div', {
        id: 'dossier-backdrop',
        className: 'dossier-backdrop',
        hidden: true
      });
      host.appendChild(backdrop);
    }
    if (!dossier) {
      dossier = window.StudioUI.h('aside', {
        id: 'studio-dossier',
        className: 'studio-dossier',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': 'Reader dossier',
        hidden: true
      });
      host.appendChild(dossier);
    } else if (!dossier.classList.contains('studio-dossier')) {
      dossier.classList.add('studio-dossier');
    }
    if (!backdrop.dataset.studioBound) {
      backdrop.dataset.studioBound = '1';
      backdrop.addEventListener('click', function () {
        if (mounted) closeDossier(true);
      });
    }
    return { backdrop: backdrop, dossier: dossier };
  }

  function hideDossierHosts() {
    var backdrop = document.getElementById('dossier-backdrop');
    var elA = document.getElementById('studio-dossier');
    var elB = document.getElementById('reader-dossier');
    if (backdrop) backdrop.hidden = true;
    if (elA) elA.hidden = true;
    if (elB) elB.hidden = true;
  }

  function closeDossier(updateHash) {
    viewState.dossierReaderId = '';
    viewState.dossierData = null;
    viewState.dossierError = '';
    viewState.showGrantForm = false;
    if (window.StudioState) window.StudioState.activeDossierReaderId = '';
    hideDossierHosts();
    if (rootEl) {
      rootEl.querySelectorAll('.readers-table tbody tr.is-selected').forEach(function (tr) {
        tr.classList.remove('is-selected');
      });
    }
    if (updateHash && mounted && /^#\/admin\/readers\//i.test(window.location.hash || '')) {
      history.replaceState(null, '', '#/admin/readers');
    }
  }

  function buildAuditTimeline(auditRows) {
    var h = window.StudioUI.h;
    if (!auditRows || !auditRows.length) {
      return h('div', { className: 'studio-empty', style: { padding: '24px 14px' } }, 'No entitlement audit events recorded for this reader.');
    }
    return h('div', { className: 'audit-timeline' },
      auditRows.map(function (row) {
        var meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
        var action = row.action || row.event_type || 'event';
        var parts = [action];
        if (row.provider) parts.push('provider: ' + row.provider);
        if (row.source) parts.push('source: ' + row.source);
        if (row.status) parts.push('status: ' + row.status);
        if (meta.note) parts.push('note: ' + meta.note);
        if (meta.request_id && UUID_RE.test(String(meta.request_id))) parts.push('ref: ' + meta.request_id);
        return h('div', { className: 'audit-event' },
          h('div', { className: 'audit-event-ts' },
            window.StudioUI.formatDate(row.created_at) + ' · ' + window.StudioUI.formatRelativeTime(row.created_at)
          ),
          h('div', { className: 'audit-event-msg' },
            h('strong', { style: { color: 'var(--text)' } }, parts[0]),
            parts.length > 1 ? document.createTextNode(' — ' + parts.slice(1).join(' · ')) : null
          )
        );
      })
    );
  }

  function buildGrantForm(readerId) {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var tiers = (window.StudioState && window.StudioState.tiers || []).filter(function (t) { return t.is_active !== false; });
    if (!tiers.length) {
      return h('div', { className: 'warn-banner' }, 'No active access tiers found. Create a tier in Access & Rolling first.');
    }

    var tierSelect = h('select', { className: 'studio-select' },
      tiers.map(function (t) {
        return h('option', { value: t.id }, t.name + ' (rank ' + (t.tier_rank || 0) + ')');
      })
    );
    var sourceSelect = h('select', { className: 'studio-select' },
      MANUAL_SOURCES.map(function (s) {
        return h('option', { value: s.value }, s.label);
      })
    );
    var expiryInput = h('input', { type: 'datetime-local', className: 'studio-input' });
    var noteInput = h('textarea', {
      className: 'studio-textarea',
      rows: 2,
      placeholder: 'Reason for manual grant (gift, support recovery, beta reviewer)...',
      style: { minHeight: '64px' }
    });

    var submitBtn = h('button', {
      type: 'submit',
      className: 'btn story sm',
      disabled: viewState.grantSaving
    }, viewState.grantSaving ? 'Granting…' : 'Grant access');

    var cancelBtn = h('button', {
      type: 'button',
      className: 'btn ghost sm',
      onClick: function () {
        viewState.showGrantForm = false;
        renderDossier();
      }
    }, 'Cancel');

    var form = h('form', {
      className: 'diag-subcard',
      onSubmit: async function (e) {
        e.preventDefault();
        if (viewState.grantSaving) return;
        viewState.grantSaving = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Granting…';
        try {
          var validUntilIso = expiryInput.value ? new Date(expiryInput.value).toISOString() : null;
          await window.StudioDB.grantEntitlement({
            user_id: readerId,
            tier_id: tierSelect.value,
            source: sourceSelect.value,
            provider: null,
            status: 'active',
            valid_until: validUntilIso,
            metadata: { note: noteInput.value.trim() }
          });
          viewState.showGrantForm = false;
          UI.toast('Manual entitlement granted.', 'success');
          await openDossier(readerId, false);
          loadDirectory();
        } catch (err) {
          UI.toast(err.message || 'Could not grant entitlement.', 'error');
        } finally {
          viewState.grantSaving = false;
        }
      }
    },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
        h('strong', { style: { fontSize: '12.5px', color: 'var(--text)' } }, 'Manual non-Patreon grant'),
        h('span', { className: 'status-pill' }, 'provider: null')
      ),
      h('label', { className: 'field-label' }, 'Access tier', tierSelect),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        h('label', { className: 'field-label' }, 'Source', sourceSelect),
        h('label', { className: 'field-label' }, 'Valid until (optional)', expiryInput)
      ),
      h('label', { className: 'field-label' }, 'Note', noteInput),
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } }, cancelBtn, submitBtn)
    );
    return form;
  }

  function renderDossierOverview() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var data = viewState.dossierData;
    var readerId = viewState.dossierReaderId;
    var ents = data.entitlements || [];
    var conns = data.connections || [];

    var grantToggleBtn = h('button', {
      type: 'button',
      className: 'btn gold sm',
      onClick: function () {
        viewState.showGrantForm = !viewState.showGrantForm;
        renderDossier();
      }
    }, viewState.showGrantForm ? 'Hide form' : '+ Grant manual');

    var entSection = h('div', { className: 'inspector-section' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
        h('h3', null, 'Entitlements (' + ents.length + ')'),
        grantToggleBtn
      ),
      h('div', { className: 'warn-banner' },
        'Patreon entitlements are managed exclusively by the server-side reconciler (Phase 4 write fence). Manual grant/revoke applies to non-Patreon sources only.'
      ),
      viewState.showGrantForm ? buildGrantForm(readerId) : null,
      ents.length
        ? h('div', { style: { display: 'grid', gap: '8px' } }, ents.map(function (ent) {
            var tier = getTierFromRow(ent);
            var tierSlug = tier ? (tier.slug || '') : '';
            var tierName = tier ? (tier.name || tierSlug || 'Tier') : (ent.tier_id ? ent.tier_id.slice(0, 8) : 'Unknown tier');
            var provider = String(ent.provider || '').toLowerCase();
            var isPatreon = provider === 'patreon';
            var active = isEntitlementActive(ent);
            var metaNote = ent.metadata && ent.metadata.note ? String(ent.metadata.note) : '';
            return h('div', { className: 'dossier-row' },
              h('div', { className: 'dossier-row-main' },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                  h('span', { className: 'tier-badge-btn', dataset: { tier: tierSlug } },
                    h('span', { className: 'tier-dot' }),
                    tierName
                  ),
                  h('span', { className: 'status-pill', dataset: { status: active ? 'active' : (ent.status || 'expired') } },
                    active ? 'active' : (ent.status || 'inactive')
                  ),
                  provider ? h('span', { className: 'provider-pill', dataset: { provider: provider } }, provider) : h('span', { className: 'provider-pill', dataset: { provider: 'manual' } }, ent.source || 'manual')
                ),
                h('div', { className: 'studio-muted', style: { fontSize: '11.5px' } },
                  ent.valid_until ? 'Valid until ' + UI.formatDate(ent.valid_until) : 'No expiry set'
                ),
                metaNote ? h('div', { style: { fontSize: '11.5px', color: 'var(--text-soft)' } }, metaNote) : null
              ),
              h('div', { className: 'dossier-row-actions' },
                isPatreon
                  ? h('span', {
                      className: 'repo-lock-chip',
                      style: { padding: '3px 8px', fontSize: '10.5px' },
                      title: 'Managed by the server-side Patreon reconciler (write-fenced)'
                    }, 'Reconciler-managed')
                  : (ent.status === 'active'
                      ? h('button', {
                          type: 'button',
                          className: 'btn danger-ghost sm',
                          onClick: async function () {
                            var ok = await UI.confirm({
                              title: 'Revoke entitlement',
                              message: 'Revoke "' + tierName + '" (' + (ent.source || provider || 'manual') + ') for this reader immediately?',
                              confirmLabel: 'Revoke',
                              danger: true
                            });
                            if (!ok) return;
                            try {
                              await window.StudioDB.revokeEntitlement(ent.id, provider);
                              UI.toast('Entitlement revoked.', 'success');
                              await openDossier(readerId, false);
                              loadDirectory();
                            } catch (err) {
                              UI.toast(err.message || 'Could not revoke entitlement.', 'error');
                            }
                          }
                        }, 'Revoke')
                      : null)
              )
            );
          }))
        : h('div', { className: 'studio-empty', style: { padding: '18px 14px' } }, 'No entitlements recorded for this reader.')
    );

    var connSection = h('div', { className: 'inspector-section' },
      h('h3', null, 'Provider connections (' + conns.length + ')'),
      conns.length
        ? h('div', { style: { display: 'grid', gap: '10px' } }, conns.map(function (conn) {
            var provider = String(conn.provider || '').toLowerCase();
            var isPatreon = provider === 'patreon';
            var pending = window.StudioState && window.StudioState.patreonRechecksPending.has(conn.id);
            var cachedLookup = viewState.lookupOutputs[conn.id] || null;

            var lookupBtn = null;
            if (isPatreon && conn.status === 'active') {
              lookupBtn = h('button', {
                type: 'button',
                className: 'btn sm',
                disabled: Boolean(pending),
                onClick: async function () {
                  if (!UUID_RE.test(conn.id || '')) return;
                  if (window.StudioState.patreonRechecksPending.has(conn.id)) return;
                  window.StudioState.patreonRechecksPending.add(conn.id);
                  renderDossier();
                  try {
                    var res = await window.StudioDB.lookupPatreonCreatorTier(conn.id);
                    viewState.lookupOutputs[conn.id] = res;
                    UI.toast(res.message, res.ok ? 'success' : 'info', 6000);
                  } catch (err) {
                    var fail = {
                      ok: false,
                      status: 'error',
                      request_id: '',
                      message: 'The creator lookup could not be verified. No access changed.'
                    };
                    viewState.lookupOutputs[conn.id] = fail;
                    UI.toast(fail.message, 'error', 5200);
                  } finally {
                    window.StudioState.patreonRechecksPending.delete(conn.id);
                    if (mounted && viewState.dossierReaderId === readerId) renderDossier();
                  }
                }
              }, pending ? 'Looking up…' : 'Look up Patreon tier');
            }

            return h('div', { className: 'diag-subcard' },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                  h('span', { className: 'provider-pill', dataset: { provider: provider } }, provider || 'provider'),
                  h('span', { className: 'status-pill', dataset: { status: conn.status || 'inactive' } }, conn.status || 'unknown')
                ),
                h('span', { className: 'studio-muted', style: { fontSize: '11px' } },
                  conn.last_synced_at ? 'Synced ' + UI.formatRelativeTime(conn.last_synced_at) : 'Never synced'
                )
              ),
              h('div', { style: { display: 'grid', gap: '2px', fontSize: '12px' } },
                h('strong', { style: { color: 'var(--text)' } }, conn.provider_account_label || 'Linked account'),
                h('span', { className: 'studio-mono studio-muted', style: { fontSize: '11px' } }, 'ID: ' + (conn.provider_user_id || '—'))
              ),
              isPatreon
                ? h('div', { style: { display: 'grid', gap: '8px' } },
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                      lookupBtn,
                      h('span', { className: 'status-pill', title: 'admin_patreon_recheck is retired' }, 'Recheck retired')
                    ),
                    h('div', { className: 'studio-muted', style: { fontSize: '11.5px', lineHeight: '1.45' } },
                      'Read-only creator lookup reports Patreon’s live status without writing access. Manual Patreon recheck is retired; the server-side reconciler manages updates automatically.'
                    ),
                    cachedLookup
                      ? h('div', {
                          className: 'diag-output',
                          style: {
                            borderColor: cachedLookup.ok ? 'rgba(117, 231, 199, 0.36)' : 'rgba(240, 180, 76, 0.36)',
                            color: cachedLookup.ok ? 'var(--good)' : 'var(--text-soft)'
                          }
                        },
                          h('div', { style: { fontWeight: '700', marginBottom: '2px' } }, 'No access changed.'),
                          h('div', null, cachedLookup.message),
                          cachedLookup.request_id && UUID_RE.test(cachedLookup.request_id)
                            ? h('div', { className: 'studio-mono studio-muted', style: { marginTop: '4px', fontSize: '10.5px' } }, 'request_id: ' + cachedLookup.request_id)
                            : null
                        )
                      : null
                  )
                : h('div', { className: 'studio-muted', style: { fontSize: '11.5px', lineHeight: '1.45' } },
                    provider === 'boosty_discord'
                      ? 'Verified indirectly via Discord subscriber roles assigned by Boosty’s bot. No direct admin recheck action exists for Boosty/Discord yet.'
                      : 'External provider connection.'
                  )
            );
          }))
        : h('div', { className: 'studio-empty', style: { padding: '18px 14px' } }, 'No external provider accounts linked.')
    );

    return h('div', { style: { display: 'grid', gap: '16px' } }, entSection, connSection);
  }

  function renderDossierKeys() {
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var rows = (viewState.dossierData && viewState.dossierData.redemptions) || [];
    if (!rows.length) {
      return h('div', { className: 'studio-empty', style: { padding: '24px 14px' } }, 'No access key redemptions recorded for this reader.');
    }
    return h('div', { style: { display: 'grid', gap: '8px' } }, rows.map(function (r) {
      var key = r.access_keys || {};
      return h('div', { className: 'dossier-row' },
        h('div', { className: 'dossier-row-main' },
          h('strong', { className: 'studio-mono', style: { color: 'var(--brand)', fontSize: '12.5px' } }, (key.key_prefix || 'KEY') + '••••'),
          h('div', { style: { fontSize: '12px', color: 'var(--text-soft)' } }, (key.label || 'Access key') + (key.campaign ? ' · ' + key.campaign : '')),
          h('div', { className: 'studio-muted', style: { fontSize: '11px' } }, 'Redeemed ' + UI.formatDate(r.redeemed_at) + ' (' + UI.formatRelativeTime(r.redeemed_at) + ')')
        )
      );
    }));
  }

  function renderDossier() {
    if (!viewState.dossierReaderId) return;
    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var hosts = getDossierHosts();
    var dossier = hosts.dossier;
    hosts.backdrop.hidden = false;
    dossier.hidden = false;
    dossier.innerHTML = '';

    var profile = (viewState.dossierData && viewState.dossierData.profile) ||
      viewState.profiles.find(function (p) { return p.id === viewState.dossierReaderId; }) ||
      { id: viewState.dossierReaderId };

    var closeBtn = h('button', {
      type: 'button',
      className: 'icon-btn',
      'aria-label': 'Close reader dossier',
      html: window.StudioIcons ? window.StudioIcons.svg('close', 16) : '×',
      onClick: function () { closeDossier(true); }
    });

    dossier.appendChild(h('div', { className: 'dossier-head' },
      h('div', { className: 'reader-id-cell', style: { minWidth: 0, flex: 1 } },
        renderAvatar(profile, true),
        h('div', { className: 'reader-id-stack' },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('h2', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, formatDisplayName(profile)),
            profile.role ? h('span', { className: 'status-pill', dataset: { status: profile.role === 'admin' ? 'active' : '' } }, profile.role) : null
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
            profile.username ? h('span', null, '@' + profile.username) : null,
            h('button', {
              type: 'button',
              className: 'btn ghost sm',
              style: { minHeight: '22px', padding: '1px 6px', fontSize: '10.5px', fontFamily: 'var(--mono)' },
              title: 'Copy reader UUID',
              onClick: async function () {
                await UI.copyToClipboard(viewState.dossierReaderId);
                UI.toast('Reader UUID copied.', 'success', 2000);
              }
            }, viewState.dossierReaderId.slice(0, 8) + '…')
          )
        )
      ),
      closeBtn
    ));

    var counts = viewState.dossierData ? {
      overview: (viewState.dossierData.entitlements || []).length + (viewState.dossierData.connections || []).length,
      keys: (viewState.dossierData.redemptions || []).length,
      audit: (viewState.dossierData.audit || []).length
    } : { overview: 0, keys: 0, audit: 0 };

    dossier.appendChild(h('div', { className: 'dossier-tabs', role: 'tablist', 'aria-label': 'Dossier sections' },
      [
        { key: 'overview', label: 'Access & Links (' + counts.overview + ')' },
        { key: 'keys', label: 'Key Redemptions (' + counts.keys + ')' },
        { key: 'audit', label: 'Audit Log (' + counts.audit + ')' }
      ].map(function (t) {
        return h('button', {
          type: 'button',
          className: 'dossier-tab' + (viewState.dossierTab === t.key ? ' is-active' : ''),
          role: 'tab',
          'aria-selected': String(viewState.dossierTab === t.key),
          onClick: function () {
            viewState.dossierTab = t.key;
            renderDossier();
          }
        }, t.label);
      })
    ));

    var body = h('div', { className: 'dossier-body' });
    if (viewState.dossierLoading) {
      body.appendChild(h('div', { className: 'studio-muted', style: { padding: '24px 0', textAlign: 'center' } }, 'Loading reader dossier…'));
    } else if (viewState.dossierError) {
      body.appendChild(h('div', { className: 'warn-banner' }, viewState.dossierError));
    } else if (viewState.dossierData) {
      if (viewState.dossierTab === 'keys') body.appendChild(renderDossierKeys());
      else if (viewState.dossierTab === 'audit') body.appendChild(buildAuditTimeline(viewState.dossierData.audit));
      else body.appendChild(renderDossierOverview());
    }
    dossier.appendChild(body);
  }

  async function openDossier(readerId, updateHash) {
    if (!UUID_RE.test(readerId || '')) {
      window.StudioUI.toast('Invalid reader UUID.', 'error');
      return;
    }
    var seq = ++dossierSeq;
    viewState.dossierReaderId = readerId;
    viewState.dossierLoading = true;
    viewState.dossierError = '';
    if (window.StudioState) window.StudioState.activeDossierReaderId = readerId;

    if (updateHash && mounted) {
      history.replaceState(null, '', '#/admin/readers/' + encodeURIComponent(readerId));
    }
    if (rootEl) {
      rootEl.querySelectorAll('.readers-table tbody tr').forEach(function (tr) {
        tr.classList.toggle('is-selected', tr.dataset.readerId === readerId);
      });
    }
    renderDossier();

    try {
      var data = await window.StudioDB.getReaderDossier(readerId);
      if (seq !== dossierSeq || !mounted) return;
      viewState.dossierData = data;
      if (!data.profile) {
        viewState.dossierError = 'No profile row found for UUID ' + readerId + '. Showing any linked entitlement/audit records.';
      }
      if (data.entitlements) viewState.entitlementsByUser.set(readerId, data.entitlements);
      if (data.connections) viewState.connectionsByUser.set(readerId, data.connections);
    } catch (err) {
      if (seq !== dossierSeq || !mounted) return;
      viewState.dossierError = err.message || 'Could not load reader dossier.';
    } finally {
      if (seq === dossierSeq && mounted) {
        viewState.dossierLoading = false;
        renderDossier();
      }
    }
  }

  async function loadPageEnrichment(profiles) {
    var sb = window.StudioDB.getClient();
    if (!sb || !profiles.length) return;
    var ids = profiles.map(function (p) { return p.id; }).filter(function (id) { return UUID_RE.test(id || ''); });
    if (!ids.length) return;

    var entMap = new Map();
    var connMap = new Map();
    var chunkSize = 80;
    var jobs = [];
    for (var i = 0; i < ids.length; i += chunkSize) {
      (function (slice) {
        jobs.push(
          window.StudioDB.withWriterDeadline(
            sb.from('user_entitlements')
              .select('id,user_id,tier_id,source,provider,status,valid_until,reader_access_tiers(name,slug,tier_rank)')
              .in('user_id', slice)
              .eq('status', 'active'),
            15000, 'Page entitlements'
          ).then(function (res) {
            if (res && !res.error && Array.isArray(res.data)) {
              res.data.forEach(function (row) {
                if (!entMap.has(row.user_id)) entMap.set(row.user_id, []);
                entMap.get(row.user_id).push(row);
              });
            }
          }).catch(function () {})
        );
        jobs.push(
          window.StudioDB.withWriterDeadline(
            sb.from('provider_connections')
              .select('id,user_id,provider,provider_account_label,status,last_synced_at')
              .in('user_id', slice),
            15000, 'Page provider links'
          ).then(function (res) {
            if (res && !res.error && Array.isArray(res.data)) {
              res.data.forEach(function (row) {
                if (!connMap.has(row.user_id)) connMap.set(row.user_id, []);
                connMap.get(row.user_id).push(row);
              });
            }
          }).catch(function () {})
        );
      }(ids.slice(i, i + chunkSize)));
    }
    await Promise.all(jobs);
    viewState.entitlementsByUser = entMap;
    viewState.connectionsByUser = connMap;
  }

  async function loadDirectory() {
    var seq = ++loadSeq;
    viewState.loading = true;
    viewState.error = '';
    renderListOnly();
    try {
      var rows = await window.StudioDB.searchProfiles(viewState.query, viewState.limit + 1);
      if (seq !== loadSeq || !mounted) return;
      viewState.hasMore = rows.length > viewState.limit;
      viewState.profiles = rows.slice(0, viewState.limit);
      await loadPageEnrichment(viewState.profiles);
      if (seq !== loadSeq || !mounted) return;
    } catch (err) {
      if (seq !== loadSeq || !mounted) return;
      viewState.error = err.message || 'Failed to load reader directory.';
      viewState.profiles = [];
      viewState.hasMore = false;
    } finally {
      if (seq === loadSeq && mounted) {
        viewState.loading = false;
        renderListOnly();
      }
    }
  }

  function filteredProfiles() {
    return viewState.profiles.filter(function (p) {
      if (viewState.tierFilter !== 'all') {
        var best = getBestActiveEntitlement(p.id);
        var tier = getTierFromRow(best);
        var slug = tier ? tier.slug : 'free';
        if (viewState.tierFilter === 'paid') {
          if (!best || (Number(tier && tier.tier_rank) || 0) <= 0) return false;
        } else if (viewState.tierFilter === 'free') {
          if (best && (Number(tier && tier.tier_rank) || 0) > 0) return false;
        } else if (slug !== viewState.tierFilter) {
          return false;
        }
      }
      if (viewState.providerFilter !== 'all') {
        var conns = viewState.connectionsByUser.get(p.id) || [];
        var ents = viewState.entitlementsByUser.get(p.id) || [];
        if (viewState.providerFilter === 'none') {
          if (conns.length > 0) return false;
        } else if (viewState.providerFilter === 'manual') {
          if (!ents.some(function (e) { return !e.provider && isEntitlementActive(e); })) return false;
        } else {
          var matchConn = conns.some(function (c) { return String(c.provider || '').toLowerCase() === viewState.providerFilter; });
          var matchEnt = ents.some(function (e) { return String(e.provider || '').toLowerCase() === viewState.providerFilter && isEntitlementActive(e); });
          if (!matchConn && !matchEnt) return false;
        }
      }
      return true;
    });
  }

  function renderListOnly() {
    if (!rootEl) return;
    var listSlot = rootEl.querySelector('#readers-list-slot');
    var countSlot = rootEl.querySelector('#readers-count-meta');
    if (!listSlot) return;

    var h = window.StudioUI.h;
    var UI = window.StudioUI;
    var rows = filteredProfiles();

    if (countSlot) {
      var label = viewState.loading
        ? 'Loading…'
        : rows.length + (viewState.profiles.length !== rows.length ? ' of ' + viewState.profiles.length + ' loaded' : ' loaded') +
          (viewState.hasMore ? '+' : '');
      countSlot.textContent = label;
    }

    listSlot.innerHTML = '';
    if (viewState.error) {
      listSlot.appendChild(h('div', { className: 'warn-banner', style: { marginBottom: '12px' } }, viewState.error));
    }
    if (viewState.loading && !viewState.profiles.length) {
      listSlot.appendChild(h('div', { className: 'studio-empty' }, 'Loading reader profiles…'));
      return;
    }
    if (!rows.length) {
      listSlot.appendChild(h('div', { className: 'studio-empty' },
        viewState.query
          ? 'No profiles matched "' + viewState.query + '". Search uses server-side UUID, username, or display name.'
          : 'No reader profiles match the current filters.'
      ));
      return;
    }

    var tbody = h('tbody', null, rows.map(function (profile) {
      var best = getBestActiveEntitlement(profile.id);
      var tier = getTierFromRow(best);
      var conns = viewState.connectionsByUser.get(profile.id) || [];
      var providers = Array.from(new Set(conns.map(function (c) { return String(c.provider || '').toLowerCase(); }).filter(Boolean)));
      var selected = viewState.dossierReaderId === profile.id;

      var tr = h('tr', {
        className: selected ? 'is-selected' : '',
        style: { cursor: 'pointer' },
        dataset: { readerId: profile.id },
        onClick: function () { openDossier(profile.id, true); }
      },
        h('td', null,
          h('div', { className: 'reader-id-cell' },
            renderAvatar(profile, false),
            h('div', { className: 'reader-id-stack' },
              h('strong', null, formatDisplayName(profile)),
              h('span', null, (profile.username ? '@' + profile.username + ' · ' : '') + profile.id.slice(0, 8))
            )
          )
        ),
        h('td', null,
          tier
            ? h('span', { className: 'tier-badge-btn', dataset: { tier: tier.slug || '' } },
                h('span', { className: 'tier-dot' }),
                tier.name || tier.slug
              )
            : h('span', { className: 'tier-badge-btn', dataset: { tier: 'free' } },
                h('span', { className: 'tier-dot' }),
                'Free'
              )
        ),
        h('td', null,
          providers.length
            ? h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
                providers.map(function (p) {
                  return h('span', { className: 'provider-pill', dataset: { provider: p } }, p);
                })
              )
            : h('span', { className: 'studio-muted', style: { fontSize: '12px' } }, '—')
        ),
        h('td', null,
          h('span', { className: 'status-pill', dataset: { status: profile.role === 'admin' ? 'active' : '' } }, profile.role || 'reader')
        ),
        h('td', { className: 'col-date col-right' }, UI.formatDate(profile.created_at))
      );
      return tr;
    }));

    var table = h('div', { className: 'table-shell' },
      h('table', { className: 'studio-table readers-table' },
        h('thead', null,
          h('tr', null,
            h('th', null, 'Reader'),
            h('th', null, 'Active tier'),
            h('th', null, 'Providers'),
            h('th', null, 'Role'),
            h('th', { className: 'col-right' }, 'Joined')
          )
        ),
        tbody
      )
    );
    listSlot.appendChild(table);

    if (viewState.hasMore || viewState.loading) {
      var loadMoreBtn = h('button', {
        type: 'button',
        className: 'btn ghost studio-load-more',
        disabled: viewState.loading,
        onClick: function () {
          viewState.limit += PAGE_STEP;
          loadDirectory();
        }
      }, viewState.loading ? 'Loading more…' : 'Load more (' + PAGE_STEP + ')');
      listSlot.appendChild(h('div', { style: { display: 'flex', justifyContent: 'center' } }, loadMoreBtn));
    }
  }

  function renderShell() {
    var h = window.StudioUI.h;
    var tiers = (window.StudioState && window.StudioState.tiers || []).filter(function (t) { return t.is_active !== false; });

    var searchInput = h('input', {
      type: 'search',
      placeholder: 'Search UUID, username, name…',
      value: viewState.query,
      'aria-label': 'Search reader profiles',
      onInput: function (e) {
        viewState.query = e.target.value;
        viewState.limit = PAGE_STEP;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { loadDirectory(); }, 220);
      },
      onKeydown: function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          clearTimeout(searchTimer);
          viewState.query = e.target.value;
          viewState.limit = PAGE_STEP;
          loadDirectory();
        }
      }
    });

    var tierSelect = h('select', {
      className: 'studio-select',
      style: { width: 'auto', minWidth: '124px', height: '34px', minHeight: '34px', padding: '0 10px' },
      'aria-label': 'Filter by tier',
      onChange: function (e) {
        viewState.tierFilter = e.target.value;
        renderListOnly();
      }
    },
      h('option', { value: 'all', selected: viewState.tierFilter === 'all' }, 'All tiers'),
      h('option', { value: 'paid', selected: viewState.tierFilter === 'paid' }, 'Any paid tier'),
      h('option', { value: 'free', selected: viewState.tierFilter === 'free' }, 'Free only'),
      tiers.map(function (t) {
        return h('option', { value: t.slug, selected: viewState.tierFilter === t.slug }, t.name);
      })
    );

    var providerSelect = h('select', {
      className: 'studio-select',
      style: { width: 'auto', minWidth: '124px', height: '34px', minHeight: '34px', padding: '0 10px' },
      'aria-label': 'Filter by provider',
      onChange: function (e) {
        viewState.providerFilter = e.target.value;
        renderListOnly();
      }
    },
      h('option', { value: 'all', selected: viewState.providerFilter === 'all' }, 'All providers'),
      h('option', { value: 'patreon', selected: viewState.providerFilter === 'patreon' }, 'Patreon'),
      h('option', { value: 'boosty_discord', selected: viewState.providerFilter === 'boosty_discord' }, 'Boosty / Discord'),
      h('option', { value: 'manual', selected: viewState.providerFilter === 'manual' }, 'Manual grant'),
      h('option', { value: 'none', selected: viewState.providerFilter === 'none' }, 'Unlinked')
    );

    var refreshBtn = h('button', {
      type: 'button',
      className: 'btn ghost sm',
      html: (window.StudioIcons ? window.StudioIcons.svg('refresh', 14) : '') + '<span>Refresh</span>',
      onClick: function () { loadDirectory(); }
    });

    rootEl.innerHTML = '';
    rootEl.appendChild(h('div', { className: 'ws-pad' },
      h('div', { className: 'filter-bar' },
        h('div', { className: 'filter-bar-left' },
          h('span', { id: 'readers-count-meta', className: 'header-meta-inline' }, 'Loading…'),
          h('span', { className: 'studio-muted', style: { fontSize: '11.5px' } }, 'Server-side UUID / username / display name search')
        ),
        h('div', { className: 'filter-bar-right' },
          h('div', { className: 'search-input-wrap' },
            h('span', { html: window.StudioIcons ? window.StudioIcons.svg('search', 14) : '', style: { display: 'contents' } }),
            searchInput
          ),
          tierSelect,
          providerSelect,
          refreshBtn
        )
      ),
      h('div', { id: 'readers-list-slot' })
    ));
  }

  async function mount(container, route) {
    mounted = true;
    rootEl = container;
    var titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = 'Readers';

    if (!escBound) {
      escBound = function (e) {
        if (e.key === 'Escape' && mounted && viewState.dossierReaderId) {
          // Do not steal Escape from an active modal dialog
          if (document.querySelector('.studio-modal-backdrop')) return;
          e.preventDefault();
          closeDossier(true);
        }
      };
      document.addEventListener('keydown', escBound);
    }

    renderShell();
    await loadDirectory();

    var deepLinkId = route && route.id ? String(route.id).trim() : '';
    if (deepLinkId && UUID_RE.test(deepLinkId)) {
      await openDossier(deepLinkId, false);
    } else if (viewState.dossierReaderId && UUID_RE.test(viewState.dossierReaderId)) {
      await openDossier(viewState.dossierReaderId, false);
    }
  }

  function unmount() {
    mounted = false;
    clearTimeout(searchTimer);
    if (escBound) {
      document.removeEventListener('keydown', escBound);
      escBound = null;
    }
    closeDossier(false);
    rootEl = null;
  }

  if (window.StudioRouter) {
    window.StudioRouter.registerView('admin/readers', {
      mount: mount,
      unmount: unmount
    });
  }
}());

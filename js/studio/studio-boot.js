/* EvilArchives Author Studio — Unified Bootstrapper (loaded last)
   Wires auth gate, StudioDB, StudioState hydration, Media view, rail/mode chrome, and StudioRouter. */
(function () {
  'use strict';

  var WRITER_SELF_HEADED_ROUTES = new Set([
    'writer/chapters',
    'writer/editor',
    'writer/context',
    'writer/ai',
    'writer/summaries'
  ]);

  var booted = false;

  function updateNavForMode(mode) {
    var safeMode = mode === 'admin' ? 'admin' : 'writer';
    var nav = document.getElementById('studio-nav');
    if (nav) {
      nav.querySelectorAll('.studio-rail-link[data-section]').forEach(function (link) {
        link.hidden = link.getAttribute('data-section') !== safeMode;
      });
    }
    document.querySelectorAll('#rail-mode-switch button[data-mode], #mobile-mode-switch button[data-mode]').forEach(function (btn) {
      var active = btn.getAttribute('data-mode') === safeMode;
      btn.setAttribute('aria-selected', String(active));
      btn.classList.toggle('is-active', active);
    });
  }

  function syncShellHeaderForRoute(parsed) {
    var routeKey = (parsed && parsed.routeKey) || 'writer/chapters';
    var shellHeader = document.getElementById('studio-shell-header');
    var viewRoot = document.getElementById('studio-view-root');
    var viewHeaderActions = document.getElementById('view-header-actions');
    var headerMeta = document.getElementById('header-meta');
    var isMedia = routeKey === 'writer/media' || routeKey === 'media';
    var isSelfHeaded = WRITER_SELF_HEADED_ROUTES.has(routeKey);

    var host = document.querySelector('.studio-host') || document.body;
    host.classList.toggle('is-self-headed', isSelfHeaded);
    if (shellHeader) shellHeader.hidden = isSelfHeaded;
    if (viewHeaderActions) {
      viewHeaderActions.innerHTML = '';
      viewHeaderActions.hidden = true;
    }
    if (headerMeta) {
      headerMeta.textContent = '';
      headerMeta.hidden = true;
    }

    if (!isMedia) {
      for (var i = 0; i < 6; i++) {
        var id = ['studio-library', 'studio-editor', 'new-post', 'editor-actions', 'back-posts', 'editor-state'][i];
        var el = document.getElementById(id);
        if (el) el.hidden = true;
      }
      if (viewRoot) viewRoot.hidden = false;
    }

    if (routeKey !== 'admin/readers' || !parsed || !parsed.id) {
      var dossier = document.getElementById('studio-dossier');
      var backdrop = document.getElementById('dossier-backdrop');
      if (dossier) dossier.hidden = true;
      if (backdrop) backdrop.hidden = true;
    }

    updateNavForMode((parsed && parsed.mode) || 'writer');
  }

  function syncSysboxButton() {
    var btn = document.getElementById('rail-sysbox-toggle');
    if (!btn || !window.StudioState) return;
    var enabled = window.StudioState.systemMessageRenderingEnabled !== false;
    btn.setAttribute('aria-pressed', String(enabled));
    btn.dataset.tip = enabled ? 'System boxes: Rendered' : 'System boxes: Raw brackets';
    btn.classList.toggle('is-active', enabled);
  }

  function bindChromeControls() {
    // Mode switchers (rail W/A + mobile header)
    document.querySelectorAll('#rail-mode-switch button[data-mode], #mobile-mode-switch button[data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode');
        if (window.StudioRouter) window.StudioRouter.setMode(mode);
      });
    });

    // Rail collapse sync (ui-polish.js owns toggling .rail-expanded & localStorage)
    var collapseBtn = document.getElementById('rail-collapse-btn');
    if (collapseBtn && window.StudioState) {
      var syncRailState = function () {
        var expanded = document.body.classList.contains('rail-expanded');
        window.StudioState.primarySidebarCollapsed = !expanded;
        collapseBtn.setAttribute('aria-expanded', String(expanded));
      };
      syncRailState();
      collapseBtn.addEventListener('click', function () {
        requestAnimationFrame(syncRailState);
      });
    }

    // Rail misc utility buttons
    var testAccBtn = document.getElementById('rail-test-account');
    if (testAccBtn) {
      testAccBtn.addEventListener('click', function () {
        if (window.StudioWriterWorkbench && typeof window.StudioWriterWorkbench.openTestAccountModal === 'function') {
          window.StudioWriterWorkbench.openTestAccountModal();
        } else if (window.StudioUI) {
          window.StudioUI.toast('Test Account controls are unavailable right now.', 'warn');
        }
      });
    }

    var censorBtn = document.getElementById('rail-censorship');
    if (censorBtn) {
      censorBtn.addEventListener('click', function () {
        if (window.StudioWriterEditor && typeof window.StudioWriterEditor.openCensorModal === 'function') {
          window.StudioWriterEditor.openCensorModal();
        } else if (window.StudioUI) {
          window.StudioUI.toast('Censorship dictionary is unavailable right now.', 'warn');
        }
      });
    }

    var sysboxBtn = document.getElementById('rail-sysbox-toggle');
    if (sysboxBtn) {
      syncSysboxButton();
      sysboxBtn.addEventListener('click', function () {
        var st = window.StudioState;
        if (!st) return;
        var next = !(st.systemMessageRenderingEnabled !== false);
        st.systemMessageRenderingEnabled = next;
        st.storageSet(st.KEYS.systemMessageRendering, String(next));
        syncSysboxButton();
        st.emit('systemMessageRendering', next);
        st.emit('change', { systemMessageRenderingEnabled: next });
        if (window.StudioUI) {
          window.StudioUI.toast(next ? 'System boxes: rendered styling on.' : 'System boxes: raw bracket mode.', 'info', 2200);
        }
      });
    }

    // Close dossier when backdrop clicked
    var backdrop = document.getElementById('dossier-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', function () {
        var dossier = document.getElementById('studio-dossier');
        if (dossier) dossier.hidden = true;
        backdrop.hidden = true;
        if (window.StudioState) window.StudioState.activeDossierReaderId = '';
      });
    }

    if (window.StudioState) {
      window.StudioState.on('route', syncShellHeaderForRoute);
    }
  }

  function warnIfPreviousWriteUncertain() {
    if (!window.SiteStorage || !window.SiteStorage.author) return;
    try {
      var raw = window.SiteStorage.author.getItem('writer_save_uncertain');
      if (!raw) return;
      var parsed = null;
      try { parsed = JSON.parse(raw); } catch (_) {}
      var detail = (parsed && parsed.message) ? parsed.message : 'An earlier write did not confirm.';
      if (window.StudioUI && typeof window.StudioUI.toast === 'function') {
        window.StudioUI.toast('Heads up: previous session had an unconfirmed write (' + detail + '). Verify the live row before retrying.', 'warn', 6500);
      }
      if (window.StudioState && typeof window.StudioState.clearPersistedUncertainMarker === 'function') {
        window.StudioState.clearPersistedUncertainMarker();
      }
    } catch (_) {}
  }

  async function boot() {
    if (booted) return;
    booted = true;

    bindChromeControls();

    if (
      window.SITE_CONFIGURATION_STATUS?.ok !== true ||
      !window.SiteStorage ||
      !window.AuthorSession ||
      !window.supabase ||
      !window.StudioShell
    ) {
      if (window.StudioShell && typeof window.StudioShell.gate === 'function') {
        window.StudioShell.gate(
          'Studio setup required',
          'A required configuration or library script failed to load.',
          { retry: true }
        );
      }
      return;
    }

    // Warn before tab close when dirty buffers or active writes exist
    window.addEventListener('beforeunload', function (e) {
      if (window.StudioState && (window.StudioState.hasDirtyBuffers() || window.StudioState.hasPendingLocks())) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    var session;
    try {
      session = await window.StudioShell.start();
    } catch (err) {
      window.StudioShell.gate(
        'Studio startup failed',
        (err && err.message) || 'Could not start Author Studio.',
        { retry: true, loginForm: true, signin: true }
      );
      return;
    }
    if (!session) return;

    // Authenticated admin — initialize core state, DB & editor helpers
    if (window.StudioState) {
      window.StudioState.initFromStorage();
      window.StudioState.set({ user: session.user, profile: session.profile });
      syncSysboxButton();
    }

    if (window.StudioDB && typeof window.StudioDB.init === 'function') {
      window.StudioDB.init({
        client: session.client,
        isActive: session.isActive,
        user: session.user
      });
    }

    if (window.StudioWriterEditor && typeof window.StudioWriterEditor.initCensorship === 'function') {
      try { window.StudioWriterEditor.initCensorship(); } catch (_) {}
    }

    window.StudioShell.show('studio-gate', false);

    // Hydrate stories & tiers before initial route so selectors populate immediately
    if (window.StudioDB && typeof window.StudioDB.loadWorkspace === 'function') {
      try {
        var ws = await window.StudioDB.loadWorkspace();
        if (window.StudioState) {
          var valid = ws.stories.some(function (s) { return s.id === window.StudioState.activeStoryId; });
          if (!valid && ws.stories.length) {
            window.StudioState.setActiveStoryId(ws.stories[0].id);
          }
        }
      } catch (err) {
        if (window.StudioUI) {
          window.StudioUI.toast((err && err.message) || 'Could not load stories and tiers.', 'error', 5200);
        }
      }
    }

    warnIfPreviousWriteUncertain();

    // Respect #/media and #/media/<id> deep links; default empty hash to #/writer/chapters
    if (window.StudioMediaView && typeof window.StudioMediaView.init === 'function') {
      var hash = window.location.hash || '';
      if (/^#\/?(?:writer\/)?media(?:\/|$)/.test(hash)) {
        try { await window.StudioMediaView.init(session); } catch (_) {}
      } else {
        // Warm media library quietly in background without blocking first render
        window.StudioMediaView.init(session).catch(function () {});
      }
    }

    if (window.StudioRouter && typeof window.StudioRouter.start === 'function') {
      await window.StudioRouter.start(document.getElementById('studio-view-root'));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}());

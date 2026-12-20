/* EvilArchives Author Studio — Locked 2-Section Hash Router & Navigation Guards */
(function () {
  'use strict';

  var DEFAULT_ROUTE = '#/writer/chapters';
  var views = new Map();
  var containerEl = null;
  var activeRouteKey = '';
  var activeHandler = null;
  var activeHash = '';
  var started = false;
  var transitioning = false;

  var KNOWN_ROUTES = {
    'writer/chapters': 'writer',
    'writer/editor': 'writer',
    'writer/context': 'writer',
    'writer/media': 'writer',
    'writer/ai': 'writer',
    'writer/summaries': 'writer',
    'admin/readers': 'admin',
    'admin/access': 'admin',
    'admin/stories': 'admin',
    'admin/gallery': 'admin',
    'admin/community': 'admin',
    'admin/settings': 'admin'
  };

  function parseHash(rawHash) {
    var raw = String(rawHash || window.location.hash || DEFAULT_ROUTE).replace(/^#\/?/, '').replace(/\/+$/, '');
    if (!raw) {
      return { hash: DEFAULT_ROUTE, mode: 'writer', routeKey: 'writer/chapters', subroute: '', id: '' };
    }
    var parts = raw.split('/').map(function (p) { return decodeURIComponent(p); });
    var a = parts[0] || '';
    var b = parts[1] || '';
    var c = parts[2] || '';

    // Alias #/media, #/media/new, #/media/<id> -> writer/media
    if (a === 'media') {
      var mediaSub = b || '';
      return {
        hash: '#/' + raw,
        mode: 'writer',
        routeKey: 'writer/media',
        subroute: mediaSub,
        id: mediaSub === 'new' ? '' : mediaSub
      };
    }

    var key = a + '/' + b;
    if (KNOWN_ROUTES[key]) {
      return {
        hash: '#/' + raw,
        mode: KNOWN_ROUTES[key],
        routeKey: key,
        subroute: c,
        id: c
      };
    }

    // Legacy single-segment fallbacks
    if (a === 'admin') {
      return { hash: '#/admin/readers', mode: 'admin', routeKey: 'admin/readers', subroute: '', id: '' };
    }
    return { hash: DEFAULT_ROUTE, mode: 'writer', routeKey: 'writer/chapters', subroute: '', id: '' };
  }

  function registerView(routeKey, handler) {
    if (!routeKey || !handler) return;
    views.set(routeKey, handler);
  }

  function updateChrome(parsed) {
    var host = document.querySelector('.studio-host') || document.body;
    host.classList.toggle('mode-admin', parsed.mode === 'admin');
    host.classList.toggle('mode-writer', parsed.mode !== 'admin');

    document.querySelectorAll('.studio-rail-link[data-route-key]').forEach(function (el) {
      if (el.getAttribute('data-route-key') === parsed.routeKey) {
        el.setAttribute('aria-current', 'page');
      } else {
        el.removeAttribute('aria-current');
      }
    });

    document.querySelectorAll('.rail-mode-switch button[data-mode], .header-mobile-mode button[data-mode]').forEach(function (btn) {
      var selected = btn.getAttribute('data-mode') === parsed.mode;
      btn.setAttribute('aria-selected', String(selected));
      btn.classList.toggle('is-active', selected);
    });
  }

  function closeDossierIfLeaving(parsed) {
    if (parsed.routeKey === 'admin/readers' && parsed.id) return;
    if (window.StudioState) window.StudioState.activeDossierReaderId = '';
    var dossier = document.getElementById('studio-dossier');
    var backdrop = document.getElementById('dossier-backdrop');
    if (dossier) dossier.hidden = true;
    if (backdrop) backdrop.hidden = true;
  }

  async function applyRoute(rawHash, opts) {
    var options = opts || {};
    var parsed = parseHash(rawHash);
    if (transitioning) return false;

    // Uncertain-write safety lock blocks switching away from current view (allows staying to copy work).
    if (
      activeRouteKey &&
      parsed.routeKey !== activeRouteKey &&
      window.StudioState &&
      window.StudioState.saveOutcomeUncertain
    ) {
      if (window.StudioUI) {
        window.StudioUI.toast('Save unconfirmed — copy your work and reload Studio before switching views.', 'error', 4800);
      }
      if (window.location.hash !== activeHash && activeHash) {
        history.replaceState(null, '', activeHash);
      }
      return false;
    }

    transitioning = true;
    try {
      if (window.StudioUI) window.StudioUI.closeAllPopovers();

      // Guard dirty current view via flush() before unmounting.
      if (
        !options.force &&
        activeHandler &&
        activeRouteKey !== parsed.routeKey &&
        typeof activeHandler.isDirty === 'function' &&
        activeHandler.isDirty()
      ) {
        if (typeof activeHandler.flush === 'function') {
          var flushed = await activeHandler.flush();
          if (flushed === false) {
            if (window.location.hash !== activeHash && activeHash) {
              history.replaceState(null, '', activeHash);
            }
            return false;
          }
        }
      }

      closeDossierIfLeaving(parsed);

      if (activeHandler && activeRouteKey !== parsed.routeKey && typeof activeHandler.unmount === 'function') {
        try { activeHandler.unmount(); } catch (err) { console.error('[StudioRouter] unmount', err); }
      }

      activeRouteKey = parsed.routeKey;
      activeHash = parsed.hash;
      activeHandler = views.get(parsed.routeKey) || null;

      if (window.StudioState) {
        window.StudioState.activeMode = parsed.mode;
        window.StudioState.route = parsed.routeKey;
        window.StudioState.subroute = parsed.subroute;
        if (parsed.routeKey === 'admin/readers' && parsed.id) {
          window.StudioState.activeDossierReaderId = parsed.id;
        }
        window.StudioState.emit('route', parsed);
      }

      updateChrome(parsed);

      if (containerEl && activeHandler && typeof activeHandler.mount === 'function') {
        await activeHandler.mount(containerEl, {
          routeKey: parsed.routeKey,
          mode: parsed.mode,
          subroute: parsed.subroute,
          id: parsed.id,
          hash: parsed.hash
        });
      }
      return true;
    } finally {
      transitioning = false;
    }
  }

  function navigate(hash, opts) {
    var target = String(hash || DEFAULT_ROUTE);
    if (target.charAt(0) !== '#') target = '#' + (target.charAt(0) === '/' ? '' : '/') + target;
    if (opts && opts.replace) {
      history.replaceState(null, '', target);
      return applyRoute(target, opts);
    }
    if (window.location.hash === target) {
      return applyRoute(target, opts);
    }
    window.location.hash = target;
    return Promise.resolve(true);
  }

  function setMode(mode) {
    return navigate(mode === 'admin' ? '#/admin/readers' : '#/writer/chapters');
  }

  function onHashChange() {
    applyRoute(window.location.hash || DEFAULT_ROUTE);
  }

  function start(container) {
    containerEl = container || document.getElementById('studio-view-root') || containerEl;
    if (!started) {
      started = true;
      window.addEventListener('hashchange', onHashChange);
    }
    if (!window.location.hash) {
      history.replaceState(null, '', DEFAULT_ROUTE);
    }
    return applyRoute(window.location.hash || DEFAULT_ROUTE, { force: true });
  }

  function getCurrentRoute() {
    return parseHash(activeHash || window.location.hash || DEFAULT_ROUTE);
  }

  window.StudioRouter = {
    DEFAULT_ROUTE: DEFAULT_ROUTE,
    registerView: registerView,
    parseHash: parseHash,
    navigate: navigate,
    setMode: setMode,
    start: start,
    getCurrentRoute: getCurrentRoute,
    updateChrome: updateChrome
  };
}());

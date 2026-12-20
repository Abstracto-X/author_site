(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const show = (id, value = true) => {
    const el = $(id);
    if (el) el.hidden = !value;
  };
  let activeClient = null;
  let loginBound = false;
  let activeAuthLock = false;

  function withDeadline(promise, ms, label) {
    let timer;
    return Promise.race([
      Promise.resolve(promise),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error((label || 'Session check') + ' timed out. Please retry.');
          err.code = 'studio_auth_timeout';
          reject(err);
        }, ms);
      })
    ]).finally(() => clearTimeout(timer));
  }

  function showLoginError(message = '') {
    const el = $('gate-login-error');
    if (!el) return;
    el.textContent = message;
    el.hidden = !message;
  }

  function gate(title, message, { signin = false, retry = false, loginForm = false } = {}) {
    if ($('gate-heading')) $('gate-heading').textContent = title;
    if ($('gate-message')) $('gate-message').textContent = message;
    show('gate-login-form', loginForm);
    show('gate-signin', signin);
    show('gate-retry', retry);
    showLoginError('');
    show('studio-gate', true);
  }

  function notice(message = '', error = false) {
    const el = $('studio-notice');
    if (!el) return;
    el.textContent = message;
    el.dataset.error = String(error);
    show('studio-notice', !!message);
  }

  function hideAllWorkspaces() {
    for (const id of [
      'studio-library',
      'studio-editor',
      'studio-view-root',
      'studio-dossier',
      'dossier-backdrop',
      'studio-modal-root',
      'studio-quicklook',
      'studio-ctx-menu',
      'studio-shell-header',
      'new-post',
      'editor-actions',
      'view-header-actions',
      'back-posts',
      'editor-state',
      'header-meta'
    ]) {
      show(id, false);
    }
    if (document.getElementById('studio-bulk')) {
      document.getElementById('studio-bulk').classList.remove('has-selection', 'is-visible');
    }
  }

  function createClient() {
    const cfg = window.SUBSCRIPTION_SITE_CONFIG?.supabase;
    if (!cfg || !window.supabase || !window.AuthorSession || window.SITE_CONFIGURATION_STATUS?.ok !== true) {
      return null;
    }
    const lifetime = window.AuthorSession.create((...args) => window.fetch(...args));
    const client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      global: { fetch: lifetime.fetch },
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' }
    });
    return { client, lifetime };
  }

  function bindLoginForm() {
    if (loginBound) return;
    const form = $('gate-login-form');
    if (!form) return;
    loginBound = true;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = String($('gate-email')?.value || '').trim();
      const password = String($('gate-password')?.value || '');
      if (!email || !password) {
        showLoginError('Enter both your administrator email and password.');
        return;
      }
      const btn = $('gate-login-submit');
      if (btn) { btn.disabled = true; btn.textContent = 'Signing in…'; }
      showLoginError('');
      try {
        await signInWithPassword(email, password);
        location.reload();
      } catch (err) {
        showLoginError((err && err.message) || 'Sign-in failed. Check your credentials and try again.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Sign in to Studio'; }
      }
    });
  }

  async function signInWithPassword(email, password) {
    const sb = activeClient || createClient()?.client;
    if (!sb || typeof sb.auth?.signInWithPassword !== 'function') {
      throw new Error('Authentication client is unavailable. Reload Studio and retry.');
    }
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) {
      throw new Error('Enter both email and password.');
    }
    const { data, error } = await withDeadline(
      sb.auth.signInWithPassword({ email: cleanEmail, password: cleanPass }),
      20000,
      'Sign-in'
    );
    if (error) throw error;
    const user = data?.session?.user;
    if (!user || user.is_anonymous) {
      throw new Error('No administrator session was returned.');
    }
    const { data: profile, error: profErr } = await withDeadline(
      sb.from('profiles').select('id,role,display_name,username,avatar_url').eq('id', user.id).maybeSingle(),
      20000,
      'Profile verification'
    );
    if (profErr) throw profErr;
    if (profile?.role !== 'admin') {
      try { await sb.auth.signOut(); } catch (_) {}
      throw new Error('This account does not have administrator access to Studio.');
    }
    return { user, profile, session: data.session };
  }

  async function start() {
    bindLoginForm();
    const created = createClient();
    if (!created) {
      hideAllWorkspaces();
      gate('Studio setup required', 'The site configuration or a required script did not load.', { retry: true });
      return null;
    }
    const { client, lifetime } = created;
    activeClient = client;

    let sessionRes;
    try {
      sessionRes = await withDeadline(client.auth.getSession(), 20000, 'Session check');
    } catch (err) {
      hideAllWorkspaces();
      gate('Session check failed', (err && err.message) || 'Could not reach Supabase Auth.', { retry: true, loginForm: true, signin: true });
      return null;
    }
    if (sessionRes.error) throw sessionRes.error;
    const user = sessionRes.data?.session?.user;
    if (!user || user.is_anonymous) {
      hideAllWorkspaces();
      gate('Administrator sign-in required', 'Sign in with your administrator account to open EvilArchives Studio.', { loginForm: true, signin: true });
      return null;
    }

    lifetime.bind(user.id);
    let invalid = false;
    activeAuthLock = false;
    client.auth.onAuthStateChange((event, session) => {
      if ((!session || session.user?.id !== user.id || session.user.is_anonymous) && !invalid) {
        invalid = true;
        activeAuthLock = true;
        lifetime.invalidate();
        hideAllWorkspaces();
        notice();
        gate('Session changed', 'Reload Studio before continuing. Verify any in-flight save before retrying.', { retry: true, loginForm: true });
      }
    });

    let profileRes;
    try {
      profileRes = await withDeadline(
        client.from('profiles').select('id,role,display_name,username,avatar_url').eq('id', user.id).maybeSingle(),
        20000,
        'Profile check'
      );
    } catch (err) {
      if (invalid) return null;
      hideAllWorkspaces();
      gate('Access check failed', (err && err.message) || 'Could not verify administrator permissions.', { retry: true });
      return null;
    }
    if (invalid) return null;
    if (profileRes.error) throw profileRes.error;
    const profile = profileRes.data;
    if (profile?.role !== 'admin') {
      hideAllWorkspaces();
      gate('Administrator access required', 'The current account does not have permission to open Studio.', { loginForm: true, signin: true });
      return null;
    }

    if (window.SiteStorage && typeof window.SiteStorage.bindAuthor === 'function') {
      try { window.SiteStorage.bindAuthor(user.id); } catch (_) {}
    }

    return {
      client,
      user,
      profile,
      isActive: () => !invalid && !activeAuthLock
    };
  }

  $('gate-retry')?.addEventListener('click', () => location.reload());
  window.StudioShell = { $, show, gate, notice, start, signInWithPassword };
}());

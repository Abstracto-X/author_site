/* EvilArchives Author Studio — UI Primitives, Custom Obsidian Dialogs & Popovers
   Zero native blocking browser dialogs anywhere in Studio. */
(function () {
  'use strict';

  var activePopovers = new Set();
  var popoverListenersBound = false;
  var toastStackEl = null;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, '&#96;');
  }

  function slugify(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function formatDate(value) {
    if (!value) return '—';
    var date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
    } catch (_) {
      return date.toISOString().slice(0, 10);
    }
  }

  function formatRelativeTime(value) {
    if (!value) return '—';
    var date = value instanceof Date ? value : new Date(value);
    var ms = date.getTime();
    if (Number.isNaN(ms)) return '—';
    var diffSec = Math.round((Date.now() - ms) / 1000);
    var abs = Math.abs(diffSec);
    if (abs < 45) return 'just now';
    var mins = Math.round(abs / 60);
    if (mins < 60) return diffSec >= 0 ? mins + 'm ago' : 'in ' + mins + 'm';
    var hours = Math.round(mins / 60);
    if (hours < 24) return diffSec >= 0 ? hours + 'h ago' : 'in ' + hours + 'h';
    var days = Math.round(hours / 24);
    if (days < 30) return diffSec >= 0 ? days + 'd ago' : 'in ' + days + 'd';
    return formatDate(date);
  }

  function appendChild(parent, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) {
      for (var i = 0; i < child.length; i++) appendChild(parent, child[i]);
      return;
    }
    if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      Object.keys(attrs).forEach(function (key) {
        var val = attrs[key];
        if (val == null || val === false) return;
        if (key === 'className' || key === 'class') {
          el.className = String(val);
        } else if (key === 'dataset' && typeof val === 'object') {
          Object.keys(val).forEach(function (dk) {
            if (val[dk] != null) el.dataset[dk] = String(val[dk]);
          });
        } else if (key === 'style' && typeof val === 'object') {
          Object.keys(val).forEach(function (sk) {
            if (val[sk] == null) return;
            if (sk.indexOf('--') === 0) el.style.setProperty(sk, String(val[sk]));
            else el.style[sk] = val[sk];
          });
        } else if (key === 'html') {
          el.innerHTML = String(val);
        } else if (key === 'text') {
          el.textContent = String(val);
        } else if (key.indexOf('on') === 0 && typeof val === 'function') {
          el.addEventListener(key.slice(2).toLowerCase(), val);
        } else if (val === true) {
          el.setAttribute(key, '');
        } else {
          el.setAttribute(key, String(val));
        }
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      appendChild(el, arguments[i]);
    }
    return el;
  }

  function getToastStack() {
    if (toastStackEl && document.body.contains(toastStackEl)) return toastStackEl;
    toastStackEl = document.createElement('div');
    toastStackEl.className = 'studio-toast-stack';
    toastStackEl.setAttribute('aria-live', 'polite');
    toastStackEl.setAttribute('role', 'status');
    document.body.appendChild(toastStackEl);
    return toastStackEl;
  }

  function toast(message, kind, durationMs) {
    var msg = String(message == null ? '' : message).trim();
    if (!msg) return null;
    var level = kind || 'info';
    var stack = getToastStack();
    var item = h('div', { className: 'studio-toast-item', dataset: { kind: level } });
    if (window.StudioIcons) {
      var iconName = level === 'success' ? 'check' : level === 'error' ? 'warning' : level === 'warn' ? 'warning' : 'info';
      item.innerHTML = window.StudioIcons.svg(iconName, 14);
    }
    item.appendChild(h('span', null, msg));
    stack.appendChild(item);

    // Mirror into legacy #studio-notice when present? Keep stack independent so Media Studio notice isn't clobbered.
    var timeout = Number(durationMs) > 0 ? Number(durationMs) : (level === 'error' ? 5200 : 3200);
    setTimeout(function () {
      item.style.opacity = '0';
      item.style.transition = 'opacity 180ms ease';
      setTimeout(function () { item.remove(); }, 200);
    }, timeout);
    return item;
  }

  function closeAllPopovers(except) {
    activePopovers.forEach(function (entry) {
      if (except && entry.menu === except) return;
      entry.close();
    });
  }

  function bindGlobalPopoverListeners() {
    if (popoverListenersBound) return;
    popoverListenersBound = true;
    document.addEventListener('pointerdown', function (event) {
      activePopovers.forEach(function (entry) {
        if (!entry.menu.contains(event.target) && !entry.trigger.contains(event.target)) {
          entry.close();
        }
      });
    }, true);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && activePopovers.size) {
        closeAllPopovers();
      }
    });
    window.addEventListener('resize', function () {
      closeAllPopovers();
    });
  }

  function positionFloatingPopover(trigger, menu, align) {
    var rect = trigger.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    menu.classList.add('is-floating');
    menu.style.visibility = 'hidden';
    menu.hidden = false;
    menu.classList.add('is-open');
    var mw = menu.offsetWidth || 220;
    var mh = menu.offsetHeight || 160;
    var left = align === 'left' ? rect.left : rect.right - mw;
    left = Math.max(8, Math.min(left, vw - mw - 8));
    var top = rect.bottom + 6;
    if (top + mh > vh - 8 && rect.top - mh - 6 > 8) {
      top = rect.top - mh - 6;
    }
    menu.style.left = left + 'px';
    menu.style.top = Math.max(8, top) + 'px';
    menu.style.visibility = '';
  }

  function attachPopover(trigger, menu, opts) {
    if (!trigger || !menu) return function () {};
    bindGlobalPopoverListeners();
    var options = opts || {};
    var isOpen = false;
    var entry = {
      trigger: trigger,
      menu: menu,
      close: function () {
        if (!isOpen) return;
        isOpen = false;
        menu.classList.remove('is-open');
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        activePopovers.delete(entry);
        if (typeof options.onClose === 'function') options.onClose();
      },
      open: function () {
        closeAllPopovers(menu);
        isOpen = true;
        trigger.setAttribute('aria-expanded', 'true');
        if (options.floating) {
          positionFloatingPopover(trigger, menu, options.align || 'right');
        } else {
          menu.hidden = false;
          menu.classList.add('is-open');
        }
        activePopovers.add(entry);
        if (typeof options.onOpen === 'function') options.onOpen();
      }
    };
    trigger.setAttribute('aria-haspopup', trigger.getAttribute('aria-haspopup') || 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    if (!menu.classList.contains('is-open')) menu.hidden = true;

    function onClick(event) {
      event.stopPropagation();
      if (isOpen) entry.close();
      else entry.open();
    }
    trigger.addEventListener('click', onClick);
    return function detach() {
      entry.close();
      trigger.removeEventListener('click', onClick);
    };
  }

  function openModal(opts) {
    var options = opts || {};
    var previousFocus = document.activeElement;
    var backdrop = h('div', { className: 'studio-modal-backdrop', role: 'presentation' });
    var dialog = h('div', {
      className: 'studio-modal' + (options.wide ? ' wide' : ''),
      role: options.role || 'dialog',
      'aria-modal': 'true',
      'aria-label': options.title || 'Dialog'
    });
    var closeBtn = h('button', {
      type: 'button',
      className: 'icon-btn',
      'aria-label': 'Close',
      html: window.StudioIcons ? window.StudioIcons.svg('close', 15) : '×',
      onClick: function () { finish(options.cancelValue); }
    });
    var head = h('div', { className: 'studio-modal-head' },
      h('h2', null, options.title || 'Notice'),
      closeBtn
    );
    var body = h('div', { className: 'studio-modal-body' });
    if (options.bodyNode instanceof Node) body.appendChild(options.bodyNode);
    else if (options.message) body.appendChild(h('p', { style: { margin: '0' } }, options.message));

    var foot = h('div', { className: 'studio-modal-foot' });
    var settled = false;
    function finish(result) {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus(); } catch (_) {}
      }
      if (typeof options.onResolve === 'function') options.onResolve(result);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(options.cancelValue);
      }
    }
    backdrop.addEventListener('pointerdown', function (event) {
      if (event.target === backdrop && options.dismissible !== false) {
        finish(options.cancelValue);
      }
    });
    document.addEventListener('keydown', onKeyDown, true);
    dialog.appendChild(head);
    dialog.appendChild(body);
    if (Array.isArray(options.buttons) && options.buttons.length) {
      options.buttons.forEach(function (btn) { foot.appendChild(btn(finish)); });
      dialog.appendChild(foot);
    }
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    if (options.focusTarget) {
      setTimeout(function () { try { options.focusTarget.focus(); } catch (_) {} }, 10);
    }
    return { backdrop: backdrop, dialog: dialog, body: body, foot: foot, close: finish };
  }

  function confirm(opts) {
    var cfg = typeof opts === 'string' ? { message: opts } : (opts || {});
    return new Promise(function (resolve) {
      var confirmBtnEl;
      var modal = openModal({
        title: cfg.title || 'Confirm action',
        message: cfg.message || 'Proceed with this action?',
        role: 'alertdialog',
        cancelValue: false,
        onResolve: function (val) { resolve(Boolean(val)); },
        buttons: [
          function (finish) {
            return h('button', {
              type: 'button',
              className: 'btn ghost sm',
              onClick: function () { finish(false); }
            }, cfg.cancelLabel || 'Cancel');
          },
          function (finish) {
            confirmBtnEl = h('button', {
              type: 'button',
              className: 'btn sm ' + (cfg.danger ? 'danger-ghost' : 'story'),
              onClick: function () { finish(true); }
            }, cfg.confirmLabel || 'Confirm');
            return confirmBtnEl;
          }
        ]
      });
      if (confirmBtnEl && modal) {
        setTimeout(function () { try { confirmBtnEl.focus(); } catch (_) {} }, 10);
      }
    });
  }

  function prompt(opts) {
    var cfg = typeof opts === 'string' ? { title: opts } : (opts || {});
    return new Promise(function (resolve) {
      var input = cfg.multiline
        ? h('textarea', {
            className: 'studio-textarea',
            placeholder: cfg.placeholder || '',
            rows: cfg.rows || 3
          })
        : h('input', {
            type: cfg.inputType || 'text',
            className: 'studio-input',
            placeholder: cfg.placeholder || ''
          });
      input.value = cfg.defaultValue != null ? String(cfg.defaultValue) : '';
      var body = h('div', { style: { display: 'grid', gap: '8px' } },
        cfg.message ? h('p', { style: { margin: '0' } }, cfg.message) : null,
        cfg.label ? h('label', { className: 'field-label' }, cfg.label, input) : input
      );
      var submitRef;
      openModal({
        title: cfg.title || 'Input required',
        bodyNode: body,
        cancelValue: null,
        focusTarget: input,
        onResolve: function (val) { resolve(val === undefined ? null : val); },
        buttons: [
          function (finish) {
            return h('button', {
              type: 'button',
              className: 'btn ghost sm',
              onClick: function () { finish(null); }
            }, cfg.cancelLabel || 'Cancel');
          },
          function (finish) {
            submitRef = function () { finish(input.value); };
            return h('button', {
              type: 'button',
              className: 'btn story sm',
              onClick: submitRef
            }, cfg.confirmLabel || 'Save');
          }
        ]
      });
      if (!cfg.multiline) {
        input.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' && submitRef) {
            event.preventDefault();
            submitRef();
          }
        });
      }
      setTimeout(function () {
        try {
          input.focus();
          if (input.select) input.select();
        } catch (_) {}
      }, 15);
    });
  }

  function alert(opts) {
    var cfg = typeof opts === 'string' ? { message: opts } : (opts || {});
    return new Promise(function (resolve) {
      openModal({
        title: cfg.title || 'Notice',
        message: cfg.message || '',
        role: 'alertdialog',
        cancelValue: true,
        onResolve: function () { resolve(); },
        buttons: [
          function (finish) {
            return h('button', {
              type: 'button',
              className: 'btn story sm',
              onClick: function () { finish(true); }
            }, cfg.okLabel || 'OK');
          }
        ]
      });
    });
  }

  function convertImageToWebp(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('No image file selected.'));
      var limit = Number(maxDim) > 0 ? Number(maxDim) : 2200;
      var q = typeof quality === 'number' ? Math.max(0.1, Math.min(1, quality)) : 0.84;
      var rawExt = (String(file.name || '').split('.').pop() || 'jpg').toLowerCase();
      var fallback = {
        blob: file,
        extension: rawExt === 'jpeg' ? 'jpg' : rawExt,
        contentType: file.type || 'image/jpeg',
        width: 0,
        height: 0
      };
      var type = String(file.type || '').toLowerCase();
      if (type !== 'image/png' && type !== 'image/jpeg' && type !== 'image/jpg' && type !== 'image/webp') {
        return resolve(fallback);
      }
      var objectUrl = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width;
          var hPx = img.naturalHeight || img.height;
          var scale = Math.min(1, limit / Math.max(w, hPx, 1));
          var targetW = Math.max(1, Math.round(w * scale));
          var targetH = Math.max(1, Math.round(hPx * scale));
          var canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, targetW, targetH);
          canvas.toBlob(function (blob) {
            URL.revokeObjectURL(objectUrl);
            if (!blob) return resolve(Object.assign({}, fallback, { width: w, height: hPx }));
            resolve({
              blob: blob,
              extension: 'webp',
              contentType: 'image/webp',
              width: targetW,
              height: targetH
            });
          }, 'image/webp', q);
        } catch (_) {
          URL.revokeObjectURL(objectUrl);
          resolve(fallback);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        resolve(fallback);
      };
      img.src = objectUrl;
    });
  }

  async function copyToClipboard(text, html) {
    var plain = String(text == null ? '' : text);
    try {
      if (html && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        var item = new window.ClipboardItem({
          'text/plain': new Blob([plain], { type: 'text/plain' }),
          'text/html': new Blob([String(html)], { type: 'text/html' })
        });
        await navigator.clipboard.write([item]);
        return true;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(plain);
        return true;
      }
    } catch (_) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = plain;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  function downloadFile(name, content, mime) {
    var blob = content instanceof Blob ? content : new Blob([String(content == null ? '' : content)], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name || 'download.txt';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      a.remove();
      URL.revokeObjectURL(url);
    }, 500);
  }

  window.StudioUI = {
    h: h,
    escapeHtml: escapeHtml,
    escapeAttr: escapeAttr,
    slugify: slugify,
    formatDate: formatDate,
    formatRelativeTime: formatRelativeTime,
    toast: toast,
    openModal: openModal,
    confirm: confirm,
    prompt: prompt,
    alert: alert,
    attachPopover: attachPopover,
    closeAllPopovers: closeAllPopovers,
    convertImageToWebp: convertImageToWebp,
    copyToClipboard: copyToClipboard,
    downloadFile: downloadFile
  };
}());

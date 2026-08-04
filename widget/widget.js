/* Bauta — anonymous discussion widget (vanilla JS, works on any blog)
 * Usage:
 *   <div data-bauta data-site="SITE_ID" data-page="/post-slug"></div>
 *   <script src="https://embed.bauta.app/widget.js" async defer></script>
 *
 * Optionally point at a custom API before loading:
 *   <script>window.Bauta = { apiUrl: 'http://localhost:8787' };</script>
 */
(function () {
  'use strict';

  // API origin: explicit override > the origin that served this widget > local dev
  var API = (window.Bauta && window.Bauta.apiUrl) || (function () {
    var scripts = document.getElementsByTagName('script');
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].src || '';
      var m = src.match(/^(https?:\/\/[^/]+)\/.*widget\.js/);
      if (m) return m[1];
    }
    return 'http://localhost:8787';
  })();
  var TOKEN_KEY = 'bauta_token';

  // ---- styles (self-contained so it works on any blog) ----
  var CSS =
    '.bauta{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
      'max-width:100%;margin:1.5rem 0;color:#222;line-height:1.55}' +
    '.bauta-head{display:flex;align-items:center;gap:.5rem;border-bottom:1px solid #e5e7eb;padding-bottom:.75rem;' +
      'font-size:.95rem}' +
    '.bauta-logo{font-size:1.1rem}' +
    '.bauta-note{margin-left:auto;font-size:.8rem;color:#888}' +
    '.bauta-list{margin:1rem 0}' +
    '.bauta-comment{display:flex;gap:.75rem;padding:.75rem 0;border-bottom:1px solid #f0f0f0}' +
    '.bauta-avatar{flex:0 0 auto;border-radius:8px;overflow:hidden}' +
    '.bauta-avatar svg{display:block}' +
    '.bauta-body{min-width:0}' +
    '.bauta-meta{display:flex;align-items:center;gap:.5rem;font-size:.85rem}' +
    '.bauta-handle{font-weight:600;color:#6b4226}' +
    '.bauta-verified{color:#1a7f37;font-weight:700;font-size:.8rem}' +
    '.bauta-time{color:#aaa;margin-left:auto}' +
    '.bauta-text{margin-top:.15rem;white-space:pre-wrap;overflow-wrap:anywhere}' +
    '.bauta-empty,.bauta-error{color:#888;font-size:.9rem}' +
    '.bauta-form{margin-top:1rem}' +
    '.bauta-input{width:100%;box-sizing:border-box;padding:.6rem .75rem;border:1px solid #d1d5db;' +
      'border-radius:8px;font:inherit;resize:vertical;background:#fff;color:#222}' +
    '.bauta-input:focus{outline:2px solid #b45309;border-color:#b45309}' +
    '.bauta-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0;overflow:hidden}' +
    '.bauta-actions{display:flex;align-items:center;gap:.75rem;margin-top:.5rem}' +
    '.bauta-submit{background:#b45309;color:#fff;border:none;border-radius:8px;padding:.5rem 1.25rem;' +
      'font-weight:600;cursor:pointer}' +
    '.bauta-submit:hover{background:#92400e}' +
    '.bauta-status{font-size:.85rem;color:#666}';

  var styleEl = document.createElement('style');
  styleEl.textContent = CSS;
  document.head.appendChild(styleEl);

  // ---- helpers ----
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function getToken() {
    var t = localStorage.getItem(TOKEN_KEY);
    if (!t) { t = uuid(); localStorage.setItem(TOKEN_KEY, t); }
    return t;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function hashSeed(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function colorFromSeed(seed, i) {
    var n = parseInt(seed.slice(i, i + 2), 16) || 0;
    return 'hsl(' + (n % 360) + ', 45%, ' + (38 + (n % 20)) + '%)';
  }

  /* A distinct "brown bag over the head" avatar, deterministic per commenter. */
  function avatarSvg(seed) {
    var base = colorFromSeed(seed, 0);
    var fold = colorFromSeed(seed, 2);
    var eye = parseInt(seed.slice(4, 6), 16) || 0;
    return (
      '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">' +
      '<rect x="4" y="9" width="32" height="27" rx="4" fill="' + base + '"/>' +
      '<path d="M4 13 L10 6 L16 12 L22 6 L28 12 L34 6 L36 13 Z" fill="' + fold + '"/>' +
      '<circle cx="20" cy="25" r="' + (3 + (eye % 2)) + '" fill="rgba(0,0,0,0.3)"/>' +
      '</svg>'
    );
  }

  function fmtTime(iso) {
    var d = new Date(iso + (iso && iso.indexOf('Z') === -1 ? 'Z' : ''));
    var diff = Date.now() - d.getTime();
    if (diff < 60000) return 'just now';
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function renderList(container, comments) {
    container.innerHTML = '';
    if (!comments.length) {
      container.innerHTML = '<p class="bauta-empty">No voices yet — be the first.</p>';
      return;
    }
    comments.forEach(function (c) {
      var node = document.createElement('div');
      node.className = 'bauta-comment';
      node.innerHTML =
        '<div class="bauta-avatar">' + avatarSvg(c.avatar_seed) + '</div>' +
        '<div class="bauta-body">' +
          '<div class="bauta-meta">' +
            '<span class="bauta-handle">' + esc(c.handle) + '</span>' +
            (c.verified ? '<span class="bauta-verified" title="Verified reader">\u2713 verified</span>' : '') +
            '<span class="bauta-time">' + fmtTime(c.created_at) + '</span>' +
          '</div>' +
          '<div class="bauta-text">' + esc(c.body) + '</div>' +
        '</div>';
      container.appendChild(node);
    });
  }

  // ---- build a widget instance for each [data-bauta] ----
  function buildWidget(host) {
    var site = host.getAttribute('data-site');
    var page = host.getAttribute('data-page') || window.location.pathname;
    if (!site) return;

    var shell = document.createElement('div');
    shell.className = 'bauta';
    shell.innerHTML =
      '<div class="bauta-head">' +
        '<span class="bauta-logo">\uD83D\uDD6F</span>' +
        '<strong>Bauta</strong>' +
        '<span>&mdash; anonymous discussion</span>' +
        '<span class="bauta-note">No account. No face. Just your voice.</span>' +
      '</div>' +
      '<div class="bauta-list"></div>' +
      '<form class="bauta-form">' +
        '<textarea class="bauta-input" rows="3" maxlength="2000" placeholder="Share a thought &mdash; no sign-up, stay anonymous&hellip;" required></textarea>' +
        '<input type="text" class="bauta-hp" tabindex="-1" autocomplete="off" aria-hidden="true" />' +
        '<div class="bauta-actions">' +
          '<button type="submit" class="bauta-submit">Speak</button>' +
          '<span class="bauta-status"></span>' +
        '</div>' +
      '</form>';
    host.appendChild(shell);

    var list = shell.querySelector('.bauta-list');
    var form = shell.querySelector('.bauta-form');
    var input = shell.querySelector('.bauta-input');
    var hp = shell.querySelector('.bauta-hp');
    var status = shell.querySelector('.bauta-status');

    function load() {
      fetch(API + '/api/comments?site=' + encodeURIComponent(site) + '&page=' + encodeURIComponent(page))
        .then(function (r) { return r.json(); })
        .then(function (data) { renderList(list, (data && data.comments) || []); })
        .catch(function () { list.innerHTML = '<p class="bauta-error">Could not load the discussion.</p>'; });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text) return;
      if (hp.value) { input.value = ''; return; } // bot tripped the honeypot — drop silently

      status.textContent = 'Sending\u2026';
      fetch(API + '/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site: site, page: page, body: text, token: getToken() })
      })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (data.ok) {
            input.value = '';
            status.textContent = 'Sent. It will appear once approved.';
            setTimeout(function () { status.textContent = ''; }, 4000);
            load();
          } else {
            status.textContent = data.error || 'Something went wrong.';
          }
        })
        .catch(function () { status.textContent = 'Network error — try again.'; });
    });

    load();
  }

  function init() {
    var hosts = document.querySelectorAll('[data-bauta]');
    Array.prototype.forEach.call(hosts, buildWidget);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

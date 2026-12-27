/* ==========================================================================
   EnejiStats — Agent dashboard · shared runtime  (window.AgentKit)
   Loaded by the shell (agent-dashboard.html) and by every agent-*.html tab.

   Everything that more than one file needs lives here exactly once:
   formatting, escaping, the API client, avatars + badges, empty/loading
   states, notifications, event delegation, the bridge to the shell, and the
   tab lifecycle (first load, refresh on show, auto-height reporting).
   ========================================================================== */
(function (global) {
  'use strict';

  /* ── DOM + escaping ─────────────────────────────────────────────────── */
  const $ = id => document.getElementById(id);
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

  /* ── Formatting ─────────────────────────────────────────────────────── */
  const toTitleCase = s => String(s || '').replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  const humanize = s => toTitleCase(String(s || '').replace(/_/g, ' '));

  const fmtDate = d => {
    if (!d) return '—';
    const t = new Date(d);
    return isNaN(t) ? '—' : t.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const fmtNum = (v, dec = 0) => {
    if (v == null || v === '') return '—';
    const n = parseFloat(v);
    return isNaN(n) ? '—' : dec > 0 ? n.toFixed(dec) : n.toLocaleString();
  };
  const calcAge = dob => (dob ? Math.floor((Date.now() - new Date(dob)) / (365.25 * 86400000)) : null);
  const daysUntil = d => Math.ceil((new Date(d) - Date.now()) / 86400000);
  const daysLeft = d => (d ? Math.max(0, daysUntil(d)) : 0);

  const fmtDays = d => {
    if (!d) return '';
    const n = daysUntil(d);
    if (n < 0) return `<span class="text-danger">${Math.abs(n)}d overdue</span>`;
    if (n === 0) return '<span class="text-danger">Expires today</span>';
    if (n <= 30) return `<span class="text-warning">${n}d remaining</span>`;
    return `<span class="text-success">${n}d remaining</span>`;
  };

  /** Only http(s) links are ever rendered as hrefs. */
  const externalUrl = v => {
    const s = String(v || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '';
    return 'https://' + s.replace(/^\/+/, '');
  };

  /* ── Storage (never throws) ─────────────────────────────────────────── */
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    clearAll: () => { try { localStorage.clear(); } catch (e) {} try { sessionStorage.clear(); } catch (e) {} },
  };

  /* ── Bridge to the shell ────────────────────────────────────────────── */
  const parentShell = () => {
    try { if (global.parent && global.parent !== global && global.parent.AgentShell) return global.parent.AgentShell; } catch (e) {}
    return null;
  };
  const host = () => parentShell() || global.AgentShell || null;

  /* ── Toasts ─────────────────────────────────────────────────────────── */
  const TOAST_ICONS = { success: 'fa-circle-check', error: 'fa-circle-xmark', info: 'fa-circle-info', warning: 'fa-triangle-exclamation' };
  const TOAST_COLORS = { success: 'var(--success)', error: 'var(--danger)', info: 'var(--info)', warning: 'var(--warning)' };

  function localToast(msg, type = 'info') {
    let wrap = $('toasts');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toasts';
      wrap.setAttribute('role', 'status');
      wrap.setAttribute('aria-live', 'polite');
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = `toast ${TOAST_ICONS[type] ? type : 'info'}`;
    el.innerHTML = `<i class="fa-solid ${TOAST_ICONS[type] || TOAST_ICONS.info}" style="color:${TOAST_COLORS[type] || TOAST_COLORS.info}"></i><span>${esc(msg)}</span>`;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }
  /** Tabs delegate to the shell so toasts always appear on the visible page. */
  function toast(msg, type) {
    const s = parentShell();
    return s && s.toast ? s.toast(msg, type) : localToast(msg, type);
  }

  /* ── API ────────────────────────────────────────────────────────────── */
  function sessionExpired() {
    store.clearAll();
    try { (global.top || global).location.replace('/login'); } catch (e) { global.location.replace('/login'); }
  }

  function errorMessage(err, status) {
    if (!err) return `HTTP ${status}`;
    if (err.error) return String(err.error);
    if (Array.isArray(err.detail)) return err.detail.map(d => d.msg || d).join('; ');
    if (err.detail) return String(err.detail);
    return 'Request failed';
  }

  async function api(path, opts = {}) {
    const token = store.get('enejistats_token');
    const { body, headers, ...rest } = opts;
    const res = await fetch('/api' + path, {
      credentials: 'include',
      ...rest,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      if (res.status === 401) sessionExpired();
      const err = await res.json().catch(() => null);
      throw new Error(errorMessage(err, res.status));
    }
    return res.status === 204 ? null : res.json();
  }

  /** Public (unauthenticated) lookups; resolves null on any failure. */
  async function publicGet(path, opts = {}) {
    try {
      const res = await fetch('/api/public' + path, { credentials: 'include', ...opts });
      return res.ok ? await res.json() : null;
    } catch (e) { return null; }
  }

  /* ── Session ────────────────────────────────────────────────────────── */
  const Session = {
    data: { role: null, user: null, agent: null, agentId: null },
    /** Mutates in place so a tab that shares this object always sees fresh data. */
    apply(d) {
      const agent = d.agent || d;
      Object.assign(this.data, { role: d.role || null, user: d.user || d, agent, agentId: agent.agent_id || agent.id });
      return this.data;
    },
    merge(patch) { this.data.agent = { ...this.data.agent, ...patch }; return this.data.agent; },
    async load() { return this.apply(await api('/auth/me')); },
    /** Tabs share the shell's session; a tab opened on its own loads its own. */
    async ready() {
      const s = parentShell();
      if (s && s.session && s.session.data.agentId) { this.data = s.session.data; return this.data; }
      return this.load();
    },
    get agentId() { return this.data.agentId; },
    get agent() { return this.data.agent || {}; },
  };
  const agentPath = suffix => `/agent/${Session.agentId}${suffix}`;

  /* ── Shell actions available to tabs (safe when run standalone) ─────── */
  const SILENT = new Set(['rememberPlayers', 'setUnread', 'emit']);
  const HOST_METHODS = [
    'navigate', 'emit', 'rememberPlayers', 'setUnread', 'scrollToFrame',
    'openPlayerStats', 'openPlayerReport', 'printPlayerReport', 'openCreditTokens',
    'openProposal', 'cancelProposal', 'openAddPlayer', 'openGenReport', 'openSettings', 'openPayWizard',
  ];
  const Host = {};
  HOST_METHODS.forEach(name => {
    Host[name] = (...args) => {
      const h = host();
      if (h && typeof h[name] === 'function') return h[name](...args);
      if (!SILENT.has(name)) toast('Open this page from the Agent Dashboard to use this action.', 'warning');
    };
  });

  /* ── Players ────────────────────────────────────────────────────────── */
  const pid = p => (p && (p.id || p.player_id || p.uid)) || '';
  const CONTRACT_BADGE = {
    active: 'badge-active', signed: 'badge-active', expiring_soon: 'badge-expiring',
    pending: 'badge-expiring', offered: 'badge-expiring',
    expired: 'badge-expired', declined: 'badge-expired', terminated: 'badge-expired',
    cancelled: 'badge-none', none: 'badge-none'
  };
  const PROPOSAL_BADGE = { pending: 'badge-expiring', active: 'badge-active', declined: 'badge-expired', expired: 'badge-expired', cancelled: 'badge-none' };
  const PAYMENT_BADGE = {
    confirmed: 'badge-active', active: 'badge-active', approved: 'badge-active',
    pending: 'badge-expiring', 'admin grant': 'badge-active', 'admin extend': 'badge-active',
    'admin cancel': 'badge-expired', rejected: 'badge-expired', cancelled: 'badge-expired'
  };

  const statusBadge = (status, map, fallbackStatus = 'unknown', unknownClass = 'badge-none') => {
    const key = String(status || '').toLowerCase();
    return `<span class="badge ${map[key] || unknownClass}">${esc(humanize(status || fallbackStatus))}</span>`;
  };
  const contractBadge = status => statusBadge(status, CONTRACT_BADGE);
  const posBadge = p => (p && p.position ? `<span class="pos-badge">${esc(p.position)}</span>` : '');
  const catBadge = p => (p && p.category ? `<span class="cat-badge">${esc(toTitleCase(p.category))}</span>` : '');
  const idChip = p => `<span class="p-id">${esc(pid(p))}</span>`;

  const initials = name => {
    const w = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!w.length) return '?';
    return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
  };

  /** Round avatar; falls back to initials when there is no photo or it fails to load. */
  function avatarHtml(p, { size = 46, extraClass = '', attrs = '' } = {}) {
    const ini = initials(p && p.name);
    const inner = p && p.photoUrl
      ? `<img src="${esc(p.photoUrl)}" alt="" loading="lazy" data-initials="${esc(ini)}">`
      : `<span class="av-initials">${esc(ini)}</span>`;
    return `<div class="av ${extraClass}" style="--s:${size}px" ${attrs}>${inner}</div>`;
  }
  document.addEventListener('error', e => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.dataset || !img.dataset.initials) return;
    const span = document.createElement('span');
    span.className = 'av-initials';
    span.textContent = img.dataset.initials;
    img.replaceWith(span);
  }, true);

  /* ── Placeholders ───────────────────────────────────────────────────── */
  const loadingHtml = () => '<div class="loading" role="status"><span class="spinner"></span>Loading…</div>';
  const emptyState = (icon, msg) => `<div class="empty"><i class="${esc(icon)}"></i><p>${esc(msg)}</p></div>`;
  const errorState = msg => `<div class="empty is-error" role="alert"><i class="fa-solid fa-circle-exclamation"></i><p>${esc(msg)}</p></div>`;

  /* ── Event delegation: <el data-action="name" data-id="…"> ──────────── */
  function bindActions(root, handlers) {
    const run = (e, el) => {
      const fn = handlers[el.dataset.action];
      if (!fn) return;
      e.preventDefault();
      fn(el, e);
    };
    root.addEventListener('click', e => {
      const el = e.target.closest('[data-action]');
      if (el && root.contains(el) && !el.disabled) run(e, el);
    });
    root.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target.closest('[data-action][role="button"]');
      if (el && root.contains(el)) run(e, el);
    });
  }

  /* ── Clipboard ──────────────────────────────────────────────────────── */
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /* ── Notifications (used by overview, notifications tab, and the shell) ─ */
  const NOTIF_ICONS = {
    subscription_expiring: ['sub', 'fa-clock'],
    player_contract_expiring: ['contract', 'fa-file-contract'],
    new_player_available: ['player', 'fa-user-plus'],
    admin_message: ['admin', 'fa-bullhorn'],
    proposal_received: ['player', 'fa-paper-plane'],
    proposal_cancelled: ['sub', 'fa-ban'],
    contract_accepted: ['contract', 'fa-circle-check'],
    contract_declined: ['sub', 'fa-circle-xmark'],
    proposal_auto_declined: ['sub', 'fa-robot'],
    player_signed_elsewhere: ['sub', 'fa-user-slash'],
    agent_assigned: ['player', 'fa-handshake'],
    contract_activated: ['contract', 'fa-file-signature'],
    stats_request_submitted: ['stats', 'fa-chart-bar'],
    stats_request_completed: ['stats', 'fa-circle-check'],
    stats_request_approved: ['stats', 'fa-clipboard-check'],
    stats_updated: ['stats', 'fa-rotate'],
    player_stats_update: ['stats', 'fa-chart-line'],
    token_credited: ['token', 'fa-coins'],
    token_deducted: ['token', 'fa-coins'],
    tokens_credited: ['token', 'fa-coins'],
    tokens_deducted: ['token', 'fa-coins'],
    token_purchase_confirmed: ['token', 'fa-cart-shopping'],
    subscription_activated: ['sub', 'fa-crown'],
    subscription_expired: ['sub', 'fa-ban'],
    contract_request: ['contract', 'fa-file-contract'],
    player_signed: ['contract', 'fa-circle-check'],
  };

  function notifHtml(n) {
    const [cls, icon] = NOTIF_ICONS[n.type] || ['info', 'fa-circle-info'];
    const read = n.isRead === true || n.read === true;
    const id = String(n.id || '');
    const clickable = !read && id;
    return `<div class="notif-item"${clickable ? ` role="button" tabindex="0" data-action="read-notification" data-id="${esc(id)}" title="Mark as read"` : ''}>
      <div class="notif-icon ${cls}"><i class="fa-solid ${icon}"></i></div>
      <div class="notif-body">
        <div class="notif-msg ${read ? '' : 'unread'}">${esc(n.message || n.title || 'Notification')}</div>
        <div class="notif-time">${fmtDate(n.createdAt || n.created_at)}</div>
      </div>
      ${read ? '' : '<div class="notif-dot" aria-label="Unread"></div>'}
    </div>`;
  }

  async function fetchNotifications() {
    const r = await api(agentPath('/notifications'));
    const list = Array.isArray(r.notifications) ? r.notifications : [];
    const unread = Number(r.unreadCount ?? r.unread_count ?? 0);
    Host.setUnread(unread);
    return { list, unread };
  }

  async function markNotificationRead(id) {
    if (!id) return;
    try {
      await api(agentPath(`/notifications/${encodeURIComponent(id)}/read`), { method: 'PATCH' });
      Host.emit('notifications:changed');
    } catch (e) { toast(e.message, 'error'); }
  }

  async function markAllNotificationsRead() {
    try {
      await api(agentPath('/notifications/read-all'), { method: 'PATCH' });
      toast('All notifications marked as read.', 'success');
      Host.emit('notifications:changed');
    } catch (e) { toast(e.message, 'error'); }
  }

  /** Clicking an unread notification marks it read. */
  const bindNotificationList = root => bindActions(root, { 'read-notification': el => markNotificationRead(el.dataset.id) });

  /* ── Token balance (subscription tab + credit-tokens modal) ─────────── */
  async function fetchTokens() {
    const t = await api(agentPath('/tokens'));
    return {
      balance: Number(t.balance || t.token_balance || t.tokens || 0),
      locked: Number(t.locked || t.locked_tokens || 0),
    };
  }

  /* ── Tab frame: report content height to the shell ──────────────────── */
  const Frame = {
    ro: null,
    start() {
      if (this.ro || !parentShell() || typeof ResizeObserver === 'undefined') return;
      this.ro = new ResizeObserver(() => this.measure());
      this.ro.observe(document.body);
      this.measure();
    },
    measure() {
      const s = parentShell();
      const h = Math.ceil(document.body.getBoundingClientRect().height);
      if (s && h > 0) s.setFrameHeight(global, h);
    },
  };

  /* ── Tab lifecycle ──────────────────────────────────────────────────────
     Tab.define({
       init():            one-time DOM wiring (optional)
       load(reason):      fetch + render. reason: init | show | poll | refresh | <event>
       refreshOn:[…]      shell events that call load()
       events:{name:fn}   shell events with a custom handler
       poll:true          refresh while this tab is visible (every 20s)
       reloadOnShow:false keep the current view when the tab is re-opened
     }) */
  const Tab = {
    cfg: null, running: null, queued: null,

    define(cfg) {
      this.cfg = cfg;
      document.documentElement.classList.add('is-tab');
      global.AgentTab = {
        wantsPoll: !!cfg.poll,
        show: () => { Frame.measure(); return cfg.reloadOnShow === false ? undefined : this.load('show'); },
        poll: () => (cfg.poll ? this.load('poll') : undefined),
        refresh: () => this.load('refresh'),
        notify: (name, detail) => this.notify(name, detail),
        measure: () => Frame.measure(),
      };
      const start = async () => {
        try { await Session.ready(); }
        catch (e) { document.body.innerHTML = errorState(e.message || 'Could not start this page.'); return; }
        Frame.start();
        if (cfg.init) cfg.init();
        await this.load('init');
        Frame.measure();
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
      else start();
    },

    /** Overlapping loads are coalesced: one runs, the latest request re-runs after it. */
    load(reason) {
      if (this.running) { this.queued = reason; return this.running; }
      const run = async () => {
        try { await this.cfg.load(reason); } catch (e) { console.error('[agent-tab]', e); }
        this.running = null;
        if (this.queued) { const next = this.queued; this.queued = null; return this.load(next); }
      };
      this.running = run();
      return this.running;
    },

    notify(name, detail) {
      const c = this.cfg;
      if (!c) return;
      if (c.refreshOn && c.refreshOn.includes(name)) return this.load(name);
      if (c.events && c.events[name]) return c.events[name](detail);
    },
  };

  global.AgentKit = {
    $, esc, toTitleCase, humanize, fmtDate, fmtNum, calcAge, daysUntil, daysLeft, fmtDays, externalUrl,
    store, host, Host, toast, localToast, api, publicGet, Session, agentPath,
    pid, CONTRACT_BADGE, PROPOSAL_BADGE, PAYMENT_BADGE, statusBadge, contractBadge, posBadge, catBadge, idChip,
    initials, avatarHtml, loadingHtml, emptyState, errorState, bindActions, copyText,
    notifHtml, fetchNotifications, markNotificationRead, markAllNotificationsRead, bindNotificationList, fetchTokens,
    Frame, Tab,
  };
})(window);

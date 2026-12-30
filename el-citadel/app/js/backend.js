/* Koppeling met het Novato Club Platform (Supabase REST).
   Werkt zonder SDK; valt terug op de ingebouwde inhoud als de server niet bereikbaar is. */
(function () {
  const C = window.CONFIG || {};
  const ready = C.SUPABASE_URL && !C.SUPABASE_URL.includes('VUL-IN');
  const H = { apikey: C.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const platform = native ? window.Capacitor.getPlatform() : 'web';
  const cacheGet = k => { try { return JSON.parse(localStorage.getItem('ec-' + k)); } catch (e) { return null; } };
  const cacheSet = (k, v) => { try { localStorage.setItem('ec-' + k, JSON.stringify(v)); } catch (e) {} };

  async function rest(path, opts = {}, ms = 6000) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(`${C.SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...H, ...(opts.headers || {}) }, signal: ctl.signal });
      if (!r.ok) throw new Error(r.status + ' ' + (await r.text()));
      return r.status === 204 || r.status === 201 && !opts.wantBody ? null : r.json();
    } finally { clearTimeout(t); }
  }

  let clubId = cacheGet('club-id');
  async function club() {
    if (clubId) return clubId;
    const rows = await rest(`clubs?slug=eq.${encodeURIComponent(C.CLUB_SLUG)}&select=id`);
    clubId = rows[0] && rows[0].id; cacheSet('club-id', clubId); return clubId;
  }

  // inhoud: eerst server, anders cache, anders ingebouwd
  async function load(key, query, fallback) {
    if (!ready) return fallback;
    try { const id = await club(); const rows = await rest(query(id)); cacheSet(key, rows); return rows; }
    catch (e) { return cacheGet(key) || fallback; }
  }

  const toNews = n => ({ id: n.id, tag: n.tag || 'Nieuws', date: new Date(n.published_at).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' }),
    img: n.image_url || 'img/club/IMG_4749.jpg', t: n.title, lead: n.lead || '',
    body: (n.body || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => p.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\n/g, '<br>')),
    cta: n.cta_url ? { label: n.cta_label || 'Meer info', href: n.cta_url } : null });


  /* ---------- foutmelder: fouten automatisch naar Novato Digital ---------- */
  const IGNORE = /Script error|ResizeObserver|Load failed|Failed to fetch|NetworkError|AbortError|aborted|offline|cancel/i;
  let sentCount = 0;
  function report(message, detail, source) {
    try {
      message = String(message || '').slice(0, 500);
      if (!ready || !message || IGNORE.test(message) || sentCount >= 10) return; // max 10 per sessie
      if (!navigator.onLine) return;
      sentCount++;
      const page = location.pathname.split('/').pop() + location.search;
      club().then(id => rest('rpc/report_error', { method: 'POST', body: JSON.stringify({
        p_club: id, p_source: source || 'app', p_message: message, p_detail: detail ? String(detail).slice(0, 4000) : null,
        p_page: page, p_platform: platform + ' · ' + (navigator.userAgent.match(/(iPhone OS [\d_]+|Android [\d.]+)/) || [''])[0].replace(/_/g, '.') }) })).catch(() => {});
    } catch (e) {}
  }
  addEventListener('error', e => {
    if (e.target && e.target !== window && e.target.tagName) return; // ontbrekende afbeeldingen niet melden
    report(e.message || 'Onbekende fout', (e.error && e.error.stack) || `${e.filename}:${e.lineno}:${e.colno}`);
  });
  addEventListener('unhandledrejection', e => { const r = e.reason || {}; report(r.message || String(r), r.stack); });

  window.Backend = {
    ready, native, platform,
    async news() {
      const rows = await load('news', id => `news?club_id=eq.${id}&published=eq.true&order=published_at.desc&limit=50`, null);
      return rows && rows.length ? rows.map(toNews) : window.NEWS;
    },
    async photos() {
      const rows = await load('photos', id => `photos?club_id=eq.${id}&order=sort.asc,created_at.desc&limit=200`, null);
      return rows && rows.length ? rows.map(p => [p.url, p.caption || '', p.category]) : window.PHOTOS.map(p => ['img/club/' + p[0], p[1], p[2]]);
    },
    async agenda() {
      const since = new Date(Date.now() - 864e5).toISOString();
      const rows = await load('agenda', id => `agenda_items?club_id=eq.${id}&published=eq.true&starts_at=gte.${since}&order=starts_at.asc&limit=100`, null);
      return rows || [];
    },
    async evOverrides() {
      const rows = await load('evovr', id => `app_content?club_id=eq.${id}&key=like.ev.*&select=key,value`, []);
      return rows || [];
    },
    async banner() {
      const now = new Date().toISOString();
      const rows = await load('banner', id => `banners?club_id=eq.${id}&active=eq.true&or=(starts_at.is.null,starts_at.lte.${now})&or=(ends_at.is.null,ends_at.gte.${now})&order=created_at.desc&limit=1`, []);
      return (rows || [])[0] || null;
    },
    async lessonRequest(req) {
      if (!ready) throw new Error('offline');
      const id = await club();
      await rest('lesson_requests', { method: 'POST', body: JSON.stringify({ ...req, club_id: id }), headers: { Prefer: 'return=minimal' } });
    },
    async trainers() {
      const rows = await load('trainers', id => `trainers?club_id=eq.${id}&active=eq.true&order=sort.asc,name.asc`, []);
      return rows || [];
    },
    async slots(trainer, from, to) {
      if (!ready) throw new Error('offline');
      return rest('rpc/trainer_slots', { method: 'POST', body: JSON.stringify({ p_trainer: trainer, p_from: from, p_to: to }) });
    },
    async bookLesson(b) {
      if (!ready) throw new Error('offline');
      const id = await rest('rpc/book_lesson', { method: 'POST', body: JSON.stringify({ ...b, p_push_token: cacheGet('push-token') }) });
      const ids = cacheGet('my-bookings') || []; ids.unshift(id); cacheSet('my-bookings', ids.slice(0, 50));
      return id;
    },
    async myBookings() {
      const ids = cacheGet('my-bookings') || [];
      if (!ready || !ids.length) return [];
      return rest('rpc/my_bookings', { method: 'POST', body: JSON.stringify({ p_ids: ids }) });
    },
    async cancelBooking(id) {
      return rest('rpc/cancel_my_booking', { method: 'POST', body: JSON.stringify({ p_id: id }) });
    },
    report,
    async enablePush() {},
    // status van de meldingen: 'granted' | 'denied' | 'prompt' | 'web'
    async pushStatus() {
      const FM = native && window.Capacitor.Plugins.FirebaseMessaging;
      if (!FM) return 'web';
      try { return (await FM.checkPermissions()).receive; } catch (e) { return 'web'; }
    },
    openAppSettings() {
      const NS = native && window.Capacitor.Plugins.NativeSettings;
      if (!NS) return;
      (platform === 'ios' ? NS.openIOS({ option: 'app' }) : NS.openAndroid({ option: 'application_details' })).catch(() => {});
    },
    track(kind) {
      if (!ready) return;
      club().then(id => rest('app_events', { method: 'POST', body: JSON.stringify({ club_id: id, kind, platform }), headers: { Prefer: 'return=minimal' } })).catch(() => {});
    },
    async registerPush(token) {
      if (!ready || !token) return;
      cacheSet('push-token', token);
      const id = await club();
      await rest('rpc/register_device', { method: 'POST', body: JSON.stringify({ p_token: token, p_club: id, p_platform: platform }) });
    },
  };

  /* ---------- native: pushmeldingen, statusbalk, links ---------- */
  if (native) {
    const P = window.Capacitor.Plugins;
    document.documentElement.classList.add('native');
    if (P.StatusBar) { P.StatusBar.setStyle({ style: 'LIGHT' }).catch(() => {}); }
    // externe links openen in de in-app browser of de juiste app
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href^="http"]'); if (!a) return;
      if (a.target === '_blank' || !a.href.startsWith(location.origin)) {
        e.preventDefault();
        if (/playtomic|instagram|facebook|linkedin|whatsapp|maps\.apple|wa\.me/.test(a.href)) window.open(a.href, '_system');
        else if (P.Browser) P.Browser.open({ url: a.href, presentationStyle: 'popover' }); else window.open(a.href, '_system');
      }
    });
    const FM = P.FirebaseMessaging;
    if (FM) {
      let listening = false;
      const pushInit = async (force) => {
        try {
          let perm = await FM.checkPermissions();
          // pas vragen na een paar keer openen (of bij het boeken van een les), niet bij de allereerste start
          const opens = force ? 99 : (cacheGet('opens') || 0) + 1; if (!force) cacheSet('opens', opens);
          if (perm.receive === 'prompt' && opens >= 2) perm = await FM.requestPermissions();
          if (perm.receive !== 'granted') return;
          const { token } = await FM.getToken();
          await window.Backend.registerPush(token);
          if (!listening) { listening = true; FM.addListener('tokenReceived', ev => window.Backend.registerPush(ev.token)); }
        } catch (e) { /* geen push: app werkt gewoon verder */ }
      };
      window.Backend.enablePush = () => pushInit(true);
      pushInit(false);
      FM.addListener('notificationActionPerformed', ev => {
        const link = ev.notification && ev.notification.data && ev.notification.data.link;
        window.Backend.track('tap:push');
        if (link && /^(beheer\/)?[a-z-]+\.html/.test(link)) location.href = link;
      });
    }
  }
  try { if (!sessionStorage.getItem('ec-open')) { sessionStorage.setItem('ec-open', '1'); window.Backend.track('open'); } } catch (e) {}
  // tikken op belangrijke knoppen tellen (anoniem)
  document.addEventListener('click', e => {
    const a = e.target.closest('a'); if (!a) return;
    const h = a.getAttribute('href') || '';
    if (h.includes('playtomic')) window.Backend.track('tap:playtomic');
    else if (h.includes('instagram.com')) window.Backend.track('tap:instagram');
    else if (h.includes('chat.whatsapp')) window.Backend.track('tap:whatsapp');
  }, true);

  /* ---------- prijzen & contact uit Clubbeheer (app_content) ---------- */
  function applyContent(o) {
    document.querySelectorAll('[data-k]').forEach(el => { if (el.dataset.kd === undefined) el.dataset.kd = el.textContent; el.textContent = o[el.dataset.k] || el.dataset.kd; });
    document.querySelectorAll('[data-kmail]').forEach(a => { if (a.dataset.kd === undefined) a.dataset.kd = a.getAttribute('href'); const d = a.dataset.kd, v = o[a.dataset.kmail];
      a.setAttribute('href', v ? 'mailto:' + v.replace(/\s+/g, '') + (d.includes('?') ? d.slice(d.indexOf('?')) : '') : d); });
    document.querySelectorAll('[data-ktel]').forEach(a => { if (a.dataset.kd === undefined) a.dataset.kd = a.getAttribute('href'); const v = o[a.dataset.ktel];
      a.setAttribute('href', v ? 'tel:' + v.replace(/[^\d+]/g, '').replace(/^0/, '+32') : a.dataset.kd); });
  }
  window.applyContent = applyContent;
  applyContent(cacheGet('content') || {});
  if (ready) club().then(id => rest(`app_content?club_id=eq.${id}&select=key,value`)).then(rows => {
    const o = {}; (rows || []).forEach(r => { o[r.key] = r.value; });
    const changed = JSON.stringify(o) !== JSON.stringify(cacheGet('content') || {});
    cacheSet('content', o); window.EC_OVR = o; if (window.ecPatchData) window.ecPatchData(o); applyContent(o);
    if (changed) document.dispatchEvent(new CustomEvent('ec-content'));
  }).catch(() => {});
})();

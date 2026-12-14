/* El Citadel app — gedeelde logica */
const PLAYTOMIC = 'https://playtomic.com/clubs/el-citadel';
const IG_URL = 'https://www.instagram.com/elcitadelpadel/';
const API = 'https://elcitadel.be/wp-json/tribe/events/v1/events';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const MON = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
const MONL = ['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
const DAYL = ['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'];
const parse = s => { const [d, t] = s.split(' '); const [y, m, dd] = d.split('-'); const [h, mi] = t.split(':'); return new Date(+y, m - 1, +dd, +h, +mi); };
const hm = d => d.toTimeString().slice(0, 5).replace(':', 'u');
const ICON = {
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m9 6 6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m15 18-6-6 6-6"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M7 17 17 7M9 7h8v8"/></svg>',
};

/* tab bar */
(function tabbar() {
  const page = document.body.dataset.tab;
  const t = (id, href, label, svg) => `<a href="${href}" ${page === id ? 'aria-current="page"' : ''}>${svg}${label}</a>`;
  const nav = document.createElement('nav');
  nav.className = 'tabbar'; nav.setAttribute('aria-label', 'Hoofdmenu');
  nav.innerHTML =
    t('home', 'index.html', 'Home', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>') +
    t('agenda', 'agenda.html', 'Agenda', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4.5" width="18" height="17" rx="3"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/></svg>') +
    `<a href="boeken.html" class="book" ${page === 'boeken' ? 'aria-current="page"' : ''}><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8.5"/><path d="M6 6.5c2.5 2 2.5 9 0 11M18 6.5c-2.5 2-2.5 9 0 11"/></svg></span>Boek veld</a>` +
    t('nieuws', 'nieuws.html', 'Nieuws', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4.5h12.5V20H6a2 2 0 0 1-2-2zM16.5 8.5H20V18a2 2 0 0 1-2 2M7.5 8.5h5.5M7.5 12h5.5M7.5 15.5h3"/></svg>') +
    t('meer', 'meer.html', 'Meer', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>');
  document.body.appendChild(nav);
})();

/* compact header on scroll */
const head = $('.head');
if (head) addEventListener('scroll', () => head.classList.toggle('scrolled', scrollY > 40), { passive: true });

/* back button: real history when possible */
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', e => {
  if (history.length > 1 && document.referrer.startsWith(location.origin)) { e.preventDefault(); history.back(); }
}));

function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2400);
}

/* ---------- events: live van elcitadel.be, met snapshot als reserve ---------- */
function categorize(title) {
  const t = title.toLowerCase();
  if (t.includes('stage') || t.includes('les')) return ['Lessen', ''];
  if (t.includes('rack')) return ['Rack & Snack', 'y'];
  if (t.includes('dinner') || t.includes('sjansen') || t.includes('jingle')) return ['Events', 'p'];
  return ['Club', ''];
}
const decode = s => { const d = document.createElement('textarea'); d.innerHTML = s; return d.value; };
function clean(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const ok = { P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, UL: 1, OL: 1, LI: 1, H2: 'h3', H3: 'h3', H4: 'h3' };
  const walk = n => [...n.childNodes].map(c => {
    if (c.nodeType === 3) return esc(c.textContent);
    if (c.nodeType !== 1) return '';
    const inner = walk(c), tag = ok[c.tagName];
    if (!tag) return inner;
    const t = tag === 1 ? c.tagName.toLowerCase() : tag;
    return t === 'br' ? '<br>' : `<${t}>${inner}</${t}>`;
  }).join('');
  return walk(doc.body).replace(/<p>\s*(&nbsp;)?\s*<\/p>/g, '');
}
function normalize(e) {
  const img = e.image && e.image.url ? e.image.url : '';
  return { id: e.id, t: decode(e.title), s: e.start_date, e: e.end_date, cost: e.cost || '', img: img,
    d: decode((e.description || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(), html: clean(e.description || ''), url: e.url };
}
/* vaste wekelijkse momenten die niet (altijd) in de website-agenda staan */
function withWeekly(list) {
  const out = list.slice(), d = new Date(); d.setHours(0, 0, 0, 0);
  const pad = n => String(n).padStart(2, '0');
  for (let i = 0; i < 56; i++, d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== 3) continue; // woensdag
    const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (out.some(e => e.s.startsWith(day + ' 12') && /rack/i.test(e.t))) continue;
    out.push({ id: 'rs-' + day, t: 'Rack & Snack Wednesdays', s: day + ' 12:00:00', e: day + ' 14:00:00', cost: '', img: '',
      d: 'Elke woensdag van 12u tot 14u: padel en een hapje. Inschrijven via Playtomic.',
      html: '<p>Elke woensdag van <strong>12u tot 14u</strong>: een potje padel, een lekkere bite en vooral veel gezelligheid.</p><p>Inschrijven via Playtomic.</p>',
      url: 'https://elcitadel.be/agenda/' });
  }
  return out;
}
async function loadEvents() {
  const today = new Date(); const ymd = today.toISOString().slice(0, 10);
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(`${API}?per_page=50&start_date=${ymd}`, { signal: ctl.signal });
    if (!r.ok) throw 0;
    const j = await r.json();
    const list = j.events.map(normalize);
    try { localStorage.setItem('ec-events', JSON.stringify(list)); } catch (e) {}
    return { list: withWeekly(list), live: true };
  } catch (err) {
    let list = null; try { list = JSON.parse(localStorage.getItem('ec-events')); } catch (e) {}
    list = (list || window.EV_SNAPSHOT || []).map(x => ({ ...x, img: x.img && !x.img.startsWith('http') ? 'https://elcitadel.be/wp-content/uploads/' + x.img : x.img }));
    return { list: withWeekly(list.filter(x => parse(x.e) >= new Date(ymd))), live: false };
  }
}
function evImg(e) {
  const t = e.t.toLowerCase();
  if (t.includes('rack')) return 'img/club/Events-El-Citadel-2026-19-scaled.jpg';
  if (t.includes('dinner')) return 'img/club/Events-El-Citadel-2026-18-scaled.jpg';
  if (t.includes('jingle')) return 'img/club/DOP_3496-1024x683.jpg';
  if (t.includes('sjansen')) return 'img/club/DOP_3769-1024x683.jpg';
  if (t.includes('stage')) return 'img/club/Ontwerp-zonder-titel-6-1-1024x512.jpg';
  return 'img/club/IMG_4749.jpg';
}
function evRow(e) {
  const s = parse(e.s), en = parse(e.e), [cat, cls] = categorize(e.t);
  return `<a class="ev" href="event.html?id=${e.id}"><div class="cal"><span>${MON[s.getMonth()]}</span><b>${s.getDate()}</b></div>
    <div class="tx"><b>${esc(e.t)}</b><small><span class="badge ${cls}">${cat}</span>${DAYL[s.getDay()].slice(0, 2)} ${hm(s)}–${hm(en)}</small></div>${ICON.chev}</a>`;
}


/* ---------- delen, agenda en afbeeldingen: werkt in de app én in de browser ---------- */
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const plugin = n => NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins[n];
async function shareIt({ title, text, url }) {
  const S = plugin('Share');
  try {
    if (S) return await S.share({ title, text, url, dialogTitle: 'Delen' });
    if (navigator.share) return await navigator.share({ title, text, url });
  } catch (e) { if (/cancel|abort/i.test(String(e && (e.message || e.name)))) return; }
  const full = [text, url].filter(Boolean).join('\n');
  try { await navigator.clipboard.writeText(full); toast('Link gekopieerd'); }
  catch (e) { location.href = 'mailto:?subject=' + encodeURIComponent(title || '') + '&body=' + encodeURIComponent(full); }
}
async function addToCalendar({ id, title, start, end, location: loc, url, description }) {
  const C = plugin('CapacitorCalendar');
  if (C) {
    try { await C.createEventWithPrompt({ title, startDate: start.getTime(), endDate: end.getTime(), location: loc, url, description }); return; }
    catch (e) { toast('Agenda openen lukt niet'); return; }
  }
  const f = d => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//El Citadel//NL', 'BEGIN:VEVENT', 'UID:' + id + '@elcitadel.be', 'DTSTAMP:' + f(new Date()),
    'DTSTART:' + f(start), 'DTEND:' + f(end), 'SUMMARY:' + title, 'LOCATION:' + String(loc || '').replace(/,/g, '\\,'), 'URL:' + (url || ''), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'el-citadel-' + id + '.ics';
  document.body.appendChild(a); a.click(); a.remove(); toast('Agenda-item gedownload');
}
/* afbeelding schermvullend tonen (bv. menukaart): <a data-zoom href="img.png"> */
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-zoom]'); if (!a) return;
  e.preventDefault();
  const v = document.createElement('div'); v.className = 'zoomview'; v.setAttribute('role', 'dialog');
  v.innerHTML = `<button class="x" aria-label="Sluiten"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 6 6 18M6 6l12 12"/></svg></button><div class="sc"><img src="${esc(a.getAttribute('href'))}" alt="${esc(a.querySelector('img')?.alt || '')}"></div>`;
  const close = () => { v.remove(); document.body.style.overflow = ''; };
  v.querySelector('.x').onclick = close; v.addEventListener('click', ev => { if (ev.target === v) close(); });
  document.body.appendChild(v); document.body.style.overflow = 'hidden';
});

/* service worker */
// in de native app zitten alle bestanden al in de app; de service worker is alleen voor de webversie
if ('serviceWorker' in navigator && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

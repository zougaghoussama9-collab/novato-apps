/* Beheerpaneel El Citadel app — Novato Club Platform */
const sb = supabase.createClient(window.CONFIG.SUPABASE_URL, window.CONFIG.SUPABASE_ANON_KEY);
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = d => new Date(d).toLocaleString('nl-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDay = d => new Date(d).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' });
let CLUB = null;
let COACH = null; /* lijst trainer-id's als een coach inlogt, anders null */
let UID = null;

function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('bad', bad); t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2600);
}
function fail(e) { console.error(e); toast(e?.message || 'Er ging iets mis', true); reportError(e?.message || String(e), e?.stack); }
let errSent = 0;
function reportError(message, detail) {
  try {
    if (!message || /Failed to fetch|NetworkError|Load failed|AbortError/i.test(message) || errSent++ >= 10 || !navigator.onLine) return;
    const club = CLUB?.id; if (!club) return;
    sb.rpc('report_error', { p_club: club, p_source: 'beheer', p_message: String(message).slice(0, 500), p_detail: detail ? String(detail).slice(0, 4000) : null,
      p_page: location.hash || '#overzicht', p_platform: (location.pathname.includes('/beheer/') ? 'app' : 'web') + ' · ' + navigator.userAgent.slice(0, 120) }).then(() => {}, () => {});
  } catch (e) {}
}
addEventListener('error', e => { if (e.target && e.target !== window && e.target.tagName) return; reportError(e.message, e.error && e.error.stack); });
addEventListener('unhandledrejection', e => { const r = e.reason || {}; reportError(r.message || String(r), r.stack); });

/* in de app: terugknop tonen */
if (document.documentElement.classList.contains('inapp-mode')) document.querySelectorAll('.inapp').forEach(e => e.hidden = false);

/* ---------- login ---------- */
async function boot() {
  if (!window.CONFIG.SUPABASE_URL || window.CONFIG.SUPABASE_URL.includes('VUL-IN')) return showLogin('De app is nog niet gekoppeld aan de server. Neem contact op met Novato Digital.');
  try { await bootInner(); } catch (e) { showLogin('Verbinding mislukt. Probeer het zo opnieuw.'); console.error(e); }
}
async function bootInner() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showLogin();
  const { data: club, error } = await sb.from('clubs').select('*').eq('slug', window.CONFIG.CLUB_SLUG).single();
  if (error) return fail(error);
  const { data: ok } = await sb.rpc('is_club_admin', { c: club.id });
  UID = session.user.id; COACH = null;
  if (!ok) {
    const { data: mine } = await sb.from('trainers').select('id').eq('club_id', club.id).eq('user_id', UID);
    if (!mine || !mine.length) { await sb.auth.signOut(); showLogin('Dit account heeft geen beheerrechten voor deze club.'); return; }
    COACH = mine.map(t => t.id);
    /* dit toestel koppelen aan de coach: zo krijgt hij een melding als de club een les bevestigt */
    try { const tok = JSON.parse(localStorage.getItem('ec-push-token')); if (tok) await sb.from('trainers').update({ push_token: tok }).in('id', COACH); } catch (e) {}
  }
  CLUB = club;
  document.body.classList.toggle('coach', !!COACH);
  if (COACH) { document.title = 'Coachpaneel · El Citadel'; const s = document.querySelector('.brand small'); if (s) s.textContent = 'Coachpaneel'; }
  document.querySelectorAll('#nav a, .tabs a, .sheet a[data-v]').forEach(a => { a.hidden = !!COACH && !['boekingen', 'trainers'].includes(a.dataset.v); });
  if ($('#moreBtn')) $('#moreBtn').hidden = !!COACH;
  if (COACH && !['#boekingen', '#trainers'].includes(location.hash)) location.hash = '#trainers';
  $('#clubName').textContent = club.name;
  $('#who').textContent = session.user.email; $('#mWho').textContent = 'Ingelogd als ' + session.user.email;
  $('#login').hidden = true; $('#shell').hidden = false;
  refreshBadge(); route();
}
function showLogin(msg = '') { $('#shell').hidden = true; $('#login').hidden = false; $('#loginErr').textContent = msg; }
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const b = e.submitter; b.disabled = true; $('#loginErr').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value });
  b.disabled = false;
  if (error) { $('#loginErr').textContent = 'E-mail of wachtwoord klopt niet.'; return; }
  boot();
});
$('#logout').addEventListener('click', async () => { await sb.auth.signOut(); location.hash = ''; showLogin(); });

/* ---------- routing ---------- */
const TITLES = { overzicht: 'Overzicht', nieuws: 'Nieuws', fotos: 'Foto’s', banners: 'Banners', agenda: 'Agenda', teksten: 'Prijzen & contact', push: 'Pushmeldingen', lessen: 'Lesaanvragen', boekingen: 'Lesboekingen', trainers: 'Trainers' };
const sheet = $('#sheet');
function closeSheet() { sheet.hidden = true; $('#moreBtn').setAttribute('aria-expanded', 'false'); }
$('#moreBtn').addEventListener('click', () => { const open = sheet.hidden; sheet.hidden = !open; $('#moreBtn').setAttribute('aria-expanded', String(open)); });
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
$('#mLogout').addEventListener('click', () => $('#logout').click());
const VIEWS = { overzicht, nieuws, agenda, teksten, fotos, banners, push, lessen, boekingen, trainers };
function route() {
  const v = (location.hash || '#overzicht').slice(1);
  const ok = VIEWS[v] && (!COACH || ['boekingen', 'trainers'].includes(v));
  const fn = ok ? VIEWS[v] : COACH ? trainers : overzicht;
  const cur = ok ? v : COACH ? 'trainers' : 'overzicht';
  document.querySelectorAll('#nav a, .tabs a, .sheet a[data-v]').forEach(a => a.dataset.v === cur ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#moreBtn').classList.toggle('on', ['nieuws', 'agenda', 'teksten', 'fotos', 'banners', 'lessen'].includes(cur));
  $('#mTitle').textContent = TITLES[cur] || 'Beheer';
  closeSheet(); scrollTo(0, 0);
  $('#view').innerHTML = '<div class="empty">Laden…</div>';
  fn().catch(fail);
}
addEventListener('hashchange', () => CLUB && route());

async function refreshBadge() {
  if (COACH) {
    const { count: nb } = await sb.from('lesson_bookings').select('id', { count: 'exact', head: true }).in('trainer_id', COACH).eq('status', 'aangevraagd').gte('starts_at', new Date().toISOString());
    document.querySelectorAll('[data-badge=book]').forEach(c => { c.hidden = !nb; c.textContent = nb || ''; });
    return;
  }
  const { count } = await sb.from('lesson_requests').select('id', { count: 'exact', head: true }).eq('club_id', CLUB.id).eq('status', 'nieuw');
  document.querySelectorAll('[data-badge=les]').forEach(b => { b.hidden = !count; b.textContent = count || ''; });
  const { count: nb } = await sb.from('lesson_bookings').select('id', { count: 'exact', head: true }).eq('club_id', CLUB.id).eq('status', 'aangevraagd').gte('starts_at', new Date().toISOString());
  document.querySelectorAll('[data-badge=book]').forEach(c => { c.hidden = !nb; c.textContent = nb || ''; });
}

/* ---------- foto's verkleinen en uploaden ---------- */
async function upload(file) {
  const img = await createImageBitmap(file);
  const max = 1600, scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
  const path = COACH ? `coach/${UID}/${crypto.randomUUID()}.jpg` : `${CLUB.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from('media').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw error;
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
}

/* ---------- dialoog-helper ---------- */
function openForm(title, fields, values = {}, onSave) {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog" novalidate><div class="dhead"><h2>${esc(title)}</h2><button type="button" class="btn" value="cancel" data-close aria-label="Sluiten">✕</button></div>
    ${fields.map(f => {
      const v = values[f.name] ?? f.value ?? '';
      if (f.type === 'textarea') return `<div class="field"><label for="f_${f.name}">${f.label}</label><textarea id="f_${f.name}" name="${f.name}" ${f.required ? 'required' : ''}>${esc(v)}</textarea>${f.help ? `<small>${f.help}</small>` : ''}</div>`;
      if (f.type === 'image') return `<div class="field"><label for="f_${f.name}">${f.label}</label>${v ? `<img src="${esc(v)}" alt="" style="width:120px;border-radius:10px">` : ''}<input id="f_${f.name}" name="${f.name}" type="file" accept="image/*"><input type="hidden" name="${f.name}__old" value="${esc(v)}"></div>`;
      if (f.type === 'checkbox') return `<label style="display:flex;gap:10px;align-items:center;font-weight:700"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''} style="width:20px;height:20px"> ${f.label}</label>`;
      if (f.type === 'select') return `<div class="field"><label for="f_${f.name}">${f.label}</label><select id="f_${f.name}" name="${f.name}">${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
      return `<div class="field"><label for="f_${f.name}">${f.label}</label><input id="f_${f.name}" name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${f.required ? 'required' : ''}>${f.help ? `<small>${f.help}</small>` : ''}</div>`;
    }).join('')}
    <div class="dfoot"><button type="button" class="btn" data-close>Annuleren</button><button class="btn primary" type="submit">Opslaan</button></div></form>`;
  d.querySelectorAll('[data-close]').forEach(b => b.onclick = () => d.close());
  d.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const form = e.target, btn = form.querySelector('[type=submit]');
    for (const f of fields) if (f.required && !form[f.name].value.trim()) { form[f.name].focus(); toast(`Vul “${f.label}” in`, true); return; }
    btn.disabled = true; btn.textContent = 'Opslaan…';
    try {
      const out = {};
      for (const f of fields) {
        if (f.type === 'image') { const file = form[f.name].files[0]; out[f.name] = file ? await upload(file) : (form[f.name + '__old'].value || null); }
        else if (f.type === 'checkbox') out[f.name] = form[f.name].checked;
        else if (f.type === 'datetime-local') out[f.name] = form[f.name].value ? new Date(form[f.name].value).toISOString() : null;
        else out[f.name] = form[f.name].value.trim() || null;
      }
      await onSave(out); d.close(); route();
    } catch (err) { fail(err); btn.disabled = false; btn.textContent = 'Opslaan'; }
  };
  d.showModal();
}
async function confirmDelete(what) { return confirm(`${what} verwijderen? Dit kan niet ongedaan worden.`); }

/* ---------- OVERZICHT ---------- */
async function overzicht() {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [dev, opens, les, news, ev] = await Promise.all([
    sb.from('push_devices').select('token', { count: 'exact', head: true }).eq('club_id', CLUB.id),
    sb.from('app_events').select('id', { count: 'exact', head: true }).eq('club_id', CLUB.id).eq('kind', 'open').gte('created_at', since),
    sb.from('lesson_requests').select('id', { count: 'exact', head: true }).eq('club_id', CLUB.id).eq('status', 'nieuw'),
    sb.from('news').select('id', { count: 'exact', head: true }).eq('club_id', CLUB.id),
    sb.from('app_events').select('kind, created_at').eq('club_id', CLUB.id).gte('created_at', new Date(Date.now() - 14 * 864e5).toISOString()).limit(5000),
  ]);
  const days = [...Array(14)].map((_, i) => { const d = new Date(Date.now() - (13 - i) * 864e5); return d.toISOString().slice(0, 10); });
  const per = Object.fromEntries(days.map(d => [d, 0]));
  (ev.data || []).filter(x => x.kind === 'open').forEach(x => { const k = x.created_at.slice(0, 10); if (k in per) per[k]++; });
  const max = Math.max(1, ...Object.values(per));
  const taps = {}; (ev.data || []).filter(x => x.kind.startsWith('tap:')).forEach(x => taps[x.kind] = (taps[x.kind] || 0) + 1);
  const label = { 'tap:playtomic': 'Naar Playtomic', 'tap:trainer-booking': 'Les geboekt bij trainer', 'tap:lesson': 'Lesaanvraag', 'tap:instagram': 'Naar Instagram', 'tap:whatsapp': 'WhatsApp-groep' };
  $('#view').innerHTML = `<div class="vhead"><div><h1>Overzicht</h1><p>Zo gebruiken jullie leden de app.</p></div></div>
    <div class="stats">
      <div class="stat" style="background:var(--teal)"><b>${opens.count ?? 0}</b><span>Keer geopend (30 dagen)</span></div>
      <div class="stat" style="background:var(--peach)"><b>${dev.count ?? 0}</b><span>Toestellen met pushmeldingen</span></div>
      <div class="stat" style="background:var(--yellow)"><b>${les.count ?? 0}</b><span>Nieuwe lesaanvragen</span></div>
      <div class="stat" style="background:var(--paper);border:1px solid var(--line)"><b>${news.count ?? 0}</b><span>Nieuwsberichten</span></div>
    </div>
    <div class="row">
      <div class="card"><h2>Laatste 14 dagen</h2><div class="bars" aria-label="Aantal keer geopend per dag">${days.map(d => `<div style="height:${Math.round(per[d] / max * 100)}%" title="${per[d]} keer op ${d}"><span>${+d.slice(8)}</span></div>`).join('')}</div><div style="height:24px"></div></div>
      <div class="card"><h2>Wat doen leden?</h2><p class="muted" style="margin:6px 0 10px">Tikken in de laatste 14 dagen</p>
        ${Object.keys(label).map(k => `<div class="item" style="padding:8px 0"><span class="tx">${label[k]}</span><b>${taps[k] || 0}</b></div>`).join('')}</div>
    </div>
    <div class="card"><h2>Snel</h2><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
      <a class="btn peach" href="#push">Pushmelding versturen</a><a class="btn" href="#nieuws">Nieuwsbericht plaatsen</a><a class="btn" href="#fotos">Foto’s toevoegen</a></div>
      <p class="muted" style="margin-top:12px;font-size:.88rem">De agenda komt automatisch van elcitadel.be. Events plaatsen jullie zoals gewoonlijk op de website.</p></div>`;
}

/* ---------- NIEUWS ---------- */
const NEWS_FIELDS = [
  { name: 'title', label: 'Titel', required: true },
  { name: 'tag', label: 'Label', help: 'Bijvoorbeeld Interclub, Event, Club' },
  { name: 'lead', label: 'Korte samenvatting', help: 'Eén zin die in de lijst verschijnt' },
  { name: 'body', label: 'Tekst', type: 'textarea', help: 'Laat een lege regel tussen alinea’s' },
  { name: 'image_url', label: 'Foto', type: 'image' },
  { name: 'cta_label', label: 'Knoptekst (optioneel)', help: 'Bijvoorbeeld “Inschrijven via Playtomic”' },
  { name: 'cta_url', label: 'Knoplink (optioneel)', type: 'url' },
  { name: 'published', label: 'Zichtbaar in de app', type: 'checkbox', value: true },
];
async function nieuws() {
  const { data, error } = await sb.from('news').select('*').eq('club_id', CLUB.id).order('published_at', { ascending: false });
  if (error) throw error;
  $('#view').innerHTML = `<div class="vhead"><div><h1>Nieuws</h1><p>Berichten verschijnen meteen in de app.</p></div><button class="btn primary" id="add">+ Nieuw bericht</button></div>
    <div class="list">${data.length ? data.map(n => `<div class="item">${n.image_url ? `<img src="${esc(n.image_url)}" alt="">` : '<img alt="">'}
      <div class="tx"><b>${esc(n.title)}</b><small>${esc(n.tag || 'Nieuws')} · ${fmtDay(n.published_at)} ${n.published ? '' : '· <span class="pill off">verborgen</span>'}</small></div>
      <div class="acts"><button class="btn" data-edit="${n.id}">Wijzig</button><button class="btn danger" data-del="${n.id}" aria-label="Verwijder">✕</button></div></div>`).join('')
      : '<p class="empty">Nog geen nieuws. Plaats jullie eerste bericht.</p>'}</div>`;
  $('#add').onclick = () => openForm('Nieuw bericht', NEWS_FIELDS, {}, v => sb.from('news').insert({ ...v, club_id: CLUB.id }).then(r => { if (r.error) throw r.error; toast('Bericht geplaatst'); }));
  $('#view').onclick = async e => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) { const n = data.find(x => x.id === ed.dataset.edit); openForm('Bericht wijzigen', NEWS_FIELDS, n, v => sb.from('news').update(v).eq('id', n.id).then(r => { if (r.error) throw r.error; toast('Opgeslagen'); })); }
    if (del && await confirmDelete('Dit bericht')) { const r = await sb.from('news').delete().eq('id', del.dataset.del); r.error ? fail(r.error) : (toast('Verwijderd'), route()); }
  };
}

/* ---------- FOTO'S ---------- */
const CATS = ['Interclub', 'Events', 'Rack & Snack', 'Tennis', 'Stages', 'Club', 'La Cantina', 'Jeugd', 'Sportdagen', 'Teambuilding'];
async function fotos() {
  const { data, error } = await sb.from('photos').select('*').eq('club_id', CLUB.id).order('created_at', { ascending: false });
  if (error) throw error;
  $('#view').innerHTML = `<div class="vhead"><div><h1>Foto’s</h1><p>Sleep foto’s hierheen of kies ze. Ze worden automatisch verkleind.</p></div></div>
    <div class="drop" id="drop"><p><b>Sleep foto’s hierheen</b> of</p><div style="display:flex;gap:10px;justify-content:center;align-items:center;margin-top:10px;flex-wrap:wrap">
      <select id="cat" style="width:auto">${CATS.map(c => `<option>${c}</option>`).join('')}</select>
      <label class="btn primary" for="files">Kies foto’s</label><input id="files" type="file" accept="image/*" multiple hidden></div><p class="muted" id="prog" style="margin-top:8px"></p></div>
    <div class="gallery">${data.map(p => `<div class="ph"><img src="${esc(p.url)}" alt="${esc(p.caption || '')}" loading="lazy"><div class="cap">${esc(p.caption || p.category)}</div><button data-del="${p.id}" aria-label="Verwijder foto">✕</button></div>`).join('') || '<p class="empty" style="grid-column:1/-1">Nog geen foto’s.</p>'}</div>`;
  const go = async files => {
    const list = [...files].filter(f => f.type.startsWith('image/')); if (!list.length) return;
    let done = 0; const cat = $('#cat').value;
    for (const f of list) {
      $('#prog').textContent = `Uploaden ${done + 1} van ${list.length}…`;
      try { const url = await upload(f); const r = await sb.from('photos').insert({ club_id: CLUB.id, url, category: cat, caption: f.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ') }); if (r.error) throw r.error; done++; }
      catch (e) { fail(e); }
    }
    toast(`${done} foto${done === 1 ? '' : '’s'} toegevoegd`); route();
  };
  $('#files').onchange = e => go(e.target.files);
  const drop = $('#drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); go(e.dataTransfer.files); };
  $('.gallery').onclick = async e => {
    const del = e.target.closest('[data-del]');
    if (del && await confirmDelete('Deze foto')) { const r = await sb.from('photos').delete().eq('id', del.dataset.del); r.error ? fail(r.error) : (toast('Foto verwijderd'), route()); }
  };
}

/* ---------- BANNERS ---------- */
const BANNER_FIELDS = [
  { name: 'title', label: 'Titel', required: true, help: 'Bijvoorbeeld “Jingle Balls · 20 december”' },
  { name: 'text', label: 'Tekst', help: 'Korte zin onder de titel' },
  { name: 'image_url', label: 'Afbeelding', type: 'image' },
  { name: 'link_url', label: 'Link', type: 'url', help: 'Waar gaat de banner naartoe? Bv. Playtomic' },
  { name: 'starts_at', label: 'Zichtbaar vanaf (optioneel)', type: 'datetime-local' },
  { name: 'ends_at', label: 'Zichtbaar tot (optioneel)', type: 'datetime-local' },
  { name: 'active', label: 'Actief', type: 'checkbox', value: true },
];
const toLocal = d => d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
async function banners() {
  const { data, error } = await sb.from('banners').select('*').eq('club_id', CLUB.id).order('created_at', { ascending: false });
  if (error) throw error;
  $('#view').innerHTML = `<div class="vhead"><div><h1>Banners</h1><p>Een banner staat bovenaan de homepage van de app. Handig voor acties en events.</p></div><button class="btn primary" id="add">+ Nieuwe banner</button></div>
    <div class="list">${data.length ? data.map(b => `<div class="item">${b.image_url ? `<img src="${esc(b.image_url)}" alt="">` : '<img alt="">'}
      <div class="tx"><b>${esc(b.title)}</b><small>${b.active ? 'Actief' : '<span class="pill off">uit</span>'}${b.ends_at ? ' · tot ' + fmt(b.ends_at) : ''}</small></div>
      <div class="acts"><button class="btn" data-edit="${b.id}">Wijzig</button><button class="btn danger" data-del="${b.id}" aria-label="Verwijder">✕</button></div></div>`).join('')
      : '<p class="empty">Geen banners. Maak er een voor jullie volgende event.</p>'}</div>`;
  $('#add').onclick = () => openForm('Nieuwe banner', BANNER_FIELDS, {}, v => sb.from('banners').insert({ ...v, club_id: CLUB.id }).then(r => { if (r.error) throw r.error; toast('Banner staat online'); }));
  $('#view').onclick = async e => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) { const b = data.find(x => x.id === ed.dataset.edit); openForm('Banner wijzigen', BANNER_FIELDS, { ...b, starts_at: toLocal(b.starts_at), ends_at: toLocal(b.ends_at) }, v => sb.from('banners').update(v).eq('id', b.id).then(r => { if (r.error) throw r.error; toast('Opgeslagen'); })); }
    if (del && await confirmDelete('Deze banner')) { const r = await sb.from('banners').delete().eq('id', del.dataset.del); r.error ? fail(r.error) : (toast('Verwijderd'), route()); }
  };
}

/* ---------- AGENDA (eigen items naast elcitadel.be) ---------- */
const AGENDA_FIELDS = [
  { name: 'title', label: 'Titel', required: true, help: 'Bijvoorbeeld “Kids padel: start nieuwe reeks”' },
  { name: 'category', label: 'Categorie in de agenda', type: 'select', options: ['Events', 'Rack & Snack', 'Stages'] },
  { name: 'starts_at', label: 'Start', type: 'datetime-local', required: true },
  { name: 'ends_at', label: 'Einde (optioneel)', type: 'datetime-local' },
  { name: 'price', label: 'Prijs (optioneel)', help: 'Bijvoorbeeld “€10 leden · €15 niet-leden”' },
  { name: 'description', label: 'Uitleg', type: 'textarea', help: 'Wat, voor wie, praktische info. Een lege regel maakt een nieuwe alinea.' },
  { name: 'image_url', label: 'Afbeelding (optioneel)', type: 'image' },
  { name: 'signup_url', label: 'Inschrijven via (optioneel)', help: 'Link (bv. Playtomic of WhatsApp-groep) of e-mailadres. Leeg = geen knop.' },
  { name: 'published', label: 'Zichtbaar in de app', type: 'checkbox', value: true },
];
/* ---------- PRIJZEN & CONTACT ---------- */
const CPAGES = [['Veldprijzen, credits & lidmaatschap', '../boeken.html'], ['Lessen & trainers', '../trainers.html'], ['Contact', '../meer.html'], ['Teambuilding & sportdagen', '../teambuilding.html'], ['La Cantina', '../cantina.html']];
async function teksten() {
  const { data, error } = await sb.from('app_content').select('key, value').eq('club_id', CLUB.id);
  if (error) throw error;
  const cur = Object.fromEntries((data || []).map(r => [r.key, r.value]));
  const seen = new Set(), groups = [];
  for (const [title, url] of CPAGES) {
    const html = await fetch(url, { cache: 'no-store' }).then(r => r.text());
    const d = new DOMParser().parseFromString(html, 'text/html'), F = [];
    d.querySelectorAll('[data-k],[data-kmail],[data-ktel]').forEach(el => {
      const k = el.dataset.k || el.dataset.kmail || el.dataset.ktel; if (seen.has(k)) return; seen.add(k);
      const href = el.getAttribute('href') || '';
      const def = el.dataset.k ? el.textContent.trim() : el.dataset.kmail ? href.replace(/^mailto:/, '').split('?')[0] : (el.querySelector(`[data-k="${k}"]`)?.textContent.trim() || href.replace(/^tel:/, ''));
      F.push({ k, label: el.dataset.kl || k, def, type: el.dataset.kmail ? 'mail' : el.dataset.ktel ? 'tel' : '' });
    });
    if (F.length) groups.push([title, F]);
  }
  const L = window.LESSONS_DEFAULT || {};
  const les = Object.keys(L).flatMap(sp => L[sp].flatMap((l, i) => [
    { k: `les.${sp}.${i}.d`, label: `${sp === 'padel' ? 'Padel' : 'Tennis'} · ${l.k} · uitleg`, def: l.d },
    { k: `les.${sp}.${i}.p`, label: `${sp === 'padel' ? 'Padel' : 'Tennis'} · ${l.k} · prijs`, def: l.p }]));
  groups.splice(2, 0, ['Lesprijzen (lesaanvraag)', les]);
  groups.splice(3, 0, ['Rack & Snack', [{ k: 'prijs.racksnack', label: 'Prijs Rack & Snack', def: (window.EC_DEF || {})['prijs.racksnack'] || '' }]]);
  groups.push(['WhatsApp-groepen', (window.WA_DEFAULT || []).flatMap((g, i) => [
    { k: `wa.${i}.naam`, label: `Groep ${i + 1} · naam`, def: g[0] }, { k: `wa.${i}.link`, label: `Groep ${i + 1} · link`, def: g[1], type: 'url' }])]);
  const all = groups.flatMap(g => g[1]); const byK = Object.fromEntries(all.map(f => [f.k, f]));
  $('#view').innerHTML = `<div class="vhead"><div><h1>Prijzen &amp; contact</h1><p>Pas prijzen, lesprijzen, e-mailadressen, telefoonnummers en WhatsApp-groepen aan. Na opslaan ziet iedereen het meteen in de app.</p></div></div>
    ${groups.map(([t, F]) => `<section class="card cgrp"><h2>${esc(t)}</h2>${F.map(f => `<div class="field crow" data-k="${esc(f.k)}"><label>${esc(f.label)}</label>
      <div class="cin"><input value="${esc(cur[f.k] ?? f.def)}" ${f.type === 'mail' ? 'type="text" inputmode="email" autocapitalize="none"' : f.type === 'tel' ? 'type="tel"' : f.type === 'url' ? 'type="url" autocapitalize="none"' : 'type="text"'} maxlength="500">
      <button type="button" class="link creset" title="Terug naar origineel: ${esc(f.def)}" ${f.k in cur ? '' : 'hidden'}>↺ origineel</button></div></div>`).join('')}</section>`).join('')}
    <div class="csave"><span id="cnt">Geen wijzigingen</span><button class="btn primary" id="csave" disabled>Opslaan</button></div>`;
  const dirty = () => { const n = [...document.querySelectorAll('.crow')].filter(r => r.querySelector('input').value.trim() !== (cur[r.dataset.k] ?? byK[r.dataset.k].def)).length;
    $('#cnt').textContent = n ? `${n} wijziging${n > 1 ? 'en' : ''} nog niet opgeslagen` : 'Geen wijzigingen'; $('#csave').disabled = !n; };
  $('#view').oninput = e => { const r = e.target.closest('.crow'); if (!r) return; r.classList.toggle('changed', e.target.value.trim() !== (cur[r.dataset.k] ?? byK[r.dataset.k].def)); dirty(); };
  $('#view').onclick = e => { if (!e.target.matches('.creset')) return; const r = e.target.closest('.crow'); r.querySelector('input').value = byK[r.dataset.k].def; r.classList.add('changed'); dirty(); };
  $('#csave').onclick = async () => {
    const up = [], del = [];
    for (const r of document.querySelectorAll('.crow')) {
      const k = r.dataset.k, v = r.querySelector('input').value.trim(), f = byK[k];
      if (v === (cur[k] ?? f.def)) continue;
      if (f.type === 'mail' && v && !v.split(',').every(m => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.trim()))) { toast(`Ongeldig e-mailadres bij "${f.label}"`, true); r.querySelector('input').focus(); return; }
      if (f.type === 'url' && v && !/^https:\/\//.test(v)) { toast(`De link bij "${f.label}" moet met https:// beginnen`, true); r.querySelector('input').focus(); return; }
      if (!v || v === f.def) del.push(k); else up.push({ club_id: CLUB.id, key: k, value: v, updated_at: new Date().toISOString() });
    }
    $('#csave').disabled = true;
    if (up.length) { const r = await sb.from('app_content').upsert(up, { onConflict: 'club_id,key' }); if (r.error) { $('#csave').disabled = false; return fail(r.error); } }
    if (del.length) { const r = await sb.from('app_content').delete().eq('club_id', CLUB.id).in('key', del); if (r.error) { $('#csave').disabled = false; return fail(r.error); } }
    toast('Opgeslagen: de app toont dit nu bij iedereen'); route();
  };
}

async function agenda() {
  const since = new Date(Date.now() - 864e5).toISOString();
  const { data, error } = await sb.from('agenda_items').select('*').eq('club_id', CLUB.id).gte('starts_at', since).order('starts_at');
  if (error) throw error;
  $('#view').innerHTML = `<div class="vhead"><div><h1>Agenda</h1><p>Extra activiteiten in de agenda van de app, naast de events van elcitadel.be. Meteen zichtbaar.</p></div><button class="btn primary" id="add">+ Nieuw agendapunt</button></div>
    <div class="list">${data.length ? data.map(a => `<div class="item">${a.image_url ? `<img src="${esc(a.image_url)}" alt="">` : '<img alt="">'}
      <div class="tx"><b>${esc(a.title)} ${a.published ? '' : '<span class="pill off">verborgen</span>'}</b><small>${fmt(a.starts_at)} · ${esc(a.category)}${a.price ? ' · ' + esc(a.price) : ''}</small></div>
      <div class="acts"><button class="btn" data-edit="${a.id}">Wijzig</button><button class="btn danger" data-del="${a.id}" aria-label="Verwijder">✕</button></div></div>`).join('')
      : '<p class="empty">Nog geen eigen agendapunten. Events op elcitadel.be verschijnen vanzelf in de app.</p>'}</div>`;
  const check = v => { if (v.ends_at && v.ends_at < v.starts_at) throw new Error('“Einde” moet na “Start” liggen'); return v; };
  $('#add').onclick = () => openForm('Nieuw agendapunt', AGENDA_FIELDS, {}, v => sb.from('agenda_items').insert({ ...check(v), club_id: CLUB.id }).then(r => { if (r.error) throw r.error; toast('Staat in de agenda'); }));
  $('#view').onclick = async e => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) { const a = data.find(x => x.id === ed.dataset.edit); openForm('Agendapunt wijzigen', AGENDA_FIELDS, { ...a, starts_at: toLocal(a.starts_at), ends_at: toLocal(a.ends_at) }, v => sb.from('agenda_items').update(check(v)).eq('id', a.id).then(r => { if (r.error) throw r.error; toast('Opgeslagen'); })); }
    if (del && await confirmDelete('Dit agendapunt')) { const r = await sb.from('agenda_items').delete().eq('id', del.dataset.del); r.error ? fail(r.error) : (toast('Verwijderd'), route()); }
  };
}

/* ---------- PUSHMELDINGEN ---------- */
async function push() {
  const [{ count }, hist] = await Promise.all([
    sb.from('push_devices').select('token', { count: 'exact', head: true }).eq('club_id', CLUB.id).neq('platform', 'web'),
    sb.from('push_messages').select('*').eq('club_id', CLUB.id).order('created_at', { ascending: false }).limit(20),
  ]);
  $('#view').innerHTML = `<div class="vhead"><div><h1>Pushmeldingen</h1><p>Verschijnt meteen op de gsm van iedereen met de app (${count ?? 0} toestellen).</p></div></div>
    <div class="card"><div class="preview"><form id="pf" style="flex:1;display:grid;gap:14px" novalidate>
      <div class="field"><label for="pt">Titel</label><input id="pt" type="text" maxlength="80" required placeholder="Nog 2 plaatsen vrij!"><div class="count" id="ptc">0 / 80</div></div>
      <div class="field"><label for="pb">Bericht</label><textarea id="pb" maxlength="240" required style="min-height:90px" placeholder="Padel Dinner Friday deze vrijdag. Schrijf je in via Playtomic."></textarea><div class="count" id="pbc">0 / 240</div></div>
      <div class="field"><label for="pl">Openen op (optioneel)</label><select id="pl"><option value="">Startscherm</option><option value="agenda.html">Agenda</option><option value="nieuws.html">Nieuws</option><option value="trainers.html">Boek een les</option><option value="boeken.html">Boek een veld</option><option value="galerij.html">Galerij</option></select></div>
      <div><button class="btn peach" type="submit">Verstuur naar ${count ?? 0} toestellen</button></div>
    </form>
    <div class="phone" aria-hidden="true"><small style="opacity:.6">Voorbeeld</small><div class="notif" style="margin-top:8px"><img src="icon-180.png" alt=""><div><b id="nt">El Citadel</b><p id="nb">Je bericht verschijnt hier.</p></div></div></div></div></div>
    <h2 style="margin:28px 0 12px">Verstuurd</h2>
    <div class="list">${(hist.data || []).map(m => `<div class="item"><div class="tx"><b>${esc(m.title)}</b><small>${esc(m.body)}</small></div><small>${fmt(m.created_at)} · ${m.sent_count} toestellen</small></div>`).join('') || '<p class="empty">Nog niets verstuurd.</p>'}</div>`;
  const pt = $('#pt'), pb = $('#pb');
  const sync = () => { $('#ptc').textContent = `${pt.value.length} / 80`; $('#pbc').textContent = `${pb.value.length} / 240`; $('#nt').textContent = pt.value || 'El Citadel'; $('#nb').textContent = pb.value || 'Je bericht verschijnt hier.'; };
  pt.oninput = pb.oninput = sync;
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    if (!pt.value.trim() || !pb.value.trim()) return toast('Vul titel en bericht in', true);
    if (!confirm(`Deze melding nu versturen naar ${count ?? 0} toestellen?`)) return;
    const btn = e.submitter; btn.disabled = true; btn.textContent = 'Versturen…';
    const { data, error } = await sb.functions.invoke('send-push', { body: { club_id: CLUB.id, title: pt.value.trim(), body: pb.value.trim(), link: $('#pl').value || null } });
    if (error || data?.error) { fail(error || new Error(data.error)); btn.disabled = false; btn.textContent = 'Opnieuw proberen'; return; }
    toast(`Verstuurd naar ${data.sent} toestellen`); route();
  };
}

/* ---------- LESAANVRAGEN ---------- */
const STATUS = ['nieuw', 'gecontacteerd', 'ingepland', 'afgewerkt'];
async function lessen() {
  const { data, error } = await sb.from('lesson_requests').select('*').eq('club_id', CLUB.id).order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  $('#view').innerHTML = `<div class="vhead"><div><h1>Lesaanvragen</h1><p>Aanvragen uit de app. Zet de status bij zodra je iemand gecontacteerd hebt.</p></div></div>
    <div class="card" style="padding:0;overflow:auto">${data.length ? `<table><thead><tr><th>Wanneer</th><th>Wie</th><th>Formule</th><th>Niveau</th><th>Status</th></tr></thead><tbody>
      ${data.map(r => `<tr><td data-l="Wanneer">${fmt(r.created_at)}</td>
        <td data-l="Wie"><b>${esc(r.name)}</b><br>${r.phone ? `<a class="link" href="tel:${esc(r.phone)}">${esc(r.phone)}</a>` : ''} ${r.email ? `<br><a class="link" href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : ''}</td>
        <td data-l="Formule">${esc(r.sport)} · ${esc(r.formula)}<br><small class="muted">${esc(r.players || '')}${r.message ? '<br>“' + esc(r.message) + '”' : ''}</small></td>
        <td data-l="Niveau">${esc(r.level || '')}</td>
        <td data-l="Status"><select data-id="${r.id}" aria-label="Status">${STATUS.map(s => `<option ${s === r.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>`
      : '<p class="empty">Nog geen lesaanvragen.</p>'}</div>`;
  $('#view').onchange = async e => {
    const s = e.target.closest('select[data-id]'); if (!s) return;
    const r = await sb.from('lesson_requests').update({ status: s.value }).eq('id', s.dataset.id);
    r.error ? fail(r.error) : (toast('Status bijgewerkt'), refreshBadge());
  };
}

/* ---------- LESBOEKINGEN ---------- */
const BST = { aangevraagd: 'Aangevraagd', bevestigd: 'Bevestigd', geannuleerd: 'Geannuleerd' };
const dayLong = d => new Date(d).toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' });
const hourOf = d => new Date(d).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
async function boekingen() {
  const past = location.search.includes('oud');
  const since = new Date(Date.now() - (past ? 60 : 0) * 864e5 - 3600e3).toISOString();
  const [{ data, error }, { data: tr }] = await Promise.all([
    (COACH ? sb.from('lesson_bookings').select('*').in('trainer_id', COACH) : sb.from('lesson_bookings').select('*').eq('club_id', CLUB.id)).gte('starts_at', since).order('starts_at').limit(400),
    COACH ? sb.from('trainers').select('id, name').in('id', COACH) : sb.from('trainers').select('id, name').eq('club_id', CLUB.id),
  ]);
  if (error) throw error;
  const T = Object.fromEntries((tr || []).map(t => [t.id, t.name]));
  let filt = sessionStorage.getItem('bk-filter') || 'alle';
  const draw = () => {
    const L = data.filter(b => filt === 'alle' || b.trainer_id === filt);
    let out = '', day = '';
    L.forEach(b => {
      const k = dayLong(b.starts_at);
      if (k !== day) { day = k; out += `<h3 class="dayh">${k}</h3>`; }
      out += `<div class="item bk ${b.status}"><div class="time">${hourOf(b.starts_at)}</div>
        <div class="tx"><b>${esc(b.name)} <span class="pill ${b.status}">${BST[b.status]}</span></b>
        <small>${esc(T[b.trainer_id] || '?')} · ${esc(b.sport)} · ${esc(b.level || '')} · ${esc(b.players || '')}</small>
        <small>${b.phone ? `<a class="link" href="tel:${esc(b.phone)}">${esc(b.phone)}</a>` : ''} ${b.email ? `<a class="link" href="mailto:${esc(b.email)}">${esc(b.email)}</a>` : ''}${b.message ? ` · “${esc(b.message)}”` : ''}</small></div>
        <div class="acts">${COACH ? '' : `${b.status !== 'bevestigd' && b.status !== 'geannuleerd' ? `<button class="btn primary" data-set="bevestigd" data-id="${b.id}">Bevestig</button>` : ''}
        ${b.status !== 'geannuleerd' ? `<button class="btn danger" data-set="geannuleerd" data-id="${b.id}">Annuleer</button>` : ''}`}</div></div>`;
    });
    $('#bl').innerHTML = out || '<p class="empty">Geen boekingen.</p>';
  };
  $('#view').innerHTML = `<div class="vhead"><div><h1>Lesboekingen</h1><p>${COACH ? 'Je lessen die de club bevestigd heeft.' : 'Lessen die spelers bij een trainer boeken. Bevestig of annuleer: de speler en de coach krijgen automatisch een melding in de app.'}</p></div>
    <select id="tf" style="width:auto"><option value="alle">Alle trainers</option>${(tr || []).map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div>
    <div id="bl" class="list"></div>`;
  $('#tf').value = T[filt] ? filt : 'alle'; filt = $('#tf').value;
  $('#tf').onchange = e => { filt = e.target.value; sessionStorage.setItem('bk-filter', filt); draw(); };
  draw();
  $('#bl').onclick = async e => {
    const b = e.target.closest('[data-set]'); if (!b) return;
    const st = b.dataset.set;
    if (st === 'geannuleerd' && !confirm('Deze les annuleren? De speler krijgt een melding.')) return;
    b.disabled = true;
    const r = await sb.from('lesson_bookings').update({ status: st }).eq('id', b.dataset.id);
    if (r.error) { b.disabled = false; return fail(r.error); }
    const row = data.find(x => x.id === b.dataset.id); row.status = st; draw(); refreshBadge();
    const { data: res } = await sb.functions.invoke('lesson-notify', { body: { booking_id: row.id } }).catch(() => ({}));
    toast(st === 'bevestigd' ? 'Les bevestigd' + (res?.sent ? ', speler verwittigd' : '') : 'Les geannuleerd' + (res?.sent ? ', speler verwittigd' : ''));
  };
}

/* ---------- TRAINERS ---------- */
const SPORTS = { 'Padel': ['padel'], 'Tennis': ['tennis'], 'Padel en tennis': ['padel', 'tennis'] };
const sportLabel = a => Object.keys(SPORTS).find(k => SPORTS[k].join() === (a || []).join()) || 'Padel';
const WD = ['', 'Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];
const TRAINER_FIELDS = [
  { name: 'name', label: 'Naam', required: true },
  { name: 'sport', label: 'Geeft les in', type: 'select', options: Object.keys(SPORTS) },
  { name: 'bio', label: 'Korte voorstelling', type: 'textarea', help: '2 à 3 zinnen: ervaring, voor wie, specialiteit' },
  { name: 'photo_url', label: 'Foto', type: 'image' },
  { name: 'active', label: 'Zichtbaar in de app', type: 'checkbox', value: true },
];
const COACH_FIELDS = TRAINER_FIELDS.filter(f => ['bio', 'photo_url'].includes(f.name));
const t5 = t => (t || '').slice(0, 5);
async function trainers() {
  const [{ data, error }, { data: hours }, { data: exc }] = await Promise.all([
    (COACH ? sb.from('trainers').select('*').in('id', COACH) : sb.from('trainers').select('*').eq('club_id', CLUB.id)).order('sort').order('name'),
    (COACH ? sb.from('trainer_hours').select('*').in('trainer_id', COACH) : sb.from('trainer_hours').select('*').eq('club_id', CLUB.id)).order('weekday').order('start_time'),
    (COACH ? sb.from('trainer_exceptions').select('*').in('trainer_id', COACH) : sb.from('trainer_exceptions').select('*').eq('club_id', CLUB.id)).gte('day', new Date().toISOString().slice(0, 10)).order('day'),
  ]);
  if (error) throw error;
  $('#view').innerHTML = `<div class="vhead">${COACH ? '<div><h1>Mijn profiel</h1><p>Pas je voorstelling, foto en uren aan. Spelers zien je vrije uren meteen in de app.</p></div>' : '<div><h1>Trainers</h1><p>Trainers met hun vaste uren. Spelers zien de vrije uren in de app en boeken per uur.</p></div><button class="btn primary" id="add">+ Nieuwe trainer</button>'}</div>
    ${data.length ? data.map(t => {
      const H = hours.filter(h => h.trainer_id === t.id), E = exc.filter(x => x.trainer_id === t.id);
      return `<div class="card trainer">
        <div class="item" style="border:0;padding:0">${t.photo_url ? `<img src="${esc(t.photo_url)}" alt="">` : '<img alt="">'}
          <div class="tx"><b>${esc(t.name)} ${t.active ? '' : '<span class="pill off">verborgen</span>'}</b><small>${sportLabel(t.sports)}${t.bio ? ' · ' + esc(t.bio.slice(0, 80)) : ''}</small></div>
          <div class="acts"><button class="btn" data-edit="${t.id}">Wijzig</button>${COACH ? '' : `<button class="btn danger" data-del="${t.id}" aria-label="Verwijder">✕</button>`}</div></div>
        <div class="tcols">
          <div><h3>Vaste uren</h3>${H.map(h => `<div class="hrow">${WD[h.weekday]} ${t5(h.start_time)}–${t5(h.end_time)}<button class="x" data-delh="${h.id}" aria-label="Verwijder">✕</button></div>`).join('') || '<p class="muted">Nog geen uren. Zonder uren kan niemand boeken.</p>'}
            <button class="btn" data-addh="${t.id}">+ Uren toevoegen</button></div>
          <div><h3>Afwezig of extra</h3>${E.map(x => `<div class="hrow">${fmtDay(x.day)} · ${x.kind === 'afwezig' ? 'afwezig' : 'extra'}${x.start_time ? ` ${t5(x.start_time)}–${t5(x.end_time)}` : ' (hele dag)'}${x.note ? ` · ${esc(x.note)}` : ''}<button class="x" data-delx="${x.id}" aria-label="Verwijder">✕</button></div>`).join('') || '<p class="muted">Geen uitzonderingen gepland.</p>'}
            <button class="btn" data-addx="${t.id}">+ Afwezigheid of extra uren</button></div>
        </div></div>`;
    }).join('') : '<p class="empty">Nog geen trainers. Voeg de eerste toe met foto en vaste uren.</p>'}`;
  const save = (row, v) => { const { sport, ...rest } = v; if (!COACH) rest.sports = SPORTS[sport] || ['padel']; return row ? sb.from('trainers').update(rest).eq('id', row.id) : sb.from('trainers').insert({ ...rest, club_id: CLUB.id }); };
  if ($('#add')) $('#add').onclick = () => openForm('Nieuwe trainer', TRAINER_FIELDS, {}, v => save(null, v).then(r => { if (r.error) throw r.error; toast('Trainer toegevoegd. Voeg nu de vaste uren toe.'); }));
  $('#view').onclick = async e => {
    const g = a => e.target.closest(`[${a}]`)?.getAttribute(a);
    if (g('data-edit')) { const t = data.find(x => x.id === g('data-edit')); openForm(COACH ? 'Mijn profiel' : 'Trainer wijzigen', COACH ? COACH_FIELDS : TRAINER_FIELDS, { ...t, sport: sportLabel(t.sports) }, v => save(t, v).then(r => { if (r.error) throw r.error; toast('Opgeslagen'); })); }
    if (g('data-del') && !COACH && await confirmDelete('Deze trainer en al zijn boekingen')) { const r = await sb.from('trainers').delete().eq('id', g('data-del')); r.error ? fail(r.error) : (toast('Verwijderd'), route()); }
    if (g('data-delh')) { const r = await sb.from('trainer_hours').delete().eq('id', g('data-delh')); r.error ? fail(r.error) : route(); }
    if (g('data-delx')) { const r = await sb.from('trainer_exceptions').delete().eq('id', g('data-delx')); r.error ? fail(r.error) : route(); }
    if (g('data-addh')) {
      const id = g('data-addh');
      openForm('Vaste uren toevoegen', [
        { name: 'days', label: 'Dag', type: 'select', options: ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag', 'Maandag t.e.m. vrijdag', 'Weekend'] },
        { name: 'start_time', label: 'Van', type: 'time', required: true, value: '17:00', help: 'Lessen duren 1 uur' },
        { name: 'end_time', label: 'Tot', type: 'time', required: true, value: '21:00' },
      ], {}, async v => {
        if (v.end_time <= v.start_time) throw new Error('“Tot” moet later zijn dan “Van”');
        const days = v.days === 'Maandag t.e.m. vrijdag' ? [1, 2, 3, 4, 5] : v.days === 'Weekend' ? [6, 7] : [WD.indexOf(v.days)];
        const r = await sb.from('trainer_hours').insert(days.map(d => ({ club_id: CLUB.id, trainer_id: id, weekday: d, start_time: v.start_time, end_time: v.end_time })));
        if (r.error) throw r.error; toast('Uren toegevoegd');
      });
    }
    if (g('data-addx')) {
      const id = g('data-addx');
      openForm('Afwezigheid of extra uren', [
        { name: 'kind', label: 'Soort', type: 'select', options: ['Afwezig (hele dag)', 'Afwezig (enkele uren)', 'Extra uren'] },
        { name: 'day', label: 'Datum', type: 'date', required: true },
        { name: 'until', label: 'Tot en met (optioneel)', type: 'date', help: 'Voor verlof van meerdere dagen' },
        { name: 'start_time', label: 'Van (niet nodig bij hele dag)', type: 'time' },
        { name: 'end_time', label: 'Tot', type: 'time' },
        { name: 'note', label: 'Notitie (optioneel)', help: 'Bijvoorbeeld “verlof”. Spelers zien dit niet.' },
      ], {}, async v => {
        const whole = v.kind === 'Afwezig (hele dag)';
        if (!whole && (!v.start_time || !v.end_time || v.end_time <= v.start_time)) throw new Error('Vul een geldig “Van” en “Tot” uur in');
        const rows = []; const d = new Date(v.day + 'T12:00'), end = new Date((v.until || v.day) + 'T12:00');
        if (end < d || (end - d) / 864e5 > 92) throw new Error('Kies een periode van maximaal 3 maanden');
        for (let x = new Date(d); x <= end; x.setDate(x.getDate() + 1))
          rows.push({ club_id: CLUB.id, trainer_id: id, day: x.toLocaleDateString('sv-SE'), kind: v.kind === 'Extra uren' ? 'extra' : 'afwezig',
            start_time: whole ? null : v.start_time, end_time: whole ? null : v.end_time, note: v.note });
        const r = await sb.from('trainer_exceptions').insert(rows);
        if (r.error) throw r.error; toast('Opgeslagen');
      });
    }
  };
}

boot();

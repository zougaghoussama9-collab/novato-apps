/* Trainersmodule: trainer kiezen → vrije uren bekijken → les boeken. */
(function () {
  const PLACEHOLDER = 'img/logo.svg';
  const ymd = d => d.toLocaleDateString('sv-SE');
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const hh = d => d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' }).replace(':', 'u');
  const longDate = d => `${DAYL[d.getDay()]} ${d.getDate()} ${MONL[d.getMonth()]}`;
  const MAX_WEEKS = 5;

  let sport = 'padel', all = [], trainer = null, week = monday(new Date()), slot = null;

  const views = ['vList', 'vTrainer', 'vForm', 'vDone'];
  function show(id, title) {
    views.forEach(v => { $('#' + v).hidden = v !== id; });
    $('#ttl').textContent = title || 'Boek een les';
    scrollTo(0, 0);
  }
  // terugknop: stap terug in plaats van de pagina te verlaten
  $('#bk').addEventListener('click', e => {
    if (!$('#vForm').hidden) { e.preventDefault(); show('vTrainer', trainer.name); }
    else if (!$('#vTrainer').hidden || !$('#vDone').hidden) { e.preventDefault(); show('vList'); drawMine(); }
  });

  /* ---------- 1. trainers ---------- */
  function drawList() {
    const L = all.filter(t => (t.sports || []).includes(sport));
    $('#trainers').innerHTML = L.length ? L.map(t => `
      <button class="tr-card" data-id="${t.id}">
        <img src="${esc(t.photo_url || PLACEHOLDER)}" alt="" loading="lazy" class="${t.photo_url ? '' : 'ph'}">
        <span class="tx"><b>${esc(t.name)}</b><small>${esc((t.bio || '').slice(0, 90))}${(t.bio || '').length > 90 ? '…' : ''}</small><span class="go">Bekijk beschikbaarheid</span></span>
        ${ICON.chev}
      </button>`).join('')
      : `<p class="empty">Nog geen ${sport}trainers in de app. <a href="lessen.html" style="color:var(--court);font-weight:700">Stuur een lesaanvraag</a>.</p>`;
  }
  document.querySelector('.seg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    sport = b.dataset.s;
    document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-selected', x === b));
    $('#infoPadel').hidden = sport !== 'padel'; $('#infoTennis').hidden = sport !== 'tennis';
    drawList();
  });
  $('#trainers').addEventListener('click', e => {
    const c = e.target.closest('.tr-card[data-id]'); if (!c) return;
    openTrainer(all.find(t => t.id === c.dataset.id));
  });

  /* ---------- mijn lessen ---------- */
  const ST = { aangevraagd: ['Aangevraagd', 'y'], bevestigd: ['Bevestigd', 'ok'], geannuleerd: ['Geannuleerd', 'x'] };
  async function drawMine() {
    let rows = [];
    try { rows = await Backend.myBookings(); } catch (e) { return; }
    const now = Date.now();
    rows = rows.filter(r => new Date(r.starts_at).getTime() > now - 3600e3);
    $('#mine').innerHTML = rows.length ? `<h2 class="sec" id="mijn">Mijn lessen</h2><div class="list">${rows.map(r => {
      const d = new Date(r.starts_at), [lbl, cls] = ST[r.status] || [r.status, ''];
      const canCancel = r.status !== 'geannuleerd' && d.getTime() - now > 24 * 3600e3;
      return `<div class="ev"><div class="cal"><span>${MON[d.getMonth()]}</span><b>${d.getDate()}</b></div>
        <div class="tx"><b>${esc(r.trainer_name)} · ${hh(d)}</b><small><span class="badge ${cls}">${lbl}</span>${DAYL[d.getDay()]}</small></div>
        ${canCancel ? `<button class="mini" data-cancel="${r.id}">Annuleer</button>` : ''}</div>`;
    }).join('')}</div>` : '';
    if (location.hash === '#mijn' && rows.length) $('#mijn').scrollIntoView();
  }
  $('#mine').addEventListener('click', async e => {
    const b = e.target.closest('[data-cancel]'); if (!b) return;
    if (!confirm('Wil je deze les annuleren?')) return;
    b.disabled = true;
    try { await Backend.cancelBooking(b.dataset.cancel); toast('Les geannuleerd'); drawMine(); }
    catch (err) { b.disabled = false; toast('Annuleren lukt niet meer. Bel of mail de club.'); }
  });

  /* ---------- 2. beschikbaarheid ---------- */
  function openTrainer(t) {
    trainer = t; week = monday(new Date());
    $('#tPhoto').src = t.photo_url || PLACEHOLDER; $('#tPhoto').className = t.photo_url ? '' : 'ph';
    $('#tName').textContent = t.name;
    $('#tSport').textContent = (t.sports || []).join(' & ');
    $('#tBio').textContent = t.bio || '';
    show('vTrainer', t.name);
    drawWeek();
  }
  async function drawWeek() {
    const first = monday(new Date()), last = addDays(first, 7 * (MAX_WEEKS - 1));
    $('#prev').disabled = week <= first; $('#next').disabled = week >= last;
    const end = addDays(week, 6);
    $('#wk').textContent = `${week.getDate()} ${MON[week.getMonth()]} – ${end.getDate()} ${MON[end.getMonth()]}`;
    $('#days').innerHTML = '<div class="list"><div class="ev"><div class="tx"><div class="skel" style="height:14px;width:70%"></div></div></div></div>';
    let rows;
    try { rows = await Backend.slots(trainer.id, ymd(week), ymd(end)); }
    catch (e) { $('#days').innerHTML = '<p class="empty">Geen verbinding. Probeer het zo opnieuw.</p>'; return; }
    const byDay = {};
    rows.forEach(r => { const d = new Date(r.starts_at); (byDay[ymd(d)] = byDay[ymd(d)] || []).push({ d, free: r.free, iso: r.starts_at }); });
    const keys = Object.keys(byDay).sort();
    if (!keys.some(k => byDay[k].some(s => s.free))) {
      $('#days').innerHTML = `<p class="empty">${esc(trainer.name)} heeft deze week geen vrije uren meer.${$('#next').disabled ? '' : '<br>Kijk eens naar volgende week.'}</p>`;
      return;
    }
    $('#days').innerHTML = keys.map(k => {
      const d = byDay[k][0].d;
      return `<div class="slotday"><div class="daygroup">${longDate(d)}</div><div class="slots">${byDay[k].map(s =>
        s.free ? `<button class="slot" data-iso="${s.iso}">${hh(s.d)}</button>` : `<span class="slot taken" aria-label="${hh(s.d)} bezet">${hh(s.d)}</span>`).join('')}</div></div>`;
    }).join('');
  }
  $('#prev').onclick = () => { week = addDays(week, -7); drawWeek(); };
  $('#next').onclick = () => { week = addDays(week, 7); drawWeek(); };
  $('#days').addEventListener('click', e => {
    const b = e.target.closest('.slot[data-iso]'); if (!b) return;
    slot = b.dataset.iso;
    const d = new Date(slot), end = new Date(d.getTime() + 3600e3);
    $('#fWho').textContent = trainer.name;
    $('#fWhen').textContent = `${longDate(d)} · ${hh(d)}–${hh(end)}`;
    $('#fPh').innerHTML = trainer.photo_url ? `<img src="${esc(trainer.photo_url)}" alt="" style="width:100%;height:100%;object-fit:cover">` : '';
    try { const me = JSON.parse(localStorage.getItem('ec-me') || '{}'); ['n', 't', 'em', 'lv'].forEach(k => { if (me[k] && !$('#' + k).value) $('#' + k).value = me[k]; }); } catch (err) {}
    show('vForm', 'Je les');
  });

  /* ---------- 3. boeken ---------- */
  $('#f').addEventListener('submit', async e => {
    e.preventDefault();
    const n = $('#n'), t = $('#t'), em = $('#em');
    n.parentElement.classList.toggle('bad', !n.value.trim());
    const emOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em.value.trim());
    t.parentElement.classList.remove('bad');
    em.parentElement.classList.toggle('bad', !emOk);
    if (!n.value.trim()) return n.focus();
    if (!emOk) return em.focus();
    try { localStorage.setItem('ec-me', JSON.stringify({ n: n.value.trim(), t: t.value.trim(), em: em.value.trim(), lv: $('#lv').value })); } catch (err) {}
    const btn = e.submitter || $('#f button'); btn.disabled = true; btn.textContent = 'Boeken…';
    await Backend.enablePush();
    try {
      await Backend.bookLesson({ p_trainer: trainer.id, p_starts: slot, p_sport: sport, p_name: n.value.trim(),
        p_phone: t.value.trim() || null, p_email: em.value.trim() || null, p_level: $('#lv').value,
        p_players: $('#sp').value, p_message: $('#m').value.trim() || null });
      Backend.track('tap:trainer-booking');
      const d = new Date(slot);
      $('#dTxt').innerHTML = `Je les met <b>${esc(trainer.name)}</b> op <b>${longDate(d)} om ${hh(d)}</b> is aangevraagd. Je krijgt een melding of mail zodra de club ze bevestigt.`;
      $('#m').value = '';
      show('vDone', 'Gelukt');
    } catch (err) {
      const taken = /niet meer vrij/.test(String(err.message));
      if (!taken && navigator.onLine) Backend.report('Les boeken mislukt: ' + String(err.message).slice(0, 200), err.stack);
      toast(taken ? 'Dit uur is net geboekt. Kies een ander uur.' : 'Boeken lukt niet. Controleer je verbinding.');
      if (taken) { show('vTrainer', trainer.name); drawWeek(); }
    } finally { btn.disabled = false; btn.textContent = 'Boek deze les'; }
  });
  $('#dBack').onclick = () => { show('vList'); drawMine(); };

  /* start */
  Backend.trainers().then(T => {
    all = T;
    if (!all.some(t => (t.sports || []).includes('padel')) && all.some(t => (t.sports || []).includes('tennis'))) $('.seg [data-s=tennis]').click();
    else drawList();
    const pre = new URLSearchParams(location.search).get('t'), tr = pre && all.find(x => x.id === pre);
    if (tr) openTrainer(tr);
  });
  drawMine();
})();

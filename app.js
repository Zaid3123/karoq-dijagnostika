{
'use strict';
const { CARS, PIDS, DPF, HV, hvValue, fixOld, Car, SimLink, bleLink } = Karoq;
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('karoq.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('karoq.' + k, JSON.stringify(v)); } catch (e) { /* bez trajne memorije */ } } };
const FN_K = [['kazaljke', 'Kazaljke pri paljenju', 'Kazaljke prođu cijelu skalu kad daš kontakt.'], ['zakljucaj', 'Automatsko zaključavanje', 'Vrata se zaključaju u vožnji i otključaju kad izvadiš ključ.'], ['prozori', 'Prozori na daljinski', 'Držanjem tipke otvaraš i zatvaraš prozore.'],
  ['zmigavac', 'Broj treptaja žmigavca', 'Kratki dodir da 3, 4 ili 5 treptaja.'], ['dnevna', 'Dnevna svjetla', 'Ponašanje dnevnih svjetala.'], ['startstop', 'Start/Stop pamti postavku', 'Ostane isključen ako si ga isključio/la.'], ['servis', 'Reset servisa', 'Poništavanje servisnog intervala nakon zamjene ulja.']];
const FN_ALL = { karoq: FN_K, superb: FN_K, golf5: [['prozori', 'Prozori na daljinski', 'Držanjem tipke otvaraš i zatvaraš prozore.'], ['zakljucaj', 'Automatsko zaključavanje', 'Vrata se zaključaju u vožnji i otključaju kad izvadiš ključ.'], ['potvrda', 'Potvrda zaključavanja', 'Žmigavci ili sirena potvrde da je auto zaključan.'],
  ['dnevna', 'Dnevna svjetla', 'Svjetla se pale zajedno s motorom.'], ['coming', 'Coming home / leaving home', 'Svjetla ostanu upaljena kad izađeš. Ovisi o modulu i prekidaču.'], ['skretanje', 'Maglenke u krivini', 'Maglenka se pali pri skretanju. Podržavaju samo neki moduli.'],
  ['led', 'Provjera sijalica za LED', 'Bez lažnih upozorenja nakon ugradnje LED sijalica. Ovisi o modulu.'], ['servis', 'Reset servisa', 'Poništavanje servisnog intervala nakon zamjene ulja.'], ['tempomat', 'Tempomat', 'Tek nakon ugradnje ručice, ako ga motor podržava.']] };
const INFO = { superb: 'Ova verzija ne mijenja postavke auta. Označi šta želiš, pa se te funkcije dodaju nakon što čitanje bude provjereno na tvom Superbu.', karoq: 'Ova verzija ne mijenja postavke auta. Označi šta želiš, pa se te funkcije dodaju nakon što čitanje bude provjereno na tvom Karoqu.', golf5: 'Ova verzija ne mijenja postavke auta. Označi šta želiš, pa se te funkcije dodaju nakon što čitanje modula bude provjereno na tvom Golfu.' };
let car = null, link = null, busy = false, live = false, tab = 0, res = {}, hist = store.get('hist', []), prof = CARS[store.get('car', 'karoq')] || CARS.karoq, MODULES = prof.modules, FN = FN_ALL[prof.id], wish = [], view = null, lines = store.get('log', []), sup = null, vals = {}, rec = null, lock = null, rides = store.get('rides', []), volt = null;

const log = (d, s) => { lines.push(new Date().toTimeString().slice(0, 8) + ' ' + d + ' ' + s); if (lines.length > 3000) lines.splice(0, 500); if (tab === 3) $('log').value = lines.join('\n'); };
function msg(t, bad) { $('msg').hidden = !t; $('msg').className = bad ? 'bad' : ''; $('msg').firstElementChild.textContent = t || ''; }
const stat = (a, b) => { $('stat').textContent = a; $('sub').textContent = b; };
function buttons() {
  const on = !!car;
  $('bBle').hidden = $('bSim').hidden = on; $('bOff').hidden = !on; $('bEng').hidden = !(on && link.sim);
  $('bBle').disabled = $('bSim').disabled = busy; $('pick').disabled = on || busy;
  $('bScan').disabled = $('bHv').disabled = $('bDpf').disabled = $('bCod').disabled = !on || busy || live; $('bLive').disabled = !on || (busy && !live);
  if (rec) $('bLive').disabled = true; $('bRec').disabled = !on || (busy && !rec); $('bRec').textContent = rec ? 'Zaustavi snimanje' : 'Snimi vožnju';
  document.querySelectorAll('[data-clear]').forEach(b => b.disabled = !on || busy || live);
}
function ask(t, p, y) { $('dT').textContent = t; $('dP').textContent = p; $('dY').textContent = y; const d = $('dlg'); d.showModal(); return new Promise(r => { $('dY').onclick = () => { r(true); d.close(); }; $('dN').onclick = () => d.close(); d.onclose = () => r(false); }); }
async function copy(t) { try { await navigator.clipboard.writeText(t); msg('Kopirano.'); } catch (e) { const a = $('log'); go(3); a.closest('details').open = true; a.value = t; a.focus(); a.select(); msg('Automatsko kopiranje nije dozvoljeno. Tekst je označen, kopiraj ga ručno.', true); } }

function drawCar() {
  if (!view) return; const d = {};
  for (const m of MODULES) { const r = res[m.id]; if (r && r.d) d[m.id] = r.d.length ? 'bad' : 'ok'; }
  view.setDots(d); view.setLit(!!(link && link.sim && link.state.engine));
}
const split = a => ({ d: a.filter(x => !x.weak), w: a.filter(x => x.weak) }); // w: modul ih je naveo, ali kvar nije potvrđen
const weakHtml = w => w && w.length ? `<details class="wk"><summary>Nepotvrđeno: ${w.length}</summary><p class="mut">Modul je naveo ove kodove, ali ih nije sačuvao kao grešku. Ne računaju se.</p><p class="mut">${esc(w.map(x => x.code).join(', '))}</p></details>` : '';
hist = hist.map(h => ({ ...h, mods: h.mods.map(m => m.d ? { ...m, ...split([...m.d, ...(m.w || [])].map(x => fixOld(x, m.name))) } : m) }));
const dtcHtml = d => `<div class="dtc"><b>${esc(d.code)}</b><span class="${d.state === 'aktivna' ? 'bad' : 'mut'}">${esc(d.state)}${d.sub ? ', podtip ' + esc(d.sub) : ''}</span><p>${esc(d.text || 'Još nemam potvrđen opis za ovaj broj.')}</p></div>`;
const codHtml = k => `<div class="dtc"><p>Dio ${esc(k.part || 'nepoznat')}, softver ${esc(k.sw || 'nepoznat')}</p><p style="overflow-wrap:anywhere">${k.code ? 'Kodiranje: ' + esc(k.code) : 'Modul nije dao kodiranje.'}</p>${k.raw ? `<p class="mut" style="overflow-wrap:anywhere">Cijeli zapis: ${esc(k.raw)}</p>` : ''}</div>`;
function drawMods() {
  const hit = m => res[m.id] && res[m.id].d && res[m.id].d.length ? 0 : 1; // moduli s greškom idu na vrh, ostali u zbijenu mrežu
  $('mods').innerHTML = [...MODULES].sort((a, b) => hit(a) - hit(b)).map(m => { const r = res[m.id]; let s = 'Nije pročitano', c = 'mut', x = '';
    if (r && r.wait) s = 'Čitam…';
    else if (r && r.e) s = r.e;
    else if (r && r.d) { const n = r.d.length; s = n ? (n === 1 ? '1 greška' : 'Grešaka: ' + n) : 'Bez grešaka'; c = n ? 'bad' : 'good'; if (n) x = r.d.map(dtcHtml).join('') + (m.ro ? '<p class="mut" style="margin-top:8px">Sigurnosni modul: program ovdje greške samo čita.</p>' : `<div class="row"><button data-clear="${m.id}">Obriši greške u ovom modulu</button></div>`); }
    if (r) x += weakHtml(r.w);
    return `<div class="mod${r && r.d && r.d.length ? ' hit' : ''}" id="m-${m.id}"><div><h3>${m.n} ${m.name}</h3><span class="${c}">${esc(s)}</span></div>${x}</div>`; }).join('');
  drawCar(); buttons();
}
function drawHist() {
  $('hist').innerHTML = hist.length ? hist.map((h, i) => `<details><summary><b>${esc(h.type)}</b> <span class="mut">${esc(h.car || 'Škoda Karoq')}, ${esc(new Date(h.t).toLocaleString('bs'))}${h.sim ? ', simulator' : ''}</span></summary>${h.mods.length ? h.mods.map(m => `<p style="margin-top:12px"><b>${esc(m.name)}</b></p>${m.k ? codHtml(m.k) : m.d.map(dtcHtml).join('') + weakHtml(m.w)}`).join('') : '<p class="mut">Bez grešaka u modulima koji su odgovorili.</p>'}${h.mods.some(m => m.d) ? `<div class="row"><button data-rep="${i}">Kopiraj ovo čitanje</button></div>` : ''}</details>`).join('') : '<p class="mut" style="margin-bottom:16px">Ovdje se čuva svako čitanje i svako brisanje grešaka.</p>';
}
// Tekst za slanje: uz svaki kod ide i sirovi status iz modula, bez broja šasije.
const report = h => [`${h.type}, ${h.car || 'Škoda Karoq'}, ${new Date(h.t).toLocaleString('bs')}${h.sim ? ', simulator' : ''}, čitano verzijom ${h.ver || 'do 10'}${h.volt ? `, akumulator ${h.volt.toFixed(1)} V` : ''}`, ...h.mods.filter(m => m.d).map(m => `${m.name} (${m.d.length}${m.w && m.w.length ? ' + nepotvrđeno ' + m.w.length : ''}): ` + [...m.d, ...(m.w || [])].map(d => `${d.code}${d.hex ? ' [' + d.hex + ']' : d.sub ? '-' + d.sub : ''}${d.status == null ? '' : '/' + Karoq.hex([d.status])} ${d.state}`).join('; '))].join('\n');
$('hist').onclick = e => { const i = e.target.dataset.rep; if (i != null) copy(report(hist[i])); };
const keepLog = () => store.set('log', lines.slice(-1500)); addEventListener('pagehide', keepLog);
function save(type, mods) { keepLog(); hist.unshift({ t: Date.now(), car: prof.name, type, sim: link.sim, ver: document.querySelector('meta[name=verzija]').content, volt, mods }); { let n = 0; hist = hist.filter(h => h.type === 'Kopija kodiranja' && !h.sim || n++ < 60); } // prave kopije kodiranja se ne izbacuju
  store.set('hist', hist); drawHist(); }

function drawLive() {
  const show = k => { const v = vals[k.pid]; return v ? v.a[v.a.length - 1].toFixed(k.d) : '–'; };
  const arc = f => { const a = Math.PI * (1.25 - 1.5 * Math.min(1, Math.max(0, f))); return `${(60 + 50 * Math.cos(a)).toFixed(1)},${(60 - 50 * Math.sin(a)).toFixed(1)}`; }, path = f => `M${arc(0)}A50,50 0 ${f > 2 / 3 ? 1 : 0} 1 ${arc(f)}`;
  $('gauges').innerHTML = PIDS.slice(0, 2).map((k, i) => { const v = vals[k.pid], f = v ? v.a[v.a.length - 1] / [5000, 220][i] : 0; return `<div class="g">${k.name}<svg viewBox="0 0 120 104" aria-hidden="true" fill="none" stroke-width="9" stroke-linecap="round"><path d="${path(1)}" stroke="var(--line)"/>${f > .004 ? `<path d="${path(f)}" stroke="var(--link)"/>` : ''}</svg><div><strong>${show(k)}</strong><span class="mut">${k.unit}</span></div></div>`; }).join('');
  const rows = PIDS.slice(2).filter(k => !sup || sup.has(k.pid)).map(k => { const v = vals[k.pid]; let line = '', mm = '';
    if (v) { const lo = Math.min(...v.a), sp = Math.max(...v.a) - lo || 1; line = v.a.map((y, i) => (i * 100 / Math.max(1, v.a.length - 1)).toFixed(1) + ',' + (27 - (y - lo) / sp * 24).toFixed(1)).join(' '); mm = `min ${v.lo.toFixed(k.d)}, max ${v.hi.toFixed(k.d)}`; }
    return `<div class="v"><div>${k.name}<small>${mm}</small></div><svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}" fill="none" stroke="var(--link)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><strong>${show(k)} ${k.unit}</strong></div>`; });
  const b = vals[0x0B], o = vals[0x33];
  if (b && o) rows.splice(2, 0, `<div class="v"><div>Pritisak turbine<small>usis minus vanjski</small></div><strong>${((b.a.at(-1) - o.a.at(-1)) / 100).toFixed(2)} bar</strong></div>`);
  $('vals').innerHTML = rows.join('');
}

function drop(text) {
  if (rec) text = endRec() + (text ? ' ' + text : '');
  if (car) car.abort(); if (link) link.close(); car = link = null; busy = live = false; sup = null; $('bLive').textContent = 'Pokreni';
  for (const k in res) if (res[k].wait) delete res[k];
  stat('Nije povezano', 'Poveži adapter ili isprobaj simulator.'); msg(text, !!text); drawMods();
}
async function connect(make) {
  busy = true; buttons(); msg(''); let mine;
  try {
    stat('Povezujem…', 'Izaberi adapter s liste.'); link = await make(); mine = car = new Car(link, log, prof); res = {}; vals = {};
    stat('Povezujem…', 'Pripremam adapter.'); const id = await mine.init(), v = volt = await mine.voltage();
    let vin = null, warn = '';
    try { vin = await mine.vin(); if (vin && !vin.startsWith(prof.wmi)) warn = `Broj šasije ne liči na ${prof.name}. Provjeri jesi li izabrao pravi auto.`; }
    catch (e) { if (e.code === 'LINK') throw e; warn = 'Adapter radi, ali auto ne odgovara. Uključi kontakt pa probaj pročitati greške.'; }
    if (car !== mine) return;
    log('i', link.name + ', ' + id); $('bEng').textContent = 'Upali motor';
    stat(link.sim ? 'Simulator radi' : 'Povezano: ' + link.name, `Akumulator ${v.toFixed(1)} V` + (vin ? `, šasija ${vin}` : '')); msg(warn, !!warn); busy = false; drawMods(); drawLive();
  } catch (e) {
    log('!', e.message || e); if (mine && car !== mine) return;
    drop(e.name === 'NotFoundError' ? 'Nije izabran nijedan adapter.' : 'Povezivanje nije uspjelo. ' + (e.message || ''));
  }
}
$('bBle').onclick = () => navigator.bluetooth ? connect(() => bleLink(() => drop('Veza s adapterom je prekinuta. Priđi bliže autu i poveži se ponovo.'), log)) : msg('Ovaj preglednik nema Bluetooth pristup. Na iPhoneu otvori stranicu u besplatnoj aplikaciji Bluefy. Simulator radi i ovdje.', true);
$('bSim').onclick = () => connect(async () => SimLink(prof));
$('bOff').onclick = () => drop('');
$('bEng').onclick = () => { link.state.engine = !link.state.engine; $('bEng').textContent = link.state.engine ? 'Ugasi motor' : 'Upali motor'; drawCar(); };

// Gateway Golfa kaže šta je ugrađeno i na kojoj adresi. Bez te liste probamo sve poznate module.
async function findModules(c) {
  const have = await c.installed(); if (!have) return null;
  for (const m of MODULES) if (m.tp && have.has(m.n)) m.addr = have.get(m.n);
  const other = [...have.keys()].filter(n => !MODULES.some(m => m.n === n)); if (other.length) log('i', 'Ugrađeni moduli koje program ne prikazuje: ' + other.join(', '));
  return have;
}
$('bScan').onclick = async () => {
  const c = car; busy = true; res = {}; msg('');
  let have = null;
  for (const [i, m] of MODULES.entries()) {
    if (m.tp && i === 1) { msg('Tražim ugrađene module…'); try { have = await findModules(c); } catch (e) { if (car === c) { busy = false; drawMods(); msg(e.message, true); } return; } if (car !== c) return; msg(''); }
    if (have && m.tp && !have.has(m.n)) { res[m.id] = { e: 'Nije ugrađen' }; continue; }
    res[m.id] = { wait: true }; drawMods();
    try { res[m.id] = split(await c.dtcs(m)); } catch (e) { if (car !== c) return; res[m.id] = { e: e.code === 'NODATA' && !m.obd ? 'Ne odgovara ili nije ugrađen' : e.message }; if (e.code === 'BUS' && !m.obd) { msg(e.message, true); break; } }
    if (car !== c) return;
  }
  busy = false; drawMods();
  const ok = MODULES.filter(m => res[m.id] && res[m.id].d), bad = ok.filter(m => res[m.id].d.length);
  if (!ok.length) return msg('Nijedan modul nije odgovorio. Provjeri je li kontakt uključen.', true);
  save('Čitanje grešaka', ok.filter(m => res[m.id].d.length || res[m.id].w.length).map(m => ({ name: m.name, ...res[m.id] }))); msg(`Odgovorilo modula: ${ok.length}. S greškama: ${bad.length}.`);
};
$('mods').onclick = async e => {
  const id = e.target.dataset.clear; if (!id || busy || live) return;
  const m = MODULES.find(x => x.id === id), c = car;
  if (!await ask('Obrisati greške?', `Modul: ${m.name}. Kodovi ostaju u historiji. Brisanje ne popravlja kvar, pa se greška može vratiti. ${prof.hev ? 'Auto ne smije biti spreman za vožnju (READY) ni priključen na punjač. Uključi samo kontakt.' : 'Motor mora biti ugašen, a kontakt uključen.'}`, 'Obriši greške')) return;
  if (car !== c || busy) return;
  busy = true; buttons();
  try {
    save('Prije brisanja', [{ name: m.name, ...res[id] }]); await c.clear(m); res[id] = split(await c.dtcs(m));
    msg(res[id].d.length ? 'Neke greške su ostale ili su se odmah vratile.' : `${m.name}: greške su obrisane.`, !!res[id].d.length);
  } catch (x) { if (car !== c) return; msg('Brisanje nije potvrđeno. ' + x.message + ' Pročitaj greške ponovo.', true); }
  if (car === c) { busy = false; drawMods(); }
};
async function runLive() {
  const c = car; live = busy = true; $('bLive').textContent = 'Zaustavi'; buttons(); msg('');
  try {
    sup = await c.supported(); const list = PIDS.filter(p => sup.has(p.pid)); let fails = 0;
    if (!list.length) throw new Error('Auto nije ponudio nijedan podatak.');
    for (let round = 0; live && car === c; round++) for (const [i, p] of list.entries()) {
      if (!live || car !== c) break;
      if (i > 1 && (i + round) % 3) continue; // obrtaji i brzina svaki krug, ostalo rjeđe
      try { const x = await c.pid(p); if (car !== c) return; const v = vals[p.pid] ||= { a: [], lo: x, hi: x }; v.a.push(x); if (v.a.length > 60) v.a.shift(); v.lo = Math.min(v.lo, x); v.hi = Math.max(v.hi, x); fails = 0; }
      catch (e) { if (e.code === 'LINK' || ++fails > 8) throw e; }
      drawLive();
    }
  } catch (e) { if (car === c) msg('Podaci uživo su stali. ' + e.message, true); }
  if (car === c) { live = busy = false; $('bLive').textContent = 'Pokreni'; buttons(); }
}
$('bLive').onclick = () => { if (live) { live = false; $('bLive').disabled = true; } else runLive(); };
// --- Snimanje vožnje ---
const save1 = (k, v) => { try { localStorage.setItem('karoq.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const del1 = k => { try { localStorage.removeItem('karoq.' + k); } catch (e) { /* nema trajne memorije */ } };
const mem = {}, loadRide = t => mem[t] || store.get('ride.' + t, null);
const hms = ms => { const s = Math.round(ms / 1000); return (s >= 3600 ? Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') : Math.floor(s / 60)) + ':' + String(s % 60).padStart(2, '0'); };
const num = (v, d, u) => v == null ? 'nema podatka' : v.toFixed(d).replace('.', ',') + ' ' + u;
async function keepAwake() { try { lock = await navigator.wakeLock.request('screen'); if (!rec) { lock.release(); lock = null; } return true; } catch (e) { return false; } }
document.addEventListener('visibilitychange', () => { if (rec) { log('i', document.hidden ? 'Stranica u pozadini' : 'Stranica opet vidljiva'); if (!document.hidden) keepAwake(); } });
addEventListener('pagehide', () => { if (rec && rec.rows.length) save1('ride.cur', rec); });
function endRec() {
  const r = rec; rec = null; if (lock) { lock.release().catch(() => {}); lock = null; }
  $('recInfo').className = 'mut'; del1('ride.cur');
  if (r.rows.length < 5) { $('recInfo').textContent = 'Snimak je prekratak i nije sačuvan.'; return 'Snimak je prekratak i nije sačuvan.'; }
  return keepRide(r);
}
function keepRide(r) {
  mem[r.t] = r; let ok = save1('ride.' + r.t, r);
  rides.unshift({ t: r.t, car: r.car, sim: r.sim, dur: r.rows.at(-1)[0] }); ok = save1('rides', rides) && ok;
  drawRides(); openRide(r.t); $('recInfo').textContent = 'Vožnja je snimljena.';
  return ok ? 'Vožnja je sačuvana.' : 'Memorija telefona je puna: kopiraj podatke odmah ili obriši stariji snimak, jer ovaj nestaje kad zatvoriš stranicu.';
}
async function runRec() {
  const c = car; live = busy = true; msg('');
  const r = rec = { t: Date.now(), car: prof.name, sim: link.sim, baro: 100, approx: true, rows: [] }; buttons();
  const awake = await keepAwake(); if (!awake) msg('Telefon ne dozvoljava da ekran ostane upaljen. Prije vožnje postavi Auto-Lock na Never, inače će se snimanje zaustaviti.', true);
  let end = '', bad = false;
  try {
    sup = await c.supported(); const has = Ride.COLS.map(p => sup.has(p) ? PIDS.find(x => x.pid === p) : null), get = async p => { const x = await c.pid(p); (vals[p.pid] ||= { a: [], lo: x, hi: x }); const v = vals[p.pid]; v.a.push(x); if (v.a.length > 60) v.a.shift(); v.lo = Math.min(v.lo, x); v.hi = Math.max(v.hi, x); return x; };
    if (!has[0]) throw new Error('Auto ne daje obrtaje motora.');
    // Vanjski pritisak: poseban senzor, ili usis dok je motor ugašen, inače okvirno 100 kPa
    if (sup.has(0x33)) { r.baro = await get(PIDS.find(p => p.pid === 0x33)); r.approx = false; } else if (has[2] && await get(has[0]) === 0) { r.baro = await get(has[2]); r.approx = false; }
    r.t = Date.now(); let last = Array(7).fill(null), fails = 0, saved = Date.now();
    for (let n = 0; live && car === c; n++) {
      const row = [Date.now() - r.t]; let got = 0;
      for (const [i, p] of has.entries()) {
        if (!p) { row.push(null); continue; }
        if (i > 4 && n % 12) { row.push(last[i]); continue; } // temperature se mijenjaju sporo
        try { last[i] = await get(p); got++; fails = 0; row.push(last[i]); }
        catch (e) { if (car !== c) return; if (e.code === 'LINK' || ++fails > 40) throw e; row.push(null); if (i > 4) last[i] = null; }
        if (!live) break;
      }
      if (car !== c) return;
      if (row.length === 8 && got) r.rows.push(row);
      if (r.rows.length >= 30000) { end = 'Dostignuta je najveća dužina snimka. '; break; }
      if (Date.now() - saved > 30000) { saved = Date.now(); if (!save1('ride.cur', r)) log('!', 'Rezervni snimak nije sačuvan, memorija je puna'); }
      $('recInfo').className = 'on'; $('recInfo').textContent = `Snimam ${hms(Date.now() - r.t)}, očitanja: ${r.rows.length}`; if (tab === 1) drawLive();
    }
  } catch (e) { if (car !== c) return; bad = true; end = 'Snimanje je stalo. ' + e.message + ' '; }
  if (car !== c || rec !== r) return;
  const m = end + endRec(); live = busy = false; buttons(); msg(m, bad || /puna|prekratak/.test(m));
}
$('bRec').onclick = () => { if (rec) { live = false; $('bRec').disabled = true; } else if (car && !busy) runRec(); };
const rideName = x => `${x.car}, ${new Date(x.t).toLocaleString('bs', { dateStyle: 'short', timeStyle: 'short' })}`;
function drawRides() { $('rides').innerHTML = rides.map(x => `<div class="rd"><div><b>${esc(rideName(x))}</b><br><span class="mut">trajanje ${hms(x.dur)}${x.sim ? ', simulator' : ''}</span></div><button data-ride="${+x.t}">Otvori</button></div>`).join(''); }
$('rides').onclick = e => { const t = +e.target.dataset.ride; if (t) { openRide(t); $('ride').scrollIntoView({ block: 'start' }); } };
const CH = [['Pritisak turbine', 'bar', 2, (r, x) => Ride.boost(r, x)], ['Obrtaji motora', 'o/min', 0, (r, x) => x[1]], ['Protok zraka', 'g/s', 1, (r, x) => x[4]], ['Brzina', 'km/h', 0, (r, x) => x[2]]];
function chart(r, [name, unit, d, f], i) {
  const pts = r.rows.map(x => [x[0], f(r, x)]).filter(p => p[1] != null); if (pts.length < 2) return `<div class="ch"><b>${name}</b><p class="mut">Auto ne daje ovaj podatak.</p></div>`;
  const W = 600, H = 84, T = r.rows.at(-1)[0] || 1, lo = Math.min(0, ...pts.filter((p, k) => k % Math.ceil(pts.length / 5000) === 0).map(p => p[1])), hi = pts.reduce((m, p) => Math.max(m, p[1]), 0) || 1, X = t => t / T * W, Y = v => H - (v - lo) / (hi - lo || 1) * (H - 6);
  // Dugi snimci: najmanja i najveća vrijednost po stupcu, da se vrhovi ne izgube
  const step = Math.max(1, Math.ceil(pts.length / 600)); let path = '', prev = null;
  for (let k = 0; k < pts.length; k += step) { const s = pts.slice(k, k + step), a = s.reduce((m, p) => p[1] < m[1] ? p : m), b = s.reduce((m, p) => p[1] > m[1] ? p : m);
    for (const p of a === b ? [a] : a[0] < b[0] ? [a, b] : [b, a]) { path += (prev == null || p[0] - prev > Math.max(Ride.GAP, T / 100) ? 'M' : 'L') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); prev = p[0]; } }
  return `<div class="ch"><div><b>${name}</b><span id="rv${i}">najviše ${num(hi, d, unit)}</span></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${name} kroz vrijeme, najviše ${num(hi, d, unit)}"><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)" vector-effect="non-scaling-stroke"/><path d="${path}" fill="none" stroke="var(--link)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><line class="cx" y1="0" y2="${H}" stroke="var(--mut)" vector-effect="non-scaling-stroke" visibility="hidden"/></svg></div>`;
}
let shown = null;
function openRide(t, other) {
  const r = loadRide(t), box = $('ride'); shown = r; box.hidden = false;
  if (!r) { box.innerHTML = '<p class="bad">Ovaj snimak se ne može otvoriti.</p>'; return; }
  const s = Ride.summary(r), A = Ride.bins(r), o = other ? loadRide(other) : null, B = o ? Ride.bins(o) : null, notes = [];
  if (s.load == null || s.load < Ride.FULL) notes.push('Motor nije bio pod većim opterećenjem, pa ovaj snimak ne pokazuje koliko turbina može dati.');
  if (s.ect != null && s.ect < 75) notes.push('Motor se nije zagrijao. Za poređenje snimaj sa zagrijanim motorom.');
  if (s.clipped) notes.push('Usis je dostigao 255 kPa, najviše što OBD može prikazati. Stvarni pritisak može biti veći.');
  if (r.approx) notes.push('Vanjski pritisak nije poznat, pa je pritisak turbine okviran. Pokreni snimanje prije paljenja motora da bude tačniji.');
  if (s.gaps) notes.push(`Prekida u snimku: ${s.gaps}. Telefon se vjerovatno zaključao ili je veza kratko pukla.`);
  if (s.rate && s.rate < 1) notes.push('Adapter je spor, pa kratki skokovi pritiska možda nisu uhvaćeni.');
  const stat = [['Trajanje', hms(s.dur)], ['Put (okvirno)', num(s.km, 1, 'km')], ['Najviši pritisak turbine', num(s.boost, 2, 'bar')], ['Najveći protok zraka', num(s.maf, 1, 'g/s')], ['Najviši obrtaji', num(s.rpm, 0, 'o/min')], ['Najveća brzina', num(s.speed, 0, 'km/h')], ['Rashladna tečnost', num(s.ect, 0, '°C')], ['Usisni zrak', num(s.iat, 0, '°C')], ['Brzina snimanja', num(s.rate, 1, 'puta/s')]];
  const n = (v, d) => v == null ? '–' : v.toFixed(d).replace('.', ','), keys = [...new Set([...A.keys(), ...(B ? B.keys() : [])])].sort((a, b) => a - b), cand = rides.filter(x => x.t !== r.t && x.car === r.car && !!x.sim === !!r.sim);
  const table = keys.length ? `<table><thead><tr><th scope="col">Obrtaji</th><th scope="col">${o ? 'Turbina, ova' : 'Turbina'} (bar)</th>${o ? '<th scope="col">druga (bar)</th>' : ''}<th scope="col">${o ? 'Zrak, ova' : 'Zrak'} (g/s)</th>${o ? '<th scope="col">drugi (g/s)</th>' : ''}</tr></thead><tbody>${keys.map(k => { const a = A.get(k) || {}, b = B && (B.get(k) || {}); return `<tr><th scope="row">${k}–${k + 499}</th><td>${n(a.boost, 2)}</td>${b ? `<td>${n(b.boost, 2)}</td>` : ''}<td>${n(a.maf, 1)}</td>${b ? `<td>${n(b.maf, 1)}</td>` : ''}</tr>`; }).join('')}</tbody></table>` : '<p class="mut">Nema očitanja s opterećenjem iznad 70 %.</p>';
  box.innerHTML = `<h3>${esc(rideName(r))}${r.sim ? ' (simulator)' : ''}</h3>${notes.map(x => `<p class="mut" style="margin-top:8px">${x}</p>`).join('')}<div class="st">${stat.map(([a, b]) => `<div><span class="mut">${a}</span><strong>${b}</strong></div>`).join('')}</div><p class="mut" id="rt">Prevuci preko grafikona da vidiš vrijednosti u tom trenutku.</p><div id="charts">${CH.map((x, i) => chart(r, x, i)).join('')}</div>
<h3 style="margin-top:26px">Najviše pod opterećenjem, po obrtajima</h3><p class="mut">Računaju se samo očitanja s opterećenjem od najmanje 70 %.</p>${cand.length ? `<p style="margin-top:10px"><label for="cmp">Uporedi s vožnjom</label><br><select id="cmp"><option value="">Bez poređenja</option>${cand.map(x => `<option value="${+x.t}" ${x.t === other ? 'selected' : ''}>${esc(rideName(x))}</option>`).join('')}</select></p>` : ''}${table}
<div class="row"><button id="bCsv">Kopiraj podatke</button><button id="bDel">Obriši snimak</button></div>`;
}
$('ride').addEventListener('change', e => { if (e.target.id === 'cmp') { openRide(shown.t, +e.target.value || null); $('cmp').focus({ preventScroll: true }); } });
$('ride').addEventListener('click', async e => {
  const r = shown; if (e.target.id === 'bCsv') copy(Ride.csv(r));
  if (e.target.id === 'bDel' && await ask('Obrisati snimak?', rideName(r) + '. Ovo se ne može vratiti.', 'Obriši snimak')) { del1('ride.' + r.t); delete mem[r.t]; rides = rides.filter(x => x.t !== r.t); save1('rides', rides); $('ride').hidden = true; drawRides(); msg('Snimak je obrisan.'); }
});
$('ride').addEventListener('pointermove', e => {
  const c = e.target.closest('#charts'); if (!c || !shown) return; const R = shown.rows, b = c.getBoundingClientRect(), T = R.at(-1)[0], t = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * T;
  let lo = 0, hi = R.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (R[m][0] < t) lo = m + 1; else hi = m; } const x = R[lo];
  $('rt').textContent = 'Trenutak: ' + hms(x[0]); CH.forEach(([, u, d, f], i) => { const el = $('rv' + i); if (el) el.textContent = num(f(shown, x), d, u); });
  c.querySelectorAll('.cx').forEach(l => { l.setAttribute('x1', x[0] / T * 600); l.setAttribute('x2', x[0] / T * 600); l.setAttribute('visibility', 'visible'); });
});
$('bDpf').onclick = async () => {
  const c = car; busy = true; buttons(); const out = [];
  for (const d of DPF) { let t; try { const b = await c.did(d.did); t = b.length === 2 ? ((b[0] * 256 + b[1]) / 100).toFixed(2) + ' g?' : 'sirovo ' + Karoq.hex(b); } catch (e) { t = 'nema odgovora'; } if (car !== c) return; out.push(`<div class="v"><div>${d.name}</div><strong>${esc(t)}</strong></div>`); }
  $('dpf').innerHTML = out.join(''); busy = false; buttons();
};
$('bHv').onclick = async () => {
  const c = car, m = MODULES.find(x => x.id === 'baterija'), out = [], got = {}; busy = true; buttons(); msg('');
  const tile = (n, t, s = '') => out.push(`<div class="v"><div>${n}${s && `<small>${s}</small>`}</div><strong>${esc(t)}</strong></div>`);
  for (const k of HV) {
    let t; try { const b = await c.did(k.did, m), v = got[k.did] = hvValue(k, b); t = v == null ? 'sirovo ' + Karoq.hex(b) : num(v, k.d, k.unit); } catch (e) { if (car !== c) return; t = 'nema odgovora'; if (e.code === 'BUS') { msg(e.message, true); break; } }
    if (car !== c) return; tile(k.name, t);
  }
  if (got['1E3B'] != null && got['1E3D'] != null) tile('Snaga', num(Math.abs(got['1E3B'] * got['1E3D'] / 1000), 1, 'kW'), got['1E3D'] < 0 ? 'baterija se prazni' : 'baterija se puni');
  if (got['1E33'] != null && got['1E34'] != null) tile('Razlika među ćelijama', num((got['1E33'] - got['1E34']) * 1000, 0, 'mV'));
  $('hv').innerHTML = out.join(''); busy = false; buttons();
};
$('bCod').onclick = async () => {
  const c = car, out = []; busy = true; buttons();
  let have = null;
  try { have = await findModules(c); } catch (e) { if (car === c) { busy = false; buttons(); msg(e.message, true); } return; }
  if (car !== c) return;
  for (const [i, m] of MODULES.entries()) {
    if (m.obd || (have && !have.has(m.n))) continue;
    msg(`Čitam kodiranje: ${m.name} (${i + 1} od ${MODULES.length})`);
    try { const k = await c.coding(m); if (car !== c) return; out.push({ name: m.n + ' ' + m.name, k }); }
    catch (e) { if (car !== c) return; if (e.code !== 'NODATA') log('!', m.name + ': ' + e.message); if (e.code === 'BUS') break; }
  }
  if (car !== c) return;
  busy = false; buttons();
  if (!out.length) return msg('Nijedan modul nije odgovorio. Provjeri je li kontakt uključen.', true);
  save('Kopija kodiranja', out);
  const n = out.filter(m => m.k.code).length;
  msg(`Odgovorilo modula: ${out.length}. Kodiranje pročitano iz: ${n}. Kopija je u historiji, a za slanje kopiraj tehnički zapis.`, !n);
};
function drawWish() { wish = store.get(prof.id === 'karoq' ? 'wish' : 'wish.' + prof.id, []); $('fnInfo').textContent = INFO[prof.id]; $('wish').innerHTML = FN.map(([id, n, t]) => `<label class="f"><input type="checkbox" id="w-${id}" ${wish.includes(id) ? 'checked' : ''}><span><b>${n}</b><br><span class="mut">${t}</span></span></label>`).join(''); }
$('wish').onchange = () => { wish = FN.filter(f => $('w-' + f[0]).checked).map(f => f[0]); store.set(prof.id === 'karoq' ? 'wish' : 'wish.' + prof.id, wish); };
$('bWish').onclick = () => wish.length ? copy(prof.name + ', funkcije koje želim: ' + FN.filter(f => wish.includes(f[0])).map(f => f[1]).join(', ')) : msg('Prvo označi barem jednu funkciju.', true);
$('bHist').onclick = async () => { if (hist.length && await ask('Obrisati historiju?', 'Briše se samo zapis u ovom telefonu. Auto se ne mijenja.', 'Obriši historiju')) { hist = []; store.set('hist', hist); drawHist(); } };
$('bLog').onclick = () => copy(lines.join('\n') || 'Zapis je prazan.');
function go(n) { tab = n; document.body.classList.toggle('slim', n !== 0); if (n !== 1 && !rec) live = false; for (let i = 0; i < 4; i++) { $('t' + i).hidden = i !== n; $('n' + i).setAttribute('aria-selected', i === n); } if (n === 3) $('log').value = lines.join('\n'); }
for (let i = 0; i < 4; i++) $('n' + i).onclick = () => { go(i); $('t' + i).scrollIntoView({ block: 'nearest' }); };
const HINT = () => prof.name + ' ' + prof.info + '. Prevuci da okreneš.';
function setCar(id) {
  prof = CARS[id]; MODULES = prof.modules; FN = FN_ALL[id]; res = {}; vals = {}; sup = null; store.set('car', id);
  $('c-' + id).checked = true; $('dpfBox').hidden = prof.obd || !!prof.hev; $('hvBox').hidden = !prof.hev; $('dpf').innerHTML = $('hv').innerHTML = '';
  $('hint').textContent = view ? HINT() : prof.name + ' ' + prof.info; $('car').setAttribute('aria-label', '3D prikaz: ' + prof.name);
  if (view) view.setCar(id).catch(e => { log('!', '3D: ' + e.message); if (prof.id === id) $('hint').textContent = prof.name + '. 3D model nije učitan, ostalo radi normalno.'; }); drawWish(); drawMods(); drawLive();
}
$('pick').onchange = e => { if (!car && !busy) { msg(''); setCar(e.target.value); } };
try { view = Car3D.create($('car'), id => { const m = MODULES.find(x => x.id === id), n = res[id].d.length; $('hint').textContent = `${m.name}: ${n ? 'grešaka ' + n : 'bez grešaka'}`; go(0); $('m-' + id).scrollIntoView({ block: 'center' }); }); } catch (e) { log('!', '3D: ' + e.message); }
if (!view) $('car').hidden = true;
go(0); setCar(prof.id); drawHist(); drawRides();
{ const r = store.get('ride.cur', null); del1('ride.cur'); if (r && r.rows && r.rows.length > 4 && !rides.some(x => x.t === r.t)) { msg('Zadnje snimanje je bilo prekinuto. ' + keepRide(r)); $('ride').hidden = true; } }
// Pregledač zna zadržati staru kopiju: uporedi se sa serverom i jednom osvježi, ali nikad dok radi veza s autom.
const VER = document.querySelector('meta[name=verzija]').content; $('ver').textContent = 'Verzija aplikacije: ' + VER;
if (location.protocol.startsWith('http')) fetch(location.pathname, { cache: 'no-cache' }).then(r => r.ok ? r.text() : '').then(t => {
  const m = /name="verzija" content="(\d+)"/.exec(t); if (!m || +m[1] <= +VER) return;
  if (car || busy || sessionStorage.getItem('karoq.osvjezeno') === m[1]) { msg('Postoji nova verzija aplikacije. Zatvori stranicu i otvori je ponovo.'); return; }
  sessionStorage.setItem('karoq.osvjezeno', m[1]); location.reload();
}).catch(() => { /* bez interneta aplikacija radi dalje */ });
}

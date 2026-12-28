{
'use strict';
const { CARS, PIDS, DPF, Car, SimLink, bleLink } = Karoq;
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('karoq.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('karoq.' + k, JSON.stringify(v)); } catch (e) { /* bez trajne memorije */ } } };
const FN_K = [['kazaljke', 'Kazaljke pri paljenju', 'Kazaljke prođu cijelu skalu kad daš kontakt.'], ['zakljucaj', 'Automatsko zaključavanje', 'Vrata se zaključaju u vožnji i otključaju kad izvadiš ključ.'], ['prozori', 'Prozori na daljinski', 'Držanjem tipke otvaraš i zatvaraš prozore.'],
  ['zmigavac', 'Broj treptaja žmigavca', 'Kratki dodir da 3, 4 ili 5 treptaja.'], ['dnevna', 'Dnevna svjetla', 'Ponašanje dnevnih svjetala.'], ['startstop', 'Start/Stop pamti postavku', 'Ostane isključen ako si ga isključio/la.'], ['servis', 'Reset servisa', 'Poništavanje servisnog intervala nakon zamjene ulja.']];
const FN_ALL = { karoq: FN_K, golf5: [['prozori', 'Prozori na daljinski', 'Držanjem tipke otvaraš i zatvaraš prozore.'], ['zakljucaj', 'Automatsko zaključavanje', 'Vrata se zaključaju u vožnji i otključaju kad izvadiš ključ.'], ['potvrda', 'Potvrda zaključavanja', 'Žmigavci ili sirena potvrde da je auto zaključan.'],
  ['dnevna', 'Dnevna svjetla', 'Svjetla se pale zajedno s motorom.'], ['coming', 'Coming home / leaving home', 'Svjetla ostanu upaljena kad izađeš. Ovisi o modulu i prekidaču.'], ['skretanje', 'Maglenke u krivini', 'Maglenka se pali pri skretanju. Podržavaju samo neki moduli.'],
  ['led', 'Provjera sijalica za LED', 'Bez lažnih upozorenja nakon ugradnje LED sijalica. Ovisi o modulu.'], ['servis', 'Reset servisa', 'Poništavanje servisnog intervala nakon zamjene ulja.'], ['tempomat', 'Tempomat', 'Tek nakon ugradnje ručice, ako ga motor podržava.']] };
const INFO = { karoq: 'Ova verzija ne mijenja postavke auta. Označi šta želiš, pa se te funkcije dodaju nakon što čitanje bude provjereno na tvom Karoqu.', golf5: 'Ova verzija ne mijenja postavke auta. Označi šta želiš, pa se te funkcije dodaju nakon što čitanje modula bude provjereno na tvom Golfu.' };
let car = null, link = null, busy = false, live = false, tab = 0, res = {}, hist = store.get('hist', []), prof = CARS[store.get('car', 'karoq')] || CARS.karoq, MODULES = prof.modules, FN = FN_ALL[prof.id], wish = [], view = null, lines = [], sup = null, vals = {};

const log = (d, s) => { lines.push(new Date().toTimeString().slice(0, 8) + ' ' + d + ' ' + s); if (lines.length > 3000) lines.splice(0, 500); if (tab === 3) $('log').value = lines.join('\n'); };
function msg(t, bad) { $('msg').hidden = !t; $('msg').className = bad ? 'bad' : ''; $('msg').firstElementChild.textContent = t || ''; }
const stat = (a, b) => { $('stat').textContent = a; $('sub').textContent = b; };
function buttons() {
  const on = !!car;
  $('bBle').hidden = $('bSim').hidden = on; $('bOff').hidden = !on; $('bEng').hidden = !(on && link.sim);
  $('bBle').disabled = $('bSim').disabled = busy; $('pick').disabled = on || busy;
  $('bScan').disabled = $('bDpf').disabled = $('bCod').disabled = !on || busy || live; $('bLive').disabled = !on || (busy && !live);
  document.querySelectorAll('[data-clear]').forEach(b => b.disabled = !on || busy || live);
}
function ask(t, p, y) { $('dT').textContent = t; $('dP').textContent = p; $('dY').textContent = y; const d = $('dlg'); d.showModal(); return new Promise(r => { $('dY').onclick = () => { r(true); d.close(); }; $('dN').onclick = () => d.close(); d.onclose = () => r(false); }); }
async function copy(t) { try { await navigator.clipboard.writeText(t); msg('Kopirano.'); } catch (e) { const a = $('log'); go(3); a.closest('details').open = true; a.value = t; a.focus(); a.select(); msg('Automatsko kopiranje nije dozvoljeno. Tekst je označen, kopiraj ga ručno.', true); } }

function drawCar() {
  if (!view) return; const d = {};
  for (const m of MODULES) { const r = res[m.id]; if (r && r.d) d[m.id] = r.d.length ? 'bad' : 'ok'; }
  view.setDots(d); view.setLit(!!(link && link.sim && link.state.engine));
}
const dtcHtml = d => `<div class="dtc"><b>${esc(d.code)}</b><span class="${d.state === 'aktivna' ? 'bad' : 'mut'}">${esc(d.state)}${d.sub ? ', podtip ' + esc(d.sub) : ''}</span><p>${esc(d.text || 'Nema opisa u programu. Potraži kod uz ime svog auta.')}</p></div>`;
const codHtml = k => `<div class="dtc"><p>Dio ${esc(k.part || 'nepoznat')}, softver ${esc(k.sw || 'nepoznat')}</p><p style="overflow-wrap:anywhere">${k.code ? 'Kodiranje: ' + esc(k.code) : 'Modul nije dao kodiranje.'}</p>${k.raw ? `<p class="mut" style="overflow-wrap:anywhere">Cijeli zapis: ${esc(k.raw)}</p>` : ''}</div>`;
function drawMods() {
  $('mods').innerHTML = MODULES.map(m => { const r = res[m.id]; let s = 'Nije pročitano', c = 'mut', x = '';
    if (r && r.wait) s = 'Čitam…';
    else if (r && r.e) s = r.e;
    else if (r && r.d) { const n = r.d.length; s = n ? (n === 1 ? '1 greška' : 'Grešaka: ' + n) : 'Bez grešaka'; if (n) { c = 'bad'; x = r.d.map(dtcHtml).join('') + (m.ro ? '<p class="mut" style="margin-top:10px">Sigurnosni modul: program ovdje greške samo čita.</p>' : `<div class="row"><button data-clear="${m.id}">Obriši greške u ovom modulu</button></div>`); } }
    return `<div class="mod" id="m-${m.id}"><div><h3>${m.n} ${m.name}</h3><span class="${c}">${esc(s)}</span></div>${x}</div>`; }).join('');
  drawCar(); buttons();
}
function drawHist() {
  $('hist').innerHTML = hist.length ? hist.map(h => `<details><summary><b>${esc(h.type)}</b> <span class="mut">${esc(h.car || 'Škoda Karoq')}, ${esc(new Date(h.t).toLocaleString('bs'))}${h.sim ? ', simulator' : ''}</span></summary>${h.mods.length ? h.mods.map(m => `<p style="margin-top:12px"><b>${esc(m.name)}</b></p>${m.k ? codHtml(m.k) : m.d.map(dtcHtml).join('')}`).join('') : '<p class="mut">Bez grešaka u modulima koji su odgovorili.</p>'}</details>`).join('') : '<p class="mut" style="margin-bottom:16px">Ovdje se čuva svako čitanje i svako brisanje grešaka.</p>';
}
function save(type, mods) { hist.unshift({ t: Date.now(), car: prof.name, type, sim: link.sim, mods }); { let n = 0; hist = hist.filter(h => h.type === 'Kopija kodiranja' && !h.sim || n++ < 60); } // prave kopije kodiranja se ne izbacuju
  store.set('hist', hist); drawHist(); }

function drawLive() {
  const show = k => { const v = vals[k.pid]; return v ? v.a[v.a.length - 1].toFixed(k.d) : '–'; };
  $('gauges').innerHTML = PIDS.slice(0, 2).map(k => `<div class="g">${k.name}<strong>${show(k)}</strong><span class="mut">${k.unit}</span></div>`).join('');
  const rows = PIDS.slice(2).filter(k => !sup || sup.has(k.pid)).map(k => { const v = vals[k.pid]; let line = '', mm = '';
    if (v) { const lo = Math.min(...v.a), sp = Math.max(...v.a) - lo || 1; line = v.a.map((y, i) => (i * 100 / 59).toFixed(1) + ',' + (27 - (y - lo) / sp * 24).toFixed(1)).join(' '); mm = `min ${v.lo.toFixed(k.d)}, max ${v.hi.toFixed(k.d)}`; }
    return `<div class="v"><div>${k.name}<small>${mm}</small></div><svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}" fill="none" stroke="var(--link)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><strong>${show(k)} ${k.unit}</strong></div>`; });
  const b = vals[0x0B], o = vals[0x33];
  if (b && o) rows.splice(2, 0, `<div class="v"><div>Pritisak turbine<small>usis minus vanjski</small></div><span></span><strong>${((b.a.at(-1) - o.a.at(-1)) / 100).toFixed(2)} bar</strong></div>`);
  $('vals').innerHTML = rows.join('');
}

function drop(text) {
  if (car) car.abort(); if (link) link.close(); car = link = null; busy = live = false; sup = null; $('bLive').textContent = 'Pokreni';
  for (const k in res) if (res[k].wait) delete res[k];
  stat('Nije povezano', 'Poveži adapter ili isprobaj simulator.'); msg(text, !!text); drawMods();
}
async function connect(make) {
  busy = true; buttons(); msg(''); let mine;
  try {
    stat('Povezujem…', 'Izaberi adapter s liste.'); link = await make(); mine = car = new Car(link, log, prof); res = {}; vals = {};
    stat('Povezujem…', 'Pripremam adapter.'); const id = await mine.init(), v = await mine.voltage();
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
    try { res[m.id] = { d: await c.dtcs(m) }; } catch (e) { if (car !== c) return; res[m.id] = { e: e.code === 'NODATA' && !m.obd ? 'Ne odgovara ili nije ugrađen' : e.message }; if (e.code === 'BUS' && !m.obd) { msg(e.message, true); break; } }
    if (car !== c) return;
  }
  busy = false; drawMods();
  const ok = MODULES.filter(m => res[m.id] && res[m.id].d), bad = ok.filter(m => res[m.id].d.length);
  if (!ok.length) return msg('Nijedan modul nije odgovorio. Provjeri je li kontakt uključen.', true);
  save('Čitanje grešaka', bad.map(m => ({ name: m.name, d: res[m.id].d }))); msg(`Odgovorilo modula: ${ok.length}. S greškama: ${bad.length}.`);
};
$('mods').onclick = async e => {
  const id = e.target.dataset.clear; if (!id || busy || live) return;
  const m = MODULES.find(x => x.id === id), c = car;
  if (!await ask('Obrisati greške?', `Modul: ${m.name}. Kodovi ostaju u historiji. Brisanje ne popravlja kvar, pa se greška može vratiti. Motor mora biti ugašen, a kontakt uključen.`, 'Obriši greške')) return;
  if (car !== c || busy) return;
  busy = true; buttons();
  try {
    save('Prije brisanja', [{ name: m.name, d: res[id].d }]); await c.clear(m); res[id] = { d: await c.dtcs(m) };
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
$('bDpf').onclick = async () => {
  const c = car; busy = true; buttons(); const out = [];
  for (const d of DPF) { let t; try { const b = await c.did(d.did); t = b.length === 2 ? ((b[0] * 256 + b[1]) / 100).toFixed(2) + ' g?' : 'sirovo ' + Karoq.hex(b); } catch (e) { t = 'nema odgovora'; } if (car !== c) return; out.push(`<div class="v"><div>${d.name}</div><span></span><strong>${esc(t)}</strong></div>`); }
  $('dpf').innerHTML = out.join(''); busy = false; buttons();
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
function go(n) { tab = n; if (n !== 1) live = false; for (let i = 0; i < 4; i++) { $('t' + i).hidden = i !== n; $('n' + i).setAttribute('aria-selected', i === n); } if (n === 3) $('log').value = lines.join('\n'); }
for (let i = 0; i < 4; i++) $('n' + i).onclick = () => { go(i); $('t' + i).scrollIntoView({ block: 'nearest' }); };
const HINT = () => prof.name + ' ' + prof.info + '. Prevuci prstom da okreneš auto.';
function setCar(id) {
  prof = CARS[id]; MODULES = prof.modules; FN = FN_ALL[id]; res = {}; vals = {}; sup = null; store.set('car', id);
  $('c-' + id).checked = true; $('dpfBox').hidden = prof.obd; $('dpf').innerHTML = '';
  $('hint').textContent = view ? HINT() : prof.name + ' ' + prof.info; $('car').setAttribute('aria-label', '3D prikaz: ' + prof.name);
  if (view) view.setCar(id); drawWish(); drawMods(); drawLive();
}
$('pick').onchange = e => { if (!car && !busy) { msg(''); setCar(e.target.value); } };
try { view = Car3D.create($('car'), id => { const m = MODULES.find(x => x.id === id), n = res[id].d.length; $('hint').textContent = `${m.name}: ${n ? 'grešaka ' + n : 'bez grešaka'}`; go(0); $('m-' + id).scrollIntoView({ block: 'center' }); }); } catch (e) { log('!', '3D: ' + e.message); }
if (!view) $('car').hidden = true;
go(0); setCar(prof.id); drawHist();
}

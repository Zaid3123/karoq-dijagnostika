{
'use strict';
const { MODULES, PIDS, DPF, Car, SimLink, bleLink } = Karoq;
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('karoq.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('karoq.' + k, JSON.stringify(v)); } catch (e) { /* bez trajne memorije */ } } };
const FN = [['kazaljke', 'Kazaljke pri paljenju', 'Kazaljke prođu cijelu skalu kad daš kontakt.'], ['zakljucaj', 'Automatsko zaključavanje', 'Vrata se zaključaju u vožnji i otključaju kad izvadiš ključ.'], ['prozori', 'Prozori na daljinski', 'Držanjem tipke otvaraš i zatvaraš prozore.'],
  ['zmigavac', 'Broj treptaja žmigavca', 'Kratki dodir da 3, 4 ili 5 treptaja.'], ['dnevna', 'Dnevna svjetla', 'Ponašanje dnevnih svjetala.'], ['startstop', 'Start/Stop pamti postavku', 'Ostane isključen ako si ga isključio/la.'], ['servis', 'Reset servisa', 'Poništavanje servisnog intervala nakon zamjene ulja.']];
const DOT = { motor: [92, 138], mjenjac: [150, 128], kocnice: [122, 178], klima: [196, 112], elektrika: [214, 138], parking: [508, 156], acc: [46, 152], airbag: [242, 108], stub: [226, 92], tabla: [194, 92], gateway: [246, 138], vrata1: [300, 128], servo: [172, 148], vrata2: [360, 128], media: [268, 112], kamera: [222, 58] };
let car = null, link = null, busy = false, live = false, tab = 0, res = {}, hist = store.get('hist', []), wish = store.get('wish', []), lines = [], sup = null, vals = {};

const log = (d, s) => { lines.push(new Date().toTimeString().slice(0, 8) + ' ' + d + ' ' + s); if (lines.length > 3000) lines.splice(0, 500); if (tab === 3) $('log').value = lines.join('\n'); };
function msg(t, bad) { $('msg').hidden = !t; $('msg').className = bad ? 'bad' : ''; $('msg').firstElementChild.textContent = t || ''; }
const stat = (a, b) => { $('stat').textContent = a; $('sub').textContent = b; };
function buttons() {
  const on = !!car;
  $('bBle').hidden = $('bSim').hidden = on; $('bOff').hidden = !on; $('bEng').hidden = !(on && link.sim);
  $('bBle').disabled = $('bSim').disabled = busy;
  $('bScan').disabled = $('bDpf').disabled = $('bCod').disabled = !on || busy || live; $('bLive').disabled = !on || (busy && !live);
  document.querySelectorAll('[data-clear]').forEach(b => b.disabled = !on || busy || live);
}
function ask(t, p, y) { $('dT').textContent = t; $('dP').textContent = p; $('dY').textContent = y; const d = $('dlg'); d.showModal(); return new Promise(r => { $('dY').onclick = () => { r(true); d.close(); }; $('dN').onclick = () => d.close(); d.onclose = () => r(false); }); }
async function copy(t) { try { await navigator.clipboard.writeText(t); msg('Kopirano.'); } catch (e) { const a = $('log'); go(3); a.closest('details').open = true; a.value = t; a.focus(); a.select(); msg('Automatsko kopiranje nije dozvoljeno. Tekst je označen, kopiraj ga ručno.', true); } }

function drawCar() {
  $('dots').innerHTML = MODULES.map(m => { const r = res[m.id], [x, y] = DOT[m.id], bad = r && r.d && r.d.length, ok = r && r.d && !bad;
    return `<circle cx="${x}" cy="${y}" r="${bad ? 9 : 6}" fill="${bad ? '#e5202a' : ok ? '#1746d1' : '#fff'}" stroke="${bad || ok ? '#fff' : '#7f8db8'}" stroke-width="2.5"><title>${m.name}</title></circle>`; }).join('');
}
const dtcHtml = d => `<div class="dtc"><b>${esc(d.code)}</b><span class="${d.state === 'aktivna' ? 'bad' : 'mut'}">${esc(d.state)}, podtip ${esc(d.sub)}</span><p>${esc(d.text || 'Nema opisa u programu. Potraži kod uz „Škoda Karoq“.')}</p></div>`;
const codHtml = k => `<div class="dtc"><p>Dio ${esc(k.part || 'nepoznat')}, softver ${esc(k.sw || 'nepoznat')}</p><p style="overflow-wrap:anywhere">${k.code ? 'Kodiranje: ' + esc(k.code) : 'Modul nije dao kodiranje.'}</p></div>`;
function drawMods() {
  $('mods').innerHTML = MODULES.map(m => { const r = res[m.id]; let s = 'Nije pročitano', c = 'mut', x = '';
    if (r && r.wait) s = 'Čitam…';
    else if (r && r.e) s = r.e;
    else if (r && r.d) { const n = r.d.length; s = n ? (n === 1 ? '1 greška' : 'Grešaka: ' + n) : 'Bez grešaka'; if (n) { c = 'bad'; x = r.d.map(dtcHtml).join('') + (m.ro ? '<p class="mut" style="margin-top:10px">Sigurnosni modul: program ovdje greške samo čita.</p>' : `<div class="row"><button data-clear="${m.id}">Obriši greške u ovom modulu</button></div>`); } }
    return `<div class="mod"><div><h3>${m.n} ${m.name}</h3><span class="${c}">${esc(s)}</span></div>${x}</div>`; }).join('');
  drawCar(); buttons();
}
function drawHist() {
  $('hist').innerHTML = hist.length ? hist.map(h => `<details><summary><b>${esc(h.type)}</b> <span class="mut">${esc(new Date(h.t).toLocaleString('bs'))}${h.sim ? ', simulator' : ''}</span></summary>${h.mods.length ? h.mods.map(m => `<p style="margin-top:12px"><b>${esc(m.name)}</b></p>${m.k ? codHtml(m.k) : m.d.map(dtcHtml).join('')}`).join('') : '<p class="mut">Bez grešaka u modulima koji su odgovorili.</p>'}</details>`).join('') : '<p class="mut" style="margin-bottom:16px">Ovdje se čuva svako čitanje i svako brisanje grešaka.</p>';
}
function save(type, mods) { hist.unshift({ t: Date.now(), type, sim: link.sim, mods }); { let n = 0; hist = hist.filter(h => h.type === 'Kopija kodiranja' && !h.sim || n++ < 60); } // prave kopije kodiranja se ne izbacuju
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
    stat('Povezujem…', 'Izaberi adapter s liste.'); link = await make(); mine = car = new Car(link, log); res = {}; vals = {};
    stat('Povezujem…', 'Pripremam adapter.'); const id = await mine.init(), v = await mine.voltage();
    let vin = null, warn = '';
    try { vin = await mine.vin(); if (vin && !vin.startsWith('TMB')) warn = 'Broj šasije ne počinje kao Škodin. Program je pravljen za Karoq, pa drugi auti mogu odgovarati drugačije.'; }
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
$('bSim').onclick = () => connect(async () => SimLink());
$('bOff').onclick = () => drop('');
$('bEng').onclick = () => { link.state.engine = !link.state.engine; $('bEng').textContent = link.state.engine ? 'Ugasi motor' : 'Upali motor'; };

$('bScan').onclick = async () => {
  const c = car; busy = true; res = {}; msg('');
  for (const m of MODULES) {
    res[m.id] = { wait: true }; drawMods();
    try { res[m.id] = { d: await c.dtcs(m) }; } catch (e) { if (car !== c) return; res[m.id] = { e: e.code === 'NODATA' ? 'Ne odgovara ili nije ugrađen' : e.message }; if (e.code === 'BUS') { msg(e.message, true); break; } }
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
  for (const [i, m] of MODULES.entries()) {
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
$('wish').innerHTML = FN.map(([id, n, t]) => `<label class="f"><input type="checkbox" id="w-${id}" ${wish.includes(id) ? 'checked' : ''}><span><b>${n}</b><br><span class="mut">${t}</span></span></label>`).join('');
$('wish').onchange = () => { wish = FN.filter(f => $('w-' + f[0]).checked).map(f => f[0]); store.set('wish', wish); };
$('bWish').onclick = () => wish.length ? copy('Funkcije koje želim: ' + FN.filter(f => wish.includes(f[0])).map(f => f[1]).join(', ')) : msg('Prvo označi barem jednu funkciju.', true);
$('bHist').onclick = async () => { if (hist.length && await ask('Obrisati historiju?', 'Briše se samo zapis u ovom telefonu. Auto se ne mijenja.', 'Obriši historiju')) { hist = []; store.set('hist', hist); drawHist(); } };
$('bLog').onclick = () => copy(lines.join('\n') || 'Zapis je prazan.');
function go(n) { tab = n; if (n !== 1) live = false; for (let i = 0; i < 4; i++) { $('t' + i).hidden = i !== n; $('n' + i).setAttribute('aria-selected', i === n); } if (n === 3) $('log').value = lines.join('\n'); }
for (let i = 0; i < 4; i++) $('n' + i).onclick = () => { go(i); $('t' + i).scrollIntoView({ block: 'nearest' }); };
go(0); drawMods(); drawLive(); drawHist();
}

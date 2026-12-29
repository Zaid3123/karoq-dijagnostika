const test = require('node:test'), a = require('node:assert');
require('../core.js'); require('../sim.js'); require('../ride.js');
const K = globalThis.Karoq, M = id => K.MODULES.find(m => m.id === id);
const car = async () => { const l = K.SimLink(K.CARS.karoq, 0), sent = []; const w = l.write; l.write = s => { sent.push(s.trim()); return w(s); }; const c = new K.Car(l); await c.init(); return { l, c, sent }; };
const scripted = (map, p) => { let cb; const l = { onData: f => cb = f, write: async s => { const c = s.trim(); if (!c) return; let r = map[c]; if (Array.isArray(r)) r = r.length > 1 ? r.shift() : r[0]; if (r === undefined) r = 'OK'; if (r !== 'HANG') setTimeout(() => cb(r + '\r>'), 0); } }; return new K.Car(l, null, p); };

test('zaštita: upis, kodiranje i sigurnosni pristup se ne šalju', () => {
  for (const c of ['2E0600AA', '2703', '3101FF00', '1002', '1101', '04', '2F0101', '3D00', '14FFFFFF', '1003', 'ATPP2CSV', 'ATMA', '01 0C']) a.throws(() => K.guard(c, M('tabla'), false), /dozvoljena/, c);
  a.throws(() => K.guard('2E0600AA', M('tabla'), true)); a.throws(() => K.guard('14FFFFFF', M('airbag'), true));
  K.guard('14FFFFFF', M('tabla'), true); K.guard('1902AE');
});
test('kodovi grešaka', () => { a.equal(K.dtcCode(0x24, 0x63), 'P2463'); a.equal(K.dtcCode(0xC1, 0x40), 'U0140'); a.equal(K.dtcCode(0x95, 0x11), 'B1511'); a.equal(K.dtcCode(0x20, 0xEE), 'P20EE'); });
test('višedijelni odgovor, tuđi ID i prekid niza', () => {
  a.deepEqual(K.parseFrames('7E8100A4902015449\r77A0162\r7E8214D4231323334', '7E8'), [[0x49, 2, 1, 0x54, 0x49, 0x4D, 0x42, 0x31, 0x32, 0x33]].map(x => x));
  a.throws(() => K.parseFrames('7E8101449020154424D\r7E82231323334353637', '7E8'), /Izgubljen/);
  a.throws(() => K.parseFrames('7E8101449020154424D', '7E8'), /Nepotpun/);
});
test('VIN, PID-ovi i napon preko simulatora', async () => {
  const { c, l } = await car(); a.equal(await c.vin(), 'TMBSXMTEST0000000');
  const s = await c.supported(); a.ok(s.has(0x0C) && s.has(0x5C) && s.has(0x42) && !s.has(0x11));
  a.equal(await c.pid(K.PIDS.find(p => p.pid === 5)), 82); a.equal(await c.voltage(), 12.5);
  l.state.engine = true; a.ok(await c.pid(K.PIDS[0]) > 800);
});
test('greške, brisanje i ponovno čitanje', async () => {
  const { c } = await car(); const d = await c.dtcs(M('motor'));
  a.deepEqual(d.map(x => [x.code, x.state]), [['4007', 'aktivna'], ['14525', 'memorisana']]);
  await c.clear(M('motor')); a.deepEqual(await c.dtcs(M('motor')), []); a.equal((await c.dtcs(M('elektrika'))).length, 1);
  await a.rejects(c.dtcs(M('mjenjac')), e => e.code === 'NODATA');
});
test('brisanje se odbija dok motor radi i u sigurnosnim modulima', async () => {
  const { c, l, sent } = await car();
  for (const m of K.MODULES.filter(m => m.ro)) await a.rejects(c.clear(m), /samo čita/);
  l.state.engine = true; await a.rejects(c.clear(M('motor')), /Ugasi motor/); a.ok(!sent.includes('14FFFFFF'));
});
test('brisanje se odbija kad obrtaji nisu poznati ili je napon nizak', async () => {
  await a.rejects(scripted({ '010C': 'NO DATA' }).clear(M('tabla')), /ne odgovara/);
  await a.rejects(scripted({ '010C': '7E804410C0000', '010D': '7E803410D00', ATRV: '11.2V' }).clear(M('tabla')), /prenizak/);
});
test('odgovor "sačekaj", odbijanje i ponovni pokušaj', async () => {
  a.deepEqual(await scripted({ '1902AE': ['7E8037F1978', '7E8035902FF'] }).dtcs(M('motor')), []);
  a.deepEqual(await scripted({ '1902AE': '7E8037F1978\r7E8035902FF' }).dtcs(M('motor')), []);
  await a.rejects(scripted({ '1902AE': '7E8037F1933' }).dtcs(M('motor')), /sigurnosni/);
  await a.rejects(scripted({ '1902AE': 'CAN ERROR' }).dtcs(M('motor')), /kontakt/);
});
test('istovremeni zahtjevi se ne miješaju', async () => {
  const { c } = await car(); const r = await Promise.all([c.dtcs(M('motor')), c.dtcs(M('elektrika')), c.dtcs(M('media')), c.voltage()]);
  a.deepEqual([r[0].length, r[1][0].code, r[2][0].code, r[3]], [2, '204290', '6945', 12.5]);
});
test('nakon isteka vremena veza se oporavi', async () => {
  const c = scripted({ ATRV: ['HANG', '12.6V'] });
  await a.rejects(c.run(() => c._cmd('ATRV', 20)), /na vrijeme/); a.equal(await c.voltage(), 12.6);
});
test('prekid veze odmah zaustavlja čekanje', async () => {
  const c = scripted({ ATRV: 'HANG' }); const p = c.voltage(); setTimeout(() => c.abort(), 10); await a.rejects(p, /prekinuta/); await a.rejects(c.voltage(), /prekinuta/);
});
test('kopija kodiranja samo čita i podnosi module bez kodiranja', async () => {
  const { c, sent } = await car(); const n = sent.length, t = await c.coding(M('tabla'));
  a.equal(t.code, '00070E151C232A31383F'); a.equal(t.sw, '0001'); a.equal((await c.coding(M('elektrika'))).code.length, 60);
  a.equal((await c.coding(M('motor'))).code, ''); await a.rejects(c.coding(M('mjenjac')), e => e.code === 'NODATA');
  a.ok(sent.slice(n).filter(x => x && !x.startsWith('AT')).every(x => x.startsWith('22')));
});
const G = K.CARS.golf5, GM = G.modules[0];
test('Golf 5: stariji protokol, greške, podaci i brisanje', async () => {
  const l = K.SimLink(G, 0), sent = [], w = l.write; l.write = x => { sent.push(x.trim()); return w(x); };
  const c = new K.Car(l, null, G); await c.init(); a.equal(await c.vin(), null); a.equal(c.can, false);
  const s = await c.supported(); a.ok(s.has(0x0C) && s.has(0x05) && !s.has(0x42)); a.equal(await c.pid(K.PIDS.find(p => p.pid === 5)), 82);
  a.deepEqual((await c.dtcs(GM)).map(d => d.code), ['P0401', 'P0299']);
  l.state.engine = true; await a.rejects(c.clear(GM), /Ugasi motor/); a.ok(!sent.includes('04'));
  l.state.engine = false; await c.clear(GM); a.deepEqual(await c.dtcs(GM), []);
  a.ok(sent.every(x => x === '' || /^(AT|01|03|04|07|0902)/.test(x)));
});
test('Golf 5: isto radi i ako motor koristi CAN, uz višedijelni odgovor', async () => {
  const c = scripted({ '03': 'SEARCHING...\r7E8100A430404010299\r7E8212463010100', '07': '7E8044701040100', ATDPN: 'A6' }, G);
  a.deepEqual((await c.dtcs(GM)).map(d => d.code), ['P0401', 'P0299', 'P2463', 'P0101']);
});
test('Golf 5: više redova grešaka, oštećen red i ugašen kontakt', async () => {
  const k = p => { const b = [0x80 | p.length, 0xF1, 0x10, ...p]; return K.hex([...b, b.reduce((x, y) => x + y, 0) & 255]); };
  const two = k([0x43, 4, 1, 2, 0x99, 1, 1]) + '\r' + k([0x43, 1, 0x16, 0, 0, 0, 0]);
  a.equal((await scripted({ '03': 'BUS INIT: ...OK\r' + two, '07': 'NO DATA', ATDPN: 'A5' }, G).dtcs(GM)).length, 4);
  a.throws(() => K.parseLegacy('87F11043040102990000FF'), /Oštećen/);
  await a.rejects(scripted({ '03': 'SEARCHING...\rUNABLE TO CONNECT' }, G).dtcs(GM), /kontakt/);
  a.throws(() => K.guard('04', GM, false)); a.throws(() => K.guard('04', K.MODULES[0], true));
});
const gm = id => G.modules.find(m => m.id === id);
const golf = async () => { const l = K.SimLink(G, 0), sent = [], w = l.write; l.write = x => { sent.push(x.trim()); return w(x); }; const c = new K.Car(l, null, G); await c.init(); return { l, c, sent }; };
test('Golf 5: gateway daje listu ugrađenih modula', async () => {
  const { c, l } = await golf(), m = await c.installed(); a.equal(m.size, 17); a.equal(m.get('09'), 0x20); a.equal(m.has('77'), false); a.equal(l.tp.ch, null);
});
test('Golf 5: greške svih modula, pa povratak na motor', async () => {
  const { c, l } = await golf(), d = await c.dtcs(gm('komfor'));
  a.deepEqual(d.map(x => [x.code, x.state]), [['01331', 'aktivna'], ['01336', 'memorisana']]); a.match(d[0].text, /vozačevih/);
  a.equal((await c.dtcs(gm('elektrika')))[0].code, '00668'); a.deepEqual(await c.dtcs(gm('radio')), []);
  await a.rejects(c.dtcs(gm('telefon')), e => e.code === 'NODATA'); a.equal(l.tp.ch, null);
  a.equal((await c.dtcs(GM)).length, 2); a.equal((await c.dtcs(gm('airbag'))).length, 1);
});
test('Golf 5: ponovljeni i izgubljeni okviri, provjera veze i modul koji traži vrijeme', async () => {
  for (const set of [{ dup: true }, { test: true }, { pending: 5 }, { lose: 1 }, { dup: true, test: true, pending: 3 }]) {
    const { c, l } = await golf(); Object.assign(l.tp, set); a.equal((await c.installed()).size, 17, JSON.stringify(set));
    Object.assign(l.tp, set); a.equal((await c.dtcs(gm('komfor'))).length, 2, JSON.stringify(set)); a.equal((await c.coding(gm('elektrika'))).code.length, 34, JSON.stringify(set));
  }
  const { c, l } = await golf(); l.tp.pending = 999; await a.rejects(c.dtcs(gm('tabla')), /na vrijeme/); a.equal(l.tp.ch, null);
});
test('Golf 5: adapter bez korisničkog protokola koristi rezervni način', async () => { const { c, l, sent } = await golf(); l.state.noTp = true; a.equal((await c.dtcs(gm('komfor'))).length, 2); a.ok(sent.includes('ATV1') && sent.includes('ATCFC0')); });
test('Golf 5: brisanje u modulima uz iste provjere', async () => {
  const { c, l, sent } = await golf(), del = () => sent.filter(x => /14FF00$/.test(x)).length;
  l.state.engine = true; await a.rejects(c.clear(gm('komfor')), /Ugasi motor/); a.equal(del(), 0); l.state.engine = false;
  for (const m of G.modules.filter(m => m.ro)) await a.rejects(c.clear(m), /samo čita/); a.equal(del(), 0);
  l.tp.dup = true; await c.clear(gm('komfor')); a.equal(del(), 1); a.deepEqual(await c.dtcs(gm('komfor')), []); a.equal((await c.dtcs(gm('elektrika'))).length, 1);
});
test('Golf 5: kratko i dugo kodiranje', async () => {
  const { c } = await golf(), k = await c.coding(gm('komfor')); a.equal(k.part, '1K0SIMUL21'); a.equal(k.sw, '0101'); a.equal(k.code, '00033'); a.equal((await c.coding(gm('elektrika'))).code.slice(0, 6), '000912');
});
test('Golf 5: zaštita propušta samo čitanje', () => {
  const m = gm('komfor'), ab = gm('airbag');
  for (const x of ['1000021089', '1F00041802FF00', 'A3', 'A8', 'B5', '20C00010000301']) K.guard(x, m, false);
  for (const x of ['10032712', '1000033B9A00', '1000022711', '10000331B800', '1000021085', '100003A89B00', '2000021A9B', '1000021A9B00', '1000031A9B', '10000314FF00', 'A10F00FF00FF', '1802FF00', '03']) a.throws(() => K.guard(x, m, false), /dozvoljena/, x);
  K.guard('10000314FF00', m, true); a.throws(() => K.guard('10000314FF00', ab, true)); a.throws(() => K.guard('A3', K.MODULES[0], true));
});
test('VAG kodovi i P oznake', () => {
  const f = v => K.parseVagDtcs([0x58, 1, v >> 8, v & 255, 0x60])[0].code;
  a.deepEqual([16684, 17536, 18434, 19560, 1336, 65535].map(f), ['16684 / P0300', '17536 / P1128', '18434 / P2002', '19560 / P3104', '01336', '65535']);
  a.throws(() => K.parseVagDtcs([0x58, 2, 1, 2, 3]), /Neočekivan/);
});
test('vožnja: sažetak, prekidi, opterećenje i izvoz', () => {
  const R = globalThis.Ride, r = { baro: 98, rows: [[0, 800, 0, 98, 8, 20, 60, 20], [1000, 2100, 36, 200, 60, 90, 80, 22], [2000, 2400, 36, 218, 70, 95, 80, 22], [60000, 2600, 72, null, null, 85, 85, 25], [61000, 1900, 72, 150, 30, 50, 85, 25]] };
  const s = R.summary(r); a.equal(s.gaps, 1); a.ok(Math.abs(s.km - (.005 + .01 + .02)) < 1e-9); a.equal(s.boost, 1.2); a.equal(s.speed, 72); a.equal(s.ect, 85); a.equal(s.clipped, false);
  const b = R.bins(r); a.deepEqual([...b.keys()], [2000, 2500]); a.equal(b.get(2000).boost, 1.2); a.equal(b.get(2500).boost, null);
  const c = R.csv(r).split('\n'); a.equal(c.length, 6); a.equal(c[3], '2,0;2400;36;218;1,20;70,0;95;80;22'); a.equal(c[4], '60,0;2600;72;;;;85;85;25');
  a.equal(R.summary({ baro: 100, rows: [] }).boost, null);
});
test('svi fajlovi nose istu verziju', () => {
  const fs = require('node:fs'), d = require('node:path').join(__dirname, '..') + '/', h = fs.readFileSync(d + 'index.html', 'utf8'), v = /name="verzija" content="(\d+)"/.exec(h)[1];
  const s = [...h.matchAll(/<script src="([^"]+)"/g)].map(x => x[1]); a.ok(s.length >= 7 && s.every(x => x.endsWith('.js?v=' + v))); a.ok(fs.readFileSync(d + 'car3d.js', 'utf8').includes(".js?v=" + v + "'"));
});
const S = K.CARS.superb, SM = id => S.modules.find(m => m.id === id);
test('Superb: visokonaponski moduli se samo čitaju, bez dvostrukih adresa', async () => {
  for (const id of ['epogon', 'baterija', 'punjac']) { a.ok(SM(id).ro); a.throws(() => K.guard('14FFFFFF', SM(id), true), /dozvoljena/); a.throws(() => K.guard('1003', SM(id), true), /dozvoljena/); }
  a.equal(new Set(S.modules.map(m => m.tx)).size, S.modules.length); a.equal(new Set(S.modules.map(m => m.rx)).size, S.modules.length); a.ok(!K.MODULES.some(m => m.id === 'baterija'));
  const c = new K.Car(K.SimLink(S, 0), () => {}, S); await c.init();
  a.deepEqual((await c.dtcs(SM('motor'))).map(x => x.code), ['14525']); a.equal((await c.dtcs(SM('punjac')))[0].code, '12583680'); await a.rejects(c.clear(SM('punjac')), /samo čita/);
  const v = []; for (const k of K.HV) v.push(+K.hvValue(k, await c.did(k.did, SM('baterija'))).toFixed(2)); a.deepEqual(v, [62, 352, -8, 22, 3.71, 3.69]);
  await c.clear(SM('motor')); a.deepEqual(await c.dtcs(SM('motor')), []);
});
test('hibridna baterija: oba poznata mjerila napona i nemoguće vrijednosti', () => {
  const k = K.HV[1]; a.equal(K.hvValue(k, [0x0D, 0xC0]), 352); a.equal(K.hvValue(k, [0x05, 0x80]), 352); a.equal(K.hvValue(k, [0, 0]), null); a.equal(K.hvValue(k, [0xFF, 0xFF]), null); a.equal(K.hvValue(k, [1]), null);
});
test('Superb: brisanje se odbija u režimu READY i s ugašenim motorom', async () => {
  const l = K.SimLink(S, 0), sent = [], w = l.write; l.write = x => { sent.push(x.trim()); return w(x); }; const c = new K.Car(l, () => {}, S); await c.init(); c.voltage = async () => 14.2;
  await a.rejects(c.clear(SM('motor')), /READY/); a.ok(!sent.includes('14FFFFFF'));
});
test('Superb, stvarno čitanje: VW brojevi, a ne P-kodovi, i nepotvrđeni odvojeni', () => {
  const p = h => h.match(/../g).map(x => parseInt(x, 16)), r = K.parseDtcs([0x59, 2, 0xFF, ...p('031E0209' + '0040112C' + 'FFFF3408' + '000FA760' + '00EBC202' + '00998020' + '00112250' + '00112200' + '00112240')]);
  a.deepEqual(r.map(x => [x.code, x.state, x.weak]), [['204290', 'aktivna', false], ['16401', 'memorisana', false], ['16777012', 'memorisana', false], ['4007', 'nepotvrđena', true], ['60354', 'nepotvrđena', true], ['39296', 'nepotvrđena', true]]);
  a.equal(r.skipped, 3); a.deepEqual(r.map(x => x.text), Array(6).fill('')); // bez modula nema opisa
  const one = (m, h) => K.parseDtcs([0x59, 2, 0xFF, ...p(h)], m)[0].text; a.match(one('09', '031E0209'), /ključu 1/); a.match(one('03', '0040112C'), /gumama/); a.equal(one('13', '0040112C'), ''); a.match(one('19', '02027308'), /Gateway/);
  a.match(K.fixOld({ code: 'P0202', sub: '73', status: 8 }, 'Gateway').text, /Gateway/); a.match(K.fixOld({ code: '1124116', hex: '112714', sub: '', status: 8, text: '' }, 'Prednja kamera').text, /interna/);
});
test('stara čitanja se prevode, Golf ostaje isti', () => {
  const f = (code, sub, status) => K.fixOld({ code, sub, status }).code;
  a.deepEqual([f('P031E', '02', 9), f('U3FFF', '34', 8), f('P1127', '66', 8), f('U2A64', '00', 8), f('U2101', '0C', 8)], ['204290', '16777012', '1124198', '15361024', '14745868']);
  a.equal(f('P0401', '', undefined), 'P0401'); a.equal(f('01331', '64', 0x64), '01331'); a.equal(f('204290', '', 9), '204290');
});

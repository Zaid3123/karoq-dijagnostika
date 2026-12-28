const test = require('node:test'), a = require('node:assert');
require('../core.js'); require('../sim.js');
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
  a.deepEqual(d.map(x => [x.code, x.state]), [['P2463', 'aktivna'], ['P0299', 'memorisana']]);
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
  a.deepEqual([r[0].length, r[1][0].code, r[2][0].code, r[3]], [2, 'B1511', 'U0140', 12.5]);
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
  await a.rejects(c.dtcs(G.modules.find(m => m.id === 'airbag')), e => e.code === 'NA');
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

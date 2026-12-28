// Jezgro: razgovor s ELM327 adapterom, ISO-TP i UDS. Radi u pregledniku i u Node testovima.
(function (root) {
  'use strict';
  // Dijagnostičke adrese za VW MQB platformu. ro = greške se smiju samo čitati.
  const MODULES = [
    { id: 'motor', n: '01', name: 'Motor', tx: '7E0', rx: '7E8' },
    { id: 'mjenjac', n: '02', name: 'Automatski mjenjač', tx: '7E1', rx: '7E9' },
    { id: 'kocnice', n: '03', name: 'Kočnice (ABS/ESP)', tx: '713', rx: '77D', ro: true },
    { id: 'klima', n: '08', name: 'Klima', tx: '746', rx: '7B0' },
    { id: 'elektrika', n: '09', name: 'Centralna elektrika', tx: '70E', rx: '778' },
    { id: 'parking', n: '10', name: 'Parking senzori', tx: '70A', rx: '774' },
    { id: 'acc', n: '13', name: 'Radar / tempomat', tx: '757', rx: '7C1', ro: true },
    { id: 'airbag', n: '15', name: 'Airbag', tx: '715', rx: '77F', ro: true },
    { id: 'stub', n: '16', name: 'Stub volana', tx: '70C', rx: '776', ro: true },
    { id: 'tabla', n: '17', name: 'Instrument tabla', tx: '714', rx: '77E' },
    { id: 'gateway', n: '19', name: 'Gateway', tx: '710', rx: '77A' },
    { id: 'vrata1', n: '42', name: 'Vozačeva vrata', tx: '74A', rx: '7B4' },
    { id: 'servo', n: '44', name: 'Servo volan', tx: '712', rx: '77C', ro: true },
    { id: 'vrata2', n: '52', name: 'Suvozačeva vrata', tx: '74B', rx: '7B5' },
    { id: 'media', n: '5F', name: 'Radio i navigacija', tx: '773', rx: '7DD' },
    { id: 'kamera', n: 'A5', name: 'Prednja kamera', tx: '74F', rx: '7B9', ro: true }
  ];
  const ENGINE = MODULES[0];
  // Golf 5 (PQ35): preko standardnog OBD2 se čita samo motor. Ostali moduli koriste stariji VW protokol (TP2.0), koji još nije podržan.
  const GOLF_MODULES = [
    { id: 'motor', n: '01', name: 'Motor', obd: true },
    ...[['kocnice', '03', 'Kočnice (ABS/ESP)'], ['klima', '08', 'Klima'], ['elektrika', '09', 'Centralna elektrika'], ['airbag', '15', 'Airbag'], ['tabla', '17', 'Instrument tabla'],
      ['gateway', '19', 'Gateway'], ['servo', '44', 'Servo volan'], ['komfor', '46', 'Komfor modul'], ['radio', '56', 'Radio'], ['parking', '76', 'Parking senzori']].map(([id, n, name]) => ({ id, n, name, na: true, ro: true }))
  ];
  const CARS = {
    karoq: { id: 'karoq', name: 'Škoda Karoq', info: '2018, 1.6 TDI', wmi: 'TMB', obd: false, modules: MODULES },
    golf5: { id: 'golf5', name: 'VW Golf 5', info: '2005, 1.9 TDI', wmi: 'WVW', obd: true, modules: GOLF_MODULES }
  };

  const u16 = b => b[0] * 256 + b[1];
  const PIDS = [
    { pid: 0x0C, len: 2, name: 'Obrtaji motora', unit: 'o/min', f: b => u16(b) / 4, d: 0 },
    { pid: 0x0D, len: 1, name: 'Brzina', unit: 'km/h', f: b => b[0], d: 0 },
    { pid: 0x05, len: 1, name: 'Rashladna tečnost', unit: '°C', f: b => b[0] - 40, d: 0 },
    { pid: 0x5C, len: 1, name: 'Temperatura ulja', unit: '°C', f: b => b[0] - 40, d: 0 },
    { pid: 0x0B, len: 1, name: 'Pritisak u usisu', unit: 'kPa', f: b => b[0], d: 0 },
    { pid: 0x33, len: 1, name: 'Vanjski pritisak', unit: 'kPa', f: b => b[0], d: 0 },
    { pid: 0x04, len: 1, name: 'Opterećenje motora', unit: '%', f: b => b[0] / 2.55, d: 0 },
    { pid: 0x10, len: 2, name: 'Protok zraka', unit: 'g/s', f: b => u16(b) / 100, d: 1 },
    { pid: 0x0F, len: 1, name: 'Usisni zrak', unit: '°C', f: b => b[0] - 40, d: 0 },
    { pid: 0x46, len: 1, name: 'Vanjska temperatura', unit: '°C', f: b => b[0] - 40, d: 0 },
    { pid: 0x42, len: 2, name: 'Napon modula', unit: 'V', f: b => u16(b) / 1000, d: 1 },
    { pid: 0x2F, len: 1, name: 'Gorivo u rezervoaru', unit: '%', f: b => b[0] / 2.55, d: 0 }
  ];
  // Nepotvrđeno: adrese s foruma, razlikuju se po verziji motora.
  const DPF = [
    { did: '114E', name: 'Čađ u DPF, adresa 114E' }, { did: '114F', name: 'Čađ u DPF, adresa 114F' },
    { did: '208B', name: 'Čađ u DPF, adresa 208B' }, { did: '208C', name: 'Čađ u DPF, adresa 208C' }
  ];

  const DTC_TEXT = {
    P0016: 'Neusklađen položaj radilice i bregaste osovine', P0087: 'Prenizak pritisak goriva u raili', P0088: 'Previsok pritisak goriva u raili',
    P0101: 'Mjerač protoka zraka: vrijednost izvan opsega', P0102: 'Mjerač protoka zraka: prenizak signal', P0103: 'Mjerač protoka zraka: previsok signal',
    P0113: 'Senzor usisnog zraka: previsok signal', P0117: 'Senzor rashladne tečnosti: prenizak signal', P0118: 'Senzor rashladne tečnosti: previsok signal',
    P0128: 'Termostat: motor ne dostiže radnu temperaturu', P0234: 'Previsok pritisak turbine', P0299: 'Prenizak pritisak turbine',
    P0300: 'Nepravilno paljenje u više cilindara', P0335: 'Senzor radilice: kvar u strujnom krugu', P0340: 'Senzor bregaste osovine: kvar u strujnom krugu',
    P0380: 'Grijači: kvar u strujnom krugu', P0401: 'EGR: nedovoljan protok', P0402: 'EGR: prevelik protok', P0403: 'EGR: kvar u strujnom krugu',
    P0420: 'Katalizator: niska efikasnost', P0562: 'Prenizak napon sistema', P0563: 'Previsok napon sistema',
    P0671: 'Grijač cilindra 1', P0672: 'Grijač cilindra 2', P0673: 'Grijač cilindra 3', P0674: 'Grijač cilindra 4',
    P2002: 'DPF filter: niska efikasnost', P2463: 'DPF filter: previše čađi', P20EE: 'SCR (AdBlue): niska efikasnost', P2BAE: 'Previsoka emisija NOx',
    U0100: 'Nema komunikacije s modulom motora', U0101: 'Nema komunikacije s modulom mjenjača', U0121: 'Nema komunikacije s modulom ABS',
    U0140: 'Nema komunikacije s centralnom elektrikom', U0151: 'Nema komunikacije s airbag modulom', U0155: 'Nema komunikacije s instrument tablom'
  };
  const NRC = {
    '10': 'modul je odbio zahtjev', '11': 'modul ne podržava ovu naredbu', '12': 'modul ne podržava ovu naredbu', '13': 'pogrešna dužina poruke',
    '21': 'modul je zauzet', '22': 'uslovi nisu ispunjeni', '31': 'podatak ne postoji u ovom modulu', '33': 'modul traži sigurnosni pristup',
    '78': 'modul još obrađuje zahtjev', '7E': 'nije dozvoljeno u ovoj sesiji', '7F': 'nije dozvoljeno u ovoj sesiji'
  };

  class CarError extends Error { constructor(m, code) { super(m); this.code = code; } }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const hex = b => b.map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();

  // Jedina vrata prema autu. Sve što nije na listi se ne šalje.
  const AT_OK = /^AT(Z|E0|L0|S0|H1|SP[06]|DPN|AT1|ST[0-9A-F]{2}|CAF1|RV|I|SH[0-9A-F]{3}|CRA[0-9A-F]{3}|FCSH[0-9A-F]{3}|FCSD300000|FCSM1)$/;
  const READ_OK = /^(03|07|01[0-9A-F]{2}|0902|1902AE|22[0-9A-F]{4})$/;
  function guard(cmd, mod, clear) {
    if (AT_OK.test(cmd) || READ_OK.test(cmd)) return;
    if (clear && mod && !mod.ro && (cmd === '14FFFFFF' || cmd === '1003')) return;
    if (clear && mod && mod.obd && !mod.ro && cmd === '04') return;
    throw new CarError('Naredba nije dozvoljena: ' + cmd, 'GUARD');
  }

  // Slaže CAN okvire (s ID-om) u potpune poruke za jedan rx ID.
  function parseFrames(text, rx) {
    const out = []; let cur = null;
    for (const raw of text.split(/[\r\n]+/)) {
      const l = raw.replace(/\s/g, '').toUpperCase();
      if (!/^[0-9A-F]+$/.test(l) || l.length % 2 === 0 || l.slice(0, 3) !== rx) continue;
      const b = l.slice(3).match(/../g).map(x => parseInt(x, 16));
      const t = b[0] >> 4;
      if (t === 0) { const n = b[0] & 15; if (n && b.length > n) out.push(b.slice(1, 1 + n)); }
      else if (t === 1) cur = { len: (b[0] & 15) * 256 + b[1], d: b.slice(2), sn: 1 };
      else if (t === 2 && cur) {
        if ((b[0] & 15) !== cur.sn) throw new CarError('Izgubljen dio odgovora', 'FRAME');
        cur.sn = (cur.sn + 1) & 15; cur.d.push(...b.slice(1));
      }
      if (cur && cur.d.length >= cur.len) { out.push(cur.d.slice(0, cur.len)); cur = null; }
    }
    if (cur) throw new CarError('Nepotpun odgovor', 'FRAME');
    return out;
  }

  // Stariji protokoli (ISO 9141, KWP2000): 3 bajta zaglavlja, podaci, kontrolni zbir.
  function parseLegacy(text) {
    const out = [];
    for (const raw of text.split(/[\r\n]+/)) {
      const l = raw.replace(/\s/g, '').toUpperCase();
      if (!/^([0-9A-F]{2}){5,}$/.test(l)) continue;
      const b = l.match(/../g).map(x => parseInt(x, 16)), sum = b.pop();
      if ((b.reduce((a, x) => a + x, 0) & 255) !== sum) throw new CarError('Oštećen odgovor', 'FRAME');
      out.push(b.slice(3));
    }
    return out;
  }
  function parseObdDtcs(list, can, state) {
    const r = [];
    for (const p of list) for (let i = can ? 2 : 1; i + 1 < p.length; i += 2) {
      if (!p[i] && !p[i + 1]) continue;
      const code = dtcCode(p[i], p[i + 1]);
      if (!r.some(x => x.code === code)) r.push({ code, sub: '', state, text: DTC_TEXT[code] || '' });
    }
    return r;
  }

  function dtcCode(a, b) { return 'PCBU'[a >> 6] + ((a >> 4) & 3) + (a & 15).toString(16).toUpperCase() + b.toString(16).padStart(2, '0').toUpperCase(); }
  function parseDtcs(p) {
    if (p[0] !== 0x59 || p[1] !== 2 || (p.length - 3) % 4) throw new CarError('Neočekivan odgovor s greškama', 'FORMAT');
    const r = [];
    for (let i = 3; i < p.length; i += 4) {
      const code = dtcCode(p[i], p[i + 1]), s = p[i + 3];
      r.push({ code, sub: hex([p[i + 2]]), status: s, state: s & 1 ? 'aktivna' : s & 8 ? 'memorisana' : s & 4 ? 'na čekanju' : 'ranija', text: DTC_TEXT[code] || '' });
    }
    return r;
  }

  class Car {
    constructor(link, log, car = CARS.karoq) {
      this.car = car; this.engine = car.modules[0]; this.can = true;
      this.link = link; this.log = log || (() => {}); this.buf = ''; this.pend = null; this.q = Promise.resolve(); this.mod = null; this.dead = false;
      link.onData(s => {
        this.buf += s;
        if (this.pend && this.buf.includes('>')) { const t = this.buf.slice(0, this.buf.indexOf('>')); this.buf = ''; const p = this.pend; this.pend = null; p(t); }
      });
    }
    abort() { this.dead = true; if (this.pend) { const p = this.pend; this.pend = null; p(null); } }
    // Redoslijed: uvijek samo jedna operacija (zaglavlje + zahtjev) u isto vrijeme.
    run(fn) { const r = this.q.then(fn); this.q = r.catch(() => {}); return r; }
    async _cmd(c, ms = 5000, clear = false) {
      guard(c, this.mod, clear);
      if (this.dead) throw new CarError('Veza s adapterom je prekinuta', 'LINK');
      this.buf = ''; this.log('>', c);
      let timer;
      const got = new Promise(r => { this.pend = r; timer = setTimeout(() => { if (this.pend === r) { this.pend = null; r(undefined); } }, ms); });
      try { await this.link.write(c + '\r'); } catch (e) { clearTimeout(timer); this.pend = null; throw new CarError('Slanje adapteru nije uspjelo', 'LINK'); }
      const t = await got; clearTimeout(timer);
      if (t === null) throw new CarError('Veza s adapterom je prekinuta', 'LINK');
      if (t === undefined) {
        this.log('!', 'isteklo vrijeme'); this.mod = null;
        // Razmak prekida posao u adapteru; čekamo da se smiri prije iduće naredbe.
        try { await this.link.write(' '); } catch (e) { /* veza pada, javit će iduća naredba */ }
        await wait(300); this.buf = '';
        throw new CarError('Adapter nije odgovorio na vrijeme', 'TIMEOUT');
      }
      const s = t.replace(/\0/g, '').trim(); this.log('<', s.replace(/[\r\n]+/g, ' | '));
      return s;
    }
    async _at(c, ms) { const r = await this._cmd(c, ms); if (!/OK/.test(r)) throw new CarError('Adapter ne podržava naredbu ' + c, 'ADAPTER'); }
    async _select(m) {
      if (this.mod === m) return;
      this.mod = null;
      if (m.na) throw new CarError('Ovaj modul još nije podržan', 'NA');
      if (m.obd) { this.mod = m; return; } // standardna OBD2 adresa ostaje kakva je poslije pokretanja
      for (const c of ['ATSH' + m.tx, 'ATCRA' + m.rx, 'ATFCSH' + m.tx, 'ATFCSD300000', 'ATFCSM1']) await this._at(c);
      this.mod = m;
    }
    async _req(m, h, clear, many) {
      await this._select(m);
      for (let i = 0; ; i++) {
        const t = (await this._cmd(h, m.obd ? 20000 : 8000, clear)).replace(/SEARCHING\.*/g, '').replace(/BUS INIT: ?\.*OK/g, '');
        if (/CAN ERROR|BUS|UNABLE|FB ERROR|LV RESET|ACT ALERT/.test(t)) throw new CarError('Nema veze s autom. Je li kontakt uključen?', 'BUS');
        if (/BUFFER FULL|RX ERROR|DATA ERROR|STOPPED/.test(t)) { if (!clear && i < 2) continue; throw new CarError('Adapter je izgubio dio podataka', 'FRAME'); }
        if (t.includes('?')) throw new CarError('Adapter ne razumije naredbu', 'ADAPTER');
        if (m.obd && !this.known) { this.can = /[6-9A-C]$/.test(await this._cmd('ATDPN')); this.known = true; }
        const all = m.obd && !this.can ? parseLegacy(t) : parseFrames(t, m.rx || '7E8'), sid = parseInt(h.slice(0, 2), 16);
        const final = all.find(p => p[0] === sid + 0x40 || (p[0] === 0x7F && p[1] === sid && p[2] !== 0x78));
        if (!final) {
          if (all.some(p => p[0] === 0x7F && p[2] === 0x78)) { if (!clear && i < 3) { await wait(400); continue; } throw new CarError('Modul još obrađuje zahtjev', '78'); }
          throw new CarError('Modul ne odgovara', 'NODATA');
        }
        if (final[0] === 0x7F) { const n = hex([final[2]]); throw new CarError(NRC[n] || 'modul je odbio zahtjev (' + n + ')', n); }
        return many ? all.filter(p => p[0] === sid + 0x40) : final;
      }
    }
    request0(m) { return this.run(() => this._req(m, '04', true)); }
    request(m, h) { return this.run(() => this._req(m, h)); }
    init() {
      return this.run(async () => {
        const id = await this._cmd('ATZ', 6000);
        for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH1', this.car.obd ? 'ATSP0' : 'ATSP6', 'ATAT1', 'ATST64', 'ATCAF1']) await this._at(c);
        return (id.match(/(ELM|STN|OBD)[^\r\n]*/) || ['nepoznat adapter'])[0].trim();
      });
    }
    async voltage() { const r = await this.run(() => this._cmd('ATRV')); const v = parseFloat(r); if (!isFinite(v)) throw new CarError('Napon nije pročitan'); return v; }
    async vin() {
      if (this.car.obd) await this.request(this.engine, '0100'); // provjera da auto odgovara i izbor protokola
      const ok = b => { const s = String.fromCharCode(...b.filter(x => x >= 32 && x < 127)); return /^[A-HJ-NPR-Z0-9]{17}$/.test(s) ? s : null; };
      try { const v = ok((await this.request(this.engine, '0902')).slice(3)); if (v) return v; } catch (e) { if (e.code === 'LINK' || e.code === 'BUS') throw e; }
      if (this.car.obd) return null; // stariji motori često ne daju broj šasije ovim putem
      return ok((await this.request(ENGINE, '22F190')).slice(3));
    }
    async supported() {
      const set = new Set();
      for (let base = 0; base < 0x60; base += 32) {
        const p = await this.request(this.engine, '01' + hex([base]));
        for (let i = 0; i < 32; i++) if (p[2 + (i >> 3)] & (128 >> (i & 7))) set.add(base + i + 1);
        if (!set.has(base + 32)) break;
      }
      return set;
    }
    async pid(d) { const p = await this.request(this.engine, '01' + hex([d.pid])); if (p[1] !== d.pid || p.length < 2 + d.len) throw new CarError('Neočekivan odgovor', 'FORMAT'); return d.f(p.slice(2)); }
    async did(id, m = ENGINE) { return (await this.request(m, '22' + id)).slice(3); }
    // Samo čitanje: broj dijela, verzija softvera i trenutno kodiranje (rezervna kopija).
    async coding(m) {
      const get = async id => { try { return await this.did(id, m); } catch (e) { if (['LINK', 'BUS', 'NODATA', 'TIMEOUT', 'FRAME'].includes(e.code)) throw e; return null; } };
      const txt = b => b ? String.fromCharCode(...b.filter(x => x >= 32 && x < 127)).trim() : '';
      const part = txt(await get('F187')), sw = txt(await get('F189')), code = await get('0600');
      return { part, sw, code: code ? hex(code) : '' };
    }
    async dtcs(m) {
      if (m.obd) {
        const all = c => this.run(() => this._req(m, c, false, true)), r = parseObdDtcs(await all('03'), this.can, 'memorisana');
        try { for (const d of parseObdDtcs(await all('07'), this.can, 'na čekanju')) if (!r.some(x => x.code === d.code)) r.push(d); }
        catch (e) { if (['LINK', 'BUS', 'TIMEOUT'].includes(e.code)) throw e; }
        return r;
      }
      return parseDtcs(await this.request(m, '1902AE'));
    }
    async clear(m) {
      if (m.ro) throw new CarError('U ovom modulu program greške samo čita.', 'GUARD');
      const pid = n => PIDS.find(p => p.pid === n);
      if (await this.pid(pid(0x0C)) > 0) throw new CarError('Ugasi motor, a kontakt ostavi uključen.', 'SAFE');
      if (await this.pid(pid(0x0D)) > 0) throw new CarError('Auto mora stajati.', 'SAFE');
      const v = await this.voltage();
      if (v < 11.8) throw new CarError('Napon akumulatora je prenizak (' + v.toFixed(1) + ' V).', 'SAFE');
      if (m.obd) { await this.request0(m); return; }
      return this.run(async () => {
        try { await this._req(m, '14FFFFFF', true); }
        catch (e) {
          if (!['7E', '7F', '22'].includes(e.code)) throw e;
          await this._req(m, '1003', true); await this._req(m, '14FFFFFF', true);
        }
      });
    }
  }
  root.Karoq = { CARS, parseLegacy, MODULES, ENGINE, PIDS, DPF, Car, CarError, guard, parseFrames, parseDtcs, dtcCode, hex };
})(typeof window === 'undefined' ? globalThis : window);

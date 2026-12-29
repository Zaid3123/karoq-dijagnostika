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
  // Golf 5 (PQ35): motor preko standardnog OBD2, ostali moduli preko VW TP2.0 / KWP2000. addr je logička adresa;
  // tačnu listu ugrađenih modula i adresa daje gateway iz samog auta.
  const GOLF_MODULES = [
    { id: 'motor', n: '01', name: 'Motor', obd: true },
    ...[['mjenjac', '02', 'Automatski mjenjač', 0x02], ['kocnice', '03', 'Kočnice (ABS/ESP)', 0x03, 1], ['klima', '08', 'Klima', 0x2C], ['elektrika', '09', 'Centralna elektrika', 0x20], ['airbag', '15', 'Airbag', 0x05, 1],
      ['stub', '16', 'Stub volana', 0x2A, 1], ['tabla', '17', 'Instrument tabla', 0x07], ['gateway', '19', 'Gateway', 0x1F], ['imobilajzer', '25', 'Imobilajzer', 0x14, 1], ['vrata1', '42', 'Vozačeva vrata', 0x22], ['servo', '44', 'Servo volan', 0x09, 1],
      ['komfor', '46', 'Komfor modul', 0x21], ['vrata2', '52', 'Suvozačeva vrata', 0x23], ['svjetla', '55', 'Visina svjetala', 0x06], ['radio', '56', 'Radio', 0x52], ['vrata3', '62', 'Zadnja lijeva vrata', 0x24], ['vrata4', '72', 'Zadnja desna vrata', 0x25],
      ['parking', '76', 'Parking senzori', 0x2D], ['telefon', '77', 'Telefon', 0x5A]].map(([id, n, name, addr, ro]) => ({ id, n, name, addr, ro: !!ro, tp: true }))
  ];
  // Superb iV (MQB hibrid): isti raspored kao Karoq, uz visokonaponske module. Oni su samo za čitanje.
  const SUPERB_MODULES = [...MODULES,
    { id: 'epogon', n: '51', name: 'Električni pogon', tx: '7E6', rx: '7EE', ro: true },
    { id: 'baterija', n: '8C', name: 'Hibridna baterija', tx: '7E5', rx: '7ED', ro: true },
    { id: 'punjac', n: 'C6', name: 'Punjač baterije', tx: '744', rx: '7AE', ro: true }
  ];
  const CARS = {
    karoq: { id: 'karoq', name: 'Škoda Karoq', info: '2018, 1.6 TDI', wmi: 'TMB', obd: false, modules: MODULES },
    golf5: { id: 'golf5', name: 'VW Golf 5', info: '2005, 1.9 TDI', wmi: 'WVW', obd: true, modules: GOLF_MODULES },
    superb: { id: 'superb', name: 'Škoda Superb iV', info: '2021, 1.4 TSI PHEV', wmi: 'TMB', obd: false, hev: true, modules: SUPERB_MODULES }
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
    { pid: 0x2F, len: 1, name: 'Gorivo u rezervoaru', unit: '%', f: b => b[0] / 2.55, d: 0 },
    { pid: 0x5B, len: 1, name: 'Hibridna baterija', unit: '%', f: b => b[0] / 2.55, d: 0 }
  ];
  // Nepotvrđeno: adrese s foruma, razlikuju se po verziji motora.
  const DPF = [
    { did: '114E', name: 'Čađ u DPF, adresa 114E' }, { did: '114F', name: 'Čađ u DPF, adresa 114F' },
    { did: '208B', name: 'Čađ u DPF, adresa 208B' }, { did: '208C', name: 'Čađ u DPF, adresa 208C' }
  ];

  // Hibridna baterija, modul 8C. Javno objavljene adrese za srodne VW modele (Passat GTE, e-Up), nepotvrđene na Superbu.
  // Izvori se razilaze u mjerilu, pa se uzima ono koje daje moguću vrijednost; ako nijedno ne daje, prikaže se sirov odgovor.
  const HV = [
    { did: '028C', len: 1, name: 'Napunjenost (okvirno)', unit: '%', d: 0, lo: 0, hi: 102, f: [x => x / 2.5] },
    { did: '1E3B', len: 2, name: 'Napon baterije', unit: 'V', d: 0, lo: 250, hi: 430, f: [x => x / 10, x => x / 4] },
    { did: '1E3D', len: 2, name: 'Struja baterije', unit: 'A', d: 1, lo: -450, hi: 450, f: [x => x / 4 - 511] },
    { did: '2A0B', len: 2, name: 'Temperatura baterije', unit: '°C', d: 0, lo: -40, hi: 80, f: [x => (x > 32767 ? x - 65536 : x) / 64] },
    { did: '1E33', len: 2, name: 'Najviši napon ćelije', unit: 'V', d: 3, lo: 2.5, hi: 4.35, f: [x => x / 4096, x => x / 10000, x => x / 1000] },
    { did: '1E34', len: 2, name: 'Najniži napon ćelije', unit: 'V', d: 3, lo: 2.5, hi: 4.35, f: [x => x / 4096, x => x / 10000, x => x / 1000] }
  ];
  function hvValue(k, b) {
    if (b.length !== k.len) return null;
    const x = b.reduce((s, v) => s * 256 + v, 0), v = k.f.map(f => f(x)).filter(y => y >= k.lo && y <= k.hi); return v.length === 1 ? v[0] : null;
  }

  const DTC_TEXT = {
    P0AA6: 'Visokonaponski sistem: slaba izolacija. Ne diraj narandžaste kablove, auto odvezi u servis', P0A80: 'Hibridna baterija: istrošena ili neispravna', P0A94: 'DC/DC pretvarač: slab rad', U0111: 'Nema veze s modulom hibridne baterije',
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

  // VW-ovi petocifreni kodovi u modulima bez OBD2 oznake
  const VAG_TEXT = {
    283: 'ABS senzor, prednji lijevi točak', 285: 'ABS senzor, prednji desni točak', 287: 'ABS senzor, zadnji desni točak', 290: 'ABS senzor, zadnji lijevi točak', 446: 'Funkcija ograničena zbog niskog napona', 526: 'Prekidač stop svjetla',
    532: 'Napon napajanja izvan opsega', 588: 'Vozačev airbag, strujni krug', 589: 'Suvozačev airbag, strujni krug', 668: 'Napon na stezaljci 30 izvan opsega', 778: 'Senzor ugla volana', 1042: 'Modul nije kodiran', 1044: 'Modul je pogrešno kodiran',
    1299: 'Nema veze s gateway modulom', 1304: 'Nema veze s radijem', 1309: 'Nema veze sa servo volanom', 1312: 'Greška na pogonskoj CAN mreži', 1314: 'Modul motora: nema veze ili ima grešku', 1316: 'Nema veze s ABS modulom', 1317: 'Nema veze s instrument tablom',
    1320: 'Nema veze s klimom', 1321: 'Nema veze s airbag modulom', 1330: 'Komfor modul', 1331: 'Modul vozačevih vrata', 1332: 'Modul suvozačevih vrata', 1333: 'Modul zadnjih lijevih vrata', 1334: 'Modul zadnjih desnih vrata', 1336: 'Greška na komfor CAN mreži', 65535: 'Kvar u samom modulu'
  };

  class CarError extends Error { constructor(m, code) { super(m); this.code = code; } }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const hex = b => b.map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();

  // Jedina vrata prema autu. Sve što nije na listi se ne šalje.
  const AT_OK = /^AT(Z|E0|L0|S0|H1|SP[06B]|PBC001|V1|CAF0|CFC0|AT0|DPN|AT1|ST[0-9A-F]{2}|CAF1|RV|I|SH[0-9A-F]{3}|CRA[0-9A-F]{3}|FCSH[0-9A-F]{3}|FCSD300000|FCSM1)$/;
  const READ_OK = /^(03|07|01[0-9A-F]{2}|0902|1902AE|22[0-9A-F]{4})$/;
  // TP2.0: otvaranje kanala, parametri, potvrde i zatvaranje, te poruke koje samo čitaju.
  const TP_OK = /^([0-9A-F]{2}C00010000301|A[01]0F8AFF4AFF|A3|A8|B[0-9A-F])$/, KWP_OK = /^(1089|1A9[ABF]|1802FF00)$/;
  function guard(cmd, mod, clear) {
    if (mod && mod.tp) {
      if (AT_OK.test(cmd) || TP_OK.test(cmd)) return;
      const m = /^1[0-9A-F]00([0-9A-F]{2})((?:[0-9A-F]{2})+)$/.exec(cmd);
      if (m && parseInt(m[1], 16) === m[2].length / 2 && (KWP_OK.test(m[2]) || (clear && !mod.ro && m[2] === '14FF00'))) return;
      throw new CarError('Naredba nije dozvoljena: ' + cmd, 'GUARD');
    }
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
  // 58, broj, pa po 3 bajta: kod (2) i status. Bit 6 statusa znači da je greška prisutna sada.
  function parseVagDtcs(p) {
    if (p[0] !== 0x58 || p.length < 2 || p.length < 2 + p[1] * 3) throw new CarError('Neočekivan odgovor s greškama', 'FORMAT');
    const r = [];
    for (let i = 0; i < p[1]; i++) {
      const [h, l, st] = p.slice(2 + i * 3), v = h * 256 + l;
      const P = v >= 16384 && v < 17384 ? v - 16384 : v >= 17408 && v < 18408 ? v - 16408 : v >= 18432 && v < 19432 ? v - 16432 : v >= 19456 && v < 20456 ? v - 16456 : null;
      const pc = P === null ? '' : 'P' + String(P).padStart(4, '0');
      r.push({ code: String(v).padStart(5, '0') + (pc && ' / ' + pc), sub: hex([st]), status: st, state: st & 0x40 ? 'aktivna' : 'memorisana', text: DTC_TEXT[pc] || VAG_TEXT[v] || '' });
    }
    return r;
  }
  // 5A 9F, dužina, pa po 4 bajta: broj modula, adresa, -, status (0 = nije ugrađen).
  function parseInstalled(p) {
    const m = new Map(), end = Math.min(p.length, 2 + p[2]);
    if (p[0] !== 0x5A || p[1] !== 0x9F || p[2] < 5) throw new CarError('Neočekivana lista modula', 'FORMAT');
    for (let i = 3; i + 3 < end; i += 4) if (p[i + 3] && p[i + 1] !== 0x13) m.set(hex([p[i]]), p[i + 1]);
    return m;
  }
  // Svi okviri jednog CAN ID-a, bez ISO-TP slaganja.
  function rawFrames(text, id) {
    return text.split(/[\r\n]+/).map(x => x.replace(/\s/g, '').toUpperCase()).filter(x => /^[0-9A-F]+$/.test(x) && x.length % 2 && x.slice(0, 3) === id && x.length > 3).map(x => x.slice(3).match(/../g).map(y => parseInt(y, 16)));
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
  // Noviji VW moduli (UDS) ne šalju P-kodove, nego trobajtni VW broj. Isti broj, decimalno, prikazuju VCDS i ODIS.
  // Potvrđeno na Superbu iV: 031E02 = 204290, FFFF34 = 16777012. Opisi samo za brojeve nađene u javnim izvorima.
  const KOM = 'Funkcija je bila ograničena jer je prekinuta komunikacija s drugim modulom';
  // Ključ je modul:broj, jer mali brojevi u drugom modulu znače nešto drugo.
  const UDS_TEXT = {
    '09:204290': 'Slaba baterija u ključu 1', '09:204546': 'Slaba baterija u ključu 2', '03:16401': 'Upozorenje za pritisak u gumama. Provjeri pritisak, pa u meniju auta sačuvaj novi',
    '08:1048836': 'Ventilator kabine je bio smanjen radi štednje struje', '17:16777010': KOM, '17:16777012': KOM, '17:16777018': KOM, '17:16777020': KOM, '17:16777022': KOM,
    '19:131699': 'Gateway nije imao vezu s radijem i navigacijom', '5F:7201': 'Funkcija je bila ograničena jer nije stigla poruka drugog modula',
    'A5:1124198': 'Interni razvojni kod kamere (Development code 1)', 'A5:1124116': 'Kamera: interna greška',
    '5F:15361024': 'Zaštita komponente (Component Protection)', 'A5:15361024': 'Zaštita komponente (Component Protection)'
  };
  // Status po UDS standardu. Bez ijednog bita iz FAILED kod je samo nabrojan. Bez bita iz STORED (prisutna, na čekanju, potvrđena, lampica) kvar nije potvrđen.
  const FAILED = 0xAF, STORED = 0x8D;
  function udsDtc(n, s, mod) { return { code: String(n), hex: n.toString(16).padStart(6, '0').toUpperCase(), sub: '', status: s, weak: !(s & STORED), state: s & 1 ? 'aktivna' : s & 8 ? 'memorisana' : s & 4 ? 'na čekanju' : s & 128 ? 'upozorenje' : 'nepotvrđena', text: UDS_TEXT[mod + ':' + n] || '' }; }
  function parseDtcs(p, mod) {
    if (p[0] !== 0x59 || p[1] !== 2 || (p.length - 3) % 4) throw new CarError('Neočekivan odgovor s greškama', 'FORMAT');
    const r = Object.defineProperty([], 'skipped', { value: 0, writable: true });
    for (let i = 3; i < p.length; i += 4) { const s = p[i + 3]; if (s & FAILED) r.push(udsDtc(p[i] * 65536 + p[i + 1] * 256 + p[i + 2], s, mod)); else r.skipped++; }
    return r;
  }
  // Čitanja sačuvana do verzije 10 imaju isti broj pogrešno zapisan kao P-kod i podtip.
  function fixOld(d, name) {
    const mod = (SUPERB_MODULES.find(m => m.name === name) || {}).n; if (d.hex) return udsDtc(+d.code, d.status, mod); // novi opisi važe i za stara čitanja
    const m = /^([PCBU])([0-3])([0-9A-F])([0-9A-F]{2})$/.exec(d.code); if (!m || !/^[0-9A-F]{2}$/.test(d.sub || '') || d.status == null) return d;
    return udsDtc(('PCBU'.indexOf(m[1]) << 6 | m[2] << 4 | parseInt(m[3], 16)) * 65536 + parseInt(m[4] + d.sub, 16), d.status, mod);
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
      if (this.tpOn) await this._setup(); // poslije TP2.0 adapter vraćamo u obični način rada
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
    async _setup() {
      const id = await this._cmd('ATZ', 6000); this.tpOn = false; this.mod = null;
      for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH1', this.car.obd ? 'ATSP0' : 'ATSP6', 'ATAT1', 'ATST64', 'ATCAF1']) await this._at(c);
      return (id.match(/(ELM|STN|OBD)[^\r\n]*/) || ['nepoznat adapter'])[0].trim();
    }
    async _tpSetup() {
      if (this.tpOn) return;
      this.tpOn = true;
      try { await this._at('ATPBC001'); await this._at('ATSPB'); } // 11-bitni CAN, 500 kbit/s, promjenjiva dužina, bez formatiranja
      catch (e) { if (e.code !== 'ADAPTER') throw e; for (const c of ['ATSP6', 'ATV1', 'ATCFC0']) await this._at(c); }
      for (const c of ['ATCAF0', 'ATAT0', 'ATST0F']) await this._at(c);
    }
    async _tpSend(h, id, clear) {
      const t = await this._cmd(h, 5000, clear);
      if (/CAN ERROR|UNABLE|BUS|LV RESET|ACT ALERT/.test(t)) throw new CarError('Nema veze s autom. Je li kontakt uključen?', 'BUS');
      if (t.includes('?')) throw new CarError('Adapter ne podržava ovaj protokol', 'ADAPTER');
      return rawFrames(t, id); // BUFFER FULL i slično: modul ponavlja ono što nije potvrđeno
    }
    // Otvori kanal prema modulu, izvrši fn(ask) i uvijek zatvori kanal.
    async _tp(m, fn) {
      if (this.mod && this.mod !== m) this.mod = null;
      await this._tpSetup(); this.mod = m;
      let open = false;
      try {
        const a = hex([m.addr]), rx0 = '2' + a;
        await this._at('ATSH200'); await this._at('ATCRA' + rx0);
        let s; for (let i = 0; i < 2 && !s; i++) s = (await this._tpSend(a + 'C00010000301', rx0)).find(f => f.length >= 7 && f[1] >= 0xD0 && f[1] <= 0xD8);
        if (!s) throw new CarError('Modul ne odgovara', 'NODATA');
        if (s[1] !== 0xD0 || s[3] > 7 || s[5] > 7) throw new CarError('Modul je odbio vezu', 'TP');
        const st = { rx: (s[3] * 256 + s[2]).toString(16).toUpperCase().padStart(3, '0'), tx: (s[5] * 256 + s[4]).toString(16).toUpperCase().padStart(3, '0'), ts: 0, rs: 0 };
        await this._at('ATSH' + st.tx); await this._at('ATCRA' + st.rx); open = true;
        let p; for (let i = 0; i < 2 && !p; i++) p = (await this._tpSend('A00F8AFF4AFF', st.rx)).find(f => f[0] === 0xA1);
        if (!p) throw new CarError('Modul nije prihvatio vezu', 'TP');
        return await fn((h, clear) => this._kwp(st, h, clear));
      } finally {
        if (open && !this.dead && this.mod === m) { try { await this._cmd('A8', 3000); } catch (e) { /* kanal se zatvara i sam */ } }
      }
    }
    async _kwp(st, h, clear) {
      const sid = parseInt(h.slice(0, 2), 16), lost = () => new CarError('Izgubljen dio odgovora', 'FRAME');
      let frames = await this._tpSend('1' + st.ts.toString(16).toUpperCase() + '00' + hex([h.length / 2]) + h, st.rx, clear), acked = false, buf = [], idle = 0;
      st.ts = (st.ts + 1) & 15;
      for (let round = 0; round < 80; round++) {
        let reply = null, msg = null, news = false;
        for (const f of frames) {
          const op = f[0] >> 4, seq = f[0] & 15;
          if (op === 0xB || op === 9) { if (op === 0xB && seq === st.ts) acked = true; }
          else if (f[0] === 0xA3) reply = reply || 'A10F8AFF4AFF';
          else if (f[0] === 0xA8 || f[0] === 0xA4) throw new CarError('Modul je prekinuo vezu', 'TP');
          else if (op <= 3) {
            if (seq === st.rs) {
              if (msg) continue; // nova poruka prije potvrde stare: modul će je ponoviti
              st.rs = (st.rs + 1) & 15; buf.push(...f.slice(1)); news = true;
              if (op & 1) { msg = buf; buf = []; }
              if (!(op & 2)) reply = 'B' + st.rs.toString(16).toUpperCase();
            } else if (((st.rs - seq) & 15) <= 8) { if (!(op & 2)) reply = 'B' + st.rs.toString(16).toUpperCase(); } // ponovljen okvir: samo ponovi potvrdu
            else throw lost();
          }
        }
        let out = null;
        if (msg) {
          const n = (msg[0] * 256 + msg[1]) & 0x7FFF; if (msg.length < 2 + n || !n) throw lost();
          const p = msg.slice(2, 2 + n);
          if (p[0] === sid + 0x40 || (p[0] === 0x7F && p[1] === sid && p[2] !== 0x78)) out = p;
        }
        if (out) {
          if (reply) await this._tpSend(reply, st.rx);
          if (out[0] === 0x7F) { const n = hex([out[2]]); throw new CarError(NRC[n] || 'modul je odbio zahtjev (' + n + ')', n); }
          return out;
        }
        idle = news || msg ? 0 : idle + 1;
        if (idle > (acked ? 25 : 4)) throw new CarError('Modul nije odgovorio na vrijeme', acked ? '78' : 'TP');
        frames = await this._tpSend(reply || 'A3', st.rx); // A3 održava vezu i daje modulu priliku da pošalje ostatak
      }
      throw lost();
    }
    // Čitanje smije ponoviti cijeli postupak; brisanje ne.
    async _tpRead(m, fn) {
      for (let i = 0; ; i++) try { return await this._tp(m, fn); } catch (e) { if (i || !['FRAME', 'TP', '78', 'TIMEOUT'].includes(e.code)) throw e; }
    }
    // Lista ugrađenih modula iz gatewaya; null ako je gateway ne daje.
    installed() {
      const g = this.car.modules.find(m => m.id === 'gateway' && m.tp);
      if (!g) return Promise.resolve(null);
      return this.run(async () => {
        try { return parseInstalled(await this._tpRead(g, ask => ask('1A9F'))); }
        catch (e) { if (['LINK', 'BUS', 'ADAPTER'].includes(e.code)) throw e; return null; }
      });
    }
    init() {
      return this.run(() => this._setup());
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
      if (m.obd) throw new CarError('Motor ovim putem ne daje kodiranje', 'NODATA');
      if (m.tp) return this.run(() => this._tpRead(m, async ask => {
        await ask('1089'); const p = (await ask('1A9B')).slice(2), t = b => String.fromCharCode(...b.filter(x => x >= 32 && x < 127)).trim();
        let long = ''; if (p[16] === 0x10) { try { long = hex((await ask('1A9A')).slice(2)); } catch (e) { if (!NRC[e.code]) throw e; } }
        return { part: t(p.slice(0, 12)), sw: t(p.slice(12, 16)), code: long || (p[16] === 3 ? String(p[18] * 256 + p[19]).padStart(5, '0') : ''), raw: hex(p) };
      }));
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
      if (m.tp) return this.run(() => this._tpRead(m, async ask => { await ask('1089'); return parseVagDtcs(await ask('1802FF00')); }));
      const r = parseDtcs(await this.request(m, '1902AE'), m.n);
      if (r.skipped) this.log('i', m.name + ': preskočeno kodova bez kvara: ' + r.skipped);
      return r;
    }
    async clear(m) {
      if (m.ro) throw new CarError('U ovom modulu program greške samo čita.', 'GUARD');
      const pid = n => PIDS.find(p => p.pid === n);
      if (await this.pid(pid(0x0C)) > 0) throw new CarError('Ugasi motor, a kontakt ostavi uključen.', 'SAFE');
      if (await this.pid(pid(0x0D)) > 0) throw new CarError('Auto mora stajati.', 'SAFE');
      const v = await this.voltage();
      if (v < 11.8) throw new CarError('Napon akumulatora je prenizak (' + v.toFixed(1) + ' V).', 'SAFE');
      // Hibrid stoji s ugašenim motorom i kad je spreman za vožnju. Tada ili pri punjenju napon je viši nego samo s kontaktom.
      if (this.car.hev && v > 13.2) throw new CarError('Auto je spreman za vožnju (READY) ili se puni. Ugasi ga, isključi punjač i uključi samo kontakt.', 'SAFE');
      if (m.tp) return this.run(() => this._tp(m, async ask => { await ask('1089'); await ask('14FF00', true); }));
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
  root.Karoq = { CARS, parseVagDtcs, parseInstalled, parseLegacy, MODULES, ENGINE, PIDS, DPF, HV, hvValue, Car, CarError, guard, parseFrames, parseDtcs, fixOld, dtcCode, hex };
})(typeof window === 'undefined' ? globalThis : window);

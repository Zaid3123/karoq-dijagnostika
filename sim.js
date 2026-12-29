// Simulator: ponaša se kao ELM327 adapter u autu, pa program prolazi kroz isti kod kao s pravim autom.
(function (root) {
  'use strict';
  const { hex } = root.Karoq;
  const H = s => s.match(/../g).map(x => parseInt(x, 16));
  function SimLink(car = root.Karoq.CARS.karoq, delay = 15) {
    let cb = () => {}, tx = '7E0', crc = '', t0 = Date.now(), pending = 0;
    const missing = new Set(['7E1', '757']);
    const dtc = { '7E0': [[0x00, 0x0F, 0xA7, 0x2F], [0x00, 0x38, 0xBD, 0x28]], '70E': [[0x03, 0x1E, 0x02, 0x2F]], '715': [], '713': [[0x00, 0x10, 0x76, 0x60]], '773': [[0x00, 0x1B, 0x21, 0x28]] };
    if (car.hev) { missing.delete('7E1'); dtc['7E0'] = [[0x00, 0x38, 0xBD, 0x28]]; dtc['744'] = [[0xC0, 0x03, 0x00, 0x28]]; }
    const HVB = { '028C': [155], '1E3B': [0x0D, 0xC0], '1E3D': [0x07, 0xDC], '2A0B': [0x05, 0x80], '1E33': [0x3B, 0x5C], '1E34': [0x3B, 0x0A] };
    const s = { engine: false }; let obd = [0x04, 0x01, 0x02, 0x99];
    const live = () => {
      const t = (Date.now() - t0) / 1000, on = s.engine, w = Math.sin(t / 3) + 1;
      const rpm = on ? Math.round((850 + w * 900) * 4) : 0;
      return { 0x0C: [rpm >> 8, rpm & 255], 0x0D: [on ? Math.round(w * 38) : 0], 0x05: [40 + 82], 0x0B: [on ? Math.round(104 + w * 50) : 99], 0x33: [99], 0x04: [on ? Math.round(60 + w * 70) : 0],
        0x10: on ? [Math.round(4 + w * 10), 40] : [0, 0], 0x0F: [40 + 24], 0x42: on ? [0x37, 0xDC] : [0x30, 0xD4], 0x46: [40 + 9], 0x2F: [158], 0x5C: [40 + 88], ...(car.hev ? { 0x5B: [158] } : {}) };
    };
    function uds(h) {
      const b = H(h), v = live(), no = c => [0x7F, b[0], c];
      if (b[0] === 1 && tx === '7E0') {
        if (b[1] % 32 === 0) { const m = [0, 0, 0, 0]; const has = p => v[p] || p === 0x20 || p === 0x40; for (let i = 0; i < 32; i++) if (has(b[1] + i + 1)) m[i >> 3] |= 128 >> (i & 7); return [0x41, b[1], ...m]; }
        return v[b[1]] ? [0x41, b[1], ...v[b[1]]] : null;
      }
      const vin = [...'TMBSXMTEST0000000'].map(c => c.charCodeAt(0));
      if (h === '0902' && tx === '7E0') return [0x49, 2, 1, ...vin];
      if (h === '1902AE') return [0x59, 2, 0xFF, ...(dtc[tx] || []).flat()];
      if (h === '14FFFFFF') { dtc[tx] = []; return [0x54]; }
      if (h === '1003') return [0x50, 3, 0, 50, 1, 244];
      if (h === '22F187') return [0x62, 0xF1, 0x87, ...[...'SIM' + tx + '00000'].map(c => c.charCodeAt(0))];
      if (h === '22F189') return [0x62, 0xF1, 0x89, ...[...'0001'].map(c => c.charCodeAt(0))];
      if (h === '220600' && ['714', '70E', '710'].includes(tx)) return [0x62, 6, 0, ...Array.from({ length: tx === '70E' ? 30 : 10 }, (_, i) => (i * 7) & 255)];
      if (car.hev && b[0] === 0x22 && tx === '7E5' && HVB[h.slice(2)]) return [0x62, b[1], b[2], ...HVB[h.slice(2)]];
      if (!car.hev && b[0] === 0x22 && h.slice(2) === '208B') return [0x62, 0x20, 0x8B, 4, 0x4C];
      if (!car.hev && b[0] === 0x22 && h.slice(2) === '208C') return [0x62, 0x20, 0x8C, 3, 0xF2];
      return no(b[0] === 0x22 ? 0x31 : 0x11);
    }
    // Golf, ostali moduli: TP2.0 na nivou CAN okvira. Nepotvrđeni okviri se ponavljaju kao u pravom modulu.
    const tp = { ch: null, on: false, faults: { 0x20: [[0x02, 0x9C, 0x24]], 0x21: [[0x05, 0x33, 0x64], [0x05, 0x38, 0x24]], 0x05: [[0x02, 0x4D, 0x24]], 0x52: [] }, pending: 0, dup: false, test: false, lose: 0, opened: 0 };
    const inCar = [[0x01, 1], [0x03, 3], [0x08, 0x2C], [0x09, 0x20], [0x15, 5], [0x16, 0x2A], [0x17, 7], [0x19, 0x1F], [0x25, 0x14], [0x42, 0x22], [0x44, 9], [0x46, 0x21], [0x52, 0x23], [0x56, 0x52], [0x62, 0x24], [0x72, 0x25], [0x76, 0x2D]];
    const chars = x => [...x].map(c => c.charCodeAt(0));
    function kwpMsg(a, h) {
      if (h === '1089') return [0x50, 0x89];
      if (h === '1A9F' && a === 0x1F) return [0x5A, 0x9F, 1 + (inCar.length + 1) * 4, ...inCar.flatMap(([n, x]) => [n, x, 0, 1]), 0x77, 0x5A, 0, 0, 0xFF];
      if (h === '1A9B') { const long = a === 0x20; return [0x5A, 0x9B, ...chars('1K0SIMUL' + hex([a]) + '  '), ...chars('0101'), long ? 0x10 : 3, 0, 0, a, 0, 0, 0, 0, 0, 0, ...chars('SIMULATOR')]; }
      if (h === '1A9A' && a === 0x20) return [0x5A, 0x9A, ...Array.from({ length: 17 }, (_, i) => (i * 9) & 255)];
      if (h === '1802FF00') { const f = tp.faults[a] || []; return [0x58, f.length, ...f.flat()]; }
      if (h === '14FF00') { tp.faults[a] = []; return [0x54, 0xFF, 0]; }
      return [0x7F, H(h)[0], 0x11];
    }
    function tpFrames(h) {
      const b = H(h);
      if (tx === '200') {
        const a = b[0]; if (b[1] !== 0xC0 || !inCar.some(x => x[1] === a)) return [];
        tp.ch = { a, seq: 0, want: 0, out: [], wait: tp.pending }; tp.opened++;
        return [['2' + hex([a]), [0, 0xD0, 0, 3, 0x40, 7, 1]]];
      }
      const c = tp.ch, R = []; if (!c || tx !== '740') return [];
      const put = p => { const d = [p.length >> 8, p.length & 255, ...p]; for (let i = 0; i < d.length; i += 7) { const last = i + 7 >= d.length, n = c.seq; c.seq = (c.seq + 1) & 15; c.out.push([((last ? 1 : (i / 7) % 15 === 14 ? 0 : 2) << 4) | n, ...d.slice(i, i + 7)]); } };
      // pošalji do prvog okvira koji traži potvrdu; ostaje u redu dok potvrda ne stigne
      const flush = () => { for (const f of c.out) { R.push(f); if (!(f[0] & 0x20)) { if (tp.dup) R.push(f); break; } } if (tp.lose && R.length > 2) { tp.lose--; R.splice(1, 1); } };
      const op = b[0] >> 4;
      if (b[0] === 0xA0) R.push([0xA1, 0x0F, 0x8A, 0xFF, 0x4A, 0xFF]);
      else if (b[0] === 0xA3) { R.push([0xA1, 0x0F, 0x8A, 0xFF, 0x4A, 0xFF]); if (c.wait > 0 && !--c.wait && c.req) { put(kwpMsg(c.a, c.req)); c.req = null; } flush(); }
      else if (b[0] === 0xA8) { tp.ch = null; R.push([0xA8]); }
      else if (op === 0xB) { const i = c.out.findIndex(f => !(f[0] & 0x20)); if (i >= 0 && ((c.out[i][0] + 1) & 15) === (b[0] & 15)) c.out.splice(0, i + 1); if (c.out.length) flush(); }
      else if (op === 1) {
        c.want = (c.want + 1) & 15; R.push([0xB0 | c.want]); if (tp.test) R.push([0xA3]);
        const q = hex(b.slice(3)); if (c.wait && q !== '1089') { c.req = q; put([0x7F, b[3], 0x78]); } else put(kwpMsg(c.a, q)); flush();
      }
      return R.map(f => ['300', f]);
    }
    // Golf: odgovori kao KWP2000 (zaglavlje, podaci, kontrolni zbir)
    const kwp = p => { const b = [0x80 | p.length, 0xF1, 0x10, ...p]; return hex([...b, b.reduce((a, x) => a + x, 0) & 255]); };
    function old(c) {
      const v = live(); [0x42, 0x46, 0x2F, 0x5C, 0x33].forEach(k => delete v[k]);
      if (c === '03') return kwp([0x43, ...[...obd, 0, 0, 0, 0, 0, 0].slice(0, 6)]);
      if (c === '04') { obd = []; return kwp([0x44]); }
      if (c.startsWith('01')) {
        const n = parseInt(c.slice(2), 16);
        if (n === 0) { const m = [0, 0, 0, 0]; for (let i = 1; i < 32; i++) if (v[i]) m[(i - 1) >> 3] |= 128 >> ((i - 1) & 7); return 'SEARCHING...\r' + kwp([0x41, 0, ...m]); }
        if (v[n]) return kwp([0x41, n, ...v[n]]);
      }
      return 'NO DATA';
    }
    function answer(c) {
      if (c === 'ATZ') { tp.on = false; tp.ch = null; } if (c === 'ATZ') return 'ELM327 v2.3 (simulator)';
      if (c === 'ATRV') return s.engine ? '14.3V' : '12.5V';
      if (c.startsWith('ATSH')) { tx = c.slice(4); return 'OK'; }
      if (c === 'ATDPN') return car.obd ? 'A5' : 'A6';
      if (c === 'ATSPB') { tp.on = !s.noTp; return s.noTp ? '?' : 'OK'; }
      if (c.startsWith('ATSP')) tp.on = false;
      if (c === 'ATV1') { tp.on = true; return 'OK'; }
      if (c.startsWith('ATCRA')) { crc = c.slice(5); return 'OK'; }
      if (c.startsWith('AT')) return 'OK';
      if (car.obd && tp.on) return tpFrames(c).filter(f => f[0] === crc).map(f => f[0] + hex(f[1])).join('\r') || 'NO DATA';
      if (car.obd) return old(c);
      const m = car.modules.find(x => x.tx === tx), p = m && !missing.has(tx) ? uds(c) : null;
      if (!p) return 'NO DATA';
      const pad = a => m.rx + hex([...a, ...Array(8).fill(0xAA)].slice(0, 8));
      if (p.length < 8) return pad([p.length, ...p]);
      const L = [pad([0x10 | (p.length >> 8), p.length & 255, ...p.slice(0, 6)])];
      for (let i = 6, n = 1; i < p.length; i += 7, n++) L.push(pad([0x20 | (n & 15), ...p.slice(i, i + 7)]));
      return L.join('\r');
    }
    return {
      name: 'Simulator', sim: true, state: s, tp, onData(f) { cb = f; },
      async write(x) { const c = x.trim(); if (!c) return; const id = ++pending; setTimeout(() => { if (id !== pending) return; const r = answer(c) + '\r\r>'; for (let i = 0; i < r.length; i += 20) cb(r.slice(i, i + 20)); }, delay); },
      close() { pending++; }
    };
  }
  root.Karoq.SimLink = SimLink;
})(typeof window === 'undefined' ? globalThis : window);

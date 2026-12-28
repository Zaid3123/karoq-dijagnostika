// Simulator: ponaša se kao ELM327 adapter u autu, pa program prolazi kroz isti kod kao s pravim autom.
(function (root) {
  'use strict';
  const { MODULES, hex } = root.Karoq;
  const H = s => s.match(/../g).map(x => parseInt(x, 16));
  function SimLink(car = root.Karoq.CARS.karoq, delay = 15) {
    let cb = () => {}, tx = '7E0', t0 = Date.now(), pending = 0;
    const missing = new Set(['7E1', '757']);
    const dtc = { '7E0': [[0x24, 0x63, 0, 0x2F], [0x02, 0x99, 0, 0x28]], '70E': [[0x95, 0x11, 0x15, 0x2F]], '715': [], '773': [[0xC1, 0x40, 0, 0x28]] };
    const s = { engine: false }; let obd = [0x04, 0x01, 0x02, 0x99];
    const live = () => {
      const t = (Date.now() - t0) / 1000, on = s.engine, w = Math.sin(t / 3) + 1;
      const rpm = on ? Math.round((850 + w * 900) * 4) : 0;
      return { 0x0C: [rpm >> 8, rpm & 255], 0x0D: [on ? Math.round(w * 38) : 0], 0x05: [40 + 82], 0x0B: [on ? Math.round(104 + w * 50) : 99], 0x33: [99], 0x04: [on ? Math.round(60 + w * 70) : 0],
        0x10: on ? [Math.round(4 + w * 10), 40] : [0, 0], 0x0F: [40 + 24], 0x42: on ? [0x37, 0xDC] : [0x30, 0xD4], 0x46: [40 + 9], 0x2F: [158], 0x5C: [40 + 88] };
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
      if (b[0] === 0x22 && h.slice(2) === '208B') return [0x62, 0x20, 0x8B, 4, 0x4C];
      if (b[0] === 0x22 && h.slice(2) === '208C') return [0x62, 0x20, 0x8C, 3, 0xF2];
      return no(b[0] === 0x22 ? 0x31 : 0x11);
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
      if (c === 'ATZ') return 'ELM327 v2.3 (simulator)';
      if (c === 'ATRV') return s.engine ? '14.3V' : '12.5V';
      if (c.startsWith('ATSH')) { tx = c.slice(4); return 'OK'; }
      if (c === 'ATDPN') return car.obd ? 'A5' : 'A6';
      if (c.startsWith('AT')) return 'OK';
      if (car.obd) return old(c);
      const m = MODULES.find(x => x.tx === tx), p = m && !missing.has(tx) ? uds(c) : null;
      if (!p) return 'NO DATA';
      const pad = a => m.rx + hex([...a, ...Array(8).fill(0xAA)].slice(0, 8));
      if (p.length < 8) return pad([p.length, ...p]);
      const L = [pad([0x10 | (p.length >> 8), p.length & 255, ...p.slice(0, 6)])];
      for (let i = 6, n = 1; i < p.length; i += 7, n++) L.push(pad([0x20 | (n & 15), ...p.slice(i, i + 7)]));
      return L.join('\r');
    }
    return {
      name: 'Simulator', sim: true, state: s, onData(f) { cb = f; },
      async write(x) { const c = x.trim(); if (!c) return; const id = ++pending; setTimeout(() => { if (id !== pending) return; const r = answer(c) + '\r\r>'; for (let i = 0; i < r.length; i += 20) cb(r.slice(i, i + 20)); }, delay); },
      close() { pending++; }
    };
  }
  root.Karoq.SimLink = SimLink;
})(typeof window === 'undefined' ? globalThis : window);

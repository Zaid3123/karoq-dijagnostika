// Snimljena vožnja: računanje i izvoz. Red = [ms od početka, obrtaji, brzina, usis kPa, zrak g/s, opterećenje %, voda °C, usisni zrak °C]; null = nije pročitano.
(function (root) {
  'use strict';
  const COLS = [0x0C, 0x0D, 0x0B, 0x10, 0x04, 0x05, 0x0F], GAP = 5000, FULL = 70;
  const boost = (r, row) => row[3] == null ? null : (row[3] - r.baro) / 100;
  function summary(r) {
    const R = r.rows, max = f => { let m = null; for (const x of R) { const v = f(x); if (v != null && (m == null || v > m)) m = v; } return m; };
    let km = 0, gaps = 0;
    for (let i = 1; i < R.length; i++) { const dt = R[i][0] - R[i - 1][0]; if (dt > GAP) { gaps++; continue; } if (R[i][2] != null && R[i - 1][2] != null) km += (R[i][2] + R[i - 1][2]) / 2 * dt / 3.6e6; }
    const dur = R.length ? R[R.length - 1][0] : 0;
    return { dur, km, gaps, rate: dur > 0 ? (R.length - 1) / dur * 1000 : 0, rpm: max(x => x[1]), speed: max(x => x[2]), boost: max(x => boost(r, x)), maf: max(x => x[4]), load: max(x => x[5]), ect: max(x => x[6]), iat: max(x => x[7]), clipped: R.some(x => x[3] === 255) };
  }
  // Najveće vrijednosti pod opterećenjem, po 500 obrtaja. Tako se dvije vožnje mogu pošteno uporediti.
  function bins(r) {
    const m = new Map();
    for (const x of r.rows) {
      if (x[1] == null || x[5] == null || x[5] < FULL || x[1] < 1000) continue;
      const k = Math.floor(x[1] / 500) * 500, b = m.get(k) || { n: 0, boost: null, maf: null }; b.n++;
      const p = boost(r, x); if (p != null && (b.boost == null || p > b.boost)) b.boost = p; if (x[4] != null && (b.maf == null || x[4] > b.maf)) b.maf = x[4]; m.set(k, b);
    }
    return new Map([...m].sort((a, b) => a[0] - b[0]));
  }
  function csv(r) {
    const f = (v, d) => v == null ? '' : (+v).toFixed(d).replace('.', ',');
    return ['vrijeme_s;obrtaji;brzina_kmh;usis_kPa;pritisak_turbine_bar;protok_zraka_gs;opterecenje_posto;voda_C;usisni_zrak_C', ...r.rows.map(x => [f(x[0] / 1000, 1), f(x[1], 0), f(x[2], 0), f(x[3], 0), f(boost(r, x), 2), f(x[4], 1), f(x[5], 0), f(x[6], 0), f(x[7], 0)].join(';'))].join('\n');
  }
  root.Ride = { COLS, GAP, FULL, boost, summary, bins, csv };
})(typeof window === 'undefined' ? globalThis : window);

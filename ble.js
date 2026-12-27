// Bluetooth LE veza (Web Bluetooth). Na iPhoneu radi u pregledniku Bluefy.
(function (root) {
  'use strict';
  const S = n => '0000' + n + '-0000-1000-8000-00805f9b34fb';
  // servis, čitanje (notify), pisanje
  const KNOWN = [
    [S('18f0'), S('2af0'), S('2af1')],
    ['e7810a71-73ae-499d-8c15-faa9aef0c3f2', 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f', 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'],
    [S('fff0'), S('fff1'), S('fff2')],
    [S('ffe0'), S('ffe1'), S('ffe1')]
  ];
  async function bleLink(onLost, log) {
    const dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: KNOWN.map(k => k[0]) });
    const gatt = await dev.gatt.connect();
    let rx, tx;
    for (const [s, n, w] of KNOWN) {
      try { const sv = await gatt.getPrimaryService(s); rx = await sv.getCharacteristic(n); tx = n === w ? rx : await sv.getCharacteristic(w); log('i', 'BLE servis ' + s.slice(0, 8)); break; }
      catch (e) { rx = tx = null; }
    }
    if (!rx) { gatt.disconnect(); throw new Error('Ovaj uređaj nije prepoznat kao OBD adapter. Izaberi drugi s liste.'); }
    let cb = () => {}, closed = false;
    const dec = new TextDecoder();
    rx.addEventListener('characteristicvaluechanged', e => cb(dec.decode(e.target.value)));
    await rx.startNotifications();
    dev.addEventListener('gattserverdisconnected', () => { if (!closed) onLost(); });
    const enc = new TextEncoder(), fast = tx.properties && tx.properties.writeWithoutResponse && tx.writeValueWithoutResponse;
    return {
      name: dev.name || 'OBD adapter', sim: false, onData(f) { cb = f; },
      async write(s) { const b = enc.encode(s); for (let i = 0; i < b.length; i += 20) { const c = b.slice(i, i + 20); if (fast) await tx.writeValueWithoutResponse(c); else await tx.writeValue(c); } },
      close() { closed = true; try { gatt.disconnect(); } catch (e) { /* već prekinuto */ } }
    };
  }
  root.Karoq.bleLink = bleLink;
})(window);

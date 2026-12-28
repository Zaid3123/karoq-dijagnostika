# Auto dijagnostika
Web aplikacija za Škodu Karoq 2018 1.6 TDI i VW Golf 5 2005 1.9 TDI: greške, podaci uživo i historija preko BLE OBD adaptera.

- `core.js` ELM327, ISO-TP i UDS; `guard()` propušta samo čitanje i brisanje grešaka
- `sim.js` simulator adaptera, `ble.js` Web Bluetooth, `app.js` ekran, `car3d.js` 3D modeli (three.js 0.159, MIT, u `three.min.js`)
- Golf 5 zasad čita samo motor preko standardnog OBD2; ostali moduli traže VW TP2.0
- Test: `node --test test/core.test.js`

Na iPhoneu radi u pregledniku Bluefy, preko HTTPS adrese. Kočnice, airbag, volan, radar i kamera su samo za čitanje.
Adrese modula i DPF podaci još nisu provjereni na pravom autu.

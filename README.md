# Karoq dijagnostika
Web aplikacija za Škodu Karoq 2018 1.6 TDI: greške, podaci uživo i historija preko BLE OBD adaptera.

- `core.js` ELM327, ISO-TP i UDS; `guard()` propušta samo čitanje i brisanje grešaka
- `sim.js` simulator adaptera, `ble.js` Web Bluetooth, `app.js` ekran
- Test: `node --test test/core.test.js`

Na iPhoneu radi u pregledniku Bluefy, preko HTTPS adrese. Kočnice, airbag, volan, radar i kamera su samo za čitanje.
Adrese modula i DPF podaci još nisu provjereni na pravom autu.

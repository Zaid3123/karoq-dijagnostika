# Auto dijagnostika
Web aplikacija za Škodu Karoq 2018 1.6 TDI, VW Golf 5 2005 1.9 TDI i Škodu Superb iV 2021 1.4 TSI (plug-in hibrid): greške, podaci uživo i historija preko BLE OBD adaptera.

- `core.js` ELM327, ISO-TP i UDS; `guard()` propušta samo čitanje i brisanje grešaka
- `sim.js` simulator adaptera, `ble.js` Web Bluetooth, `app.js` ekran, `car3d.js` 3D modeli (three.js 0.159, MIT, u `three.min.js`)
- `mesh-golf5.js`, `mesh-karoq.js`, `mesh-superb.js` 3D modeli; prave se sa `python tools/cars.py` (numpy, scipy, scikit-image, shapely, trimesh, fast-simplification, pymeshlab, matplotlib)
- `ride.js` računanje i izvoz snimljene vožnje; snimci ostaju samo u pregledniku telefona
- Golf 5: motor preko standardnog OBD2, ostali moduli preko VW TP2.0 / KWP2000. Listu modula daje gateway
- Superb iV: UDS kao Karoq, plus moduli 51, 8C i C6 samo za čitanje. Adrese baterije su iz projekata OBDb (Passat GTE) i OVMS (e-Up)
- Test: `node --test test/core.test.js`

Na iPhoneu radi u pregledniku Bluefy, preko HTTPS adrese. Kočnice, airbag, volan, radar i kamera su samo za čitanje.
Adrese modula i DPF podaci još nisu provjereni na pravom autu.
- Kod svake objave povećaj broj verzije u `index.html` (meta i `?v=`) i u `car3d.js`; telefon tada sam povuče novu verziju

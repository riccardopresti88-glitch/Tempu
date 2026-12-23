# Manico

App per imparare le canzoni alla chitarra: il tab scorre e una mano in 3D mostra dove mettere ogni dito.

- `app/musica.js`: accordi, calcolo delle dita più comode, lettura di tab, accordi e file Guitar Pro
- `app/scena.js`: chitarra e mano in 3D (three.js)
- `app/suono.js`: suono della corda, calcolato nel telefono
- `app/strumenti.js`: accordatore con il microfono e metronomo
- `app/brani.js`: brani di pubblico dominio e tradizionali

Funziona senza rete. Le canzoni importate restano solo nel telefono.

App web: https://riccardopresti88-glitch.github.io/Tempu/
APK Android: https://github.com/riccardopresti88-glitch/Tempu/releases/download/manico/Manico.apk

La vecchia app Forma è nel ramo `forma-app`; il suo APK è ancora tra le Releases.

Librerie: three.js (MIT), alphaTab (MPL-2.0), Barlow Condensed (OFL).

Testi completi in `app/licenze.txt`. Nella repo non vanno caricati tab, accordi, testi o file Guitar Pro di canzoni protette.

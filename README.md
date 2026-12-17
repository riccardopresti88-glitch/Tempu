# Tempu

Meteo per Rovereto fatto guardando il satellite, non copiando le previsioni di un sito.

Ogni mezz'ora GitHub (gratis, repo pubblica):
1. scarica le ultime 2 ore di immagini infrarosse del **Meteosat** (EUMETSAT, gratis, senza chiave);
2. con **pySTEPS** misura come si muovono le nubi e le proietta avanti di 3 ore;
3. prende i **dati fisici grezzi** (pressione, umidità, vento, CAPE, zero termico) da Open-Meteo;
4. un'IA gratuita (**Gemini**) guarda le immagini, ragiona sui numeri e scrive la previsione fino a domani;
5. pubblica la pagina su GitHub Pages. Il sito viene rifatto da zero ogni volta: non si accumula niente.

## Da fare una volta sola
- **Settings → Pages → Source: GitHub Actions**
- **Settings → Secrets and variables → Actions → New repository secret**: nome `GEMINI_API_KEY`, valore = la chiave gratuita presa da aistudio.google.com. Senza chiave l'app funziona lo stesso, con un testo automatico.

Per cambiare luogo: variabili `TEMPU_LUOGO`, `TEMPU_LAT`, `TEMPU_LON` in `tempu/run.py`.

Pagina: https://riccardopresti88-glitch.github.io/Tempu/

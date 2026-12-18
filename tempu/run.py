"""Tempu - previsione meteo per Rovereto fatta "a occhio" dal satellite.

Ogni esecuzione:
  1. scarica le ultime immagini infrarosse del Meteosat (EUMETView, gratis, senza chiave)
  2. calcola con pySTEPS come si muovono le nuvole e le proietta avanti di 3 ore
  3. scarica i dati fisici grezzi dei modelli (pressione, umidità, vento, CAPE...) da Open-Meteo
  4. passa tutto a un'IA gratuita (Gemini) che ragiona e scrive la previsione in italiano
  5. scrive il sito in una cartella (data.json + immagini), che GitHub pubblica

Ogni volta il sito viene rigenerato da zero: non si accumula niente.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import io
import json
import math
import os
import shutil
import sys
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw

import osservazioni as oss

# ----------------------------------------------------------------- impostazioni
LUOGO = os.environ.get("TEMPU_LUOGO", "Rovereto")
LAT = float(os.environ.get("TEMPU_LAT", "45.890"))
LON = float(os.environ.get("TEMPU_LON", "11.040"))

# riquadro di satellite attorno al punto (gradi)
BOX_LON = (LON - 3.0, LON + 3.0)
BOX_LAT = (LAT - 2.2, LAT + 2.2)
W, H = 480, 352

WMS_URL = "https://view.eumetsat.int/geoserver/ows"
# provati in ordine: il primo che risponde viene usato
LAYERS = [
    l.strip()
    for l in os.environ.get(
        "TEMPU_LAYERS", "mtg_fd:ir105_hrfi,msg_fes:ir108,msg_iodc:ir108"
    ).split(",")
    if l.strip()
]
PASSO_MIN = 15          # un'immagine ogni 15 minuti
N_PASSATE = 8           # ultime 2 ore
ORIZZONTE_MIN = 180     # previsione satellite: 3 ore
RAGGIO_KM = 15          # zona "sopra di te"

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
UA = {"User-Agent": "Tempu/1.0 (github.com/riccardopresti88-glitch/tempu)"}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ------------------------------------------------------------------- satellite
def _get_map(layer: str, when: dt.datetime) -> np.ndarray | None:
    params = {
        "service": "WMS",
        "version": "1.3.0",
        "request": "GetMap",
        "layers": layer,
        "styles": "",
        "format": "image/png",
        "crs": "EPSG:4326",
        # WMS 1.3.0 + EPSG:4326 vuole lat,lon
        "bbox": f"{BOX_LAT[0]},{BOX_LON[0]},{BOX_LAT[1]},{BOX_LON[1]}",
        "width": W,
        "height": H,
        "time": when.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    try:
        r = requests.get(WMS_URL, params=params, headers=UA, timeout=40)
    except requests.RequestException as e:
        log("  errore rete:", e)
        return None
    if r.status_code != 200 or not r.headers.get("content-type", "").startswith("image"):
        return None
    img = Image.open(io.BytesIO(r.content)).convert("L")
    a = np.asarray(img, dtype=np.float32) / 255.0
    if a.std() < 0.01:  # immagine vuota / tempo non disponibile
        return None
    return a


def _periodo_min(p: str) -> int:
    import re
    m = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?", p.strip())
    if not m:
        return 15
    return int(m.group(1) or 0) * 60 + int(m.group(2) or 0) or 15


def _iso(t: str) -> dt.datetime:
    return dt.datetime.fromisoformat(t.strip().replace("Z", "+00:00")).astimezone(dt.timezone.utc)


def tempi_disponibili(layer: str) -> list[dt.datetime]:
    """Chiede al server quali orari ha davvero (il Meteosat nuovo va ogni 10 min, il vecchio ogni 15)."""
    import xml.etree.ElementTree as ET
    ns, nome = layer.split(":", 1)
    r = requests.get(f"https://view.eumetsat.int/geoserver/{ns}/{nome}/ows",
                     params={"service": "WMS", "version": "1.3.0", "request": "GetCapabilities"},
                     headers=UA, timeout=60)
    r.raise_for_status()
    root = ET.fromstring(r.content)
    limite = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=4)
    tempi: set[dt.datetime] = set()
    for el in root.iter():
        if el.tag.split("}")[-1] != "Dimension" or el.get("name", "").lower() != "time" or not el.text:
            continue
        for pezzo in el.text.strip().split(","):
            pezzo = pezzo.strip()
            if not pezzo:
                continue
            if "/" in pezzo:
                inizio, fine, per = (pezzo.split("/") + ["PT15M"])[:3]
                t, t0, passo = _iso(fine), _iso(inizio), dt.timedelta(minutes=_periodo_min(per))
                while t >= max(t0, limite):
                    tempi.add(t)
                    t -= passo
            else:
                t = _iso(pezzo)
                if t >= limite:
                    tempi.add(t)
    return sorted(tempi)


def _scegli(tempi: list[dt.datetime]) -> list[dt.datetime]:
    """Ultimi orari con passo regolare di almeno 10 minuti, fino a ~2 ore."""
    scelti = [tempi[-1]]
    for t in reversed(tempi[:-1]):
        if (scelti[-1] - t).total_seconds() >= 9.5 * 60:
            scelti.append(t)
        if len(scelti) >= 12 or (scelti[0] - scelti[-1]).total_seconds() >= 7200:
            break
    return list(reversed(scelti))


def scarica_satellite() -> tuple[str, list[dt.datetime], list[np.ndarray]]:
    global PASSO_MIN
    for layer in LAYERS:
        log(f"Satellite: provo {layer}")
        try:
            disponibili = tempi_disponibili(layer)
        except Exception as e:
            avviso(f"Tempu satellite: orari di {layer} non letti ({type(e).__name__})")
            disponibili = []
        if not disponibili:
            continue
        candidati = _scegli(disponibili)
        tempi, frames = [], []
        for t in reversed(candidati):  # dal più recente: se manca, lo salto
            a = _get_map(layer, t)
            if a is not None:
                tempi.append(t)
                frames.append(a)
        if len(frames) >= 3:
            tempi.reverse()
            frames.reverse()
            passi = [(b - a).total_seconds() / 60 for a, b in zip(tempi, tempi[1:])]
            PASSO_MIN = max(5, int(round(float(np.median(passi)) / 5) * 5))
            ritardo = (dt.datetime.now(dt.timezone.utc) - tempi[-1]).total_seconds() / 60
            print(f"::notice::Tempu satellite: {layer}, {len(frames)} immagini ogni {PASSO_MIN} min, "
                  f"ultima {tempi[-1]:%H:%M} UTC ({ritardo:.0f} min fa)", flush=True)
            return layer, tempi, frames
    raise RuntimeError("Nessuna immagine satellitare disponibile")


def nubi(a: np.ndarray) -> np.ndarray:
    """Infrarosso: più chiaro = cima più fredda = nube più alta.
    Tolgo il fondo (suolo) e tengo solo le nubi, 0..1."""
    return np.clip((a - 0.40) / 0.60, 0.0, 1.0)


def nowcast(frames: list[np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
    from pysteps import extrapolation, motion

    campi = np.stack([nubi(f) for f in frames[-4:]])
    v = motion.get_method("LK")(campi)
    n = ORIZZONTE_MIN // PASSO_MIN
    futuro = extrapolation.get_method("semilagrangian")(campi[-1], v, n)
    futuro = np.nan_to_num(futuro, nan=0.0)
    return v, futuro


def pixel(lat: float, lon: float) -> tuple[int, int]:
    x = (lon - BOX_LON[0]) / (BOX_LON[1] - BOX_LON[0]) * (W - 1)
    y = (BOX_LAT[1] - lat) / (BOX_LAT[1] - BOX_LAT[0]) * (H - 1)
    return int(round(x)), int(round(y))


def raggio_px() -> int:
    km_px = (BOX_LON[1] - BOX_LON[0]) * 111.32 * math.cos(math.radians(LAT)) / W
    return max(2, int(RAGGIO_KM / km_px))


def stato_zona(campo: np.ndarray) -> dict:
    x, y = pixel(LAT, LON)
    r = raggio_px()
    yy, xx = np.ogrid[: campo.shape[0], : campo.shape[1]]
    m = (xx - x) ** 2 + (yy - y) ** 2 <= r * r
    z = campo[m]
    return {
        "copertura": round(float((z > 0.15).mean()) * 100),
        "nubi_alte_fredde": round(float((z > 0.65).mean()) * 100),
        "spessore_medio": round(float(z.mean()), 2),
    }


def descrivi(s: dict) -> str:
    if s["nubi_alte_fredde"] > 30:
        return "nubi alte e fredde: possibili rovesci"
    if s["copertura"] > 70:
        return "coperto"
    if s["copertura"] > 30:
        return "nuvoloso a tratti"
    if s["copertura"] > 8:
        return "qualche nube"
    return "sereno (dal satellite)"


def stato_completo(s: dict, p: dict | None, temp: float | None = None) -> str:
    """Unisce satellite (nubi) e radar (pioggia vera)."""
    mm = p["mm_h"] if p else 0.0
    area = p["area_pioggia"] if p else 0
    neve = temp is not None and temp <= 1.5
    if mm >= 4:
        return "neve forte" if neve else "pioggia forte"
    if mm >= 1:
        return "neve" if neve else "pioggia"
    if mm >= 0.1:
        return "neve debole" if neve else "pioggia debole"
    if area >= 25:
        return "precipitazioni vicine, possibili gocce"
    return descrivi(s)


def vento_nubi(v: np.ndarray) -> dict:
    x, y = pixel(LAT, LON)
    r = raggio_px() * 4
    u = float(np.nanmean(v[0, max(0, y - r): y + r, max(0, x - r): x + r]))
    w = float(np.nanmean(v[1, max(0, y - r): y + r, max(0, x - r): x + r]))
    km_px = (BOX_LON[1] - BOX_LON[0]) * 111.32 * math.cos(math.radians(LAT)) / W
    kmh = math.hypot(u, w) * km_px * (60 / PASSO_MIN)
    # direzione DA cui arrivano (asse y dell'immagine verso sud)
    verso = math.degrees(math.atan2(u, -w)) % 360
    da = (verso + 180) % 360
    nomi = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ovest", "ovest", "nord-ovest"]
    return {"kmh": round(kmh), "arrivano_da": nomi[int((da + 22.5) // 45) % 8]}


# ------------------------------------------------------------------- immagini
def colora(campo: np.ndarray) -> Image.Image:
    c = np.clip(campo, 0, 1)
    # cielo scuro -> nubi bianche -> cime fredde in azzurro/viola
    r = 18 + c * 237
    g = 24 + c * 231
    b = 38 + c * 217
    fredde = np.clip((c - 0.65) / 0.35, 0, 1)
    r = r * (1 - fredde) + 120 * fredde
    g = g * (1 - fredde) + 170 * fredde
    b = b * (1 - fredde) + 255 * fredde
    rgb = np.stack([r, g, b], axis=-1).astype(np.uint8)
    return Image.fromarray(rgb, "RGB")


def segna(img: Image.Image) -> Image.Image:
    d = ImageDraw.Draw(img)
    x, y = pixel(LAT, LON)
    r = raggio_px()
    d.ellipse([x - r, y - r, x + r, y + r], outline=(255, 90, 60), width=2)
    d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(255, 90, 60))
    return img


def colora_pioggia(img: Image.Image, mm: np.ndarray | None) -> Image.Image:
    """Pioggia del radar sopra le nubi: verde debole, giallo moderata, rosso forte."""
    if mm is None:
        return img
    mm = np.nan_to_num(mm, nan=0.0)
    a = np.asarray(img).astype(np.float32)
    livelli = [(0.1, (60, 200, 90)), (1.0, (40, 150, 255)), (4.0, (255, 210, 40)), (10.0, (255, 60, 50))]
    for soglia, col in livelli:
        m = mm >= soglia
        a[m] = a[m] * 0.25 + np.array(col, dtype=np.float32) * 0.75
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGB")


def salva_frame(campo: np.ndarray, path: Path, pioggia: np.ndarray | None = None):
    segna(colora_pioggia(colora(campo), pioggia)).save(path)


# --------------------------------------------------------------- dati modelli
def dati_grezzi() -> dict | None:
    var = [
        "temperature_2m", "relative_humidity_2m", "dew_point_2m",
        "pressure_msl", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high",
        "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m",
        "cape", "freezing_level_height", "visibility",
    ]
    try:
        r = requests.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": LAT, "longitude": LON,
                "hourly": ",".join(var),
                "timezone": "Europe/Rome",
                "past_hours": 6, "forecast_hours": 42,
            },
            headers=UA, timeout=40,
        )
        r.raise_for_status()
        return r.json()["hourly"]
    except Exception as e:
        log("Open-Meteo non disponibile:", e)
        return None


def tabella_per_ia(h: dict) -> str:
    righe = ["ora | T°C | UR% | rugiada°C | hPa | nubi basse/medie/alte % | vento km/h (dir) raffiche | CAPE | zero termico m"]
    for i, t in enumerate(h["time"]):
        if i % 2:  # una riga ogni 2 ore basta
            continue
        righe.append(
            f"{t[5:16]} | {h['temperature_2m'][i]} | {h['relative_humidity_2m'][i]} | "
            f"{h['dew_point_2m'][i]} | {h['pressure_msl'][i]} | "
            f"{h['cloud_cover_low'][i]}/{h['cloud_cover_mid'][i]}/{h['cloud_cover_high'][i]} | "
            f"{h['wind_speed_10m'][i]} ({h['wind_direction_10m'][i]}°) {h['wind_gusts_10m'][i]} | "
            f"{h['cape'][i]} | {h['freezing_level_height'][i]}"
        )
    return "\n".join(righe)


# ------------------------------------------------------------------------ IA
def avviso(msg: str):
    # compare come annotazione nella pagina Actions di GitHub (pubblica, senza la chiave)
    print(f"::warning::{msg}", flush=True)
    log(msg)


MODELLI = [m for m in [GEMINI_MODEL, "gemini-flash-latest", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-lite-latest"] if m]


def chiedi_ia(contesto: str, immagini: list[Path]) -> tuple[str | None, str | None, str | None]:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        avviso("Tempu: GEMINI_API_KEY non trovata nei Secrets della repo")
        return None, None, "chiave mancante"
    parti = [{"text": contesto}]
    for p in immagini:
        parti.append({"inline_data": {"mime_type": "image/png",
                                      "data": base64.b64encode(p.read_bytes()).decode()}})
    errore = None
    for modello in dict.fromkeys(MODELLI):
        try:
            r = requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{modello}:generateContent",
                headers={"x-goog-api-key": key, "Content-Type": "application/json"},
                json={"contents": [{"parts": parti}],
                      "generationConfig": {"temperature": 0.3, "maxOutputTokens": 4096}},
                timeout=120,
            )
            if r.status_code != 200:
                try:
                    msg = r.json().get("error", {}).get("message", "")[:200]
                except Exception:
                    msg = r.text[:200]
                errore = f"{modello}: HTTP {r.status_code} {msg}".replace(key, "***")
                avviso("Tempu IA: " + errore)
                if r.status_code in (400, 401, 403) and "API key" in msg:
                    break  # chiave sbagliata: inutile provare altri modelli
                continue
            cand = r.json().get("candidates", [])
            testo = "".join(p.get("text", "") for p in cand[0]["content"]["parts"]).strip() if cand else ""
            if testo:
                return testo, modello, None
            errore = f"{modello}: risposta vuota"
            avviso("Tempu IA: " + errore)
        except Exception as e:
            errore = f"{modello}: {type(e).__name__}"
            avviso("Tempu IA: " + errore)
    return None, None, errore


PROMPT = """Sei il meteorologo personale di una persona che vive a {luogo} (Trentino, Vallagarina, 200 m s.l.m., fondovalle dell'Adige).
Non hai previsioni già fatte: devi ragionare TU sui dati qui sotto, come un previsore.

ORA LOCALE: {ora}

1) SATELLITE (Meteosat, infrarosso). Le immagini allegate sono, in ordine: l'ultima osservata, poi la proiezione a +1h e +3h fatta con il moto reale delle nubi (pySTEPS).
Bianco = nubi, azzurro/viola = cime molto fredde (nubi alte, possibili temporali/precipitazioni). Il cerchio rosso è {luogo} ({raggio} km).
Attenzione: nell'infrarosso nebbia e nubi basse invernali si vedono poco (sono "calde"), e il satellite non vede direttamente la pioggia.
Moto delle nubi misurato: arrivano da {da} a circa {kmh} km/h.
Sopra {luogo}, ora e nelle prossime ore (copertura %, % nubi alte fredde):
{serie}

2) RADAR (Protezione Civile, pioggia vera misurata, mm/h) e sua proiezione col moto reale:
{radar}

3) STAZIONE A TERRA (Meteotrentino, misure vere):
{stazione}
Se stazione o radar dicono che piove, PIOVE: il satellite infrarosso può non vederlo (pioviggine da nubi basse).

4) DATI FISICI GREZZI DEI MODELLI (non sono previsioni del tempo, solo variabili): ultime 6 ore e fino a domani sera.
{tabella}

COMPITO: scrivi in italiano semplice, tono amichevole, frasi brevi:
**Adesso** – 1 frase su cosa c'è sopra {luogo}.
**Prossime ore** – cosa succede ora per ora fino a stanotte (nubi, rischio pioggia o neve, vento, nebbia).
**Domani** – mattina, pomeriggio, sera, con le temperature.
**Consiglio** – una riga pratica (ombrello, giacca, uscire col cane).
**Affidabilità** – alta/media/bassa e perché, in mezza riga.
Ragiona su: pioggia misurata da radar e stazione, tendenza della pressione, umidità vs punto di rugiada (nebbia/brina), CAPE (temporali), zero termico (neve), vento, e coerenza col satellite.
Niente premesse, massimo 170 parole."""


def senza_ia(serie: list[dict], h: dict | None, staz: dict | None = None) -> str:
    righe = [f"**Adesso** – {serie[0]['stato']}."]
    righe.append("**Prossime ore** – " + "; ".join(f"{s['etichetta']}: {s['stato']}" for s in serie[1:]) + ".")
    if h:
        p = h["pressure_msl"]
        trend = p[6] - p[0] if len(p) > 6 else 0
        if trend < -2:
            righe.append("**Pressione** in calo: tempo in peggioramento.")
        elif trend > 2:
            righe.append("**Pressione** in aumento: tempo in miglioramento.")
    righe.append("(Testo automatico: l'IA non ha risposto questa volta.)")
    return "\n".join(righe)


# ----------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="site")
    ap.add_argument("--web", default=str(Path(__file__).resolve().parent.parent / "web"))
    args = ap.parse_args()

    out = Path(args.out)
    if out.exists():
        shutil.rmtree(out)
    (out / "img").mkdir(parents=True)
    for f in Path(args.web).iterdir():
        if f.is_file():
            shutil.copy(f, out / f.name)

    roma = dt.timezone(dt.timedelta(hours=1))
    try:
        from zoneinfo import ZoneInfo
        roma = ZoneInfo("Europe/Rome")
    except Exception:
        pass
    adesso = dt.datetime.now(roma)

    layer, tempi, frames = scarica_satellite()
    v, futuro = nowcast(frames)
    vento = vento_nubi(v)

    # pioggia vera (radar) e misure a terra (stazione)
    R_PASSO = 10
    rad = oss.radar(BOX_LON, BOX_LAT, W, H, R_PASSO, 4)
    r_tempi, r_campi = rad if rad else ([], [])
    r_fut = oss.nowcast_radar(r_campi, R_PASSO, ORIZZONTE_MIN + 60) if r_campi else None
    staz = oss.stazione(LAT, LON)

    def pioggia_a(t: dt.datetime):
        """Mappa di pioggia (osservata o prevista) per l'istante t, se c'è."""
        if not r_campi:
            return None
        lead = (t - r_tempi[-1]).total_seconds() / 60
        if lead <= R_PASSO / 2:
            i = int(np.argmin([abs((t - rt).total_seconds()) for rt in r_tempi]))
            if abs((t - r_tempi[i]).total_seconds()) <= 15 * 60:
                return r_campi[i]
            return None
        k = int(round(lead / R_PASSO)) - 1
        return r_fut[min(k, r_fut.shape[0] - 1)] if r_fut is not None else None

    passate = [nubi(f) for f in frames]
    frame_info = []
    for i, (t, c) in enumerate(zip(tempi, passate)):
        nome = f"img/p{i}.png"
        salva_frame(c, out / nome, pioggia_a(t))
        frame_info.append({"src": nome, "ora": t.astimezone(roma).strftime("%H:%M"), "tipo": "osservato"})
    ultimo = tempi[-1]
    for k in range(futuro.shape[0]):
        t = ultimo + dt.timedelta(minutes=PASSO_MIN * (k + 1))
        nome = f"img/f{k}.png"
        salva_frame(futuro[k], out / nome, pioggia_a(t))
        frame_info.append({"src": nome, "ora": t.astimezone(roma).strftime("%H:%M"), "tipo": "previsto"})

    serie = []
    for minuti, campo in [(0, passate[-1])] + [
        (m, futuro[min(futuro.shape[0], round(m / PASSO_MIN)) - 1]) for m in (30, 60, 90, 120, 180)
    ]:
        s = stato_zona(campo)
        t = (ultimo + dt.timedelta(minutes=minuti)).astimezone(roma)
        pm = pioggia_a(ultimo + dt.timedelta(minutes=minuti))
        p = oss.pioggia_zona(pm, *pixel(LAT, LON), raggio_px()) if pm is not None else None
        if p:
            s.update(p)
        s.update({"minuti": minuti, "ora": t.strftime("%H:%M"),
                  "etichetta": "ora" if minuti == 0 else (f"+{minuti} min" if minuti < 60 else f"+{minuti // 60}h" + (f"{minuti % 60}" if minuti % 60 else "")),
                  "stato": stato_completo(s, p, staz.get("temperatura") if staz else None)})
        serie.append(s)

    # "adesso": vince quello che si misura a terra
    if staz:
        ora = serie[0]
        if staz.get("pioggia_1h", 0) > 0 and ora.get("mm_h", 0) < 0.1:
            ora["stato"] = "pioviggine (misurata a terra)"
        elif staz.get("umidita", 0) >= 95 and ora["copertura"] < 70 and ora.get("mm_h", 0) < 0.1:
            ora["stato"] = "nubi basse o nebbia (umidità alta)"

    h = dati_grezzi()

    i1 = min(futuro.shape[0], round(60 / PASSO_MIN)) - 1
    i3 = futuro.shape[0] - 1
    allegati = [out / "img" / f"p{len(passate) - 1}.png", out / "img" / f"f{i1}.png", out / "img" / f"f{i3}.png"]
    contesto = PROMPT.format(
        luogo=LUOGO, ora=adesso.strftime("%A %d/%m/%Y %H:%M"), raggio=RAGGIO_KM,
        da=vento["arrivano_da"], kmh=vento["kmh"],
        serie="\n".join(f"- {s['ora']} ({s['etichetta']}): {s['copertura']}% coperto, {s['nubi_alte_fredde']}% nubi alte fredde" for s in serie),
        tabella=tabella_per_ia(h) if h else "(non disponibili: basati solo sul satellite)",
        radar="\n".join(f"- {s['ora']} ({s['etichetta']}): {s.get('mm_h', 0)} mm/h sopra {LUOGO}, pioggia sul {s.get('area_pioggia', 0)}% del cerchio" for s in serie) if r_campi else "(radar non disponibile)",
        stazione=json.dumps(staz, ensure_ascii=False) if staz else "(stazione non disponibile)",
    )
    testo, fonte_ia, errore_ia = chiedi_ia(contesto, allegati)
    if not testo:
        testo = senza_ia(serie, h, staz)

    domani = []
    if h:
        for i, t in enumerate(h["time"]):
            if t >= adesso.strftime("%Y-%m-%dT%H:00"):
                domani.append({
                    "ora": t[11:16], "giorno": t[:10],
                    "t": h["temperature_2m"][i], "ur": h["relative_humidity_2m"][i],
                    "nubi": max(h["cloud_cover_low"][i], h["cloud_cover_mid"][i], h["cloud_cover_high"][i]),
                    "vento": h["wind_speed_10m"][i], "hpa": h["pressure_msl"][i],
                })

    dati = {
        "luogo": LUOGO,
        "aggiornato": adesso.isoformat(timespec="minutes"),
        "satellite": {"layer": layer, "ultima": ultimo.astimezone(roma).strftime("%H:%M"),
                      "ultima_iso": ultimo.isoformat(timespec="minutes"), "passo_min": PASSO_MIN},
        "moto_nubi": vento,
        "radar": {"ultima": r_tempi[-1].astimezone(roma).strftime("%H:%M")} if r_tempi else None,
        "stazione": staz,
        "sopra_di_te": serie,
        "testo": testo,
        "ia": fonte_ia,
        "errore_ia": errore_ia,
        "frames": frame_info,
        "ore": domani,
    }
    (out / "data.json").write_text(json.dumps(dati, ensure_ascii=False, indent=1), encoding="utf-8")
    log("Fatto:", out / "data.json")


if __name__ == "__main__":
    main()

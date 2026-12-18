"""Quello che sta succedendo DAVVERO adesso: radar della Protezione Civile e stazione Meteotrentino.

Il satellite infrarosso non vede la pioggia e quasi non vede nebbia e nubi basse:
qui si prende la pioggia misurata (radar) e il tempo misurato a terra (stazione).
Tutto gratuito e senza chiavi.
"""

from __future__ import annotations

import datetime as dt
import io
import math
import xml.etree.ElementTree as ET

import numpy as np
import requests

UA = {"User-Agent": "Tempu/1.0 (github.com/riccardopresti88-glitch/tempu)"}


def avviso(msg: str):
    print(f"::warning::{msg}", flush=True)


def nota(msg: str):
    print(f"::notice::{msg}", flush=True)


# ------------------------------------------------------------------- radar DPC
RADAR_API = "https://radar-api.protezionecivile.it"
RADAR_H = {**UA, "origin": "https://radar.protezionecivile.it", "content-type": "application/json"}


def _radar_ultimo(tipo: str) -> tuple[int, int]:
    r = requests.get(f"{RADAR_API}/findLastProductByType", params={"type": tipo}, headers=RADAR_H, timeout=30)
    r.raise_for_status()
    p = r.json()["lastProducts"][0]
    per = p.get("period", "PT5M")
    minuti = int("".join(c for c in per if c.isdigit()) or 5) * (60 if per.endswith("H") else 1)
    return int(p["time"]), minuti


def _radar_scarica(tipo: str, ms: int) -> bytes | None:
    r = requests.post(f"{RADAR_API}/downloadProduct", json={"productType": tipo, "productDate": ms},
                      headers=RADAR_H, timeout=40)
    if r.status_code != 200:
        return None
    url = r.json().get("url")
    if not url:
        return None
    f = requests.get(url, headers=UA, timeout=60)
    return f.content if f.status_code == 200 else None


def _su_griglia(tif: bytes, box_lon, box_lat, W: int, H: int) -> np.ndarray:
    """Riporta il GeoTIFF del radar sulla stessa griglia delle immagini satellitari."""
    import rasterio
    from rasterio.transform import from_bounds
    from rasterio.warp import Resampling, reproject

    dst = np.zeros((H, W), dtype=np.float32)
    with rasterio.MemoryFile(io.BytesIO(tif)) as mf, mf.open() as ds:
        src = ds.read(1).astype(np.float32)
        nod = ds.nodata
        if nod is not None:
            src[src == nod] = np.nan
        src[src < 0] = np.nan
        reproject(
            source=src, destination=dst,
            src_transform=ds.transform, src_crs=ds.crs or "EPSG:4326",
            dst_transform=from_bounds(box_lon[0], box_lat[0], box_lon[1], box_lat[1], W, H),
            dst_crs="EPSG:4326", resampling=Resampling.bilinear,
            src_nodata=np.nan, dst_nodata=np.nan,
        )
    return dst


def radar(box_lon, box_lat, W: int, H: int, passo_min: int = 10, n: int = 4):
    """Ultime n mappe di pioggia (mm/h), una ogni passo_min. Ritorna (tempi UTC, campi) o None."""
    try:
        ultimo, per = _radar_ultimo("SRI")
    except Exception as e:
        avviso(f"Tempu radar: non disponibile ({type(e).__name__})")
        return None
    tempi, campi = [], []
    t = ultimo
    tentativi = 0
    while len(campi) < n and tentativi < n + 4:
        try:
            tif = _radar_scarica("SRI", t)
            if tif:
                campi.append(_su_griglia(tif, box_lon, box_lat, W, H))
                tempi.append(dt.datetime.fromtimestamp(t / 1000, dt.timezone.utc))
        except Exception as e:
            avviso(f"Tempu radar: immagine saltata ({type(e).__name__}: {str(e)[:120]})")
        t -= max(passo_min, per) * 60_000
        tentativi += 1
    if not campi:
        avviso("Tempu radar: nessuna immagine scaricata")
        return None
    tempi.reverse()
    campi.reverse()
    copertura = float(np.isfinite(campi[-1]).mean()) * 100
    nota(f"Tempu radar: {len(campi)} mappe SRI, ultima {tempi[-1]:%H:%M} UTC, zona coperta {copertura:.0f}%")
    return tempi, campi


def nowcast_radar(campi: list[np.ndarray], passo_min: int, orizzonte_min: int = 180):
    """Sposta la pioggia col suo moto reale (pySTEPS), come per le nubi."""
    from pysteps import extrapolation, motion

    pulito = [np.nan_to_num(c, nan=0.0) for c in campi]
    n = max(1, orizzonte_min // passo_min)
    if len(pulito) < 2 or max(float(c.max()) for c in pulito) < 0.1:
        return np.zeros((n,) + pulito[-1].shape, dtype=np.float32)
    v = motion.get_method("LK")(np.stack(pulito))
    fut = extrapolation.get_method("semilagrangian")(pulito[-1], v, n)
    return np.nan_to_num(fut, nan=0.0)


def pioggia_zona(campo: np.ndarray, x: int, y: int, r: int) -> dict:
    yy, xx = np.ogrid[: campo.shape[0], : campo.shape[1]]
    vicino = (xx - x) ** 2 + (yy - y) ** 2 <= max(2, r // 4) ** 2   # ~4 km: sopra di te
    zona = (xx - x) ** 2 + (yy - y) ** 2 <= r * r                    # cerchio di 15 km
    c = np.nan_to_num(campo, nan=0.0)
    return {
        "mm_h": round(float(c[vicino].max()), 1),
        "area_pioggia": round(float((c[zona] >= 0.1).mean()) * 100),
    }


# ------------------------------------------------------ stazione Meteotrentino
MT = "https://dati.meteotrentino.it/service.asmx"


def _figli(el) -> dict[str, str]:
    return {c.tag.split("}")[-1].lower(): (c.text or "").strip() for c in el}


def stazione_vicina(lat: float, lon: float) -> list[tuple[str, str, float]]:
    r = requests.get(f"{MT}/listaStazioni", headers=UA, timeout=40)
    r.raise_for_status()
    root = ET.fromstring(r.content)
    trovate = []
    for el in root.iter():
        f = _figli(el)
        if "codice" not in f or "latitudine" not in f or "longitudine" not in f:
            continue
        if f.get("fine"):  # stazione chiusa
            continue
        try:
            la, lo = float(f["latitudine"]), float(f["longitudine"])
        except ValueError:
            continue
        d = math.hypot((la - lat) * 111.32, (lo - lon) * 111.32 * math.cos(math.radians(lat)))
        trovate.append((f["codice"], f.get("nome", f["codice"]), d))
    trovate.sort(key=lambda t: t[2])
    return trovate[:4]


def _serie(xml: bytes) -> dict[str, list[tuple[dt.datetime, float]]]:
    """Legge le serie di ultimiDatiStazione senza dipendere dai nomi esatti dei campi."""
    root = ET.fromstring(xml)
    tz = dt.timezone(dt.timedelta(hours=1))  # Meteotrentino usa l'ora solare
    out: dict[str, list] = {}
    for el in root.iter():
        f = _figli(el)
        if "data" not in f or len(f) < 2:
            continue
        try:
            t = dt.datetime.strptime(f["data"][:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=tz)
        except ValueError:
            continue
        for k, v in f.items():
            if k == "data" or not v:
                continue
            try:
                out.setdefault(k, []).append((t, float(v.replace(",", "."))))
            except ValueError:
                pass
    return out


def stazione(lat: float, lon: float) -> dict | None:
    try:
        candidate = stazione_vicina(lat, lon)
    except Exception as e:
        avviso(f"Tempu stazione: elenco non disponibile ({type(e).__name__})")
        return None
    adesso = dt.datetime.now(dt.timezone.utc)
    for codice, nome, dist in candidate:
        try:
            r = requests.get(f"{MT}/ultimiDatiStazione", params={"codice": codice}, headers=UA, timeout=40)
            r.raise_for_status()
            s = _serie(r.content)
        except Exception as e:
            avviso(f"Tempu stazione {codice}: {type(e).__name__}")
            continue

        def chiave(*parole):
            for k in s:
                if any(p in k for p in parole):
                    return k
            return None

        kp, kt, kh = chiave("pioggia", "precip"), chiave("temperatura"), chiave("rh", "umid")
        if not kp and not kt:
            continue
        ris = {"codice": codice, "nome": nome, "distanza_km": round(dist, 1)}
        if kt:
            t, v = max(s[kt])
            ris["temperatura"] = v
            ris["ora"] = t.astimezone(dt.timezone.utc).isoformat(timespec="minutes")
            ris["minuti_fa"] = round((adesso - t).total_seconds() / 60)
        if kh:
            ris["umidita"] = max(s[kh])[1]
        if kp:
            dati = s[kp]
            ultimo = max(t for t, _ in dati)
            ris["pioggia_1h"] = round(sum(v for t, v in dati if t > ultimo - dt.timedelta(hours=1)), 1)
            ris["pioggia_12h"] = round(sum(v for t, v in dati if t > ultimo - dt.timedelta(hours=12)), 1)
        nota(f"Tempu stazione: {nome} ({codice}, {dist:.1f} km) "
             f"T={ris.get('temperatura')} UR={ris.get('umidita')} pioggia 1h={ris.get('pioggia_1h')} mm")
        return ris
    avviso("Tempu stazione: nessun dato utile")
    return None

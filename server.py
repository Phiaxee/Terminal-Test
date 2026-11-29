"""Pusula Terminal — yerel finans terminali sunucusu.

Çalıştırma:  python server.py        (tarayıcıda http://127.0.0.1:8765)
Deneme:      PUSULA_MOCK=1 python server.py
"""
from __future__ import annotations

import base64
import datetime as dt
import json
import os
import platform
import re
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Body, FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
STATE_FILE = ROOT / "data" / "state.json"
MOCK = os.environ.get("PUSULA_MOCK") == "1"

if MOCK:
    from providers import mock as P
else:
    from providers import live as P
from providers.common import HEALTH

P.init(CONFIG)
app = FastAPI(title="Pusula Terminal", docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")
_state_lock = threading.Lock()


@app.middleware("http")
async def origin_guard(request: Request, call_next):
    # Yazma istekleri yalnızca bu bilgisayardaki Pusula sayfasından kabul edilir
    if request.method in ("POST", "PUT", "DELETE", "PATCH"):
        origin = request.headers.get("origin")
        if origin and urlparse(origin).hostname not in ("127.0.0.1", "localhost"):
            return JSONResponse({"detail": "Bu istek yalnızca Pusula sayfasından yapılabilir"}, status_code=403)
    return await call_next(request)


def run(fn, *args):
    try:
        return fn(*args)
    except HTTPException:
        raise
    except Exception as exc:  # kaynak hatası -> 502 ve okunur mesaj
        raise HTTPException(status_code=502, detail=str(exc)[:300] or exc.__class__.__name__)


def split(s: str):
    return [x.strip().upper() for x in s.replace(";", ",").replace(" ", ",").split(",") if x.strip()]


@app.get("/")
def index():
    return FileResponse(ROOT / "static" / "index.html", headers={"Cache-Control": "no-store"})


@app.get("/api/config")
def config():
    return {
        "mock": MOCK,
        "refresh": CONFIG.get("quote_refresh_seconds", 5),
        "tape": CONFIG.get("tape", []),
        "boards": {k: (v or {}).get("title", k) for k, v in CONFIG.get("boards", {}).items()},
        "fx": CONFIG.get("fx_currencies", []),
        "crypto": CONFIG.get("crypto", []),
        "feeds": [f["name"] for f in CONFIG.get("news_feeds", [])],
        "eco": CONFIG.get("eco_series", []),
    }


@app.get("/api/quotes")
def api_quotes(symbols: str = Query(...)):
    syms = split(symbols)[:400]
    return {"quotes": run(P.quotes, syms)}


@app.get("/api/history")
def api_history(symbol: str, range: str = "1Y"):
    return run(P.history, symbol.upper(), range)


@app.get("/api/compare")
def api_compare(symbols: str, range: str = "1Y"):
    return run(P.compare, split(symbols), range)


@app.get("/api/profile")
def api_profile(symbol: str):
    return run(P.profile, symbol.upper())


@app.get("/api/financials")
def api_financials(symbol: str, freq: str = "yearly"):
    return run(P.financials, symbol.upper(), freq)


@app.get("/api/analyst")
def api_analyst(symbol: str):
    return run(P.analyst, symbol.upper())


@app.get("/api/estimates")
def api_estimates(symbol: str):
    return run(P.estimates, symbol.upper())


@app.get("/api/news")
def api_news(symbol: str = "", symbols: str = ""):
    if symbol:
        return run(P.ticker_news, symbol.upper())
    if symbols:
        return run(P.list_news, split(symbols))
    return run(P.market_news)


@app.get("/api/filings")
def api_filings(symbol: str):
    return run(P.filings, symbol.upper())


@app.get("/api/secdoc", response_class=HTMLResponse)
def api_secdoc(url: str):
    return HTMLResponse(run(P.sec_doc, url))


@app.get("/api/board")
def api_board(name: str):
    return run(P.board, name)


@app.get("/api/curve")
def api_curve():
    return run(P.curve)


@app.get("/api/eco")
def api_eco():
    return run(P.eco)


@app.get("/api/ecotile")
def api_ecotile(id: str):
    return run(P.eco_tile, id)


@app.get("/api/series")
def api_series(id: str, transform: str = ""):
    return run(P.series, id, transform or None)


@app.get("/api/screen")
def api_screen(name: str = "most_actives"):
    return run(P.screen, name)


@app.get("/api/search")
def api_search(q: str):
    return {"results": run(P.search, q)}


@app.get("/api/crypto")
def api_crypto():
    return run(P.crypto)


# ------------------------------------------------------------------ ayar düzenleyici (AYAR penceresi)
EDITABLE = ("sec_user_agent", "fred_api_key", "whisper_model", "quote_refresh_seconds", "tape", "boards", "fx_currencies", "crypto", "eco_series", "news_feeds")
RESERVED = {"DES", "G", "GP", "GIP", "FA", "CF", "N", "ANR", "EE", "HMS", "COMP", "QM", "WEI", "GLCO", "FXC", "CRYPTO", "CRYP",
            "KRIPTO", "MOST", "GC", "YCRV", "ECO", "PN", "DOC", "HELP", "YARDIM", "TILE", "CLR", "VARSAYILAN", "DUZEN", "AYAR",
            "AYARLAR", "TEMA", "SET", "TOP", "HABER", "NOT", "SS"}
SYM_RE = re.compile(r"^[A-Za-z0-9.\-^=]{1,24}$")
_cfg_lock = threading.Lock()


def _pair(r):
    if isinstance(r, str):
        return r, ""
    if isinstance(r, (list, tuple)):
        r = list(r) + ["", ""]
        return str(r[0] or ""), str(r[1] or "")
    return "", ""


def validate_settings(b: dict):
    out, errs = {}, []
    if "sec_user_agent" in b:
        v = str(b.get("sec_user_agent") or "").strip()
        if not v or len(v) > 200:
            errs.append("SEC iletişim bilgisi 1–200 karakter olmalı")
        out["sec_user_agent"] = v
    if "whisper_model" in b:
        v = str(b.get("whisper_model") or "small")
        if v not in WHISPER_MODELS:
            errs.append("Bilinmeyen konuşma modeli")
        out["whisper_model"] = v
    if "fred_api_key" in b:
        v = str(b.get("fred_api_key") or "").strip().lower()
        if v and not re.match(r"^[a-f0-9]{32}$", v):
            errs.append("FRED API anahtarı 32 karakterlik bir kod olmalı (boş bırakılabilir)")
        out["fred_api_key"] = v
    if "quote_refresh_seconds" in b:
        try:
            v = float(b["quote_refresh_seconds"])
            if not 2 <= v <= 120:
                raise ValueError
            out["quote_refresh_seconds"] = int(v) if v == int(v) else v
        except Exception:
            errs.append("Fiyat yenileme aralığı 2–120 saniye olmalı")
    if "tape" in b:
        tape = []
        for it in (b.get("tape") or [])[:60]:
            sym, lab = _pair(it)
            sym, lab = sym.strip().upper(), lab.strip()[:24]
            if not sym:
                continue
            if not SYM_RE.match(sym):
                errs.append(f"Üst şerit: geçersiz sembol “{sym}”")
                continue
            tape.append([sym, lab] if lab else sym)
        if not tape:
            errs.append("Üst şeritte en az bir sembol olmalı")
        out["tape"] = tape
    if "boards" in b:
        boards = {}
        for code, bd in (b.get("boards") or {}).items():
            code = str(code).strip().upper()
            if not re.match(r"^[A-Z]{2,8}$", code):
                errs.append(f"Pano kodu “{code}”: 2–8 harf (A–Z) olmalı")
                continue
            if code in RESERVED and code not in ("WEI", "GLCO"):
                errs.append(f"“{code}” bir komut adı; pano kodu olarak kullanılamaz")
                continue
            groups = []
            for g in ((bd or {}).get("groups") or [])[:20]:
                syms = []
                for r in (g.get("symbols") or [])[:80]:
                    sym, lab = _pair(r)
                    sym = sym.strip().upper()
                    if not sym:
                        continue
                    if not SYM_RE.match(sym):
                        errs.append(f"{code}: geçersiz sembol “{sym}”")
                        continue
                    syms.append([sym, lab.strip()[:40] or sym])
                if syms:
                    groups.append({"name": str(g.get("name") or "Grup").strip()[:40] or "Grup", "symbols": syms})
            if not groups:
                errs.append(f"{code} panosunda en az bir sembol olmalı")
                continue
            boards[code] = {"title": str((bd or {}).get("title") or code).strip()[:60] or code, "groups": groups}
        out["boards"] = boards
    if "fx_currencies" in b:
        fx = []
        for c in (b.get("fx_currencies") or [])[:16]:
            c = str(c).strip().upper()
            if not re.match(r"^[A-Z]{3}$", c):
                errs.append(f"Döviz kodu “{c}” üç harf olmalı")
            elif c not in fx:
                fx.append(c)
        if len(fx) < 2:
            errs.append("Döviz listesinde en az iki para birimi olmalı")
        out["fx_currencies"] = fx
    if "crypto" in b:
        cr = []
        for c in (b.get("crypto") or [])[:60]:
            c = str(c).strip().upper()
            if not re.match(r"^[A-Z0-9]{3,20}$", c):
                errs.append(f"Kripto sembolü “{c}” geçersiz (ör. BTCUSDT)")
            elif c not in cr:
                cr.append(c)
        out["crypto"] = cr
    if "eco_series" in b:
        eco = []
        for x in (b.get("eco_series") or [])[:40]:
            sid = str((x or {}).get("id") or "").strip().upper()
            if not sid:
                continue
            if not re.match(r"^[A-Z0-9_]{1,40}$", sid):
                errs.append(f"FRED kodu “{sid}” geçersiz")
                continue
            item = {"id": sid, "title": str(x.get("title") or sid).strip()[:80], "unit": str(x.get("unit") or "").strip()[:16]}
            tr = x.get("transform") or ""
            if tr not in ("", "yoy", "diff", "saar"):
                errs.append(f"{sid}: bilinmeyen dönüşüm")
                continue
            if tr:
                item["transform"] = tr
            if isinstance(x.get("scale"), (int, float)) and x["scale"]:
                item["scale"] = x["scale"]
            eco.append(item)
        out["eco_series"] = eco
    if "news_feeds" in b:
        feeds = []
        for f in (b.get("news_feeds") or [])[:40]:
            url = str((f or {}).get("url") or "").strip()
            if not url:
                continue
            if not re.match(r"^https?://\S{4,}$", url) or len(url) > 600:
                errs.append(f"Haber adresi geçersiz: {url[:60]}")
                continue
            feeds.append({"name": str(f.get("name") or "Kaynak").strip()[:40] or "Kaynak", "url": url})
        out["news_feeds"] = feeds
    return out, errs


@app.get("/api/settings")
def get_settings():
    return {k: CONFIG.get(k) for k in EDITABLE}


@app.put("/api/settings")
def put_settings(body: dict = Body(...)):
    clean, errs = validate_settings(body)
    if errs:
        raise HTTPException(status_code=400, detail=" · ".join(errs[:8]))
    with _cfg_lock:
        path, backup = ROOT / "config.json", ROOT / "config.backup.json"
        backup.write_text(path.read_text(encoding="utf-8"), encoding="utf-8")
        new = {**CONFIG, **clean}
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(new, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(path)
        CONFIG.clear()
        CONFIG.update(new)
        P.init(CONFIG)
    return {"ok": True}


@app.get("/api/feedtest")
def api_feedtest(url: str, name: str = "Deneme"):
    if not re.match(r"^https?://\S{4,}$", url):
        raise HTTPException(status_code=400, detail="Adres http:// veya https:// ile başlamalı")
    return run(P.feed_test, url, name)


# ------------------------------------------------------------------ ekran alıntısı + sesli not
def _clean_name(s, n=80):
    s = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", str(s or ""))
    s = re.sub(r"\s+", " ", s).strip().strip(".")
    return s[:n].strip() or "Pusula notu"


def _b64(data):
    if not data:
        return None
    m = re.match(r"^data:[^,]*;base64,(.*)$", data, re.S)
    raw = base64.b64decode(m.group(1) if m else data)
    if len(raw) > 80 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Dosya çok büyük (80 MB üstü)")
    return raw


def _osascript(lines):
    args = ["osascript"]
    for ln in lines:
        args += ["-e", ln]
    return subprocess.run(args, capture_output=True, text=True, timeout=900)


@app.post("/api/notes/pick")
def notes_pick(body: dict = Body(default={})):
    if platform.system() != "Darwin":
        raise HTTPException(status_code=501, detail="Klasör seçme penceresi yalnızca macOS'ta açılır; klasör yolunu kutuya yazın.")
    start = os.path.expanduser(str((body or {}).get("start") or "").strip())
    prompt = "Pusula notu hangi klasöre kaydedilsin?"
    loc = ""
    if start and os.path.isdir(start):
        esc = start.replace("\\", "\\\\").replace('"', '\\"')
        loc = f' default location (POSIX file "{esc}" as alias)'
    choose = f'POSIX path of (choose folder with prompt "{prompt}"{loc})'
    for lines in (["activate", f"return {choose}"], [f"return {choose}"]):
        try:
            r = _osascript(lines)
        except subprocess.TimeoutExpired:
            return {"cancelled": True}
        if r.returncode == 0 and r.stdout.strip():
            return {"path": r.stdout.strip().rstrip("/") or "/"}
        if "-128" in (r.stderr or ""):
            return {"cancelled": True}
    raise HTTPException(status_code=500, detail="Klasör seçme penceresi açılamadı: " + (r.stderr or "").strip()[:200])


@app.post("/api/notes/save")
def notes_save(body: dict = Body(...)):
    folder = os.path.expanduser(str(body.get("folder") or "").strip())
    if not folder:
        raise HTTPException(status_code=400, detail="Önce kaydedilecek klasörü seçin")
    if not os.path.isabs(folder):
        raise HTTPException(status_code=400, detail="Klasör yolu tam olmalı, ör. /Users/ad/Documents/Notlar")
    if not os.path.isdir(folder):
        raise HTTPException(status_code=400, detail=f"Klasör bulunamadı: {folder}")
    png, audio = _b64(body.get("png")), _b64(body.get("audio"))
    ext = body.get("audio_ext") if body.get("audio_ext") in ("wav", "webm", "m4a", "mp4", "ogg") else "wav"
    text = str(body.get("text") or "").strip()
    want_md = bool(body.get("want_md", True))
    if not (png or audio or want_md):
        raise HTTPException(status_code=400, detail="Kaydedilecek bir şey seçilmedi")
    now = dt.datetime.now()
    title = _clean_name(body.get("title"))
    base = f"{now:%Y-%m-%d %H.%M} {title}"
    target = folder
    try:
        if body.get("sub"):
            target, i = os.path.join(folder, base), 2
            while os.path.exists(target):
                target, i = os.path.join(folder, f"{base} ({i})"), i + 1
            os.makedirs(target)
        stem, i = base, 2
        while any(os.path.exists(os.path.join(target, f"{stem}.{e}")) for e in ("png", ext, "md")):
            stem, i = f"{base} ({i})", i + 1
        written = []

        def put(name, data, mode="wb"):
            path = os.path.join(target, name)
            with open(path, mode, **({} if "b" in mode else {"encoding": "utf-8"})) as fh:
                fh.write(data)
            written.append(path)
            return name
        img = put(f"{stem}.png", png) if png else None
        snd = put(f"{stem}.{ext}", audio) if audio else None
        if want_md:
            meta = body.get("meta") or {}
            src = " · ".join(str(x) for x in (meta.get("func"), meta.get("ticker"), meta.get("title")) if x)
            md = [f"# {title}", "", f"- Tarih: {now:%d.%m.%Y %H:%M}"]
            if src:
                md.append(f"- Pencere: {src}")
            if snd:
                md.append(f"- Sesli not: [{snd}](<{snd}>)")
            md.append("")
            if img:
                md += [f"![Ekran görüntüsü](<{img}>)", ""]
            md += ["## Not", "", text or "_(yazılı not yok)_", ""]
            put(f"{stem}.md", "\n".join(md), "w")
    except PermissionError:
        raise HTTPException(status_code=403, detail="macOS bu klasöre yazma izni vermedi. Sistem Ayarları → Gizlilik ve Güvenlik → "
                                                    "Dosyalar ve Klasörler bölümünden Terminal'e izin verin ya da başka bir klasör seçin.")
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Dosya yazılamadı: {exc}")
    return {"folder": target, "files": [os.path.basename(x) for x in written], "paths": written}


# ------------------------------------------------------------------ yazıya dökme (yerel Whisper)
WHISPER_MODELS = {"base": "~145 MB", "small": "~460 MB", "medium": "~1,5 GB", "large-v3-turbo": "~1,6 GB"}
_STT = {"model": None, "name": None, "loading": False, "install": None, "log": ""}
_STT_LOAD = threading.Lock()
_STT_RUN = threading.Lock()


def _whisper_name():
    n = CONFIG.get("whisper_model") or "small"
    return n if n in WHISPER_MODELS else "small"


def _whisper_installed():
    import importlib
    import importlib.util
    importlib.invalidate_caches()
    return importlib.util.find_spec("faster_whisper") is not None


def _whisper_cached(name):
    repo = {"large-v3-turbo": "mobiuslabsgmbh/faster-whisper-large-v3-turbo"}.get(name, f"Systran/faster-whisper-{name}")
    hub = Path(os.environ.get("HF_HOME") or Path.home() / ".cache" / "huggingface") / "hub"
    return (hub / ("models--" + repo.replace("/", "--"))).exists()


def _whisper_model():
    name = _whisper_name()
    with _STT_LOAD:
        if _STT["model"] is not None and _STT["name"] == name:
            return _STT["model"]
        try:
            from faster_whisper import WhisperModel
        except ImportError:
            raise HTTPException(status_code=501, detail="Yerel yazıya dökme bileşeni kurulu değil. Not penceresindeki “Bileşeni kur” düğmesine basın.")
        _STT["loading"] = True
        try:
            model = WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=max(1, os.cpu_count() or 4))
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Konuşma modeli indirilemedi ya da açılamadı ({name}): {str(exc)[:200]}")
        finally:
            _STT["loading"] = False
        _STT.update(model=model, name=name)
        return model


def _pcm16k(raw: bytes):
    import io
    import wave
    import numpy as np
    try:
        with wave.open(io.BytesIO(raw)) as w:
            rate, ch, width, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
            frames = w.readframes(n)
        if width != 2:
            raise ValueError("16 bit değil")
        a = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
        if ch > 1:
            a = a.reshape(-1, ch).mean(axis=1)
        if rate != 16000 and len(a):
            a = np.interp(np.arange(int(len(a) * 16000 / rate)) * (rate / 16000), np.arange(len(a)), a).astype(np.float32)
        return a
    except (wave.Error, ValueError, EOFError):
        return io.BytesIO(raw)  # webm / m4a: faster-whisper kendi çözer


@app.get("/api/notes/stt")
def notes_stt():
    name = _whisper_name()
    return {"installed": MOCK or _whisper_installed(), "model": name, "size": WHISPER_MODELS[name],
            "loaded": MOCK or (_STT["model"] is not None and _STT["name"] == name), "loading": _STT["loading"],
            "cached": MOCK or _whisper_cached(name), "install": _STT["install"], "log": _STT["log"][-600:]}


@app.post("/api/notes/stt/install")
def notes_stt_install():
    if _STT["install"] == "running":
        return {"install": "running"}
    if not MOCK and _whisper_installed():
        _STT["install"] = "done"
        return {"install": "done"}

    def job():
        _STT.update(install="running", log="")
        if MOCK:
            time.sleep(1.5)
            _STT.update(install="done", log="deneme kurulumu")
            return
        try:
            r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "faster-whisper>=1.1"],
                               capture_output=True, text=True, timeout=1800)
            _STT["log"] = (r.stdout + r.stderr)[-2000:]
            _STT["install"] = "done" if r.returncode == 0 and _whisper_installed() else "error"
        except Exception as exc:
            _STT.update(install="error", log=str(exc))
    threading.Thread(target=job, daemon=True).start()
    return {"install": "running"}


@app.post("/api/notes/transcribe")
def notes_transcribe(body: dict = Body(...)):
    raw = _b64(body.get("audio"))
    if not raw:
        raise HTTPException(status_code=400, detail="Ses kaydı yok")
    lang = body.get("lang") if body.get("lang") in ("tr", "en") else None
    t0 = time.time()
    if MOCK:
        time.sleep(1.2)
        return {"text": "Deneme yazıya dökümü: Apple tarafında hacim düşük, yarın tekrar bakılacak.", "seconds": 1.2, "model": "deneme", "language": lang or "tr"}
    model = _whisper_model()
    audio = _pcm16k(raw)

    def run(vad):
        segs, info = model.transcribe(audio, language=lang, beam_size=5, vad_filter=vad, condition_on_previous_text=False)
        return " ".join(seg.text.strip() for seg in segs).strip(), info

    with _STT_RUN:
        try:
            text, info = run(True)
        except Exception:
            try:
                if hasattr(audio, "seek"):
                    audio.seek(0)
                text, info = run(False)
            except Exception as exc:
                raise HTTPException(status_code=500, detail=f"Yazıya dökülemedi: {str(exc)[:200]}")
    return {"text": text, "seconds": round(time.time() - t0, 1), "model": _whisper_name(), "language": getattr(info, "language", lang)}


@app.post("/api/notes/reveal")
def notes_reveal(body: dict = Body(...)):
    path = os.path.expanduser(str(body.get("path") or ""))
    if not path or not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Dosya bulunamadı")
    if platform.system() == "Darwin":
        subprocess.Popen(["open", "-R", path])
    elif platform.system() == "Windows":
        subprocess.Popen(["explorer", "/select,", path])
    else:
        subprocess.Popen(["xdg-open", os.path.dirname(path)])
    return {"ok": True}


@app.get("/api/health")
def api_health():
    return {"mock": MOCK, "sources": HEALTH.snapshot()}


@app.get("/api/state")
def get_state():
    with _state_lock:
        if STATE_FILE.exists():
            try:
                return JSONResponse(json.loads(STATE_FILE.read_text(encoding="utf-8")))
            except Exception:
                pass
    return {"watchlists": CONFIG.get("watchlists", {}), "layout": None}


@app.put("/api/state")
def put_state(state: dict = Body(...)):
    with _state_lock:
        STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = STATE_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(STATE_FILE)
    return {"ok": True}


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PUSULA_PORT") or CONFIG.get("port", 8765))
    url = f"http://127.0.0.1:{port}"
    print(f"\n  Pusula Terminal {'(DENEME VERİSİ) ' if MOCK else ''}çalışıyor → {url}\n  Kapatmak için Ctrl+C\n")
    if "--no-browser" not in sys.argv:
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")

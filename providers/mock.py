"""Deneme verisi: internet yokken arayüzü sınamak için (PUSULA_MOCK=1). Rakamlar gerçek değildir."""
from __future__ import annotations

import datetime as dt
import hashlib
import math
import random
import time

CONFIG: dict = {}


def init(config):
    CONFIG.clear()
    CONFIG.update(config)


def quote_ttl():
    return 4


def _seed(s):
    return int(hashlib.md5(s.encode()).hexdigest()[:8], 16)


def _base(sym):
    r = random.Random(_seed(sym))
    if sym.endswith("=X"):
        return r.uniform(0.6, 40)
    if sym.startswith("^") or sym.endswith(".IS") and sym.startswith("XU"):
        return r.uniform(3000, 40000)
    return r.uniform(15, 600)


def quotes(symbols):
    out = []
    now = time.time()
    for s in symbols:
        s = s.strip().upper()
        if not s:
            continue
        b = _base(s)
        r = random.Random(_seed(s) + int(now // 5))
        pct = math.sin(now / 900 + _seed(s) % 7) * 2 + r.uniform(-0.3, 0.3)
        price = b * (1 + pct / 100)
        prev = b
        spread = price * 0.0004
        out.append({
            "symbol": s, "name": f"{s.split('.')[0].strip('^')} Deneme A.Ş.", "price": price, "change": price - prev,
            "pct": pct, "prev": prev, "open": prev * 1.001, "high": max(price, prev) * 1.006,
            "low": min(price, prev) * 0.994, "bid": price - spread, "ask": price + spread, "bidSize": 3, "askSize": 5,
            "volume": int(r.uniform(1e5, 5e7)), "avgVolume": int(r.uniform(1e6, 3e7)), "mcap": b * 1e9,
            "currency": "TRY" if s.endswith(".IS") else "USD", "exchange": "BIST" if s.endswith(".IS") else "NasdaqGS",
            "state": "REGULAR", "time": int(now) - r.randint(0, 20), "delay": 15 if s.endswith(".IS") else 0,
            "type": "EQUITY", "hi52": b * 1.3, "lo52": b * 0.7, "ext": None, "extPct": None,
        })
    return out


RANGES = {"1D": (195, 120, False), "5D": (130, 900, False), "1M": (150, 3600, False), "3M": (63, 86400, True),
          "6M": (126, 86400, True), "YTD": (230, 86400, True), "1Y": (252, 86400, True), "2Y": (504, 86400, True),
          "5Y": (260, 604800, True), "10Y": (120, 2592000, True), "MAX": (240, 2592000, True)}


def _walk(sym, n, step, salt=""):
    r = random.Random(_seed(sym + salt))
    p = _base(sym) * 0.8
    now = int(time.time())
    bars = []
    for i in range(n):
        o = p
        p = max(0.5, p * (1 + r.gauss(0.0004, 0.014)))
        h, l = max(o, p) * (1 + abs(r.gauss(0, 0.004))), min(o, p) * (1 - abs(r.gauss(0, 0.004)))
        t = now - (n - i) * step
        bars.append({"t": t, "d": dt.datetime.utcfromtimestamp(t).strftime("%Y-%m-%d"), "o": o, "h": h, "l": l,
                     "c": p, "v": r.randint(100000, 9000000)})
    return bars


def history(symbol, rng="1Y"):
    rng = rng.upper() if rng.upper() in RANGES else "1Y"
    n, step, daily = RANGES[rng]
    bars = _walk(symbol, n, step, rng)
    if not daily:
        for b in bars:
            b["d"] = None
    return {"symbol": symbol, "range": rng, "interval": "1d" if daily else "5m", "daily": daily, "bars": bars,
            "meta": {"currency": "USD"}}


def compare(symbols, rng="1Y"):
    rng = rng.upper() if rng.upper() in RANGES else "1Y"
    n, step, daily = RANGES[rng]
    series = []
    for s in symbols:
        bars = _walk(s, n, step, rng)
        b0 = bars[0]["c"]
        series.append({"symbol": s.upper(), "points": [{"t": b["t"], "d": b["d"] if daily else None,
                                                        "v": (b["c"] / b0 - 1) * 100} for b in bars]})
    return {"range": rng, "daily": daily, "series": series}


def profile(symbol):
    q = quotes([symbol])[0]
    return {
        "symbol": symbol, "shortName": q["name"], "longName": q["name"],
        "longBusinessSummary": ("Bu bir deneme şirket açıklamasıdır. Gerçek sürümde şirketin iş tanımı, faaliyet "
                                "alanları ve bölümleri burada görünür. ") * 3,
        "sector": "Technology", "industry": "Consumer Electronics", "website": "https://example.com",
        "country": "United States", "city": "Cupertino", "fullTimeEmployees": 161000, "fullExchangeName": "NasdaqGS",
        "currency": "USD", "financialCurrency": "USD", "quoteType": "EQUITY", "marketCap": q["mcap"],
        "enterpriseValue": q["mcap"] * 1.02, "trailingPE": 31.2, "forwardPE": 27.4, "trailingPegRatio": 2.1,
        "priceToBook": 45.1, "trailingEps": 6.4, "forwardEps": 7.9, "dividendRate": 1.04, "beta": 1.2,
        "fiftyTwoWeekHigh": q["hi52"], "fiftyTwoWeekLow": q["lo52"], "averageVolume": 52000000,
        "sharesOutstanding": 15.1e9, "profitMargins": 0.24, "operatingMargins": 0.31, "grossMargins": 0.46,
        "returnOnEquity": 1.5, "revenueGrowth": 0.06, "totalRevenue": 391e9, "ebitda": 134e9, "totalCash": 65e9,
        "totalDebt": 101e9, "freeCashflow": 110e9, "recommendationKey": "buy", "recommendationMean": 2.0,
        "numberOfAnalystOpinions": 41, "targetMeanPrice": q["price"] * 1.1, "targetHighPrice": q["price"] * 1.35,
        "targetLowPrice": q["price"] * 0.8, "earningsTimestamp": int(time.time()) + 86400 * 40,
        "heldPercentInstitutions": 0.62, "heldPercentInsiders": 0.02, "shortPercentOfFloat": 0.008,
        "officers": [{"name": "Deneme Yönetici", "title": "CEO"}, {"name": "Örnek Kişi", "title": "CFO"}],
        "calendar": {"Earnings Date": [(dt.date.today() + dt.timedelta(days=40)).isoformat()],
                     "Ex-Dividend Date": (dt.date.today() + dt.timedelta(days=12)).isoformat()},
        "eps_estimates": [{"period": p, "avg": a, "low": a * 0.9, "high": a * 1.1, "yearAgoEps": a * 0.92,
                           "numberOfAnalysts": 28, "growth": 0.08}
                          for p, a in (("0q", 1.62), ("+1q", 1.71), ("0y", 7.4), ("+1y", 8.1))],
        "cik": 320193,
    }


def financials(symbol, freq="yearly"):
    q = freq == "quarterly"
    n = 5
    end = dt.date(2025, 9, 27)
    periods = [(end - dt.timedelta(days=(91 if q else 365) * (n - 1 - i))).isoformat() for i in range(n)]
    r = random.Random(_seed(symbol))
    rev0 = (95e9 if q else 380e9)

    def row(item, base, g=0.05, key=True):
        vals = [base * (1 + g) ** i * (1 + r.uniform(-0.03, 0.03)) for i in range(n)]
        return {"item": item, "key": key, "values": vals}
    inc = [row("Total Revenue", rev0), row("Cost Of Revenue", rev0 * 0.54), row("Gross Profit", rev0 * 0.46),
           row("Operating Expense", rev0 * 0.14), row("Research And Development", rev0 * 0.08),
           row("Operating Income", rev0 * 0.31), row("EBITDA", rev0 * 0.34), row("Pretax Income", rev0 * 0.31),
           row("Tax Provision", rev0 * 0.05), row("Net Income", rev0 * 0.25), row("Diluted EPS", 1.6 if q else 6.4),
           row("Interest Income", 1e9, key=False)]
    bal = [row("Total Assets", 360e9, 0.01), row("Current Assets", 150e9, 0.01), row("Total Debt", 100e9, -0.03),
           row("Stockholders Equity", 60e9, 0.04), row("Net Debt", 40e9, -0.1)]
    cash = [row("Operating Cash Flow", rev0 * 0.3), row("Capital Expenditure", -rev0 * 0.03),
            row("Free Cash Flow", rev0 * 0.27), row("Repurchase Of Capital Stock", -rev0 * 0.2)]
    st = {k: {"periods": periods, "rows": v} for k, v in (("income", inc), ("balance", bal), ("cash", cash))}
    links = {p: {"form": "10-Q" if q else "10-K", "url": "https://www.sec.gov/Archives/edgar/data/320193/x/doc.htm",
                 "filed": p} for p in periods}
    return {"symbol": symbol, "freq": freq, "currency": "USD", "statements": st, "links": links}


def analyst(symbol):
    q = quotes([symbol])[0]
    return {
        "symbol": symbol, "recommendationMean": 1.9, "recommendationKey": "buy", "numberOfAnalystOpinions": 41,
        "currency": "USD", "shortName": q["name"],
        "trend": [{"period": p, "strongBuy": 8 + i, "buy": 22 - i, "hold": 12, "sell": 2, "strongSell": 1}
                  for i, p in enumerate(("0m", "-1m", "-2m", "-3m"))],
        "targets": {"current": q["price"], "high": q["price"] * 1.35, "low": q["price"] * 0.8,
                    "mean": q["price"] * 1.1, "median": q["price"] * 1.08},
        "changes": [{"GradeDate": (dt.date.today() - dt.timedelta(days=3 * i)).isoformat(),
                     "Firm": f"Aracı Kurum {i + 1}", "ToGrade": ["Buy", "Overweight", "Hold"][i % 3],
                     "FromGrade": ["Hold", "Neutral", "Buy"][i % 3], "Action": ["up", "main", "down", "init"][i % 4],
                     "currentPriceTarget": q["price"] * (1 + i / 50), "priorPriceTarget": q["price"]}
                    for i in range(14)],
    }


def estimates(symbol):
    return {
        "symbol": symbol,
        "earnings": profile(symbol)["eps_estimates"],
        "revenue": [{"period": p, "avg": v, "low": v * 0.97, "high": v * 1.03, "numberOfAnalysts": 25, "growth": 0.05}
                    for p, v in (("0q", 124e9), ("+1q", 98e9), ("0y", 410e9), ("+1y", 440e9))],
        "trend": [{"period": p, "current": a, "7daysAgo": a * 0.99, "30daysAgo": a * 0.98, "60daysAgo": a * 0.97,
                   "90daysAgo": a * 0.96} for p, a in (("0q", 1.62), ("+1q", 1.71), ("0y", 7.4), ("+1y", 8.1))],
        "revisions": [],
        "history": [{"quarter": (dt.date(2025, 9, 30) - dt.timedelta(days=91 * i)).isoformat(), "epsEstimate": 1.5 + i / 20,
                     "epsActual": 1.55 + i / 18, "epsDifference": 0.05, "surprisePercent": 0.033} for i in range(4)],
        "growth": [], "dates": [],
    }


def _news(n, tag=""):
    now = int(time.time())
    srcs = ["CNBC", "MarketWatch", "Fed", "AA Ekonomi", "Bloomberg HT", "Yahoo Finance"]
    return [{"title": f"Deneme başlığı {i + 1}{tag}: piyasalar veri akışını bekliyor", "url": "https://example.com",
             "time": now - i * 600, "source": srcs[i % len(srcs)], "feed": srcs[i % len(srcs)],
             "summary": "Deneme özeti."} for i in range(n)]


def feed_test(url, name):
    return {"count": 12, "latest": f"Deneme başlığı ({name})", "time": int(time.time())}


def market_news():
    return {"items": _news(40), "feeds": [f["name"] for f in CONFIG.get("news_feeds", [])]}


def ticker_news(symbol):
    items = _news(15, f" ({symbol})")
    items.insert(2, {"title": "8-K: Faaliyet sonuçları, Finansal tablolar ve ekler", "url": "https://www.sec.gov/x",
                     "doc": "https://www.sec.gov/x", "time": int(time.time()) - 900, "source": "SEC EDGAR",
                     "feed": "SEC", "summary": ""})
    for i in items:
        i["symbol"] = symbol
    return {"symbol": symbol, "items": items}


def list_news(symbols):
    items = []
    for s in symbols[:5]:
        items += ticker_news(s)["items"][:5]
    return {"items": sorted(items, key=lambda x: -x["time"]), "symbols": symbols}


def filings(symbol):
    forms = ["10-Q", "8-K", "4", "4", "10-K", "8-K", "DEF 14A", "SC 13G/A", "10-Q", "S-3", "8-K", "4"]
    out = []
    for i, f in enumerate(forms * 3):
        d = dt.date.today() - dt.timedelta(days=9 * i)
        out.append({"form": f, "filed": d.isoformat(), "report": d.isoformat(), "desc": f"{f} belge",
                    "items": "2.02,9.01" if f == "8-K" else "", "url": "https://www.sec.gov/x", "index": "", "size": 1})
    return {"symbol": symbol, "supported": True, "cik": 320193, "name": "DENEME INC", "sic": "Electronic Computers",
            "fiscalYearEnd": "0927", "filings": out}


def sec_doc(url):
    return ("<!doctype html><html><head><meta charset=utf-8></head><body style='font-family:Georgia;padding:24px'>"
            "<h1>Deneme SEC belgesi</h1><p>Gerçek sürümde EDGAR belgesinin kendisi burada görünür.</p></body></html>")


def board(name):
    b = CONFIG["boards"][name.upper()]
    syms = [s for g in b["groups"] for s, _ in g["symbols"]]
    return {"name": name.upper(), "title": b["title"], "groups": b["groups"],
            "ytd_base": {s: _base(s) * random.Random(_seed(s)).uniform(0.8, 1.1) for s in syms}}


def series(series_id, kind=None):
    r = random.Random(_seed(series_id))
    v = r.uniform(1, 5)
    pts = []
    d = dt.date(2000, 1, 1)
    while d < dt.date.today():
        v += r.gauss(0, 0.08)
        pts.append({"d": d.isoformat(), "v": v})
        d += dt.timedelta(days=30)
    meta = next((s for s in CONFIG.get("eco_series", []) if s["id"] == series_id.upper()), {})
    return {"id": series_id.upper(), "title": meta.get("title", series_id.upper()), "unit": meta.get("unit", ""),
            "transform": kind, "points": pts}


def eco():
    out = []
    for s in CONFIG.get("eco_series", []):
        pts = series(s["id"])["points"]
        out.append({**s, "last": pts[-1]["v"], "prev": pts[-2]["v"], "date": pts[-1]["d"],
                    "spark": [p["v"] for p in pts[-36:]]})
    return {"series": out}


def eco_tile(sid):
    s = next((x for x in CONFIG.get("eco_series", []) if x["id"] == sid.upper()), {"id": sid.upper(), "title": sid.upper(), "unit": ""})
    if sid.upper() == "VIXCLS":
        raise RuntimeError("FRED bağlantıyı yanıtsız kapattı (sunucu yoğun ya da istek sınırı). Biraz sonra yeniden deneyin.")
    time.sleep(0.3)
    pts = series(s["id"])["points"]
    return {**s, "last": pts[-1]["v"], "prev": pts[-2]["v"], "date": pts[-1]["d"], "spark": [p["v"] for p in pts[-36:]]}


def curve():
    base = [4.30, 4.22, 4.10, 3.95, 3.70, 3.66, 3.72, 3.85, 4.05, 4.55, 4.62]
    tenors = ["1M", "3M", "6M", "1Y", "2Y", "3Y", "5Y", "7Y", "10Y", "20Y", "30Y"]
    return {"date": dt.date.today().isoformat(),
            "rows": [{"tenor": t, "id": "DGS" + t, "now": b, "w1": b + 0.04, "m1": b + 0.12, "y1": b + 0.6 - i * 0.07}
                     for i, (t, b) in enumerate(zip(tenors, base))]}


def screen(name):
    syms = ["NVDA", "TSLA", "AAPL", "AMD", "PLTR", "F", "INTC", "SOFI", "AMZN", "BAC", "T", "PFE"]
    qs = quotes(syms)
    if name == "day_losers":
        for q in qs:
            q["pct"] = -abs(q["pct"]) - 3
    elif name == "day_gainers":
        for q in qs:
            q["pct"] = abs(q["pct"]) + 3
    return {"name": name, "title": name, "quotes": qs}


def search(q):
    q = q.upper()
    universe = [("AAPL", "Apple Inc.", "NASDAQ"), ("AMZN", "Amazon.com", "NASDAQ"), ("THYAO.IS", "Türk Hava Yolları",
                "Istanbul"), ("ASELS.IS", "Aselsan", "Istanbul"), ("MSFT", "Microsoft", "NASDAQ"),
                ("GARAN.IS", "Garanti BBVA", "Istanbul"), ("^GSPC", "S&P 500", "SNP")]
    return [{"symbol": s, "name": n, "exch": e, "type": "Equity"} for s, n, e in universe
            if q in s or q in n.upper()]


def crypto():
    rows = []
    for s in CONFIG.get("crypto", []):
        q = quotes([s])[0]
        rows.append({"symbol": s, "price": q["price"], "pct": q["pct"], "change": q["change"], "high": q["high"],
                     "low": q["low"], "open": q["prev"], "volume": q["volume"] * 100})
    return {"source": "Deneme", "rows": rows}

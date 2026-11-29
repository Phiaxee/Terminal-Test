"""Canlı veri sağlayıcı. Tamamı ücretsiz ve anahtarsız kaynaklar:

- Yahoo Finance (yfinance): fiyat, grafik, şirket profili, finansallar, analist, haber, tarama
- SEC EDGAR: şirket dosyalamaları ve belge metinleri
- FRED (St. Louis Fed): getiri eğrisi ve makro seriler (fredgraph.csv, anahtar gerekmez)
- RSS akışları: CNBC, MarketWatch, Yahoo, Google Haberler, Fed, ECB, SEC, AA, Bloomberg HT
- Binance kamu piyasa verisi: kripto (tarayıcı ayrıca WebSocket ile canlı akış alır)
"""
from __future__ import annotations

import bisect
import datetime as dt
import html
import json
import re
import threading
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import quote_plus, urlparse

import pandas as pd
import requests
import yfinance as yf

try:
    from yfinance.data import YfData
except Exception:  # yfinance iç yapısı değişirse yedek yol kullanılır
    YfData = None

from .common import CACHE, HEALTH, clean, df_records, num

CONFIG: dict = {}
BROWSER_UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
POOL = ThreadPoolExecutor(max_workers=12)   # fiyatlar
IO_POOL = ThreadPoolExecutor(max_workers=8)  # haber akışları
_V7_COOLDOWN = {"until": 0.0}


def init(config: dict):
    CONFIG.clear()
    CONFIG.update(config)


def quote_ttl():
    return max(2.0, float(CONFIG.get("quote_refresh_seconds", 5)) - 1)


# --------------------------------------------------------------------------- fiyatlar

def _norm_quote(r: dict) -> dict:
    st = r.get("marketState")
    ext = ext_pct = ext_time = None
    if st in ("PRE", "PREPRE") and r.get("preMarketPrice"):
        ext, ext_pct, ext_time = r.get("preMarketPrice"), r.get("preMarketChangePercent"), r.get("preMarketTime")
    elif st in ("POST", "POSTPOST", "CLOSED") and r.get("postMarketPrice"):
        ext, ext_pct, ext_time = r.get("postMarketPrice"), r.get("postMarketChangePercent"), r.get("postMarketTime")
    return clean({
        "symbol": r.get("symbol"),
        "name": r.get("shortName") or r.get("longName") or r.get("symbol"),
        "price": r.get("regularMarketPrice"),
        "change": r.get("regularMarketChange"),
        "pct": r.get("regularMarketChangePercent"),
        "prev": r.get("regularMarketPreviousClose"),
        "open": r.get("regularMarketOpen"),
        "high": r.get("regularMarketDayHigh"),
        "low": r.get("regularMarketDayLow"),
        "bid": r.get("bid") or None,
        "ask": r.get("ask") or None,
        "bidSize": r.get("bidSize"),
        "askSize": r.get("askSize"),
        "volume": r.get("regularMarketVolume"),
        "avgVolume": r.get("averageDailyVolume3Month"),
        "mcap": r.get("marketCap"),
        "currency": r.get("currency"),
        "exchange": r.get("fullExchangeName") or r.get("exchange"),
        "state": st,
        "time": r.get("regularMarketTime"),
        "delay": r.get("exchangeDataDelayedBy"),
        "type": r.get("quoteType"),
        "hi52": r.get("fiftyTwoWeekHigh"),
        "lo52": r.get("fiftyTwoWeekLow"),
        "ext": ext, "extPct": ext_pct, "extTime": ext_time,
    })


def _v7(symbols):
    if YfData is None:
        raise RuntimeError("yfinance YfData yok")
    data = YfData().get_raw_json(
        "https://query1.finance.yahoo.com/v7/finance/quote",
        params={"symbols": ",".join(symbols), "formatted": "false", "lang": "en-US", "region": "US"},
        timeout=15)
    return data.get("quoteResponse", {}).get("result", []) or []


def _fast(sym):
    fi = yf.Ticker(sym).fast_info
    price = num(fi.last_price)
    prev = num(fi.previous_close) or num(getattr(fi, "regular_market_previous_close", None))
    if price is None:
        raise ValueError("fiyat yok")
    return clean({
        "symbol": sym, "name": sym, "price": price,
        "change": (price - prev) if prev else None,
        "pct": ((price / prev - 1) * 100) if prev else None,
        "prev": prev, "open": num(fi.open), "high": num(fi.day_high), "low": num(fi.day_low),
        "volume": num(fi.last_volume), "mcap": num(fi.market_cap), "currency": fi.currency,
        "exchange": fi.exchange, "time": int(time.time()), "type": fi.quote_type,
        "hi52": num(fi.year_high), "lo52": num(fi.year_low), "fallback": True,
    })


def quotes(symbols):
    syms = []
    for s in symbols:
        s = s.strip().upper()
        if s and s not in syms:
            syms.append(s)
    ttl = quote_ttl()
    out, missing = {}, []
    for s in syms:
        hit = CACHE.peek(("q", s), ttl)
        if hit is None:
            hit = CACHE.peek(("qmiss", s), 600)
        if hit is not None:
            out[s] = hit
        else:
            missing.append(s)

    if missing and time.time() > _V7_COOLDOWN["until"]:
        chunks = [missing[i:i + 50] for i in range(0, len(missing), 50)]
        try:
            for res in POOL.map(_v7, chunks):
                for r in res:
                    q = _norm_quote(r)
                    if q.get("symbol"):
                        CACHE.put(("q", q["symbol"]), q)
                        out[q["symbol"]] = q
            HEALTH.ok("Yahoo")
            for s in missing:
                if s not in out:
                    miss = {"symbol": s, "error": "bulunamadı"}
                    CACHE.put(("qmiss", s), miss)
                    out[s] = miss
            missing = []
        except Exception as exc:
            HEALTH.fail("Yahoo", exc)
            _V7_COOLDOWN["until"] = time.time() + 60

    if missing:  # yedek yol: tek tek fast_info
        def one(s):
            try:
                q = _fast(s)
                CACHE.put(("q", s), q)
                return q
            except Exception:
                stale = CACHE.last(("q", s))
                return stale or {"symbol": s, "error": "veri alınamadı"}
        for q in POOL.map(one, missing[:60]):
            out[q["symbol"]] = q
    return [out[s] for s in syms if s in out]


# --------------------------------------------------------------------------- grafikler

RANGES = {
    "1D": ("1d", "2m"), "5D": ("5d", "15m"), "1M": ("1mo", "60m"), "3M": ("3mo", "1d"),
    "6M": ("6mo", "1d"), "YTD": ("ytd", "1d"), "1Y": ("1y", "1d"), "2Y": ("2y", "1d"),
    "5Y": ("5y", "1wk"), "10Y": ("10y", "1mo"), "MAX": ("max", "1mo"),
}
DAILY = {"1d", "1wk", "1mo"}


def history(symbol, rng="1Y"):
    rng = rng.upper() if rng and rng.upper() in RANGES else "1Y"
    period, interval = RANGES[rng]
    ttl = 25 if interval in ("1m", "2m", "5m") else 60 if interval not in DAILY else 600

    def f():
        t = yf.Ticker(symbol)
        df = t.history(period=period, interval=interval, auto_adjust=False, actions=False)
        if df is None or df.empty:
            raise ValueError(f"{symbol}: fiyat geçmişi bulunamadı")
        bars = []
        for ts, row in df.iterrows():
            c = num(row.get("Close"))
            if c is None:
                continue
            bars.append({
                "t": int(ts.timestamp()),
                "d": ts.strftime("%Y-%m-%d") if interval in DAILY else None,
                "o": num(row.get("Open")) or c, "h": num(row.get("High")) or c,
                "l": num(row.get("Low")) or c, "c": c, "v": num(row.get("Volume")) or 0,
            })
        meta = {}
        try:
            m = t.get_history_metadata() or {}
            meta = clean({k: m.get(k) for k in ("currency", "exchangeTimezoneName", "chartPreviousClose",
                                                  "regularMarketPrice", "longName", "shortName")})
        except Exception:
            pass
        return {"symbol": symbol, "range": rng, "interval": interval,
                "daily": interval in DAILY, "bars": bars, "meta": meta}

    return CACHE.get(("hist", symbol, rng), ttl, f, "Yahoo")


def compare(symbols, rng="1Y"):
    rng = rng.upper() if rng and rng.upper() in RANGES else "1Y"
    period, interval = RANGES[rng]
    symbols = [s.upper() for s in symbols if s.strip()][:10]

    def f():
        df = yf.download(symbols, period=period, interval=interval, progress=False,
                         auto_adjust=True, threads=True, group_by="column")
        if df is None or df.empty:
            raise ValueError("karşılaştırma verisi yok")
        close = df["Close"]
        if isinstance(close, pd.Series):
            close = close.to_frame(symbols[0])
        series = []
        for s in symbols:
            if s not in close.columns:
                continue
            ser = close[s].dropna()
            if ser.empty:
                continue
            base = float(ser.iloc[0])
            pts = [{"t": int(ts.timestamp()), "d": ts.strftime("%Y-%m-%d") if interval in DAILY else None,
                    "v": (float(v) / base - 1) * 100} for ts, v in ser.items()]
            series.append({"symbol": s, "points": pts})
        return {"range": rng, "daily": interval in DAILY, "series": series}

    return CACHE.get(("cmp", tuple(symbols), rng), 120 if interval not in DAILY else 600, f, "Yahoo")


# --------------------------------------------------------------------------- şirket

INFO_KEYS = [
    "symbol", "shortName", "longName", "longBusinessSummary", "sector", "industry", "website", "country", "city",
    "fullTimeEmployees", "exchange", "fullExchangeName", "currency", "financialCurrency", "quoteType", "marketCap",
    "enterpriseValue", "trailingPE", "forwardPE", "trailingPegRatio", "priceToBook", "priceToSalesTrailing12Months",
    "enterpriseToEbitda", "enterpriseToRevenue", "trailingEps", "forwardEps", "epsForward", "dividendRate",
    "trailingAnnualDividendYield", "payoutRatio", "beta", "fiftyTwoWeekHigh", "fiftyTwoWeekLow", "fiftyDayAverage",
    "twoHundredDayAverage", "averageVolume", "sharesOutstanding", "floatShares", "heldPercentInsiders",
    "heldPercentInstitutions", "shortPercentOfFloat", "profitMargins", "operatingMargins", "grossMargins",
    "returnOnEquity", "returnOnAssets", "revenueGrowth", "earningsGrowth", "totalRevenue", "ebitda", "totalCash",
    "totalDebt", "debtToEquity", "freeCashflow", "recommendationKey", "recommendationMean",
    "numberOfAnalystOpinions", "targetMeanPrice", "targetHighPrice", "targetLowPrice", "targetMedianPrice",
    "earningsTimestamp", "earningsTimestampStart", "exDividendDate", "lastFiscalYearEnd", "mostRecentQuarter",
    "averageAnalystRating", "category", "fundFamily", "totalAssets", "netExpenseRatio", "yield", "ytdReturn",
    "threeYearAverageReturn", "regularMarketPrice", "currentPrice", "previousClose",
]


def profile(symbol):
    def f():
        t = yf.Ticker(symbol)
        info = t.get_info() or {}
        if len(info) < 4:
            raise ValueError(f"{symbol}: profil bulunamadı")
        out = {k: clean(info.get(k)) for k in INFO_KEYS}
        out["symbol"] = symbol
        officers = info.get("companyOfficers") or []
        out["officers"] = [clean({"name": o.get("name"), "title": o.get("title")}) for o in officers[:6]]
        try:
            out["calendar"] = clean(t.get_calendar() or {})
        except Exception:
            out["calendar"] = {}
        try:
            out["eps_estimates"] = df_records(t.get_earnings_estimate())
        except Exception:
            out["eps_estimates"] = []
        try:
            c = cik_for(symbol)
            out["cik"] = c[0] if c else None
        except Exception:
            out["cik"] = None
        return out

    return CACHE.get(("profile", symbol), 900, f, "Yahoo")


KEY_ROWS = {
    "income": ["Total Revenue", "Cost Of Revenue", "Gross Profit", "Operating Expense", "Research And Development",
               "Selling General And Administration", "Operating Income", "EBITDA", "EBIT", "Interest Expense",
               "Pretax Income", "Tax Provision", "Net Income", "Net Income Common Stockholders", "Basic EPS",
               "Diluted EPS", "Diluted Average Shares"],
    "balance": ["Total Assets", "Current Assets", "Cash And Cash Equivalents",
                "Cash Cash Equivalents And Short Term Investments", "Receivables", "Inventory", "Net PPE",
                "Goodwill And Other Intangible Assets", "Total Liabilities Net Minority Interest",
                "Current Liabilities", "Total Debt", "Long Term Debt", "Net Debt", "Stockholders Equity",
                "Total Equity Gross Minority Interest", "Working Capital", "Ordinary Shares Number"],
    "cash": ["Operating Cash Flow", "Capital Expenditure", "Free Cash Flow", "Investing Cash Flow",
             "Financing Cash Flow", "Cash Dividends Paid", "Repurchase Of Capital Stock", "Issuance Of Debt",
             "Repayment Of Debt", "Depreciation And Amortization", "Stock Based Compensation", "Changes In Cash",
             "End Cash Position"],
}


def _stmt(df, kind):
    if df is None or not isinstance(df, pd.DataFrame) or df.empty:
        return {"periods": [], "rows": []}
    df = df[~df.index.duplicated(keep="first")]
    cols = sorted(df.columns)
    periods = [pd.Timestamp(c).strftime("%Y-%m-%d") for c in cols]
    order = [r for r in KEY_ROWS[kind] if r in df.index] + [r for r in df.index if r not in KEY_ROWS[kind]]
    rows = []
    for item in order:
        vals = [num(df.at[item, c]) for c in cols]
        if all(v is None for v in vals):
            continue
        rows.append({"item": str(item), "key": item in KEY_ROWS[kind], "values": vals})
    return {"periods": periods, "rows": rows}


def financials(symbol, freq="yearly"):
    freq = "quarterly" if freq == "quarterly" else "yearly"

    def f():
        t = yf.Ticker(symbol)
        res = {}
        getters = {"income": t.get_income_stmt, "balance": t.get_balance_sheet, "cash": t.get_cash_flow}
        for k, g in getters.items():
            try:
                res[k] = _stmt(g(pretty=True, freq=freq), k)
            except Exception:
                res[k] = {"periods": [], "rows": []}
        if not any(res[k]["rows"] for k in res):
            raise ValueError(f"{symbol}: finansal tablo bulunamadı")
        currency = None
        try:
            currency = profile(symbol).get("financialCurrency") or profile(symbol).get("currency")
        except Exception:
            pass
        links = {}
        try:
            fl = filings(symbol)
            if fl.get("supported"):
                forms = ("10-K", "10-K/A", "20-F", "40-F") if freq == "yearly" else ("10-Q", "10-K", "20-F", "6-K")
                cands = [x for x in fl["filings"] if x["form"] in forms and x.get("report")]
                periods = set(p for k in res for p in res[k]["periods"])
                for p in periods:
                    pd_ = dt.date.fromisoformat(p)
                    best = None
                    for x in cands:
                        diff = abs((dt.date.fromisoformat(x["report"]) - pd_).days)
                        if diff <= 10 and (best is None or diff < best[0]):
                            best = (diff, x)
                    if best:
                        links[p] = {"form": best[1]["form"], "url": best[1]["url"], "filed": best[1]["filed"]}
        except Exception:
            pass
        return {"symbol": symbol, "freq": freq, "currency": currency, "statements": res, "links": links}

    return CACHE.get(("fa", symbol, freq), 3600, f, "Yahoo")


def analyst(symbol):
    def f():
        t = yf.Ticker(symbol)
        out = {"symbol": symbol}
        try:
            out["trend"] = df_records(t.get_recommendations_summary())
        except Exception:
            out["trend"] = []
        try:
            out["targets"] = clean(t.get_analyst_price_targets() or {})
        except Exception:
            out["targets"] = {}
        try:
            ud = t.get_upgrades_downgrades()
            if ud is not None and not ud.empty:
                ud = ud.sort_index(ascending=False).head(80)
            out["changes"] = df_records(ud)
        except Exception:
            out["changes"] = []
        try:
            p = profile(symbol)
            for k in ("recommendationMean", "recommendationKey", "numberOfAnalystOpinions", "currency",
                      "averageAnalystRating", "shortName"):
                out[k] = p.get(k)
        except Exception:
            pass
        if not out["trend"] and not out["targets"] and not out["changes"]:
            raise ValueError(f"{symbol}: analist verisi yok")
        return out

    return CACHE.get(("anr", symbol), 1800, f, "Yahoo")


def estimates(symbol):
    def f():
        t = yf.Ticker(symbol)
        out = {"symbol": symbol}
        parts = {
            "earnings": t.get_earnings_estimate, "revenue": t.get_revenue_estimate, "trend": t.get_eps_trend,
            "revisions": t.get_eps_revisions, "history": t.get_earnings_history, "growth": t.get_growth_estimates,
        }
        for k, g in parts.items():
            try:
                out[k] = df_records(g())
            except Exception:
                out[k] = []
        try:
            out["dates"] = df_records(t.get_earnings_dates(limit=12))
        except Exception:
            out["dates"] = []
        if not any(out[k] for k in parts):
            raise ValueError(f"{symbol}: tahmin verisi yok")
        return out

    return CACHE.get(("ee", symbol), 1800, f, "Yahoo")


# --------------------------------------------------------------------------- haberler

def _ts(s):
    if not s:
        return None
    s = str(s).strip()
    try:
        return int(parsedate_to_datetime(s).timestamp())
    except Exception:
        pass
    try:
        return int(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
    except Exception:
        return None


_TAG = re.compile(r"<[^>]+>")


def _strip(s, n=260):
    if not s:
        return ""
    s = html.unescape(_TAG.sub(" ", s))
    s = re.sub(r"\s+", " ", s).strip()
    return s[:n] + ("…" if len(s) > n else "")


def _fetch_feed(url, name):
    headers = {"User-Agent": CONFIG.get("sec_user_agent") if "sec.gov" in url else BROWSER_UA,
               "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*"}
    r = requests.get(url, headers=headers, timeout=12)
    r.raise_for_status()
    root = ET.fromstring(r.content)
    items = []
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        src_el = it.find("source")
        src = src_el.text.strip() if src_el is not None and src_el.text else name
        if src != name and title.endswith(" - " + src):
            title = title[: -len(" - " + src)]
        items.append({
            "title": html.unescape(title), "url": (it.findtext("link") or "").strip(),
            "time": _ts(it.findtext("pubDate") or it.findtext("{http://purl.org/dc/elements/1.1/}date")),
            "source": src, "feed": name, "summary": _strip(it.findtext("description")),
        })
    ns = "{http://www.w3.org/2005/Atom}"
    for e in root.iter(ns + "entry"):
        link = e.find(ns + "link")
        items.append({
            "title": html.unescape((e.findtext(ns + "title") or "").strip()),
            "url": link.get("href") if link is not None else "",
            "time": _ts(e.findtext(ns + "updated") or e.findtext(ns + "published")),
            "source": name, "feed": name, "summary": _strip(e.findtext(ns + "summary")),
        })
    return [i for i in items if i["title"]]


def feed_test(url, name):
    items = _fetch_feed(url, name)
    items.sort(key=lambda x: x.get("time") or 0, reverse=True)
    return {"count": len(items), "latest": items[0]["title"] if items else None, "time": items[0].get("time") if items else None}


def _feed(url, name, ttl=90):
    return CACHE.get(("feed", url), ttl, lambda: _fetch_feed(url, name), "Haber")


def _dedupe(items, limit):
    seen, out = set(), []
    for i in sorted(items, key=lambda x: x.get("time") or 0, reverse=True):
        k = re.sub(r"[^a-z0-9ğüşöçı]", "", (i.get("title") or "").lower())[:80]
        if k and k not in seen:
            seen.add(k)
            out.append(i)
    return out[:limit]


def market_news():
    feeds = CONFIG.get("news_feeds", [])

    def one(fd):
        try:
            return _feed(fd["url"], fd["name"])
        except Exception:
            return []
    items = [i for res in IO_POOL.map(one, feeds) for i in res]
    return {"items": _dedupe(items, 220), "feeds": [f["name"] for f in feeds]}


SEC_8K_ITEMS = {
    "1.01": "Önemli sözleşme", "1.02": "Sözleşme feshi", "1.05": "Siber güvenlik olayı", "2.01": "Varlık alım/satımı",
    "2.02": "Faaliyet sonuçları", "2.03": "Yeni borçlanma", "2.05": "Yeniden yapılanma maliyeti",
    "2.06": "Değer düşüklüğü", "3.01": "Kotasyon bildirimi", "3.02": "Kayıtsız hisse satışı",
    "3.03": "Hissedar haklarında değişiklik", "4.01": "Denetçi değişikliği", "4.02": "Mali tablo düzeltmesi",
    "5.02": "Yönetici/YK değişikliği", "5.03": "Esas sözleşme değişikliği", "5.07": "Genel kurul oylaması",
    "7.01": "Reg FD açıklaması", "8.01": "Diğer olaylar", "9.01": "Finansal tablolar ve ekler",
}


def _ticker_news_uncached(symbol):
    items = []
    try:
        for n in yf.Ticker(symbol).get_news(count=30) or []:
            c = n.get("content") or n
            url = (c.get("canonicalUrl") or {}).get("url") or (c.get("clickThroughUrl") or {}).get("url") or ""
            items.append({"title": c.get("title") or "", "url": url, "time": _ts(c.get("pubDate")),
                          "source": (c.get("provider") or {}).get("displayName") or "Yahoo",
                          "feed": "Yahoo", "summary": _strip(c.get("summary") or c.get("description"))})
        HEALTH.ok("Yahoo")
    except Exception as exc:
        HEALTH.fail("Yahoo", exc)
    s = symbol.upper()
    if s.endswith(".IS"):
        q, loc = f"{s[:-3]} hisse", "hl=tr&gl=TR&ceid=TR:tr"
    elif any(ch in s for ch in "^=.") or s.endswith("-USD"):
        nm = (CACHE.last(("q", s)) or {}).get("name") or s
        q, loc = nm, "hl=en-US&gl=US&ceid=US:en"
    else:
        q, loc = f"{s} stock", "hl=en-US&gl=US&ceid=US:en"
    try:
        items += _feed(f"https://news.google.com/rss/search?q={quote_plus(q)}&{loc}", "Google Haberler", 180)
    except Exception:
        pass
    try:
        fl = filings(symbol)
        if fl.get("supported"):
            for x in [x for x in fl["filings"] if x["form"] in ("8-K", "6-K", "8-K/A")][:12]:
                codes = [c.strip() for c in (x.get("items") or "").split(",") if c.strip()]
                desc = ", ".join(SEC_8K_ITEMS.get(c, c) for c in codes) or x.get("desc") or "Bildirim"
                t0 = _ts(x["filed"] + "T21:00:00+00:00")
                items.append({"title": f"{x['form']}: {desc}", "url": x["url"], "doc": x["url"], "time": t0,
                              "source": "SEC EDGAR", "feed": "SEC", "summary": ""})
    except Exception:
        pass
    for i in items:
        i["symbol"] = symbol
    return _dedupe(items, 120)


def ticker_news(symbol):
    return {"symbol": symbol, "items": CACHE.get(("tnews", symbol), 120, lambda: _ticker_news_uncached(symbol))}


def list_news(symbols):
    symbols = [s.upper() for s in symbols if s.strip()][:25]

    def one(s):
        try:
            return ticker_news(s)["items"][:25]
        except Exception:
            return []
    items = [i for res in IO_POOL.map(one, symbols) for i in res]
    return {"items": _dedupe(items, 250), "symbols": symbols}


# --------------------------------------------------------------------------- SEC EDGAR

def _sec_get(url, timeout=20):
    r = requests.get(url, headers={"User-Agent": CONFIG.get("sec_user_agent", "Pusula Terminal"),
                                   "Accept-Encoding": "gzip, deflate"}, timeout=timeout)
    r.raise_for_status()
    return r


def cik_map():
    def f():
        j = _sec_get("https://www.sec.gov/files/company_tickers.json").json()
        return {v["ticker"].upper(): (int(v["cik_str"]), v["title"]) for v in j.values()}
    return CACHE.get(("sec", "tickers"), 86400, f, "SEC")


def cik_for(symbol):
    s = symbol.upper()
    if any(ch in s for ch in "^=") or re.search(r"\.[A-Z]{1,3}$", s) and not re.match(r"^[A-Z]+\.[AB]$", s):
        return None
    m = cik_map()
    return m.get(s) or m.get(s.replace("-", ".")) or m.get(s.replace(".", "-"))


def filings(symbol):
    c = cik_for(symbol)
    if not c:
        return {"symbol": symbol, "supported": False, "filings": []}
    cik, title = c

    def f():
        j = _sec_get(f"https://data.sec.gov/submissions/CIK{cik:010d}.json").json()
        rec = j["filings"]["recent"]
        n = len(rec["accessionNumber"])

        def col(name, default=""):
            v = rec.get(name)
            return v if v and len(v) == n else [default] * n
        forms, filed, report = col("form"), col("filingDate"), col("reportDate")
        docs, descs, items_, sizes = col("primaryDocument"), col("primaryDocDescription"), col("items"), col("size", 0)
        out = []
        for i in range(n):
            acc = rec["accessionNumber"][i]
            base = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}"
            out.append({"form": forms[i], "filed": filed[i], "report": report[i] or None,
                        "desc": descs[i] or "", "items": items_[i] or "",
                        "url": f"{base}/{docs[i]}" if docs[i] else f"{base}/{acc}-index.htm",
                        "index": f"{base}/{acc}-index.htm", "size": sizes[i]})
        return {"symbol": symbol, "supported": True, "cik": cik, "name": j.get("name") or title,
                "sic": j.get("sicDescription"), "fiscalYearEnd": j.get("fiscalYearEnd"), "filings": out}

    return CACHE.get(("sec", "sub", cik), 600, f, "SEC")


def sec_doc(url):
    u = urlparse(url)
    if u.scheme != "https" or not u.hostname or not (u.hostname == "sec.gov" or u.hostname.endswith(".sec.gov")):
        raise ValueError("yalnızca sec.gov belgeleri açılabilir")

    def f():
        r = _sec_get(url, timeout=40)
        ctype = r.headers.get("Content-Type", "").lower()
        m = re.search(r"charset=([\w-]+)", ctype)
        text = r.content.decode(m.group(1) if m else "utf-8", errors="replace")
        base = f'<base href="{html.escape(url)}" target="_blank">'
        if "html" in ctype or url.lower().endswith((".htm", ".html")):
            if re.search(r"<head[^>]*>", text, re.I):
                text = re.sub(r"(<head[^>]*>)", lambda mm: mm.group(1) + base, text, count=1, flags=re.I)
            else:
                text = base + text
            return text
        return (f"<!doctype html><meta charset=utf-8>{base}<pre style='white-space:pre-wrap;"
                f"font:13px/1.45 Menlo,monospace;padding:16px'>{html.escape(text)}</pre>")

    return CACHE.get(("sec", "doc", url), 3600, f, "SEC")


# --------------------------------------------------------------------------- panolar

def ytd_bases(symbols):
    y = dt.date.today().year

    def f():
        df = yf.download(list(symbols), start=f"{y - 1}-12-10", end=f"{y}-01-01", interval="1d",
                         progress=False, auto_adjust=False, threads=True, group_by="column")
        if df is None or df.empty:
            raise ValueError("YTD verisi yok")
        close = df["Close"]
        if isinstance(close, pd.Series):
            close = close.to_frame(symbols[0])
        out = {}
        for s in close.columns:
            ser = close[s].dropna()
            if len(ser):
                out[str(s)] = float(ser.iloc[-1])
        return out

    try:
        return CACHE.get(("ytd", tuple(sorted(symbols)), y), 6 * 3600, f, "Yahoo")
    except Exception:
        return {}


def board(name):
    b = CONFIG.get("boards", {}).get(name.upper())
    if not b:
        raise ValueError("pano bulunamadı")
    syms = [s for g in b["groups"] for s, _ in g["symbols"]]
    return {"name": name.upper(), "title": b["title"], "groups": b["groups"], "ytd_base": ytd_bases(syms)}


# --------------------------------------------------------------------------- FRED / makro

FRED_POOL = ThreadPoolExecutor(max_workers=3)
_FRED_SEM = threading.BoundedSemaphore(3)  # FRED'e aynı anda en fazla 3 istek
_TL = threading.local()
CACHE_DIR = Path(__file__).resolve().parent.parent / "data" / "cache"


def _fred_session():
    sess = getattr(_TL, "fred", None)
    if sess is None:
        sess = requests.Session()
        sess.headers.update({"User-Agent": BROWSER_UA, "Accept": "text/csv,application/json;q=0.9,*/*;q=0.8",
                             "Accept-Language": "en-US,en;q=0.9", "Referer": "https://fred.stlouisfed.org/"})
        _TL.fred = sess
    return sess


def _disk_read(sid):
    try:
        j = json.loads((CACHE_DIR / f"fred_{sid}.json").read_text(encoding="utf-8"))
        return j
    except Exception:
        return None


def _disk_write(sid, pts, start):
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        old = _disk_read(sid)
        frm = start
        if old:
            merged = {d: v for d, v in old["pts"]}
            merged.update({d: v for d, v in pts})
            pts = [[d, v] for d, v in sorted(merged.items())]
            frm = None if (old.get("from") is None or start is None) else min(old["from"], start)
        path = CACHE_DIR / f"fred_{sid}.json"
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"t": time.time(), "from": frm, "pts": pts}), encoding="utf-8")
        tmp.replace(path)
    except Exception:
        pass


def _covers(disk, start):
    frm = disk.get("from")
    return frm is None or (start is not None and frm <= start)


def _net_msg(exc):
    s = f"{type(exc).__name__}: {exc}"
    if "RemoteDisconnected" in s or "Connection aborted" in s or "ConnectionReset" in s:
        return "FRED bağlantıyı yanıtsız kapattı (sunucu yoğun ya da istek sınırı). Biraz sonra yeniden deneyin."
    if "Timeout" in s or "timed out" in s:
        return "FRED zamanında yanıt vermedi."
    return "FRED'e ulaşılamadı: " + str(exc)[:120]


def _fred_net(sid, start):
    key = (CONFIG.get("fred_api_key") or "").strip()
    last = None
    for attempt in range(3):
        try:
            with _FRED_SEM:
                if key:  # resmî API (ücretsiz anahtar): daha hızlı ve kararlı
                    params = {"series_id": sid, "api_key": key, "file_type": "json"}
                    if start:
                        params["observation_start"] = start
                    r = _fred_session().get("https://api.stlouisfed.org/fred/series/observations", params=params, timeout=(6, 20))
                    if r.status_code == 400:
                        raise ValueError(f"FRED: {sid} bulunamadı ya da API anahtarı geçersiz")
                    r.raise_for_status()
                    pts = [[o["date"], float(o["value"])] for o in r.json().get("observations", [])
                           if o.get("value") not in (".", "", None)]
                else:
                    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}" + (f"&cosd={start}" if start else "")
                    r = _fred_session().get(url, timeout=(6, 20))
                    r.raise_for_status()
                    lines = r.text.strip().splitlines()
                    if not lines or "," not in lines[0] or "<" in lines[0]:
                        raise ValueError(f"FRED: {sid} bulunamadı")
                    pts = []
                    for ln in lines[1:]:
                        d, _, v = ln.partition(",")
                        v = v.strip()
                        if v in ("", "."):
                            continue
                        try:
                            pts.append([d.strip(), float(v)])
                        except ValueError:
                            pass
            if not pts:
                raise ValueError(f"FRED: {sid} için veri yok")
            return pts
        except ValueError:
            raise
        except Exception as exc:  # bağlantı koptu / zaman aşımı: yeni bağlantıyla tekrar dene
            last = exc
            _TL.fred = None
            time.sleep(1.2 * (attempt + 1))
    raise RuntimeError(_net_msg(last))


def fred(series_id, start=None):
    sid = re.sub(r"[^A-Za-z0-9_]", "", series_id or "").upper()
    if not sid:
        raise ValueError("seri kodu gerekli")

    def f():
        disk = _disk_read(sid)
        cut = lambda pts: [p for p in pts if not start or p[0] >= start]
        if disk and time.time() - disk.get("t", 0) < 6 * 3600 and _covers(disk, start):
            return cut(disk["pts"])  # diskteki taze kopya: ağa çıkmadan
        try:
            pts = _fred_net(sid, start)
            _disk_write(sid, pts, start)
            return pts
        except Exception as exc:
            if disk and disk.get("pts"):
                HEALTH.fail("FRED", exc)
                return cut(disk["pts"])  # eski ama gösterilebilir
            raise

    return CACHE.get(("fred", sid, start), 3600, f, "FRED")


def transform(pts, kind=None, scale=None):
    if kind == "yoy":
        ords = [dt.date.fromisoformat(d).toordinal() for d, _ in pts]
        out = []
        for i, (d, v) in enumerate(pts):
            j = bisect.bisect_right(ords, ords[i] - 365 + 3) - 1
            if j >= 0 and ords[i] - ords[j] >= 350 and pts[j][1]:
                out.append([d, (v / pts[j][1] - 1) * 100])
        pts = out
    elif kind == "diff":
        pts = [[pts[i][0], pts[i][1] - pts[i - 1][1]] for i in range(1, len(pts))]
    elif kind == "saar":
        pts = [[pts[i][0], ((pts[i][1] / pts[i - 1][1]) ** 4 - 1) * 100] for i in range(1, len(pts)) if pts[i - 1][1]]
    if scale:
        pts = [[d, v * scale] for d, v in pts]
    return pts


def series(series_id, kind=None):
    meta = next((s for s in CONFIG.get("eco_series", []) if s["id"] == series_id.upper()), {})
    kind = None if kind == "none" else (kind or meta.get("transform"))
    pts = transform(fred(series_id), kind, meta.get("scale"))
    if kind in ("yoy", "saar"):
        unit = "%"
    elif kind == meta.get("transform"):
        unit = meta.get("unit", "")
    else:
        unit = ""
    return {"id": series_id.upper(), "title": meta.get("title") or series_id.upper(), "unit": unit,
            "transform": kind, "points": [{"d": d, "v": v} for d, v in pts]}


def eco_tile(series_id):
    sid = (series_id or "").upper()
    meta = next((x for x in CONFIG.get("eco_series", []) if x["id"] == sid), {"id": sid, "title": sid, "unit": ""})
    start = (dt.date.today() - dt.timedelta(days=365 * 6)).isoformat()
    pts = transform(fred(sid, start), meta.get("transform"), meta.get("scale"))
    if not pts:
        raise ValueError("veri yok")
    cutoff = (dt.date.today() - dt.timedelta(days=365 * 3)).isoformat()
    spark = [p for p in pts if p[0] >= cutoff]
    if len(spark) > 90:
        step = len(spark) / 90
        spark = [spark[int(i * step)] for i in range(90)] + [spark[-1]]
    return {**meta, "last": pts[-1][1], "date": pts[-1][0], "prev": pts[-2][1] if len(pts) > 1 else None,
            "spark": [v for _, v in spark]}


def eco():
    def one(x):
        try:
            return eco_tile(x["id"])
        except Exception as exc:
            return {**x, "error": str(exc)[:160]}
    return {"series": list(FRED_POOL.map(one, CONFIG.get("eco_series", [])))}


TENORS = [("1M", "DGS1MO"), ("3M", "DGS3MO"), ("6M", "DGS6MO"), ("1Y", "DGS1"), ("2Y", "DGS2"), ("3Y", "DGS3"),
          ("5Y", "DGS5"), ("7Y", "DGS7"), ("10Y", "DGS10"), ("20Y", "DGS20"), ("30Y", "DGS30")]


def curve():
    start = (dt.date.today() - dt.timedelta(days=420)).isoformat()
    data = dict(zip([t[1] for t in TENORS], FRED_POOL.map(lambda t: _safe(fred, t[1], start), TENORS)))
    ref = data.get("DGS10") or next((v for v in data.values() if v), None)
    if not ref:
        raise ValueError("FRED getiri verisi alınamadı")
    ref_date = dt.date.fromisoformat(ref[-1][0])

    def at(pts, days):
        if not pts:
            return None
        target = (ref_date - dt.timedelta(days=days)).isoformat()
        cand = [v for d, v in pts if d <= target]
        return cand[-1] if cand else None
    rows = []
    for tenor, sid in TENORS:
        pts = data.get(sid)
        rows.append({"tenor": tenor, "id": sid, "now": at(pts, 0), "w1": at(pts, 7), "m1": at(pts, 30),
                     "y1": at(pts, 365)})
    return {"date": ref_date.isoformat(), "rows": rows}


def _safe(fn, *a):
    try:
        return fn(*a)
    except Exception:
        return None


# --------------------------------------------------------------------------- tarama, arama, kripto

SCREENS = ["most_actives", "day_gainers", "day_losers", "most_shorted_stocks", "undervalued_large_caps",
           "growth_technology_stocks", "undervalued_growth_stocks", "aggressive_small_caps", "small_cap_gainers"]


def screen(name):
    if name not in SCREENS:
        raise ValueError("bilinmeyen tarama")

    def f():
        r = yf.screen(name, count=50)
        rows = [_norm_quote(q) for q in r.get("quotes", [])]
        for q in rows:
            CACHE.put(("q", q["symbol"]), q)
        return {"name": name, "title": r.get("title"), "quotes": rows}

    return CACHE.get(("screen", name), 30, f, "Yahoo")


def search(q):
    q = (q or "").strip()
    if len(q) < 1:
        return []

    def f():
        s = yf.Search(q, max_results=10, news_count=0, lists_count=0, include_cb=False, raise_errors=False)
        return [{"symbol": x.get("symbol"), "name": x.get("shortname") or x.get("longname") or "",
                 "exch": x.get("exchDisp") or x.get("exchange") or "", "type": x.get("typeDisp") or x.get("quoteType") or ""}
                for x in (s.quotes or []) if x.get("symbol")]

    return CACHE.get(("search", q.lower()), 3600, f, "Yahoo")


def crypto():
    syms = CONFIG.get("crypto", [])

    def norm(x):
        return {"symbol": x["symbol"], "price": float(x["lastPrice"]), "pct": float(x["priceChangePercent"]),
                "change": float(x["priceChange"]), "high": float(x["highPrice"]), "low": float(x["lowPrice"]),
                "open": float(x["openPrice"]), "volume": float(x["quoteVolume"])}

    def f():
        url = "https://data-api.binance.vision/api/v3/ticker/24hr"
        r = requests.get(url, params={"symbols": json.dumps(syms, separators=(",", ":"))}, timeout=10)
        if r.status_code == 400:  # listede geçersiz sembol varsa tüm listeyi çekip süz
            r = requests.get(url, timeout=15)
        r.raise_for_status()
        rows = {x["symbol"]: norm(x) for x in r.json() if x.get("symbol") in syms}
        return {"source": "Binance", "rows": [rows[s] for s in syms if s in rows]}

    try:
        return CACHE.get(("crypto",), 4, f, "Binance")
    except Exception:
        ysyms = [s.replace("USDT", "-USD") for s in syms]
        rows = []
        for q in quotes(ysyms):
            if q.get("price") is None:
                continue
            rows.append({"symbol": q["symbol"].replace("-USD", "USDT"), "price": q["price"], "pct": q.get("pct"),
                         "change": q.get("change"), "high": q.get("high"), "low": q.get("low"),
                         "open": q.get("prev"), "volume": None})
        return {"source": "Yahoo (yedek)", "rows": rows}

"""Ortak yardımcılar: önbellek, JSON temizleme, kaynak sağlık takibi."""
from __future__ import annotations

import datetime as dt
import math
import threading
import time

try:
    import numpy as np
    import pandas as pd
except Exception:  # mock modunda pandas olmayabilir
    np = None
    pd = None


class TTLCache:
    """Anahtar başına kilitli, süreli önbellek. Kaynak hata verirse son iyi değeri döndürür."""

    def __init__(self):
        self._data = {}
        self._locks = {}
        self._glock = threading.Lock()

    def _lock(self, key):
        with self._glock:
            if key not in self._locks:
                self._locks[key] = threading.Lock()
            return self._locks[key]

    def peek(self, key, ttl):
        item = self._data.get(key)
        if item and time.time() - item[0] < ttl:
            return item[1]
        return None

    def last(self, key):
        item = self._data.get(key)
        return item[1] if item else None

    def put(self, key, value):
        self._data[key] = (time.time(), value)

    def get(self, key, ttl, fn, source=None):
        hit = self.peek(key, ttl)
        if hit is not None:
            return hit
        with self._lock(key):
            hit = self.peek(key, ttl)
            if hit is not None:
                return hit
            try:
                value = fn()
                self.put(key, value)
                if source:
                    HEALTH.ok(source)
                return value
            except Exception as exc:  # son iyi değere düş
                if source:
                    HEALTH.fail(source, exc)
                stale = self.last(key)
                if stale is not None:
                    return stale
                raise


CACHE = TTLCache()


class Health:
    def __init__(self):
        self.state = {}

    def ok(self, source):
        s = self.state.setdefault(source, {})
        s.update(ok=True, last_ok=time.time())

    def fail(self, source, exc):
        s = self.state.setdefault(source, {})
        s.update(ok=False, last_fail=time.time(), error=str(exc)[:240])

    def snapshot(self):
        return self.state


HEALTH = Health()


def clean(v):
    """numpy/pandas değerlerini JSON'a uygun hale getirir (NaN -> None)."""
    if v is None:
        return None
    if isinstance(v, bool):
        return v
    if isinstance(v, (int,)):
        return v
    if isinstance(v, float):
        return None if (math.isnan(v) or math.isinf(v)) else v
    if isinstance(v, str):
        return v
    if isinstance(v, dict):
        return {str(k): clean(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, set)):
        return [clean(x) for x in v]
    if isinstance(v, (dt.datetime, dt.date)):
        return v.isoformat()
    if np is not None:
        if isinstance(v, np.bool_):
            return bool(v)
        if isinstance(v, np.integer):
            return int(v)
        if isinstance(v, np.floating):
            f = float(v)
            return None if (math.isnan(f) or math.isinf(f)) else f
        if isinstance(v, np.ndarray):
            return [clean(x) for x in v.tolist()]
    if pd is not None:
        if v is pd.NaT:
            return None
        if isinstance(v, pd.Timestamp):
            return v.isoformat()
        try:
            if pd.isna(v):
                return None
        except Exception:
            pass
    return str(v)


def df_records(df):
    """DataFrame -> kayıt listesi (index dahil)."""
    if pd is None or df is None or not isinstance(df, pd.DataFrame) or df.empty:
        return []
    d = df.reset_index()
    d.columns = [str(c) for c in d.columns]
    return [{k: clean(x) for k, x in row.items()} for row in d.to_dict(orient="records")]


def num(x):
    try:
        f = float(x)
        return None if (math.isnan(f) or math.isinf(f)) else f
    except Exception:
        return None

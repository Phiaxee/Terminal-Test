#!/bin/bash
# Pusula Terminal başlatıcı (macOS). Çift tıklayın; ilk açılışta kurulum 1-2 dakika sürer.
cd "$(dirname "$0")" || exit 1
PORT=$(python3 -c "import json;print(json.load(open('config.json')).get('port',8765))" 2>/dev/null || echo 8765)

# Zaten çalışıyorsa yalnızca tarayıcıyı aç
if curl -s -m 2 "http://127.0.0.1:$PORT/api/config" >/dev/null 2>&1; then
  open "http://127.0.0.1:$PORT"; exit 0
fi

PY=""
for c in python3.12 python3.11 python3.13 python3.10 python3; do
  if command -v "$c" >/dev/null 2>&1; then PY="$c"; break; fi
done
if [ -z "$PY" ]; then
  echo "Python 3 bulunamadı. https://www.python.org/downloads/ adresinden kurup tekrar deneyin."
  read -n 1 -s -r -p "Kapatmak için bir tuşa basın"; exit 1
fi

if [ ! -d .venv ]; then
  echo "İlk kurulum: Python ortamı hazırlanıyor…"
  "$PY" -m venv .venv || { echo "venv oluşturulamadı"; exit 1; }
fi
source .venv/bin/activate

# Bağımlılıkları ilk açılışta kur, sonra haftada bir güncelle (Yahoo değişikliklerine uyum için)
STAMP=.venv/.kurulum
if [ ! -f "$STAMP" ] || [ requirements.txt -nt "$STAMP" ] || [ -n "$(find "$STAMP" -mtime +7 2>/dev/null)" ]; then
  echo "Bağımlılıklar kuruluyor / güncelleniyor…"
  python -m pip install -q --upgrade pip
  python -m pip install -q -U -r requirements.txt && touch "$STAMP"
fi

python server.py

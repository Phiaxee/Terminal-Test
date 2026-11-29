# Pusula Terminal

Komut satırıyla yönetilen, çok pencereli, kendi bilgisayarınızda çalışan finans terminali. Bütün veriler ücretsiz ve API anahtarı gerektirmeyen kaynaklardan sürekli yenilenir.

## Başlatma (macOS)

1. Klasördeki **Pusula Terminal.command** dosyasına çift tıklayın.
   - macOS "tanımlanamayan geliştirici" uyarısı verirse: dosyaya sağ tıklayın → **Aç** → **Aç**.
   - Ya da Terminal'de: `cd` ile bu klasöre gelip `bash "Pusula Terminal.command"`
2. İlk açılışta Python ortamı kurulur (1–2 dk). Ardından tarayıcıda `http://127.0.0.1:8765` açılır.
3. Kapatmak için Terminal penceresinde `Ctrl+C`.

Gereken tek şey Python 3.10 veya üstü (python.org'dan). Bağımlılıklar haftada bir otomatik güncellenir.

## Komutlar

| Komut | Ne yapar |
|---|---|
| `AAPL DES` | Şirket özeti: canlı fiyat, gün içi grafik, değerleme, marjlar, analist görüşü, hedef fiyat, önemli tarihler, HBK tahminleri |
| `AAPL G` | Fiyat grafiği (mum/çizgi/alan, 1 gün–tüm geçmiş, hacim, SMA 50/200), son mum canlı |
| `MSFT FA` | Gelir tablosu, bilanço, nakit akışı; yıllık/çeyreklik; her dönem ilgili 10-K/10-Q'ya bağlı |
| `NVDA CF` | SEC EDGAR dosyalamaları; filtrele, ara, terminal içinde oku |
| `AAPL N` / `N` | Şirket haberleri + SEC 8-K bildirimleri / piyasa haber akışı |
| `AAPL ANR` | Analist dağılımı, hedef fiyat aralığı, not değişiklikleri |
| `AAPL EE` | HBK ve gelir tahminleri, tahmin eğilimi, kazanç sürprizleri |
| `HMS AAPL MSFT NVDA` | Karşılaştırmalı performans |
| `QM [liste]` | İzleme listeleri (liste başına 400 sembol, toplu ekleme) |
| `WEI` | Dünya endeksleri (YB getirisiyle, sıralı) |
| `GLCO` | Emtia, endeks ve faiz vadelileri |
| `FXC` | Döviz çapraz kur matrisi |
| `CRYPTO` | Kripto, Binance WebSocket ile anlık |
| `MOST` | ABD en aktif / yükselen / düşen |
| `GC` | ABD Hazine getiri eğrisi (1 hafta/1 ay/1 yıl önceyle) |
| `ECO` / `ECO UNRATE` | Makro gösterge paneli / herhangi bir FRED serisi |
| `PN [liste]` | Bir izleme listesinin tüm haberleri |
| `AYAR` | Tasarım ve ayarlar penceresi (⚙) |
| `DUZEN [ad]` | Kayıtlı pencere düzenini açar |
| `TILE`, `CLR`, `VARSAYILAN`, `HELP` | Döşe, temizle, varsayılan düzen, yardım (F1) |

Yalnızca sembol yazmak DES açar. Birden çok sembol yazmak HMS açar. Shift+Enter komutu etkin pencereye yükler. ⛓ düğmesi pencereyi aktif menkule bağlar: izleme listesinde bir satıra tıklayınca bağlı pencerelerin hepsi o sembole geçer.

Sembol biçimleri: `AAPL`, `BRK-B`, `THYAO.IS`, `^GSPC`, `XU100.IS`, `USDTRY=X`, `GC=F`, `BTC-USD`, `VOD.L`, `SAP.DE`.

## Tasarım ve ayarlar (AYAR)

Üst bardaki ⚙ düğmesi ya da `AYAR` komutu. Kod düzenlemeden her şeyi değiştirirsiniz:

- **Görünüm**: 6 hazır tema (Pusula koyu, Gece mavisi, Kehribar, Grafit, Açık, Yüksek kontrast), 21 rengin her biri ayrı ayrı, yükseliş/düşüş renkleri (renk körü dostu mavi/turuncu dahil), yazı tipleri, yazı boyutu, satır aralığı, köşe yuvarlaklığı. Değişiklik anında görünür; **Kaydet** ile kalıcı olur, kaydetmeden kapatırsanız geri alınır.
- **Veri ve içerik**: üst şerit, panolar (yeni pano ekleyince kendi komutu olur, ör. `TRK`), döviz ve kripto listeleri, FRED makro serileri, haber kaynakları. ▶ ile seri ve akışlar kaydetmeden denenir. Kayıt `config.json`'a yazılır; önceki hâli `config.backup.json` olarak saklanır.
- **Düzenler**: açık pencereleri bir adla saklayın, `DUZEN ad` ile geri açın.
- **Makrolar**: `;` ile ayrılmış komut dizileri, ör. `SABAH` → `CLR; WEI; QM BIST; N; GC; TILE`. Adını yazınca çalışır.
- **Tümünü dışa / içe aktar**: tema, düzenler, makrolar ve izleme listeleri tek JSON dosyasında; başka bir bilgisayara taşımak ya da yedeklemek için.

## Ekran alıntısı ve sesli not

Her pencerenin başlığındaki kamera düğmesi (ya da `NOT` komutu) o pencerenin görüntüsünü alır ve bir not penceresi açar:

- **Sesli not**: "Kaydı başlat" ile konuşun, "Durdur" ile bitirin. Kayıt WAV olarak kaydedilir; Mac'teki her programda açılır.
- **Yazıya dökme**: varsayılan yöntem "Bu Mac'te (Whisper)". Kaydı durdurunca ses bilgisayarınızda yazıya dökülür; her tarayıcıda çalışır ve ses dışarı gönderilmez. İlk kullanımda konuşma modeli bir kez indirilir (önerilen "small" ~460 MB). Model AYAR → Veri ve içerik → Genel'den değiştirilir. İkinci yöntem "Tarayıcıda, canlı": yalnızca Chrome'da çalışır ve sesi Google'a gönderir. Metni her zaman düzeltebilir ya da elle yazabilirsiniz.
- **Kaydetme**: "Klasör seç…" Mac'in kendi klasör seçme penceresini açar. Seçilen klasöre PNG, WAV ve hepsini bir arada gösteren bir Markdown notu yazılır. İsterseniz her not ayrı bir alt klasöre gider. Son seçtiğiniz klasör hatırlanır.
- `Cmd+Enter` kaydeder, `Esc` kapatır (kaydedilmemiş not varsa iki kez basmanız gerekir).
- İlk kayıtta tarayıcı mikrofon izni ister. Masaüstü ya da Belgeler gibi korunan bir klasöre yazarken macOS, Terminal için izin isteyebilir.

## Veri kaynakları

| Kaynak | Kapsam | Not |
|---|---|---|
| Yahoo Finance (yfinance) | Fiyat, grafik, profil, finansallar, analist, tahmin, haber, tarama | ABD hisseleri gerçek zamanlıya yakın; BIST ve bazı borsalar 15 dk gecikmeli olabilir (her satırda gösterilir) |
| SEC EDGAR | Dosyalamalar ve belgeler | Resmî kaynak |
| FRED | Getiri eğrisi, makro seriler | Günlük/aylık resmî seriler |
| Binance kamu verisi | Kripto | WebSocket ile anlık |
| RSS | CNBC, MarketWatch, Yahoo, Google Haberler, Fed, ECB, SEC 8-K, AA Ekonomi, Bloomberg HT | `config.json` içinden eklenip çıkarılabilir |

Durum çubuğundaki noktalar her kaynağın son durumunu gösterir.

## Ayarlar (`config.json`)

- `sec_user_agent`: SEC, isteklerde bir iletişim adresi ister. Buraya kendi e-postanızı yazın.
- `fred_api_key` (isteğe bağlı): ücretsiz FRED anahtarı (fredaccount.stlouisfed.org/apikeys). Girilirse makro veriler resmî API'den, daha hızlı ve kesintisiz gelir. AYAR → Veri ve içerik → Genel'den de girilebilir. Makro veriler `data/cache` klasöründe saklanır; FRED'e ulaşılamazsa son kopya gösterilir.
- `quote_refresh_seconds`: fiyat yenileme aralığı (varsayılan 5 sn).
- `tape`, `boards`, `watchlists`, `eco_series`, `news_feeds`, `crypto`: üst şerit, panolar, ilk izleme listeleri, makro seriler, haber akışları, kripto listesi.

İzleme listeleri ve pencere düzeni `data/state.json` dosyasına kaydedilir.

## Bilinmesi gerekenler

- Yahoo verisi resmî bir API değildir; Yahoo zaman zaman biçim değiştirir. Başlatıcı yfinance'i haftada bir güncelleyerek buna uyum sağlar. Bir şey bozulursa önce terminali kapatıp yeniden açın.
- Veriler kişisel kullanım içindir; ticari yeniden dağıtım kaynakların kullanım koşullarına tabidir.
- Deneme modu (internet olmadan arayüzü görmek için): `PUSULA_MOCK=1 python server.py`

## Üçüncü taraf bileşenler

| Bileşen | Kullanım | Lisans |
|---|---|---|
| [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) | Fiyat ve seri grafikleri | Apache 2.0 (`static/vendor/LICENSE-lightweight-charts.txt`) |
| [modern-screenshot](https://github.com/qq15725/modern-screenshot) | Pencere ekran alıntısı | MIT (`static/vendor/LICENSE-modern-screenshot.txt`) |
| [yfinance](https://github.com/ranaroussi/yfinance), [FastAPI](https://fastapi.tiangolo.com), [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Veri, sunucu, yazıya dökme | Apache 2.0 / MIT (pip ile kurulur) |

Veriler Yahoo Finance, SEC EDGAR, FRED, Binance ve RSS akışlarından gelir; her kaynağın kendi kullanım koşulları geçerlidir. Bu proje kişisel kullanım içindir.

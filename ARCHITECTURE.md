# Aurora — Sistem Mimarisi (v2.4.0)

**Aurora**, yerel öncelikli (*local-first*) çalışan, Obsidian uyumlu Markdown kasasına (`AuroraKasa/`) sahip, Windows için yerelleştirilmiş çerçevesiz masaüstü (`.exe`) ve web tabanlı kişisel planlama uygulamasıdır.

---

## 1. Genel Mimari ve Çalışma Modları

Aurora tek bir kod tabanıyla iki modda çalışır:

1. **Masaüstü Modu (`desktop_app.py` / `Aurora.exe`):**
   - Arka planda yerel `ThreadingHTTPServer` sunucusunu boş bir portta (varsayılan `127.0.0.1:8000`) başlatır.
   - Arayüzü Windows **Edge WebView2** (`pywebview`, `frameless=True`) penceresinde açar.
   - Oturuma özel rastgele bir `DESKTOP_TOKEN` üretilir; yalnızca bu token/çerez (`aurora_desktop`) ile gelen isteklere `desktop.css` ve `desktop.js` enjekte edilir. Böylece `Aurora.exe` arka planda açıkken tarayıcıdan `http://127.0.0.1:8000` açıldığında saf web arayüzü yüklenir.
2. **Web Modu (`python server.py`):**
   - Masaüstü köprüsü olmadan doğrudan tarayıcı üzerinden `http://localhost:8000` adresinde çalışır.

### Katmanlı Yapı

* **Sunum Katmanı (Frontend — Vanilla HTML/CSS/JS):** Harici JS framework veya bundler olmadan hızlı açılış ve düşük bellek kullanımı sağlar (`index.html`, `style.css`, `app.js`, `ai.js`, `holidays.js`, `picker.js`, `seasonal.css`, `seasonal.js`).
* **Masaüstü Köprü Katmanı (`desktop.js`, `desktop.css` ↔ `window.pywebview.api`):** Özel başlık çubuğu, alt durum çubuğu, Odak Stüdyosu (Pomodoro + WebAudio ortam sesleri + Zen), Akıllı Çekmece, Akıllı Pano şeridi ve GitHub güncelleyici arayüzü.
* **Yerel Sunucu ve İş Mantığı (`server.py`):** REST API, SQLite veri katmanı, NVIDIA NIM AI vekili (*proxy*), iki yönlü Obsidian Markdown eşitleyici ve Akıllı Çekmece sınıflandırıcısı.
* **Windows Native Katmanı (`desktop_app.py`):** 64-bit Win32 API (`ctypes`), DWM Windows 11 görsel uyumu, sistem tepsisi (`pystray`), global kısayollar, otomatik bellek yönetimi ve SHA-256 doğrulamalı güncelleyici.

---

## 2. Dizin ve Dosya Haritası

```text
aurora/
├── desktop_app.py      # PyWebView masaüstü kabuğu, Win32 pencere/kısayol/tepsi/güncelleyici
├── server.py           # Yerel HTTP sunucusu, REST API, SQLite, AI proxy, AuroraKasa motoru
├── index.html          # Uygulama iskeleti ve görünümler (Ana Sayfa, Takvim, Notlar, Tatil, Görsel AI, Ayarlar)
├── app.js              # DataStore, Router, ViewScheduler, Türkçe tarih/saat ayrıştırıcı, Vision & Komut Paleti
├── ai.js               # Günlük AI önerileri ve AI plan oluşturma istemcisi
├── holidays.js         # Resmi tatil ve köprü izin hesaplama motoru
├── picker.js           # Özel pastel tarih/saat seçici
├── desktop.js          # Masaüstü başlık/durum çubuğu, Odak Stüdyosu, Akıllı Çekmece, GitHub güncelleyici UI
├── desktop.css         # Masaüstü kabuğu, çekmece, Zen ve uyku modu stilleri
├── seasonal.js         # Kuzey ışıkları, kış/yılbaşı atmosferi ve AI sohbet maskotu
├── seasonal.css        # Mevsimsel efekt ve maskot stilleri
├── style.css           # Temel açık/koyu tema tasarım sistemi
├── aurora-logo.png     # Uygulama içi logo ve web favicon
├── aurora-logo.ico     # Windows .exe, görev çubuğu, Alt+Tab ve sistem tepsisi simgesi
├── build_exe.bat       # İzole .venv_build ile tek dosya (PyInstaller --onefile) derleyici
├── LICENSE             # MIT Lisansı
└── .gitignore          # Kişisel verileri, gizli anahtarları ve derleme çıktılarını hariç tutar
```

---

## 3. Veri Depolama ve Güvenlik (`AuroraKasa/`)

Tüm kişisel veriler ve gizli anahtarlar kaynak koddan tamamen ayrı olarak, çalışma dizininin (veya `Aurora.exe`'nin) yanındaki **`AuroraKasa/`** klasöründe saklanır. Bu klasör `.gitignore` ile sürüm kontrolünden tamamen dışlanmıştır.

```text
AuroraKasa/
├── BeniOku.md                 # Kasa kullanım rehberi
├── Etkinlikler/               # Takvim etkinlikleri (YAML frontmatter + Markdown .md)
├── Notlar/                    # Not kayıtları (.md)
├── Cekmece/
│   ├── Linkler.md             # Tarih gruplu link arşivi
│   ├── Metinler.md            # Tarih gruplu metin arşivi
│   ├── Gorseller.md           # Görsel arşivi (![[Gorseller/...]] Obsidian bağlantılı)
│   └── Gorseller/             # Yapıştırılan/eklenen ham görseller
├── Karalama.md                # Kalıcı hızlı karalama defteri
├── Yedekler/                  # Otomatik günlük SQLite yedekleri (son 7 gün)
└── .aurora/
    ├── planner.db             # SQLite veritabanı (WAL modu; settings, items, habit_profile, ai_cache)
    ├── secrets.json           # NVIDIA API anahtarı (SQLite'tan ve dışa aktarımlardan izole)
    ├── drawer.json            # Akıllı Çekmece üstveri ve arama indeksi
    ├── desktop_config.json    # Pencere boyutu, opaklık, kısayol tercihleri, odak istatistikleri, GitHub repo
    └── .aurora_desktop.port   # Tek örnek (single-instance) uyandırma port kilidi
```

### Güvenlik ve Gizlilik İlkeleri
* **Gizli Anahtar İzolasyonu:** `nvidiaApiKey` hiçbir zaman SQLite veritabanına veya standart JSON yedeğine (`/api/export`) yazılmaz; yalnızca `AuroraKasa/.aurora/secrets.json` (veya ortam değişkeni `NVIDIA_API_KEY`) üzerinden okunur.
* **Eski Veri Göçü:** Önceki sürümlerden kök dizinde kalan `planner.db`, `desktop_config.json` veya veritabanı içindeki API anahtarları açılışta otomatik olarak `AuroraKasa/.aurora/` altına taşınır.
* **İki Yönlü Obsidian Eşitleme (`sync_vault_with_db`):** Uygulama içinde yapılan ekleme/güncelleme işlemleri anlık olarak `.md` dosyalarına yansıtılır. Obsidian veya başka bir editörde yapılan değişiklikler açılışta veya **Kasayı Eşitle** ile güvenli biçimde SQLite'a geri alınır.
* **Dosya Erişim Koruması:** HTTP sunucusu `.py`, `.db`, `.env` ve nokta ile başlayan gizli yollara doğrudan dış erişimi (`403`) engeller; yerel görsel servisi path-traversal korumalıdır.

---

## 4. REST API Uç Noktaları (`server.py`)

| Metod | Uç Nokta | İşlev |
| :--- | :--- | :--- |
| `GET` | `/api/state` | Kullanıcı ayarları, tüm kayıtlar, alışkanlık profili ve günlük AI önbelleği |
| `POST` | `/api/items` | Yeni etkinlik/not oluşturma + `AuroraKasa/` `.md` aynalama |
| `PUT` | `/api/items/<id>` | Kayıt güncelleme (tamamlama, tarih, öncelik vb.) |
| `DELETE` | `/api/items/<id>` | Kayıt silme |
| `PUT` | `/api/settings` | Profil/tema ayarları (`nvidiaApiKey` yalnızca `secrets.json`'a yazılır) |
| `PUT` | `/api/habit-profile` | Alışkanlık profili güncelleme |
| `GET` | `/api/drawer` | Akıllı Çekmece kayıtlarını (`Link`, `Görsel`, `Metin`) listeleme |
| `POST` | `/api/drawer` | Otomatik sınıflandırmalı çekmece kaydı ekleme (URL platform + başlık çekme, görsel dosya kaydı, anahtar kelime çıkarımı) |
| `PUT` / `DELETE` | `/api/drawer/<id>` | Çekmece kaydı düzenleme veya silme (ilişkili görsel dosyasıyla birlikte) |
| `GET` | `/api/vault/image/<dosya>` | `AuroraKasa/Cekmece/Gorseller/` içindeki görselleri sunma |
| `POST` | `/api/vault/sync` | SQLite ↔ `AuroraKasa/` iki yönlü Markdown eşitleme |
| `GET` / `POST` | `/api/export`, `/api/import`, `/api/export/ics` | JSON yedek alma/geri yükleme ve RFC 5545 `.ics` takvim dışa aktarımı |
| `GET` / `POST` | `/api/ai/daily`, `/api/ai/plan`, `/api/ai/chat`, `/api/ai/vision`, `/api/ai/parse-quick`, `/api/ai/test` | NVIDIA NIM (`nvidia/nemotron-3.5-super-vl-120b-a12b`) entegrasyonu; anahtar yoksa yerel yedek (*fallback*) moduna düşer |
| `GET` / `POST` | `/api/desktop/wakeup` | Tek örnek koruması: ikinci kez açılan `Aurora.exe`'nin mevcut pencereyi öne getirmesi |

---

## 5. Masaüstü Native Özellikleri (`desktop_app.py` & `desktop.js`)

* **Win32 Pencere Motoru:** Çerçevesiz pencerede 8 yönlü kenar/köşe boyutlandırma, görev çubuğunu kapatmayan *Work-Area* tam ekran, tam ekrandan aşağı sürükleyerek orantılı küçültme, **Aero Snap** (üst/sol/sağ kenar yapışma) ve pencere şeffaflığı (*Ghost Mode*, `%65–%100`).
* **Akıllı Çekmece (`Link` / `Görsel` / `Metin`):** `Ctrl+V`, sürükle-bırak veya Win32 `SendInput` ile açılan **Windows Pano Geçmişi (`Win+V`)** üzerinden gelen içerikleri otomatik sınıflandırır, tarihe göre gruplar ve Türkçe karakter duyarsız anahtar kelime araması sunar.
* **Odak Stüdyosu:** Görev bağlanabilen Pomodoro sayacı, harici ses dosyası gerektirmeyen 4 çevrimdışı WebAudio ortam sesi (*Yağmur, Rüzgar, Kafe, Nabız*) ve tam ekran **Zen Odak Perdesi**.
* **Global Kısayollar:** `Ctrl+Alt+A` (Göster/Gizle), `Ctrl+Alt+N` (Hızlı Plan), `Ctrl+Alt+D` (Akıllı Çekmece), `Ctrl+Alt+S` (Ekran Tara → Görsel AI).
* **Temiz Kapanış ve Tek Örnek:** Üstteki `✕` pencereyi sistem tepsisine indirir; `Alt+F4` tüm arka plan iş parçacıklarını, tepsi ikonunu ve HTTP sunucusunu kilitlenmeden kapatıp SQLite `WAL checkpoint` alarak çıkar.

---

## 6. Performans ve Kaynak Optimizasyonu

* **Arka Plan Uyku Modu (`html.desktop-sleeping`):** Pencere odak kaybettiğinde, simge durumuna indiğinde veya tepsiye gizlendiğinde CSS animasyonları, kar yağışı `requestAnimationFrame` döngüsü (masaüstünde 24 FPS) ve saat DOM güncellemeleri duraklatılır.
* **Otomatik Bellek Koruyucu:** Arka plan iş parçacığı bellek kullanımı `180 MB` eşiğine çıktığında, 15 dakikalık periyotlarda veya pencere küçültüldüğünde Win32 `SetProcessWorkingSetSize` + SQLite `PRAGMA wal_checkpoint(PASSIVE)` ile kullanılmayan belleği sessizce işletim sistemine iade eder.
* **O(1) Akıllı Pano Takibi:** Panoyu sürekli okumak yerine yalnızca Win32 `GetClipboardSequenceNumber` değiştiğinde metni inceler.
* **Tembel Görünüm Çizimi (`ViewScheduler`):** Yalnızca aktif sekme DOM üzerinde güncellenir; diğer sekmeler kirli (*dirty*) işaretlenip geçildiğinde çizilir.

---

## 7. Derleme ve GitHub Otomatik Güncelleme (SHA-256)

* **Paketleme (`build_exe.bat`):** `.venv_build` izole ortamında PyInstaller (`--onefile --noconsole`) ile Python'dan bağımsız tek dosya `dist\Aurora.exe` üretir; tüm statik dosyalar ve `aurora-logo.ico` paket içine gömülür.
* **Güncelleme Akışı (`check_for_updates` → `apply_update`):**
  1. GitHub API (`releases/latest`) üzerinden en son sürüm etiketi (`tag_name`) mevcut `APP_VERSION` (`2.4.0`) ile semantik olarak karşılaştırılır.
  2. İndirilen `.exe` (veya `.zip` içindeki `.exe`) dosyasının `MZ` başlığı ve Release'de `SHA256SUMS.txt` / açıklama özeti varsa **SHA-256 bütünlüğü** doğrulanır; uyuşmazlıkta işlem iptal edilir.
  3. Geçici bir arka plan `.bat` betiği mevcut sürecin kapanmasını bekler, eski `.exe`'yi yedekleyerek yenisiyle değiştirir ve güncel `Aurora.exe`'yi otomatik başlatır.

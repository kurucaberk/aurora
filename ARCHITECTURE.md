# Aurora v3.0 — Teknik Mimari Dokümanı

Aurora v3.0; sıfır frontend framework'ü (**vanilla HTML/CSS/JS**), tak-çıkar bir istemci API katmanı (`AuroraApi`), sunucusuz bir statik web demosu (`site/`) ve yerel **Rust + Tauri 2** masaüstü çekirdeği (`src-tauri/`) üzerine kuruludur.

---

## 1. Dizin Mimarisi

```text
aurora/
├── ui/                             # Ortak arayüz (Web Demo & Desktop paylaşır)
│   ├── index.html                  # Ortak görünüm iskeleti
│   ├── api/
│   │   ├── client.js               # Tek AuroraApi cephesi + iç olay verici (events)
│   │   └── tauri-adapter.js        # 65 Tauri invoke komutu + 9 backend olayı
│   ├── css/
│   │   ├── base.css                # Tema değişkenleri, sıfırlama, kenar çubuğu, ana sayfa
│   │   ├── views.css               # Aylık takvim, notlar, ayarlar
│   │   ├── overlays.css            # Tatiller, tarih/saat seçici, AI kartları, Vision
│   │   ├── responsive.css          # Komut paleti, mobil/tablet düzeni, perf-lite
│   │   ├── seasonal.css            # Sürekli kuzey ışıkları, kış atmosferi, sohbet maskotu
│   │   ├── components.css          # Öncelik rozetleri, ambient şerit, sabit model, toggle'lar
│   │   ├── timeline.css            # 24 saatlik Günlük Akış, çakışma şeridi, çoklu saat seçimi
│   │   └── ai-hub.css              # Birleşik Aurora AI Hub ve kişiselleştirme çekmecesi
│   └── js/
│       ├── utils.js                # DateUtils, TextUtils, DateTimeParser, Toast, VoiceInput
│       ├── store.js                # Reaktif DataStore (yalnızca AuroraApi ile konuşur)
│       ├── router.js               # Router, ThemeManager, PerfManager, ViewScheduler, Clock, CmdPalette
│       ├── ai.js                   # AIEngine (Günlük öneri, AI ile Planla, alışkanlık senkronu)
│       ├── holidays.js             # 2026–2035 Türkiye resmi/dini tatil & köprü izin motoru
│       ├── picker.js               # Kütüphanesiz pastel tarih & 24 saat seçici
│       ├── seasonal.js             # Kuzey ışıkları, kar canvas'ı ve çam çelengi
│       ├── chat-widget.js          # Yüzen AI sohbet maskotu
│       ├── bootstrap.js            # DOMContentLoaded başlatıcısı ve DataStore abonelikleri
│       └── views/
│           ├── home.js             # HomeView + DailyAiActionEnhancer
│           ├── notes.js            # NotesView (arama, çoklu filtre, sıralama, tarihi geçmişler)
│           ├── calendar.js         # Aylık takvim, gün detayı, form ve akıllı kontroller
│           ├── calendar-timeline.js# 24 saatlik Günlük Akış, sürükle-bırak saatleme, sınav haftası
│           ├── settings.js         # SettingsView + AiSettingsEnhancer (sabit kopyalanabilir model)
│           ├── vision.js           # 5 görselli Vision AI yükleme kuyruğu ve düzenleme
│           └── ai-hub.js           # AuroraAiHub, AiProfileManager, AmbientAiManager
├── desktop/                        # Yalnızca masaüstüne özel kabuk (Web Demo'ya girmez)
│   ├── index.html                  # Tauri giriş noktası (build.rs tarafından dist-desktop'a kopyalanır)
│   ├── shell.css / focus.css / drawer.css
│   ├── core.js                     # Paylaşılan masaüstü bağlamı (__AURORA_DESKTOP_CTX__), platform tespiti
│   ├── focus.js                    # Pomodoro, çevrimdışı WebAudio ortam sesleri, Zen Modu
│   ├── drawer.js                   # Akıllı Çekmece (link/görsel/metin, Karalama Defteri, sabitlenmiş dosyalar)
│   └── shell.js                    # Başlık çubuğu, alt durum çubuğu, güncelleyici, kısayollar, macOS izin akışı
├── site/                           # GitHub Pages için sunucusuz tanıtım + demo
│   ├── index.html / landing.css / landing.js
│   ├── demo.html                   # ui/ katmanını demo-adapter ile açan statik giriş
│   ├── demo-data.js                # Bugüne göre dinamik üretilen örnek veri seti
│   ├── demo-adapter.js             # localStorage + hazır Türkçe AI yanıtlı AuroraApi adaptörü
│   └── demo-ui.css / demo-ui.js    # Demo üst şeridi ve API anahtarsız Ayarlar bilgisi
└── src-tauri/                      # Rust + Tauri 2 masaüstü çekirdeği
    ├── Cargo.toml                  # Bağımlılıklar (tauri 2, rusqlite bundled+backup, reqwest, keyring)
    ├── build.rs                    # ui/ + desktop/ -> dist-desktop/ aşamalama betiği
    ├── tauri.conf.json             # Windows taşınabilir yapılandırması (decorations: false, bundle: false)
    ├── tauri.macos.conf.json       # macOS overlay başlık çubuğu + Universal .dmg paketi
    ├── capabilities/default.json   # Tauri 2 izin tanımı
    └── src/
        ├── main.rs / lib.rs        # Tauri Builder, aurora-vault protokolü, tepsi/menü çubuğu, kısayollar
        ├── commands.rs             # 65 #[tauri::command] IPC uç noktası
        ├── models.rs               # Serde camelCase veri modelleri ve Türkçe yardımcılar
        ├── paths.rs                # AuroraKasa yol çözümleyici (Win: exe yanı, macOS: ~/Documents)
        ├── db.rs                   # SQLite WAL veritabanı, CRUD, sohbet geçmişi, JSON/ICS, yedekleme
        ├── vault.rs                # Obsidian uyumlu çift yönlü Markdown YAML eşitleme
        ├── drawer.rs               # Çekmece deposu, görsel doğrulama ve Markdown indeks ihracı
        ├── schedule.rs             # Çakışma/tekrar analizi, sınav haftası, 15 dk nefes paylı auto-slot
        ├── ai.rs                   # Hız sınırlı NVIDIA NIM istemcisi + yerel fallback
        ├── secrets.rs              # OS keyring + eski Windows DPAPI anahtar göçü
        ├── updater.rs              # GitHub Releases denetimi, SHA256SUMS.txt doğrulama, atomik değişim
        └── platform/
            ├── mod.rs              # Ortak pano/PNG yardımcıları ve platform yönlendirmesi
            ├── windows.rs          # Win32 DPAPI, DWM koyu mod, şeffaflık, 8 kenar boyutlandırma, Win+V, GDI
            └── macos.rs            # Native tema, LaunchAgents, CGPreflightScreenCaptureAccess, screencapture
```

---

## 2. `AuroraApi` Adaptör Mimarisi

`ui/js/` ve `desktop/` altındaki hiçbir modül doğrudan `fetch`, `window.__TAURI__` veya `window.__AURORA_PRELOAD__` çağırmaz; tüm veri ve sistem erişimi `ui/api/client.js` üzerinden akar:

| Çalışma Ortamı | Aktif Backend Adaptörü | Aktif Masaüstü Köprüsü | Kalıcılık |
|---|---|---|---|
| **Tauri 2 Masaüstü (Win/macOS)** | `ui/api/tauri-adapter.js` (`invoke`) | `ui/api/tauri-adapter.js` (`invoke` + `listen`) | SQLite WAL + `AuroraKasa/` + OS `keyring` |
| **Web Demo (GitHub Pages)** | `site/demo-adapter.js` | No-op (yüklenmez) | Tarayıcı `localStorage` (`auroraDemoState_v3`) |

---

## 3. Veri Sözleşmeleri (v2.x ile Geriye Dönük %100 Uyumlu)

### Klasör Yapısı (`AuroraKasa`)
* `Etkinlikler/*.md` — Tarihli etkinlikler (YAML frontmatter)
* `Notlar/*.md` — Not kayıtları (YAML frontmatter)
* `Cekmece/{Linkler.md, Metinler.md, Gorseller.md, Gorseller/*}` — Akıllı Çekmece arşivi
* `Karalama.md` — Hızlı karalama defteri
* `Yedekler/aurora-db-*.db` — Otomatik günlük sıcak SQLite yedekleri (en fazla 7 kopya)
* `.aurora/{planner.db, drawer.json, desktop_config.json, secrets.json}` — İç yapılandırma ve meta dosyaları

### SQLite Şeması (`planner.db`, WAL Modu)
1. `settings (key PRIMARY KEY, value)`
2. `items (id PRIMARY KEY, type, title, content, date, time, tags, source, updated_at, priority, completed, short_label, duration_min)`
3. `chat_sessions (id PRIMARY KEY, title, created_at, updated_at)`
4. `chat_messages (id PRIMARY KEY, session_id, role, content, actions_json, images_count, created_at)`
5. `habit_profile (key PRIMARY KEY, value)`
6. `ai_cache (cache_date PRIMARY KEY, payload)`

### Markdown Frontmatter Biçimi
```yaml
---
id: item_1734220000000
tur: etkinlik
baslik: "Proje Sunumu"
tarih: 2026-12-18
saat: "14:00"
onem: 3
tamamlandi: false
etiketler:
  - "proje"
guncellendi: "2026-12-15T18:00:00.000Z"
---
```

---

## 4. Güvenlik ve Gizlilik Modeli

* **Yerel HTTP Sunucusu Yok:** Tauri 2 masaüstü uygulaması hiçbir TCP portu açmaz; ön yüz ile Rust çekirdeği yalnızca Tauri IPC (`invoke`) ve özel `aurora-vault` URI protokolü üzerinden haberleşir.
* **API Anahtarı Saklama (`keyring`):** NVIDIA NIM anahtarı Windows Credential Manager / macOS Keychain içinde tutulur; eski v2.x `dpapi:<base64>` anahtarları ilk açılışta otomatik taşınıp `secrets.json` içinden silinir. Web Demo hiçbir API anahtarı almaz.
* **CSP Politikası:** Harici kaynak olarak yalnızca Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`) izinlidir; tüm veriler yerel IPC üzerinden işlenir.
* **Güncelleme Doğrulaması:** Yalnızca `https://github.com` ve `*.githubusercontent.com` kaynakları kabul edilir; indirilen ikili dosya `SHA256SUMS.txt` ile doğrulanmadan uygulanmaz.

---

## 5. CI/CD İş Akışları (`.github/workflows/`)

* **`pages.yml`:** `main` dalında `site/**` veya `ui/**` değiştiğinde `_site/` klasörünü (`desktop/` ve `src-tauri/` hariç) derleyip GitHub Pages'e yayınlar.
* **`release.yml`:** Yalnızca `v*` sürüm etiketlerinde (`git tag v3.0.0 && git push origin v3.0.0`) tetiklenir. Etiket ile `src-tauri/Cargo.toml` sürümünü doğrular; paralel olarak Windows (`Aurora.exe` — kurulumsuz taşınabilir, setup exe yok) ve macOS (`Aurora-universal.dmg` — arm64 + x86_64) derler, tek bir `SHA256SUMS.txt` üretir ve GitHub Release olarak yayınlar.

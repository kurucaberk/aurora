# Aurora — Kişisel Planlama, Takvim ve Yerel AI (v3.0)

Aurora; **24 saatlik Günlük Akış**, Türkçe doğal dil girişli not/etkinlik yönetimi, Türkiye resmi tatil ve köprü izin motoru, **Obsidian uyumlu `AuroraKasa`** ve isteğe bağlı **NVIDIA NIM** yapay zekâ asistanını tek bir sakin masaüstü uygulamasında birleştirir.

v3.0 itibarıyla masaüstü çekirdeği **Rust + Tauri 2** üzerine taşınmış, Web sürümü ise tamamen sunucusuz bir **tanıtım + etkileşimli demo** olarak ayrılmıştır.

## Canlı Web Demo & İndirme

* **Canlı Demo (Sunucusuz):** [GitHub Pages — Aurora Demo](https://kurucaberk.github.io/aurora/)
  * Tarayıcı içi `localStorage` ile anında çalışır; harici sunucu ve API anahtarı gerektirmez.
* **Windows (64-bit):** [GitHub Releases](https://github.com/kurucaberk/aurora/releases/latest) üzerinden **`Aurora.exe`** dosyasını indirip doğrudan çalıştırın (kurulum gerekmez).
* **macOS (Apple Silicon & Intel Universal):** [GitHub Releases](https://github.com/kurucaberk/aurora/releases/latest) üzerinden **`Aurora-universal.dmg`** dosyasını açıp Aurora'yı Uygulamalar klasörüne sürükleyin.
* Tüm sürümler **`SHA256SUMS.txt`** doğrulama özetiyle yayınlanır. Windows'ta v2.7.5'ten v3.0'a uygulama içi otomatik güncelleme desteklenir.

## Öne Çıkan Özellikler

* **Takvim & 24 Saatlik Günlük Akış:** Aylık görünüm ile saatlik zaman çizelgesi arasında anında geçiş; blokları sürükleyerek 15 dk adımlarla yeniden saatleme, `Shift+Tıkla`/sürükle ile çoklu saat seçimi, çakışma tespiti, 15 dk nefes paylı **Uygun Saate Yerleştir** ve tek tıkla **Çakışmaları Çöz**.
* **Türkçe Doğal Dil Planlayıcı:** *"Haftaya perşembe 14:30 proje teslimi"* gibi cümlelerden tarih, saat ve öncelik otomatik ayrıştırılır.
* **Türkiye Resmi Tatil & Köprü İzin Motoru:** 2026–2035 resmi ve dini bayramlarını hesaplar; öğrencilerin sınav haftalarını, çalışanların sabit/vardiyalı izin günlerini gözetir.
* **Birleşik Aurora AI & Görsel Analiz:** Kendi ücretsiz [build.nvidia.com](https://build.nvidia.com) API anahtarınızla (yerel OS keyring kasasında saklanır) kalıcı sohbet oturumları, 5 görsele kadar bilet/ders programı tarama, not düzenleme ve kişiselleştirme.
* **Obsidian Uyumlu `AuroraKasa`:** Tüm kayıtlar hem **SQLite (WAL)** veritabanında hem de YAML frontmatter'lı Markdown (`.md`) dosyaları olarak tutulur; `.ics` (RFC 5545) ve JSON içe/dışa aktarma dahildir.
* **Masaüstü Verimlilik Araçları:** Pomodoro + çevrimdışı ortam sesleri + Zen Modu, **Akıllı Çekmece** (link/görsel/metin arşivi + Karalama Defteri + sabitlenmiş dosya/klasörler), akıllı pano algılayıcı ve sistem tepsisi / macOS menü çubuğu.

## Kısayollar

| İşlev | Windows | macOS |
|---|---|---|
| Hızlı Arama & Komut Paleti | `Ctrl + K` | `⌘ + K` |
| Sekmeler Arası Geçiş | `Alt + 1..6` | `⌥ + 1..6` |
| Açık / Koyu Tema | `Alt + T` | `⌥ + T` |
| Aurora Göster / Gizle (Global) | `Ctrl + Alt + A` | `⌘ + ⌥ + A` |
| Anında Hızlı Plan (Global) | `Ctrl + Alt + N` | `⌘ + ⌥ + N` |
| Akıllı Çekmeceyi Aç (Global) | `Ctrl + Alt + D` | `⌘ + ⌥ + D` |
| Ekranı Tara → Görsel AI (Global) | `Ctrl + Alt + S` | `⌘ + ⌥ + S` |

## Veri Konumu (`AuroraKasa`)

* **Windows:** Taşınabilir — `Aurora.exe` ile aynı klasörde `AuroraKasa/`
* **macOS:** `~/Documents/AuroraKasa/`

> Windows'ta v2.x sürümlerinden geçişte `AuroraKasa/.aurora/secrets.json` içindeki DPAPI şifreli NVIDIA API anahtarı ilk açılışta otomatik çözülerek Windows Credential Manager (`keyring`) kasasına taşınır ve dosyadan temizlenir.

## Proje Yapısı

```text
ui/          Ortak vanilla HTML/CSS/JS arayüzü ve AuroraApi adaptör katmanı
desktop/     Yalnızca masaüstü uygulamasına özel kabuk (JS/CSS + Tauri giriş HTML)
src-tauri/   Rust + Tauri 2 masaüstü çekirdeği (SQLite, Vault, AI, platform/windows & macos)
site/        Tek sayfalık tanıtım sitesi ve sunucusuz localStorage demo adaptörü
```

Mimari ayrıntılar ve veri şemaları için [`ARCHITECTURE.md`](ARCHITECTURE.md) dosyasına bakabilirsiniz.

## Geliştirme & Derleme

### Gereksinimler
* **Rust** (`rustup` — 1.77+)
* **Windows:** Visual Studio Build Tools (*C++ ile masaüstü geliştirme*)
* **macOS:** Xcode Command Line Tools + `tauri-cli` (`cargo install tauri-cli --version "^2" --locked`)

### Yerel Derleme
* **Windows (kurulumsuz `dist/Aurora.exe`):**
  ```powershell
  .\build_tauri.bat
  ```
* **macOS (Universal `dist/Aurora-universal.dmg`):**
  ```bash
  chmod +x build_macos.sh
  ./build_macos.sh
  ```
* **Web Tanıtım & Demo (yerel önizleme):** Herhangi bir statik sunucu ile proje kökünü servis edin (ör. `npx serve .` veya VS Code Live Server) ve `/site/` adresini açın.

### Yeni Sürüm Yayınlama
GitHub Actions (`release.yml`) yalnızca `v*` sürüm etiketlerinde tetiklenir ve `src-tauri/Cargo.toml` sürümüyle eşleşmesini doğrular:

```bash
git tag v3.0.0
git push origin v3.0.0
```

Bu işlem Windows için `Aurora.exe`, macOS için `Aurora-universal.dmg` ve ikisinin özetini içeren `SHA256SUMS.txt` dosyasını otomatik olarak GitHub Releases üzerinde yayınlar.

## Lisans

[MIT](LICENSE)

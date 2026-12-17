# Aurora · Kişisel planlayıcı

Türkçe bir cümleden takvim kaydı oluşturun, çakışan saatleri görün ve notlarınızı kendi bilgisayarınızdaki **AuroraKasa** içinde saklayın. Windows ve macOS uygulaması Rust ve Tauri 2 kullanır. İsteğe bağlı AI özellikleri ilgili verileri NVIDIA NIM hizmetine gönderir.

[Web sitesi](https://kurucaberk.github.io/aurora-web/) · [Canlı demo](https://kurucaberk.github.io/aurora-web/demo/) · [Son kararlı sürüm](https://github.com/kurucaberk/aurora/releases/latest) · [SHA-256](https://github.com/kurucaberk/aurora/releases/latest/download/SHA256SUMS.txt)

![Aurora web demosunda aylık takvim ve gün ayrıntıları](https://kurucaberk.github.io/aurora-web/site/calendar-dark.jpg)

## İndirme ve kurulum

| Sistem | Son sürüm | Kurulum |
|---|---|---|
| Windows 10/11 · 64 bit (x64) | [Aurora.exe](https://github.com/kurucaberk/aurora/releases/latest/download/Aurora.exe) | Yazma izniniz olan bir klasöre kaydedip çalıştırın. [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) gerekir. |
| macOS 12 Monterey ve sonrası · Intel ve Apple Silicon | [Aurora-universal.dmg](https://github.com/kurucaberk/aurora/releases/latest/download/Aurora-universal.dmg) | Disk imajını açıp Aurora’yı **Uygulamalar** klasörüne sürükleyin. |

**Okul ve iş bilgisayarları** · Mac’te  → Bu Mac Hakkında bölümünden sürümü kontrol edin. macOS 11 ve daha eski sürümler desteklenmez. Kurum politikası uygulamayı engelliyorsa BT biriminden onaylı dağıtım isteyin. Kurulum gerektirmeyen [web demosu](https://kurucaberk.github.io/aurora-web/demo/) örnek veriler kullanır. Ortak bilgisayarlarda kişisel bilgi girmeyin.

## Güncelleme ve kaldırma

Uygulama içinden güncellemeyi başlattığınızda Windows, imzayı ve SHA-256 özetini kontrol edip çalışan Aurora kapandıktan sonra aynı konumdaki EXE’yi tek işlemle değiştirir. macOS’ta doğrulanmış disk imajını açınca Aurora’yı Uygulamalar’a sürükleyip **Değiştir** seçin. Arayüz ve program kodu birlikte yenilenir. İlk geçişi eski sürümün güncelleyicisi yönetir. Elle indiriyorsanız Windows’ta Aurora’yı tamamen kapatın ve yeni Aurora.exe dosyasını eskisinin üzerine kaydedin. Kasa aynı klasörde kalmalıdır. Uygulama yalnızca resmî kurucaberk/aurora sürümlerini yükler.

**Ayarlar → Aurora’yı kaldır → Kaldır…** ile geçerli uygulama kopyasını onayınızdan sonra çöp kutusuna taşıyabilirsiniz. Ayrı bir kaldırıcı indirmeniz gerekmez. Otomatik başlatma kaydı yalnızca bu kopyaya aitse kaldırılır. AuroraKasa, planlar, notlar, yedekler ve kayıtlı API anahtarları bilgisayarda kalır.

## Güncellemeden sonra otomatik temizlik

Ana pencere hazır olduktan sonra Aurora yalnızca tanıdığı güncelleme kalıntılarını temizler. Kayıtlı paket boyutu ve SHA-256 değeri denetlenir. Windows’ta uygulama klasöründeki eski Aurora kurulum kopyaları ve `AuroraKasa/.aurora/_update` içindeki eski güncelleyici dosyaları kapsanır. macOS’ta eski `Aurora-universal.dmg` indirmeleri kontrol edilir. Yeni güncellemeler özel önbelleğe alınır. Kurulum tamamlanmadan veya imaj bağlıyken silinmez. Bağlı imajı çıkardıktan sonra bir sonraki açılışta yeniden denenir.

Windows’ta eski Python kaynaklarından geçerken uygulama hem kendi klasörüne hem de `dist` içindeyse üst klasöre bakar. Git deposu olmayan bir Aurora 2 projesi saptarsa 2.4.0 ile 2.7.5 arasındaki resmî dosyalarla eşleşen kaynakları, bilinen Python önbelleklerini ve tanınan `.venv_build` ortamını bir kez listeler. Onay verirseniz bunları Geri Dönüşüm Kutusu’na taşır. Sanal ortam listelenirse içindeki tüm paketler de taşınır. `dist` ve iki konumdaki `AuroraKasa` klasörleri bu işlemin dışındadır.

Klasörler topluca silinmez. Kişisel kayıtlar, eski veritabanları, yedekler, anahtarlar ve tanınmayan dosyalar korunur.

## Paket doğrulama

**İmzasız paketler** tarayıcı, Windows SmartScreen ve macOS Gatekeeper uyarılarına yol açabilir. İmzalama bu uyarıları azaltır. Yeni bir yayıncı veya sürüm yine de itibar uyarısı alabilir.

Dosyayı yalnızca resmi sürüm sayfasından indirin. Aynı sürümün `SHA256SUMS.txt` dosyasıyla karşılaştırın. Windows PowerShell'de `Get-FileHash .\Aurora.exe -Algorithm SHA256`, macOS Terminal'de `shasum -a 256 Aurora-universal.dmg` kullanın. Özet bütünlüğü denetler. Yayıncı kimliği için kod imzasını da kontrol edin.

Yalnızca kaynağına güvendiğiniz ve özeti eşleşen bir pakette bilinmeyen yayıncı uyarısı alırsanız şu seçenekler kullanılabilir.

- **Windows** — SmartScreen penceresinde **Ek bilgi → Yine de çalıştır** seçeneği sunulabilir.
- **macOS** — Eski sürümlerde Finder'da **sağ tık → Aç** kullanılabilir. Güncel sürümlerde ilk açma denemesinden sonra **Sistem Ayarları → Gizlilik ve Güvenlik → Yine de Aç** seçeneğini kullanın.

Özet farklıysa, dosya bozuksa veya zararlı yazılım uyarısı varsa uygulamayı çalıştırmayın. Sistem korumalarını kapatmayın.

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
* **Web ve demo** ayrı [aurora-web](https://github.com/kurucaberk/aurora-web) deposundadır. Demo örnek yanıtlar kullanır ve kayıtları tarayıcıda saklar. Gerçek kişisel verileri demoya girmeyin.

## Code signing policy

v3.0.3 ve öncesinde doğrulanmış yayıncı imzası veya Apple noter onayı yoktur. Sonraki sürümlerin standart yayın akışında Windows için geçerli, zaman damgalı Authenticode imzası gerekir. macOS için Developer ID imzası ve Apple noter onayı gerekir. Proje sahibi [kurucaberk](https://github.com/kurucaberk) kod incelemesinden ve sürüm onayından sorumludur. Windows için [SignPath Foundation](https://signpath.org/apply) açık kaynak desteği henüz onaylanmadı.

**Gizlilik** · Planlar ve notlar yerel kasada saklanır. Sürüm sorguları ve indirmeler [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) üzerinden yapılır. İsteğe bağlı yapay zekâ işlemleri, ilgili içerikleri ve kimlik doğrulama bilgisini [NVIDIA](https://www.nvidia.com/en-us/about-nvidia/privacy-policy/) hizmetine iletir.

<details>
<summary>Geliştiriciler için yayın ayarları</summary>

GitHub Actions altında yalnızca bir Windows yöntemi tanımlayın. Özel anahtarları depoya eklemeyin.

- Ücretsiz SignPath seçeneği için kabulden sonra GitHub bağlayıcısını yalnızca bu depoya kurun. Çok faktörlü doğrulamayı ve elle onayı etkinleştirin. İmzalama kuralında ZIP içinde yalnızca Aurora ürününe ait `Aurora.exe` dosyasına ve gözden geçirilmiş sürüm kaynaklarına izin verin. API anahtarını `SIGNPATH_API_TOKEN` sırrına, kimlikleri `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG` değişkenlerine girin. Gerekirse `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` ekleyin. İlk imzadan önce [vakfın gerektirdiği](https://signpath.org/terms) atfı ve ekip rollerini doğrulayın.
- Ücretli alternatifler Azure Public Trust ve Authenticode sertifikasıdır. [İmza denetimi](.github/scripts/signing-mode.sh) gereken alanları listeler.
- Ortak yayın için Apple Developer ID Application sertifikası ve noter hesabı gerekir. [Üyelik muafiyeti](https://developer.apple.com/help/account/membership/fee-waivers/) belirli kuruluşlara açıktır.
- Actions → Release Aurora ekranında doğrulanmış sürüm dalını ve eşleşen etiketi kullanın. Windows tek başına yayımlanırsa ortak son sürüm bağlantısı değişmez. SHA256SUMS.txt yalnızca sürüm sayfasında doğrulama için sunulur.

</details>

## Lisans

[MIT](LICENSE)

# Aurora · Kişisel planlayıcı

Türkçe bir cümleden takvim kaydı oluşturun, çakışan saatleri görün ve notlarınızı kendi bilgisayarınızdaki **AuroraKasa** içinde saklayın. Windows ve macOS uygulaması Rust ve Tauri 2 kullanır. İsteğe bağlı AI özellikleri ilgili verileri NVIDIA NIM hizmetine gönderir.

[Web sitesi](https://kurucaberk.github.io/aurora-web/) · [Canlı demo](https://kurucaberk.github.io/aurora-web/demo/) · [Son kararlı sürüm](https://github.com/kurucaberk/aurora/releases/latest) · [SHA-256](https://github.com/kurucaberk/aurora/releases/latest/download/SHA256SUMS.txt)

![Aurora web demosunda aylık takvim ve gün ayrıntıları](https://kurucaberk.github.io/aurora-web/site/calendar-dark.jpg)

## İndirme ve kurulum

| Sistem | Son sürüm | Kurulum |
|---|---|---|
| Windows 10/11 · 64 bit (x64) | [Aurora.exe](https://github.com/kurucaberk/aurora/releases/latest/download/Aurora.exe) | Kurulumu İndirilenler klasöründen çalıştırın. [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) gerekir. |
| macOS 12 Monterey ve sonrası · Intel ve Apple Silicon | [Aurora-universal.dmg](https://github.com/kurucaberk/aurora/releases/latest/download/Aurora-universal.dmg) | Disk imajını açıp Aurora’yı **Uygulamalar** klasörüne sürükleyin. |

**Okul ve iş bilgisayarları** · Mac’te  → Bu Mac Hakkında bölümünden sürümü kontrol edin. macOS 11 ve daha eski sürümler desteklenmez. Kurum politikası uygulamayı engelliyorsa BT biriminden onaylı dağıtım isteyin. Kurulum gerektirmeyen [web demosu](https://kurucaberk.github.io/aurora-web/demo/) örnek veriler kullanır. Ortak bilgisayarlarda kişisel bilgi girmeyin.

## Güncelleme ve kaldırma

**Windows** · Eski sürümden geçerken bir kez GitHub Releases üzerinden Aurora.exe kurulum paketini çalıştırın. Varsayılan kurulum klasörünü ve mevcut AuroraKasa klasörünüzü seçin. Yeni kurulumlarda varsayılan klasör `Belgeler\AuroraKasa` olur. `%LOCALAPPDATA%\Aurora\AuroraKasa` mevcutsa eski konum korunur.

Otomatik denetim açıkken Aurora açılışta ve altı saatte bir yeni sürüm arar. Sürüm notlarını inceleyip **Şimdi güncelle** seçeneğini kullanırsanız indirme başlar. **Daha sonra**, pencereyi kapatma ve Esc güncellemeyi erteler. Üst çubuktan yeniden açabilirsiniz. Onaylanan paket doğrulandıktan ve düzenlemeler bittikten sonra Aurora güncellenip yeniden açılır. GitHub’daki resmî yayının ve paketin otomasyon hesabı, dosya boyutu ve SHA-256 değerleri denetlenir. Paketler yayıncı imzası taşımaz. Windows ilkeniz kurulumu engelleyebilir.

**macOS** · İlk kurulumda Aurora’yı Uygulamalar klasörüne sürükleyin. Otomatik güncelleme için uygulamanın bulunduğu klasöre yazma izni gerekir. Aurora, paketin kimliğini, sürümünü ve imza bütünlüğünü kontrol eder. Yeniden başlatırken yeni pencere görünene kadar eski kopyayı saklar. macOS açılışı reddederse önceki kopyayı geri yüklemeyi dener. İzin penceresi açıkken çalışan uygulamanın dosyalarını değiştirmez.

- **Belgeler** izni `~/Documents/AuroraKasa` içindeki kayıtlarınız için gerekir. AuroraKasa açılmıyorsa Sistem Ayarları → Gizlilik ve Güvenlik → Dosyalar ve Klasörler bölümünde Aurora’nın Belgeler erişimini kontrol edin. Kasanızı silmeyin.
- **Anahtar Zinciri** NVIDIA anahtarını saklar. Normal başlangıçta arka plan önerileri önbelleği veya yerel modu kullanır. İlk çevrimiçi AI işlemi ve eski anahtarın bir defalık aktarımı izin isteyebilir. İzin vermediyseniz Ayarlar’da **Bağlantıyı Test Et** ile yeniden deneyebilirsiniz.
- **İndirilenler** klasörü otomatik güncelleme için gerekmez. Elle indirdiğiniz disk imajlarını kendiniz yönetebilirsiniz.

Windows’ta Ayarlar → Uygulamalar → Yüklü uygulamalar → Aurora → Kaldır yolunu izleyin veya kurulum klasöründen unins000.exe dosyasını çalıştırın. Kaldırırken **Evet** varsayılan olarak seçilidir ve AuroraKasa korunur. Silme işlemi için **Hayır** seçildikten sonra ikinci bir onay gerekir. Sessiz kaldırma verileri her zaman korur.

## Güncellemeden sonra otomatik temizlik

Ana pencere hazır olduktan sonra Aurora yalnızca tanıdığı güncelleme kalıntılarını temizler. Kayıtlı paket boyutu ve SHA-256 değeri denetlenir. Windows’ta uygulama klasöründeki eski Aurora kurulum kopyaları ve `AuroraKasa/.aurora/_update` içindeki eski güncelleyici dosyaları kapsanır. Windows’ta yeni kurulum paketi bir sonraki açılışta dosya özeti doğrulanarak önbellekten kaldırılır. macOS’ta Aurora yalnızca kendi güncelleme önbelleğindeki tanınan paketleri temizler.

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

* **Windows:** Kurulumda seçilen `AuroraKasa` klasörü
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
* **Windows (Inno Setup 6 ile `dist/Aurora.exe`):**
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

Aurora MIT lisanslıdır. Windows ve macOS paketlerinde doğrulanmış yayıncı imzası veya Apple noter onayı bulunmaz. Apple Silicon için yerel bütünlük imzası kullanılır. GitHub Releases üzerindeki SHA256SUMS.txt dosyasını kontrol edin. Cihazınız yüklemeyi engellerse kurum yöneticinize danışın.

**Gizlilik** · Planlar ve notlar yerel kasada saklanır. Güncellemeler GitHub üzerinden sorgulanır. İsteğe bağlı yapay zekâ işlemleri ilgili içeriği NVIDIA hizmetine gönderir.

## Lisans

[MIT](LICENSE)

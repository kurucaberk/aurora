# Aurora sürüm imzalama rehberi

İmzalama ayarları masaüstü deposundaki **Settings → Secrets and variables → Actions** altında tanımlanır. Anahtarları, sertifikaları, parolaları veya bunların Base64 biçimlerini Git deposuna, web demosuna ya da konuşmaya eklemeyin. Base64 şifreleme sağlamaz.

## Yayın politikası

- Etiket gönderimlerinde ve varsayılan elle başlatmalarda (`signed_only=true`) yalnızca doğrulanmış imzalı paketler yayımlanır. Windows kaldırma aracı da zaman damgalı Authenticode denetiminden geçer. macOS uygulaması, kaldırma aracı ve DMG ayrı ayrı imzalanır ve Apple onayından geçer.
- Eksik kimlik bilgileriyle oluşturulan deneme paketleri Actions altında 7 gün tutulur. İmzalı yayın koşulu karşılanmazsa yayın adımı durur ve önceki kararlı sürüm korunur. Sertifikaları ekledikten sonra aynı etiketi yeniden derleyin.

- **Variables** bölümünde `REQUIRE_SIGNING=true` iki platformda da imzayı zorunlu kılar. Üretim için bu ayarı öneriyoruz.
- Bu değişken boş veya `false` ise kimlik bilgisi bulunmayan platform için iş akışı uyarı verir ve imzasız paket üretir. Kısmi yapılandırma, çakışan yöntemler, imza hatası veya Apple reddi yayını durdurur.
- Yalnızca güvenilir kodun etiketlenmesine izin verin. GitHub Rulesets ile `v*` etiketlerinin oluşturulmasını, değiştirilmesini ve silinmesini sınırlandırın. Elle çalıştırırken incelenmiş iş akışını ve güvenilir bir sürüm etiketini seçin.
- İmza, zaman damgası ve Apple onayından sonra SHA-256 hesaplanır. Yayından önce tüm dosyaların özeti yeniden denetlenir.

## Windows

Yalnızca bir yöntem seçin. Her değeri **Secrets → New repository secret** ile ayrı girin.

### Microsoft Artifact Signing (eski adıyla Azure Trusted Signing)

Ücretli Azure aboneliği, desteklenen bir bölgede kimlik doğrulaması ve **Public Trust** sertifika profili gerekir. [Güncel koşulları ve uygunluğu inceleyin](https://learn.microsoft.com/azure/artifact-signing/). Türkiye'de hesap açmadan önce ülke ve başvuru türünüzün desteklendiğini doğrulayın.

1. Azure'da imzalama hesabı ve sertifika profili oluşturun. Microsoft Entra uygulamasına profilde **Artifact Signing Certificate Profile Signer** rolünü verin.
2. [GitHub OIDC bağlantısı](https://github.com/Azure/artifact-signing-action/blob/main/docs/OIDC.md) için issuer olarak `https://token.actions.githubusercontent.com`, audience olarak `api://AzureADTokenExchange` seçin. Örnek subject `repo:kurucaberk/aurora:ref:refs/tags/v3.0.1`. Standart federasyon kaydında her yeni etiket için eşleşmeyi güncelleyin. Elle başlatma sırasında subject, çalıştırılan GitHub ref'ine bağlıdır.
3. Şu altı secret'ı girin.

| GitHub secret | Değer |
|---|---|
| AZURE_CLIENT_ID | Uygulamanın istemci kimliği |
| AZURE_TENANT_ID | Microsoft Entra dizin kimliği |
| AZURE_SUBSCRIPTION_ID | Abonelik kimliği |
| AZURE_ENDPOINT | İmzalama hesabının bölgesel HTTPS uç noktası |
| AZURE_ACCOUNT | İmzalama hesabı adı |
| AZURE_PROFILE | Public Trust sertifika profili adı |

İş akışı OIDC ile kısa süreli erişim alır. Windows özel anahtarı Azure'da kalır.

### Geçerli OV sertifikası

Yalnızca sağlayıcınızın bu kullanım için izin verdiği, geçerli, dışa aktarılabilir kod imzalama PFX dosyanız varsa `SIGN_CERT_BASE64` ve `SIGN_CERT_PASSWORD` girin. Sertifika ücretlidir. Güncel OV ve EV sertifikaları genellikle donanım veya bulut tabanlı anahtar koruması gerektirir. USB token bu GitHub runner'ına bağlanamaz. Bu durumda desteklenen Azure yöntemini kullanın. Her iki Windows yöntemi de Authenticode ve zaman damgasını denetler.

## macOS

Ücretli [Apple Developer Program](https://developer.apple.com/programs/) üyeliği ve **Developer ID Application** sertifikası gerekir. Standart üyelik ABD'de yıllık 99 USD'dir. Bölgesel ücret ve vergiler değişebilir. Apple'ın [notarization hizmeti](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution) üyeliğe dahildir.

| GitHub secret | Değer |
|---|---|
| APPLE_CERTIFICATE | macOS Anahtar Zinciri'nden özel anahtarıyla dışa aktarılan parola korumalı .p12'nin Base64 içeriği |
| APPLE_CERTIFICATE_PASSWORD | .p12 dışa aktarma parolası |
| APPLE_SIGNING_IDENTITY | `security find-identity -v -p codesigning` çıktısındaki tam `Developer ID Application: Ad (TEAMID)` adı |
| APPLE_ID | Apple geliştirici hesabı e-postası |
| APPLE_PASSWORD | Apple hesabında bu işlem için oluşturulan uygulamaya özel parola |
| APPLE_TEAM_ID | Apple geliştirici ekibi kimliği |

Universal uygulamanın Intel ve Apple Silicon mimarileri denetlenir. Geçici anahtar zinciri ile uygulama Hardened Runtime ve zaman damgası kullanılarak imzalanır. Başarılı Apple onayı uygulamaya eklenir. Sonra DMG oluşturulur, imzalanır ve kendi onayı eklenir. Geçici anahtar zinciri iş sonunda silinir.

## İlk sürümü doğrulama

1. Windows ve macOS kontrollerinin geçtiğini ve `Cargo.toml` ile `tauri.conf.json` sürümlerinin eşleştiğini doğrulayın.
2. İmzalı dağıtım için `REQUIRE_SIGNING=true` ayarlayın. Etiket gönderimi herkese açık GitHub Release oluşturur. Eski etiketi taşımayın.
3. Yayımlanan dosyaları temiz cihazlarda indirin. Windows'ta `Get-AuthenticodeSignature .\Aurora.exe` ile yayıncıyı, macOS'ta `xcrun stapler validate Aurora-universal.dmg` ile onayı denetleyin. İmzalar tarayıcı ve SmartScreen itibar uyarılarının tamamen kaybolacağını garanti etmez.

## macOS derleme kuyruğu

GitHub ARM kapasitesi nedeniyle işi iptal ederse Actions → Release Aurora → Run workflow üzerinden aynı etiketi girin. Etiket oluşturmayı kapalı tutun ve Intel makine seçeneğini işaretleyin. Her iki makinede de Intel ve Apple Silicon desteği doğrulanan tek bir Universal DMG üretilir. İmza koşulları değişmez.

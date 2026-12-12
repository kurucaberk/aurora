<p align="center">
  <img src="aurora-logo.png" alt="Aurora Logo" width="96" />
</p>

<h1 align="center">Aurora</h1>

<p align="center">
  <strong>Yapay zekâ destekli, yerel öncelikli (local-first) ve Obsidian uyumlu kişisel planlama uygulaması.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v2.4.0-8E84D8?style=flat-square" alt="Version" />
  <img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20Web-2DD4BF?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT License" />
</p>

---

## ✨ Öne Çıkan Özellikler

* **Yerel & Obsidian Uyumlu Kasa (`AuroraKasa/`):** Tüm etkinlikler, notlar, çekmece kayıtları ve karalamalar açık Markdown (`.md`) formatında saklanır; klasörü doğrudan Obsidian ile açıp iki yönlü eşitleyebilirsin.
* **Akıllı Çekmece (`Link` • `Görsel` • `Metin`):** `Ctrl+V`, sürükle-bırak veya Windows Pano Geçmişi (`Win+V`) ile yapıştırdığın içerikleri otomatik sınıflandırır, tarihe göre gruplar ve Türkçe karakter duyarsız anahtar kelime araması sunar.
* **Yapay Zekâ & Görsel AI:** Doğal Türkçe tarih/saat ayrıştırma, günlük öneriler, sohbet asistanı ve bilet/ders programı görsellerinden otomatik plan çıkarma *(NVIDIA API anahtarı olmadan da yerel yedek modda çalışır)*.
* **Odak Stüdyosu:** Görev bağlanabilen Pomodoro sayacı, çevrimdışı 4 WebAudio ortam sesi *(Yağmur, Rüzgar, Kafe, Nabız)* ve tam ekran **Zen Odak Perdesi**.
* **Gerçek Windows Masaüstü Deneyimi:** Çerçevesiz pencere, 8 yönlü kenar boyutlandırma, tam ekrandan aşağı sürükleyerek küçültme, **Aero Snap**, şeffaflık *(Ghost Mode)*, Mini Mod, sistem tepsisi ve arka planda otomatik bellek/uyku optimizasyonu.
* **Güvenli Otomatik Güncelleme:** GitHub Releases üzerinden yeni sürümleri denetler ve **SHA-256** bütünlük doğrulamasıyla tek tıkla günceller.

---

## 🚀 Kurulum ve Kullanım

### 1. Hazır `.exe` ile (Önerilen — Python Gerektirmez)
1. Sağ taraftaki **[Releases](https://github.com/kurucaberk/aurora/releases)** sayfasından son sürüm **`Aurora.exe`** dosyasını indir.
2. Boş bir klasörün içine (ör. `Aurora\`) koyup çift tıkla.
3. İlk açılışta `AuroraKasa/` klasörü otomatik olarak oluşturulur.

### 2. Kaynak Koddan Çalıştırma (Web veya Masaüstü)
```bash
# Web sürümü (tarayıcıda http://localhost:8000)
python server.py

# Tek dosya Windows .exe derleme (tüm bağımlılıklar otomatik iner)
build_exe.bat

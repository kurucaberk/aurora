# Aurora arayüz kuralları

Web ve masaüstünde her yeni ekranı bu kurallara göre kontrol et.

- Cam yüzeyi kartta kullan. Açıklamaya, tuş adına ve satır içi bağlantıya ikinci bir zemin, çerçeve, gölge veya imleç parlaması ekleme. Bir metne tıklanabilmesi onu yüzey yapmaz.
- Başlığı doğrudan göster. Sığmayan açıklamayı iki satırın sonunda üç noktayla kısalt. Yalnızca taşan metin açılabilsin. Kartın üzerine gelince, dokununca ve klavyeyle tam metne ulaşılabilsin. Escape ile kapatılabilsin.
- Kısayolları sistem kısayollarıyla aynı kart düzeninde göster. Üstte tuş birleşimi, altta işlevi yer alsın.
- Ana işlemlerde ui/css/classic.css içindeki ortak --action-* değerlerini kullan. Yeni plan ve gönderme gibi hızlı işlemleri kapsül, form işlemlerini 14 px köşe yarıçapıyla göster. İkincil ve tehlikeli eylemleri ana eylemlerden ayırt edilebilir tut. Ekrana özel renk ve yansıma yazma.
- Klavye odağını görünür tut. Fare tıklaması kalıcı bir odak kutusu bırakmasın. Bölge listesini çift tıklamak metni seçmemeli. Arama alanında metin seçimi korunmalı.
- Açık ve koyu tema, yüksek kontrast, azaltılmış hareket, dar ekran, Türkçe ve İngilizce görünümleri denetle. Göndermeden önce her iki istemcide tests/control-style.cjs kontrollerini çalıştır.

## Hareket ve kartlar

- Geçişler için ui/js/motion.js içindeki AuroraFeedback arayüzünü ve ui/css/motion.css zamanlamalarını kullan. Hareketin kesilmesi kayıtları etkilememeli.
- Sayaçta yalnızca değişen rakamları hareket ettir. İki nokta ve sabit rakamlar yer değiştirmemeli.
- Kartlarda ortak imleç ışığını kullan. Çıkışta ışık son konumunda sönmeli. İçeriğe ikinci kaydırma çubuğu ekleme.
- Yazılı öncelik rozetlerinde nokta kullanma. Yer darlığında tek başına kullanılan işaretin erişilebilir adını koru.

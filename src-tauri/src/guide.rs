//! Read-only conversation routing. Topics also supply the model's product reference.
//! A destination is always an existing command ID, never an arbitrary UI selector.
use crate::models::tr_fold;
use serde_json::Value;

pub(crate) struct Topic {
    pub destination: &'static str,
    aliases: &'static str,
    name: &'static str,
    intro: &'static str,
    steps: &'static str,
    tip: &'static str,
}

macro_rules! topics {
    ($($destination:literal, $aliases:literal, $name:literal, $intro:literal, $steps:literal, $tip:literal;)*) => {
        static TOPICS: &[Topic] = &[$(Topic {
            destination: $destination, aliases: $aliases, name: $name,
            intro: $intro, steps: $steps, tip: $tip,
        }),*];
    };
}

topics! {
    "chains", "zincir|aliskanlik takib|aliskanlik takipi|aliskanlik takip|seri takib", "Zinciri kırma",
    "Zinciri kırma, seçtiğin günlerde bir alışkanlığı kaç kez üst üste sürdürdüğünü gösterir. Dinlenme günleri seriyi bozmaz.",
    "Ana sayfada Zinciri kırma kartından Zincir ekle’ye bas. Bir ad yaz, günleri seç ve Takibe başla’ya dokun. İşin bitince Bugünü tamamla’yı seç. Takvimde aynı adla tamamladığın etkinlikler de sayılır.",
    "İlk hafta pazartesi, çarşamba ve cuma için “10 dakika kitap oku” ile başla. Bir haftayı rahatça tamamlarsan süreyi artır. Bir gün aksarsa rekorunu yine görebilirsin.";
    "studio", "odak|pomodoro|ders modu|zen modu|ortam sesi", "Odak Stüdyosu",
    "Odak Stüdyosu bir işe süre ayırmanı ve istersen ortam sesi seçmeni sağlar.",
    "Üstteki sayacı aç. Bir görev ve süre seçip Başlat’a bas. Zen görünümüyle dikkat dağıtan öğeleri azaltabilirsin.",
    "Önce tek bir soru veya bir sayfa seç. 15 dakika çalışıp kısa bir ara ver.";
    "drawer", "cekmece|pano takib", "Çekmece",
    "Çekmece, üzerinde çalışırken elinin altında tutmak istediğin metinleri, bağlantıları ve görselleri toplar.",
    "Üst çubuktan Çekmece’yi aç, içeriği yapıştır ve Kaydet’e bas. Tür filtreleriyle aradığını bulabilirsin.",
    "Sunum için gereken bağlantıları kısa başlıklarla kaydet. Böylece sekmeler arasında aramak zorunda kalmazsın.";
    "backupPage", "yedek|disa aktar|ics dosya", "Yedekleme ve dışa aktarma",
    "Yedekleme, verilerinin bir kopyasını saklamana yardımcı olur.",
    "Ayarlar’da yedekleme bölümünü aç. Not ve ayarların için JSON, tarihli planları başka bir takvime taşımak için ICS seç.",
    "Cihaz değiştirmeden önce yedeğini ayrı bir diske kaydet ve dosyanın açıldığını kontrol et.";
    "desktopPage", "aurorakasa|aurora kasa|kasa klasor", "AuroraKasa",
    "AuroraKasa, Aurora’nın yerel dosyalarını tuttuğu klasördür.",
    "Ayarlar’daki masaüstü bölümünde konumunu görebilirsin. “AuroraKasa’yı aç” yazıp öneriyi onaylayabilirsin.",
    "Klasörü taşımadan önce yedek al. Uygulama açıkken dosyaları elle taşımaktan kaçın.";
    "search", "arama cubug|hizli arama|komut palet", "Hızlı arama",
    "Hızlı arama ile sayfa, not ve etkinliklere ulaşabilirsin.",
    "Büyütece bas veya Ctrl + K kullan. Mac’te ⌘ + K tuşlarına bas. Yazmaya başla ve bir sonuç seç.",
    "Başlığın tamamı yerine ayırt edici tek bir kelime yazmayı dene.";
    "themePage", "tema|cam efekt|liquid glass|gorunum ayar", "Tema",
    "Aurora açık, koyu ve sistem temasını destekler.",
    "Ayarlar’da tema seçimini aç. Sistem’i seçersen görünüm cihazının tercihine uyar.",
    "Akşamları cihazın kendiliğinden koyu görünüme geçiyorsa Sistem seçeneğini deneyebilirsin.";
    "updatesPage", "guncelleme|yeni surum", "Güncellemeler",
    "Aurora yeni sürüm olup olmadığını kontrol edebilir.",
    "Ayarlar’da güncelleme bölümünü aç. Yeni sürüm varsa bilgileri inceleyip yüklemeye karar verebilirsin.",
    "Güncellemeyi sunumdan önce tamamla. İndirme süresi bağlantına göre değişir.";
    "aiPrefs", "kisisellestir|kisisel talimat|rutin", "Rutinler ve tercihler",
    "Rutinler, sık yaptığın işleri planlamanda sana yol gösterir.",
    "Aurora AI’da Kişiselleştir’i aç. Kişisel talimatlarına saat ve süreyle birlikte rutinini yaz. Ardından “Yarınki rutinlerim neler?” diye sor.",
    "“Her gün 18.30’da 45 dakika koşu” gibi somut bir örnek kullan. Talimat tanımlamak kendi başına etkinlik eklemez.";
    "calendar", "otomasyon", "Otomasyon",
    "Otomasyon, tekrarlanan bir planı kurala bağlar.",
    "Önce “Otomasyon önizle: Her salı 18.30 45 dk İstatistik tekrarı” yaz. Uygunsa aynı komutu “Otomasyon kur” diye başlat.",
    "“Otomasyonlarımı göster” diyerek etkin kurallarını kontrol et. Sınav dönemi bitince ilgili kuralı durdurabilirsin.";
    "notes", "notlar|not ekle|not duzenle", "Notlar",
    "Notlar bölümünde düşüncelerini saklayabilir, tarih ekleyerek takvimle ilişkilendirebilirsin.",
    "Notlar’ı aç, metnini yaz ve kaydet. Belirli bir güne aitse tarihini de seç.",
    "Ders notlarında başlığa dersin adını koy. Aynı dersin notlarını daha kolay bulursun.";
    "holidays", "tatil|mola firsat", "Tatiller",
    "Tatiller, yaklaşan resmî tatilleri ve mola fırsatlarını inceleyebileceğin bölümdür.",
    "Tatiller sekmesini aç ve istediğin tarihe bak.",
    "Bir tatil planlamadan önce aynı haftadaki teslim tarihlerini kontrol et.";
    "calendar", "takvim|gunluk akis|etkinlik|cakisma|haftalik gorunum|hizli plan", "Takvim",
    "Takvim planlarını ay, hafta veya gün görünümünde gösterir.",
    "Takvimde bir gün seç veya ana sayfaya “Yarın 14.30 sunum provası” yaz. Kaydetmeden önce algılanan tarih ve saati kontrol et.",
    "Önce hafta görünümünde yoğun günlerini bul. Ardından gün görünümünde çakışan planlardan birini boş bir saate taşı.";
    "aiKey", "api anahtar|nvidia|gorsel tara|gorsel ai|aurora ai", "Aurora AI",
    "Aurora AI ile özellikleri keşfedebilir, sohbet edebilir ve planlarını düzenleyebilirsin.",
    "Temel kullanım sorularını doğrudan yaz. Serbest sohbet ve görsel analiz için Ayarlar’da NVIDIA anahtarını kaydet ve bağlantıyı test et.",
    "Denemek için “Zinciri kırma nasıl çalışır?” diye sor. Anahtarını sohbet mesajına yazma.";
}

pub(crate) enum Response {
    Local(String, Option<&'static str>),
    Discuss(&'static str),
    Planner,
}

fn words(s: &str) -> String {
    tr_fold(s).split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" ")
}

fn topic(text: &str) -> Option<&'static Topic> {
    let padded = format!(" {text}");
    TOPICS.iter().find(|t| t.aliases.split('|').any(|a| padded.contains(&format!(" {a}"))))
}

fn includes(text: &str, choices: &[&str]) -> bool {
    choices.iter().any(|part| text.contains(*part))
}

pub(crate) fn route(message: &str, history: &[Value]) -> Response {
    use Response::*;
    let text = words(message);
    let q = text.as_str();
    if matches!(q, "selam" | "merhaba" | "selam aurora" | "merhaba aurora" | "gunaydin" | "iyi aksamlar") {
        return Local("Selam! Bugün aklında ne var? İstersen biraz sohbet edelim.".into(),None);
    }
    if matches!(q, "tesekkurler" | "tesekkur ederim" | "sag ol" | "sagol") {
        return Local("Rica ederim! Başka bir şeye takılırsan buradayım.".into(),None);
    }
    if matches!(q, "yardim" | "neler yapabilirsin" | "ne yapabilirsin" | "aurora nedir" | "aurora nasil kullanilir" | "hangi ozellikler var") {
        let names = TOPICS.iter().map(|t| t.name).collect::<Vec<_>>().join(", ");
        return Local(format!("Aurora’da şu konularda yardımcı olabilirim: {names}.\n\nÖrneğin “Zinciri kırma nasıl çalışır?” diye sorabilir veya “Ders modunu başlat” yazabilirsin."),None);
    }

    let advice = includes(q, &["onerin", "onerirsin", "oneri ver", "tavsiye", "ornek ver", "ornek goster", "onerir misin"]);
    let how = includes(q, &["nasil kullan", "nasil calis", "nasil yap", "nasil basla", "nasil ac", "nasil ekle", "nasil kur", "nasil ayarla", "nasil olustur", "nerede", "nerden", "nereden", "ne ise yara", "nedir", "ne demek", "hakkinda bilgi", "anlatir misin", "aciklar misin", "ne oluyor"]);
    let follow = matches!(q, "onerin var mi" | "bir onerin var mi" | "peki onerin var mi" | "ornek verir misin" | "nasil kullanirim" | "peki nasil" | "nasil baslarim" | "peki nasil kullanirim" | "ne onerirsin" | "bunu nasil kullanirim");
    let direct = topic(q);
    let previous = || history.iter().rev().take(6).filter(|h| h["role"] == "user")
        .filter_map(|h| h["content"].as_str()).map(words).find_map(|p| topic(&p));
    let subject = direct.or_else(|| if follow {previous()} else {None});
    if let Some(t) = subject {
        let chain = t.destination == "chains";
        if chain && includes(q,&["kacirirsam", "gun atlarsam", "aksatirsam", "bozulur mu", "kirilir mi"]) {
            return Local("Seçtiğin bir günü boş geçirirsen seri kesilir. Bugün henüz bitmediyse hâlâ tamamlayabilirsin. Dinlenme günleri seriyi etkilemez.".into(),Some(t.destination));
        }
        if how || follow || (advice && (chain || q.contains("kullan"))) || (chain && matches!(q,"zinciri kirma"|"zincir kirma")) {
            let mut reply = if advice && !how {t.tip.to_owned()} else {format!("{}\n\n{}",t.intro,t.steps)};
            if advice && how { reply.push_str("\n\n"); reply.push_str(t.tip); }
            return Local(reply, Some(t.destination));
        }
    }

    // Keep personal questions, edits, tools and explicit memory requests in
    // the planner. Product and social turns cannot call tools or store memories.
    if includes(q,&["aurora da ", "aurorada ", "bu uygulamada ", "aurora destekliyor", "aurora ile "]) &&
        (how || includes(q,&["var mi","mumkun mu","destekliyor mu","yapabilir miyim"])) {
        return Discuss("Böyle bir özelliği doğrulayamadım. Ne yapmak istediğini anlatırsan mevcut seçeneklere birlikte bakalım.");
    }
    if matches!(q,"nasilsin"|"naber"|"ne haber"|"selam nasilsin"|"merhaba nasilsin"|"sen nasilsin"|"iyi misin") {
        return Local("Buradayım, seni dinlemeye hazırım. Senin günün nasıl geçiyor?".into(),None);
    }
    if subject.is_none() && (how || follow || advice || message.ends_with('?')) &&
        !includes(q,&["planim", "planlar", "takvim", "yogun", "bos ", "saat", "bugun", "yarin", "hafta", "dun ", "gunum", "programim", "notum", "hatirla", "hafiza", "profil", "siler", "ekler", "tasir", "kaldir", "gorev", "musait"]) {
        return Discuss("Bu konuda biraz daha ayrıntı verir misin? Serbest sohbet için Ayarlar’da NVIDIA bağlantısı gerekiyor. Aurora’nın özelliklerini burada da anlatabilirim.");
    }
    if includes(q,&["sohbet ed", "sohbet baslat", "muhabbet ed", "konusalim", "dertles", "canim sik", "moralim", "yorgunum", "gunum kotu", "gunum guzel", "kendimi ", "keyfim", "hikaye anlat", "fikrini merak"]) {
        return Discuss("Seni dinliyorum. Bugün en çok ne düşündürdü seni? Daha uzun bir sohbet için Ayarlar’da NVIDIA bağlantısını açabilirsin.");
    }
    Planner
}

pub(crate) fn reference() -> String {
    TOPICS.iter().map(|t| format!("{} — {} {}", t.name,t.intro,t.steps))
        .collect::<Vec<_>>().join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn followups_and_controls() {
        let history = [json!({"role":"user","content":"Zinciri kırma nedir?"}),
                       json!({"role":"assistant","content":"Alışkanlık takibi."})];
        for q in ["Zinciri kırma nedir, nasıl kullanırım, önerin var mı?", "ZİNCİRİ KIRMA nasıl çalışıyor?", "Nasıl kullanırım?", "Önerin var mı?"] {
            let Response::Local(answer,Some("chains")) = route(q,&history) else {panic!("{q}")};
            assert!(answer.contains(if q.contains("nerin") {"10 dakika"} else {"Zincir ekle"}));
        }
        for t in TOPICS {
            assert_eq!(crate::assistant::proposal(t.destination).unwrap()["confirm"],true);
        }
        assert!(matches!(route("Otomasyon nasıl kurulur?", &[]),Response::Local(_,Some("calendar"))));
        assert!(matches!(route("Aurora’da hologram özelliği var mı?", &[]),Response::Discuss(_)));
        assert!(matches!(route("Sohbet edelim", &[]),Response::Discuss(_)));
    }

    #[test]
    fn personal_requests_keep_their_tools() {
        for q in ["Bugünkü planımı özetle","Yarınki rutinlerim neler?","Hafızamdan koşuyu unut",
                  "Haftaya tüm etkinliklerimi sil","Yarına koşu ekle","Haftalık analiz","Saat kaçta müsaitim?"] {
            assert!(matches!(route(q,&[]),Response::Planner),"{q}");
        }
    }
}

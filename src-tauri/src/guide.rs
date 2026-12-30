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
    "drawer", "karalama|cekmece|pano takib", "Karalama",
    "Karalama, üzerinde çalışırken elinin altında tutmak istediğin metinleri, bağlantıları ve görselleri toplar.",
    "Üst çubuktan Karalama’yi aç, içeriği yapıştır ve Kaydet’e bas. Tür filtreleriyle aradığını bulabilirsin.",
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
    "calendar", "yil donum|yildonum|dogum gun|yillik hatirlat", "Yıllık hatırlatıcılar",
    "Doğum günleri, yıl dönümleri ve diğer yıllık hatırlatıcılar her yıl aynı gün takviminde görünür.",
    "Takvimde bir gün seç. Etkinlik menüsünden Doğum günü, Yıl dönümü veya Yıllık hatırlatıcı seçip başlık ve saat gir. Bana “15 Mayıs 10:30 Annemin doğum gününü ekle” de yazabilirsin.",
    "Saat seçmezsen 09.00’da hatırlatılır. 29 Şubat kayıtları, artık olmayan yıllarda 28 Şubat’ta görünür.";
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
    // Match stems at word boundaries, preferring the most specific name.
    // Borrow the original text instead of allocating a copy per alias.
    let starts = std::iter::once(text).chain(text.match_indices(' ').map(|(i,_)| &text[i+1..]));
    TOPICS.iter().filter_map(|t| {
        t.aliases.split('|').filter(|a| starts.clone().any(|word| word.starts_with(*a)))
            .map(str::len).max().map(|score| (score,t))
    }).max_by_key(|(score,_)| *score).map(|(_,t)| t)
}

fn includes(text: &str, choices: &[&str]) -> bool {
    choices.iter().any(|part| text.contains(*part))
}

fn habit_tip(summary: &Value) -> Option<&'static str> {
    if summary["date"] != chrono::Local::now().date_naive().to_string() { return None; }
    let due = summary["due"].as_u64()?;
    let remaining = summary["remaining"].as_u64()?;
    if remaining > due { return None; }
    Some(match (due,remaining) {
        (0,_) => "Bugün zincirlerinde dinlenme günü. Serin korunur. Bir sonraki alışkanlığın için küçük bir hazırlık yapabilirsin.",
        (_,0) => "Bugüne düşen alışkanlıklarını bitirmişsin. Yeni bir hedef eklemeden önce bu tempoyu bir hafta sürdürmeyi dene.",
        (_,1) => "Bugünkü zincirlerinde tek bir alışkanlık kaldı. İlk iki dakikasına şimdi başla, bitirdiğinde Bugünü tamamla’yı seç.",
        _ => "Bugün birden fazla alışkanlığın bekliyor. En kısa sürenle başla, sonra sıradakine geç. Seçmediğin günleri telafi etmen gerekmiyor.",
    })
}

fn overview(q: &str) -> bool {
    matches!(q.strip_prefix("aurora ").unwrap_or(q),
        "yardim" | "neler yapabilirsin" | "ne yapabilirsin" | "ne yapabiliyorsun" |
        "neler yapabiliyorsun" | "yetkinliklerin neler" | "hangi ozellikler var" |
        "neler yapabilirsin anlat" | "ozelliklerin neler" | "nedir aurora" | "nasil kullanilir aurora")
        || matches!(q, "aurora nedir" | "aurora nasil kullanilir")
}

pub(crate) fn short_title(message: &str) -> String {
    let q = words(message);
    if overview(&q) { return "Aurora’nın özellikleri".into(); }
    if matches!(q.as_str(), "merhaba" | "selam" | "gunaydin" | "naber") {
        return "Tanışma ve sohbet".into();
    }
    if q.contains("yil donum") { return "Yıl dönümü planı".into(); }
    if let Some(t) = topic(&q) { return t.name.to_string(); }
    let title = message.split_whitespace().take(5).collect::<Vec<_>>().join(" ");
    let title: String = title.trim_matches(['.',',','?','!']).chars().take(42).collect();
    if title.is_empty() { "Yeni sohbet".into() } else { title }
}

pub(crate) fn route(message: &str, history: &[Value], summary: &Value) -> Response {
    use Response::*;
    let text = words(message);
    let q = text.as_str();
    if matches!(q, "selam" | "merhaba" | "selam aurora" | "merhaba aurora" | "gunaydin" | "iyi aksamlar") {
        return Local("Selam! Bugün aklında ne var? İstersen biraz sohbet edelim.".into(),None);
    }
    if matches!(q, "tesekkurler" | "tesekkur ederim" | "sag ol" | "sagol") {
        return Local("Rica ederim! Başka bir şeye takılırsan buradayım.".into(),None);
    }
    if matches!(q,"odak zamani bul"|"simdi neye vaktim var"|"haftalik yogunlugu goster"|"odak zamani"|"ne zaman odaklanabilirim") {
        return Local("Yedi günlük görünümde uygun aralığı ve süreyi seç. Odak Stüdyosu’nu hemen başlatabilir veya takvime bir plan hazırlayabilirsin.".into(),Some("dayPlan"));
    }
    if overview(q) {
        return Local("Planlarını düzenlemene ve Aurora’yı kullanmana yardımcı olabilirim. Şunları deneyebilirsin\n\n- **Takvim** — “Yarın 14.30’da proje toplantısı ekle.”\n- **Rutinler** — “Yarınki rutinlerim neler?”\n- **Özel günler** — “12 Haziran’ı evlilik yıl dönümüm olarak kaydet.”\n- **Alışkanlıklar** — “Zinciri kırma nasıl çalışır?”\n\nBaşka örnekler için “başka” yazabilirsin.".into(),None);
    }
    if matches!(q,"baska"|"devam"|"devam et"|"baska ne var"|"baska neler"|"baska neler yapabiliyorsun")
        && history.iter().rev().find(|m| m["role"]=="user")
            .and_then(|m| m["content"].as_str()).is_some_and(|s| overview(&words(s))) {
        return Local("Bunları da deneyebilirsin\n\n- **Odak** — “Ders modunu başlat.”\n- **Görsel** — Bir bilet görseli ekleyip tarihini ve saatini bulmamı iste.\n- **Planlama** — “Bu hafta hangi saatlerim boş?”\n- **Sohbet** — “Sınav döneminde motivasyonumu nasıl korurum?”".into(),None);
    }

    if includes(q,&["beni ne kadar taniyorsun", "benim hakkimda ne", "neler ogrendin", "profilimde ne var", "hafizanda ne var"])
        || q.starts_with("unutma ") || q.starts_with("hafizamdan ") {
        return Planner;
    }
    let advice = includes(q, &["onerin", "onerirsin", "oneri ver", "tavsiye", "ornek ver", "ornek goster", "onerir misin"]);
    let how = includes(q, &["nasil kullan", "nasil calis", "nasil yap", "nasil basla", "nasil ac", "nasil ekle", "nasil kur", "nasil ayarla", "nasil olustur", "nerede", "nerden", "nereden", "ne ise yara", "nedir", "ne demek", "hakkinda bilgi", "anlatir misin", "aciklar misin", "ne oluyor"]);
    let missed = includes(q,&["kacirirsam", "gun atlarsam", "aksatirsam", "bozulur mu", "kirilir mi"]);
    let follow = missed || matches!(q, "onerin var mi" | "bir onerin var mi" | "peki onerin var mi" | "ornek verir misin" | "nasil kullanirim" | "peki nasil" | "nasil baslarim" | "peki nasil kullanirim" | "ne onerirsin" | "bunu nasil kullanirim");
    let direct = topic(q);
    let previous = || {
        for turn in history.iter().rev().take(6) {
            if turn["role"] != "user" { continue; }
            let prior = words(turn["content"].as_str()?);
            if let Some(found) = topic(&prior) { return Some(found); }
            // Do not resurrect an unrelated topic after a subject change.
            if !includes(&prior,&["nasil", "oneri", "ornek", "peki", "tavsiye"]) { break; }
        }
        None
    };
    let subject = direct.or_else(|| if follow {previous()} else {None});
    if let Some(t) = subject {
        let chain = t.destination == "chains";
        if chain && missed {
            return Local("Seçtiğin bir günü boş geçirirsen seri kesilir. Bugün henüz bitmediyse hâlâ tamamlayabilirsin. Dinlenme günleri seriyi etkilemez.".into(),Some(t.destination));
        }
        if chain && includes(q,&["takibi birak", "takipten cikar", "zinciri sil", "zincirimi sil"]) {
            return Local("Zinciri kırma kartında Takibi bırak’a basıp seçimini doğrula. Takvimdeki etkinliklerin korunur.".into(),Some(t.destination));
        }
        if how || follow || (advice && (chain || q.contains("kullan"))) || (chain && matches!(q,"zinciri kirma"|"zincir kirma")) {
            let tip = if chain && advice {habit_tip(summary).unwrap_or(t.tip)} else {t.tip};
            let mut reply = if advice && !how {tip.to_owned()} else {format!("{}\n\n{}",t.intro,t.steps)};
            if advice && how { reply.push_str("\n\n"); reply.push_str(tip); }
            return Local(reply, Some(t.destination));
        }
        if chain || (message.ends_with('?') && includes(q,&["ozelligi", "kullansam", "kullanabilir", "hakkinda", "farki", "mumkun mu"])) {
            return Discuss(t.steps);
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

    fn route(q: &str, history: &[Value]) -> Response {
        super::route(q,history,&Value::Null)
    }

    #[test]
    fn capability_followup_is_local_and_scoped() {
        let first = "neler yapabiliyorsun?";
        assert_eq!(super::short_title(first), "Aurora’nın özellikleri");
        assert!(matches!(route(first,&[]), Response::Local(s,None) if s.contains("Takvim") && s.contains("Alışkanlıklar")));
        let history = [json!({"role":"user","content":first}), json!({"role":"assistant","content":"... "})];
        assert!(matches!(route("başka",&history), Response::Local(s,None) if s.contains("Odak")));
        assert!(!matches!(route("başka",&[]), Response::Local(s,_) if s.contains("Odak")));
    }

    #[test]
    fn suggestions_follow_today_only() {
        let mut summary = json!({"date":chrono::Local::now().date_naive().to_string(),"due":3,"remaining":1});
        assert!(habit_tip(&summary).unwrap().contains("tek bir"));
        summary["remaining"] = json!(0);
        assert!(habit_tip(&summary).unwrap().contains("bitirmişsin"));
        summary["date"] = json!("2001-01-01");
        assert!(habit_tip(&summary).is_none());
    }

    #[test]
    fn followups_and_controls() {
        let history = [json!({"role":"user","content":"Zinciri kırma nedir?"}),
                       json!({"role":"assistant","content":"Alışkanlık takibi."})];
        for q in ["Zinciri kırma nedir, nasıl kullanırım, önerin var mı?", "ZİNCİRİ KIRMA nasıl çalışıyor?", "Nasıl kullanırım?", "Önerin var mı?"] {
            let Response::Local(answer,Some("chains")) = route(q,&history) else {panic!("{q}")};
            assert!(answer.contains(if q.contains("nerin") {"10 dakika"} else {"Zincir ekle"}));
        }
        let Response::Local(tip,Some("chains")) = route("Bir gün kaçırırsam ne olur?",&history) else {panic!()};
        assert!(tip.contains("Dinlenme"));
        for t in TOPICS {
            assert_eq!(crate::assistant::proposal(t.destination).unwrap()["confirm"],true);
        }
        assert!(matches!(route("Otomasyon nasıl kurulur?", &[]),Response::Local(_,Some("calendar"))));
        assert!(matches!(route("Aurora’da hologram özelliği var mı?", &[]),Response::Discuss(_)));
        assert!(matches!(route("Sohbet edelim", &[]),Response::Discuss(_)));
    }

    #[test]
    fn personal_requests_keep_their_tools() {
        for q in ["Bugünkü planımı özetle","Yarınki rutinlerim neler?","Hafızamdan koşuyu unut","Beni ne kadar tanıyorsun?",
                  "Haftaya tüm etkinliklerimi sil","Yarına koşu ekle","Haftalık analiz","Saat kaçta müsaitim?"] {
            assert!(matches!(route(q,&[]),Response::Planner),"{q}");
        }
    }
}

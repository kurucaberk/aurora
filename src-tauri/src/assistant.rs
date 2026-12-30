//! Only the live user's entire imperative can select direct actions.
// A model, stored message or image can propose a known action, never run one.
use crate::models::tr_fold;
use serde_json::{json, Value};

struct Control {
    id: &'static str,
    title: &'static str,
    aliases: &'static str,
    confirm: bool,
}

macro_rules! controls {
    ($($id:literal => $label:literal, $aliases:literal, $confirm:literal;)*) => {
        const CONTROLS: &[Control] = &[$(Control {
            id:$id, title:$label, aliases:$aliases, confirm:$confirm,
        }),*];
    }
}

controls! {
    "home" => "Ana sayfayı aç", "ana sayfaya|ana sayfayi|anasayfaya|anasayfayi|ana sayfa|anasayfa", false;
    "chains" => "Zinciri kırma kartını aç", "zinciri kirma|zinciri kirmayi|zinciri kirmaya|zincirlerimi|aliskanlik takibini|zincir kartini", false;
    "calendar" => "Takvimi aç", "takvime|takvimi|takvim|takvim sayfasina|takvim sayfasini|takvimime", false;
    "today" => "Bugünün akışını aç", "bugune|bugunun takvimine|bugunun takvimini|gunluk akisa|gunluk akisi|bugunku planlarimi", false;
    "tomorrow" => "Yarının akışını aç", "yarina|yarinin takvimine|yarinin takvimini|yarinki takvimi|yarinki planlarimi|yarinki gunluk akisa", false;
    "week" => "Haftalık takvimi aç", "haftalik takvimi|haftalik gorunume|haftalik gorunumu|bu haftayi|haftama", false;
    "nextWeek" => "Gelecek haftayı aç", "gelecek haftayi|gelecek haftaya|onumuzdeki haftayi|onumuzdeki haftaya", false;
    "month" => "Aylık takvimi aç", "aylik takvimi|aylik gorunume|aylik gorunumu", false;
    "notes" => "Notları aç", "notlar|notlarim|notlarima|notlarimi|notlari|notlara|notlar sayfasina|notlar sayfasini", false;
    "holidays" => "Tatilleri aç", "tatillere|tatilleri|tatil sayfasina|tatil planlayiciyi|tatil planlayicisina|tatiller", false;
    "settings" => "Ayarları aç", "ayarlar|ayarlara|ayarlari|ayarlar sayfasina|ayarlar sayfasini", false;
    "aiPrefs" => "AI kişiselleştirmeyi aç", "kisisellestirmeye|kisisellestirmeyi|kisisel talimatlara|kisisel talimatlari|ai kisisellestirmeye", false;
    "aiKey" => "AI bağlantı ayarlarını aç", "api anahtarina|ai ayarlarina|ai ayarlarini|api ayarlarina|api ayarlarini", false;
    "backupPage" => "Yedekleme ayarlarını aç", "yedekleme ayarlarina|yedekleme ayarlarini|disa aktarma ayarlarina", false;
    "desktopPage" => "Masaüstü ayarlarını aç", "masaustu ayarlarina|masaustu ayarlarini|uygulama ayarlarina", false;
    "notifPage" => "Bildirim ayarlarını aç", "bildirim ayarlarina|bildirim ayarlarini", false;
    "themePage" => "Tema ayarlarını aç", "tema ayarlarina|tema ayarlarini|gorunum ayarlarina", false;
    "updatesPage" => "Güncelleme ayarlarını aç", "guncelleme ayarlarina|guncelleme ayarlarini", false;
    "drawer" => "Karalamayi aç", "karalamayı|karalamayi|karalama|cekmeceyi|cekmeceye|cekmece", false;
    "search" => "Aramayı aç", "arama|aramayi|arama cubugunu|aramaya", false;
    "studio" => "Odak Stüdyosu’nu aç", "odak studyosunu|odak studyosuna|pomodoroyu|sayaci", false;
    "dark" => "Koyu temaya geç", "koyu modu ac|karanlik modu ac|temayi koyu yap|karanlik temaya gec|siyah temaya gec", false;
    "light" => "Açık temaya geç", "acik modu ac|karanlik modu kapat|koyu modu kapat|temayi acik yap|beyaz temaya gec", false;
    "system" => "Sistem temasına geç", "sistem temasini kullan|cihaz temasini kullan", false;
    "study" => "Ders modunu başlat", "ders modunu ac|ders moduna gec|calisma modunu baslat", false;
    "pause" => "Sayacı duraklat", "odaklanmayi durdur|pomodoroyu durdur|sayaci durdur", false;
    "resume" => "Sayacı devam ettir", "odaklanmaya devam et|sayaci baslat|pomodoroyu baslat", false;
    "zen" => "Zen modunu aç", "zen moduna gec|tam ekran odaklan", false;
    "rain" => "Yağmur sesini aç", "yagmur sesi ac|yagmur sesi cal", false;
    "cafe" => "Kafe sesini aç", "kafe sesi ac|kafe sesi cal", false;
    "wind" => "Rüzgâr sesini aç", "ruzgar sesi ac|ruzgar sesini ac", false;
    "fire" => "Odun ateşi sesini aç", "odun atesi ac|ates sesini ac|somineyi ac|somine sesi ac", false;
    "quiet" => "Ortam sesini kapat", "sesi kapat|yagmur sesini kapat|ortam sesini durdur|sesi durdur", false;
    "backup" => "Şimdi yedek al", "yedek al|verilerimi yedekle|yedek olustur", false;
    "vault" => "AuroraKasa’yı aç", "aurorakasayi ac|kasa klasorunu ac|kasayi ac", true;
    "exportIcs" => "Takvimi dışa aktar", "takvimimi disa aktar|ics olarak disa aktar", true;
    "exportJson" => "JSON yedeğini dışa aktar", "json yedegi al|verilerimi disa aktar", true;
}

const TOGGLES: &[(&str, &str, &str)] = &[
    ("notifyEnabled","Bildirimleri","bildirim|bildirimler|masaustu bildirimlerini|bildirim ayarini"),
    ("autoBackup","Otomatik yedeklemeyi","otomatik yedekleme|otomatik yedekleri"),
    ("autoUpdateCheck","Güncelleme denetimini","otomatik guncellemeyi|otomatik guncellemeleri|otomatik guncelleme kontrolunu"),
    ("clipboardWatch","Pano takibini","akilli panoyu|pano izlemeyi|panoyu izlemeyi"),
    ("autoStart","Oturum açıldığında başlatmayı","otomatik baslatmayi|baslangicta calismayi"),
    ("closeToTray","Tepsiye küçültmeyi","kapatinca tepsiye kucultmeyi|menu cubuguna kucultmeyi"),
    ("alwaysOnTop","Her zaman üstte tutmayı","ustte tutmayi|pencere sabitlemeyi"),
    ("ecoSleepOnBlur","Arka plan uyku modunu","uyku modunu|arka planda uyku modunu"),
    ("glass","Cam efektini","cam gorunumunu|liquid glass|saydamligi|cam efektlerini"),
    ("lite","Performans modunu","hafif modu|verimlilik modunu"),
    ("aiAmbientEnabled","AI önerilerini","akilli onerileri|ai yorumlarini|yapay zeka onerilerini"),
    ("aiAutoOrganize","Otomatik düzenlemeyi","otomatik not duzenlemeyi"),
];

fn command(id: &str, label: &str, confirm: bool) -> Value {
    json!({"op":"appControl","id":id,"label":label,"confirm":confirm})
}

fn catalog() -> Vec<Value> {
    let mut list: Vec<_> = CONTROLS.iter().map(|c| command(c.id,c.title,c.confirm)).collect();
    for &(key, title, _) in TOGGLES {
        for (state, verb) in [("on","aç"),("off","kapat")] {
            let confirm = matches!((key,state), ("autoBackup" | "autoUpdateCheck","off")
                | ("clipboardWatch" | "autoStart","on"));
            list.push(command(&format!("{key}.{state}"), &format!("{title} {verb}"), confirm));
        }
    }
    for n in [5,15,25,45,60] {
        list.push(command(&format!("focus.{n}"),&format!("{n} dakika odaklan"),false));
    }
    list
}

pub(crate) fn proposal(id: &str) -> Option<Value> {
    let mut action = catalog().into_iter().find(|a| a["id"] == id)?;
    action["confirm"] = json!(true);
    Some(action)
}

pub(crate) fn tool() -> Value {
    let ids: Vec<_> = catalog().into_iter().map(|a| a["id"].clone()).collect();
    json!({"type":"function","function":{"name":"propose_app_control",
        "description":"Aurora içinde sayfa açma, odak, ortam sesi veya ayar değişikliği öner. Kullanıcı tıklayana kadar uygulanmaz. study 25 dk odak, yağmur ve Zen açar.",
        "parameters":{"type":"object","properties":{"id":{"type":"string","enum":ids}},"required":["id"]}}})
}

fn one(input: &str) -> Option<Value> {
    let text = input.trim().strip_prefix("beni ").unwrap_or(input.trim());
    let nav = [" gotur"," ac"," goster"," git"," gec"," yonlendir"].iter().find_map(|v| text.strip_suffix(*v));
    for c in CONTROLS {
        let phrase = tr_fold(c.title).replace('’',"");
        if text == phrase || c.aliases.split('|').any(|alias| {
            if matches!(c.id, "home"|"chains"|"calendar"|"today"|"tomorrow"|"week"|"nextWeek"|"month"|"notes"|"holidays"|
                "settings"|"aiPrefs"|"aiKey"|"backupPage"|"desktopPage"|"notifPage"|"themePage"|"updatesPage"|"drawer"|"search"|"studio") {
                nav == Some(alias)
            } else { text == alias }
        }) { return Some(command(c.id,c.title,c.confirm)); }
    }
    for (suffix,on) in [(" ac",true),(" etkinlestir",true),(" aktif et",true),(" kapat",false),(" devre disi birak",false)] {
        if let Some(subject) = text.strip_suffix(suffix) {
            for &(key,label,aliases) in TOGGLES {
                if tr_fold(label) == subject || aliases.split('|').any(|alias| subject == alias) {
                    let id = format!("{key}.{}", if on {"on"} else {"off"});
                    return catalog().into_iter().find(|a| a["id"] == id);
                }
            }
        }
    }
    let (number, tail) = text.split_once(' ')?;
    if matches!(tail,"dk odaklan"|"dakika odaklan"|"dakikalik odak baslat"|"dakikalik sayac baslat"|"dk sayac baslat"|"dakika odaklanma baslat") {
        let id = format!("focus.{number}");
        return catalog().into_iter().find(|a| a["id"] == id);
    }
    None
}

pub(crate) fn parse(message: &str) -> Option<Vec<Value>> {
    if message.len() > 300 || message.contains(['\n',';','"', '“', '”']) { return None; }
    let text = tr_fold(message).replace(['’','\''],"");
    let text = text.trim().trim_end_matches(['.','!']);
    let text = text.strip_prefix("lutfen ").unwrap_or(text);
    let text = text.strip_suffix(" lutfen").unwrap_or(text);
    let polite = text.trim_end_matches('?');
    let text = [" acar misin"," goturur musun"," kapatir misin"," gosterir misin"]
        .iter().zip([" ac"," gotur"," kapat"," goster"])
        .find_map(|(suffix,verb)| polite.strip_suffix(*suffix).map(|s| format!("{s}{verb}")))
        .unwrap_or_else(|| text.to_owned());
    let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ").replace(" sonra ", " ve ");
    let steps: Option<Vec<_>> = normalized.split(" ve ").map(one).collect();
    steps.filter(|list| (1..=3).contains(&list.len()))
}

pub(crate) fn route(message: &str, results: Option<&Value>, db: &crate::db::Database, session: &str) -> Option<Value> {
    let steps = parse(message)?;
    if results.is_none() && steps.iter().all(|s| s["confirm"] == false) {
        return Some(json!({"localControls":steps}));
    }
    let (reply, actions) = if steps.iter().any(|s| s["confirm"] == true) {
        ("Sürdürmek için istediğin işlemi aşağıdan onayla.".to_owned(),steps)
    } else {
        let results = results?.as_array()?;
        let lines = steps.iter().enumerate().map(|(i,step)| {
            let status = match results.get(i).and_then(Value::as_bool) {
                Some(true) => "Uygulandı",
                Some(false) => "Uygulanamadı",
                None => "Atlandı",
            };
            format!("{} · {status}", step["label"].as_str().unwrap_or_default())
        }).collect::<Vec<_>>();
        (lines.join("\n"),vec![])
    };
    let meta = db.append_chat_turn(session,message,&reply,&actions,0);
    Some(json!({"reply":reply,"actions":actions,"session":meta}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_intents_only_and_model_always_needs_a_click() {
        assert_eq!(parse("Zinciri kırmayı aç").unwrap()[0]["id"], "chains");
        assert!(parse("Zinciri kırma nasıl kullanılır?").is_none());
        let steps = parse("Bildirimleri kapat ve beni yarının takvimine götür").unwrap();
        assert_eq!(steps[0]["id"],"notifyEnabled.off");
        assert_eq!(steps[1]["id"],"tomorrow");
        assert_eq!(parse("Beni ayarlara götürür müsün?").unwrap()[0]["id"],"settings");
        assert_eq!(parse("Ders modunu başlat").unwrap()[0]["id"],"study");
        assert_eq!(parse("Pano takibini aç").unwrap()[0]["confirm"],true);
        for input in ["Bildirimleri kapatma","Bildirimleri kapat ve sil","Beni ayarlara götürme",
            "Bildirimleri kapat?", "Uygulamayı sil", "25 dakika odaklan ve belki ayarları aç"] {
            assert!(parse(input).is_none(),"{input}");
        }
        for entry in catalog() {
            assert_eq!(proposal(entry["id"].as_str().unwrap()).unwrap()["confirm"],true);
        }
        assert!(proposal("desktop_quit_app").is_none());
    }
}

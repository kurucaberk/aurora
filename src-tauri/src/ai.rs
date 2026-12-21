use crate::db::{local_enrich_item, week_start, Database};
use crate::models::{tr_fold, utc_now_iso, Item, UserSettings, DEFAULT_MODEL, MAX_VISION_IMAGES};
use crate::schedule::{analyze_day_schedule, week_bounds};
use crate::secrets::{key_hash, SecretStore};
use chrono::{Datelike, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeDelta};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const NVIDIA_ENDPOINT: &str = "https://integrate.api.nvidia.com/v1/chat/completions";

// Model output has no write authority. Only a committed calendar_turn may report success.
fn proposal_reply(reply: String, actions: &[Value]) -> String {
    let folded = tr_fold(&reply);
    if [
        "ekledim", "eklendi", "kaydettim", "kaydedildi", "sildim", "silindi",
        "kaldirdim", "kaldirildi", "isaretledim", "isaretlendi", "tamamlandi",
        "guncelledim", "guncellendi", "iptal ettim", "olusturdum", "olusturuldu",
        "tasidim", "planladim", "duzenledim", "islem tamam", "onayini bekliyorum",
        "eklemis", "kayit tamam", "iptal edildi", "takvimine isledim", "ayarladim",
        "kaydini yaptim", "sildik", "kaldirdik", "ekledik", "tamamladim", "geri aldim",
    ]
    .iter()
    .any(|word| folded.contains(*word))
    {
        if !actions.is_empty() {
            return "Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".to_owned();
        }
        return "Takvimde değişiklik yapmadım. Hangi kaydı ve tarihi kastediyorsun?".to_owned();
    }
    reply
}

#[derive(Clone, Copy)]
struct CallOpts {
    max_tokens: u32,
    temperature: f32,
    timeout_secs: u64,
    json_mode: bool,
    frequency_penalty: f32,
}

pub struct AiClient {
    http: reqwest::Client,
    last_call: Mutex<Option<Instant>>,
}

impl AiClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(75))
            .user_agent("Aurora-Desktop/3.0")
            .build()
            .expect("reqwest client");
        Self {
            http,
            last_call: Mutex::new(None),
        }
    }

    async fn call_nvidia(
        &self,
        api_key: &str,
        messages: Vec<Value>,
        opts: CallOpts,
    ) -> Result<String, String> {
        let key = api_key.trim();
        if key.is_empty() {
            return Err("NVIDIA API anahtarı tanımlı değil.".to_string());
        }

        let wait = {
            let mut guard = self.last_call.lock().unwrap();
            let now = Instant::now();
            let delay = guard
                .and_then(|prev| Duration::from_millis(1100).checked_sub(now.duration_since(prev)));
            *guard = Some(now + delay.unwrap_or_default());
            delay
        };
        if let Some(d) = wait {
            tokio::time::sleep(d).await;
        }

        let mut limit = opts.max_tokens;
        let mut strict_extras = true;
        let deadline = Instant::now() + Duration::from_secs(opts.timeout_secs);

        for attempt in 0..2 {
            let mut body = json!({
                "model": DEFAULT_MODEL,
                "messages": &messages,
                "temperature": opts.temperature,
                "top_p": 0.9,
                "max_tokens": limit,
                "stream": false
            });
            if strict_extras {
                body["chat_template_kwargs"] = json!({ "enable_thinking": false });
                if opts.json_mode {
                    body["response_format"] = json!({ "type": "json_object" });
                }
                if opts.frequency_penalty > 0.0 {
                    body["frequency_penalty"] = json!(opts.frequency_penalty);
                    body["presence_penalty"] = json!(0.15);
                }
            }

            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err("NVIDIA yanıtı zaman aşımına uğradı.".into());
            }

            let resp = self
                .http
                .post(NVIDIA_ENDPOINT)
                .bearer_auth(key)
                .timeout(remaining)
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("NVIDIA NIM bağlantı hatası: {e}"))?;

            let status = resp.status().as_u16();
            if attempt == 0 && matches!(status, 400 | 422) {
                // Some NIM deployments reject optional template/response_format/penalty parameters.
                strict_extras = false;
                limit = limit.max(1024);
                continue;
            }
            if !(200..300).contains(&status) {
                return Err(match status {
                    401 => "NVIDIA anahtarı kabul etmedi (401). Anahtarı kontrol et.".into(),
                    403 => "NVIDIA bu modele erişim izni vermedi (403).".into(),
                    429 => "NVIDIA hız sınırına ulaşıldı (429). Bir süre sonra tekrar dene.".into(),
                    code => format!("NVIDIA API hatası (HTTP {code})"),
                });
            }

            let parsed: Value = resp
                .json()
                .await
                .map_err(|_| "NVIDIA geçerli bir JSON yanıtı göndermedi.".to_string())?;
            let choice = &parsed["choices"][0];
            let answer = visible_answer(choice);
            if !answer.is_empty() {
                return Ok(answer);
            }
            if choice["finish_reason"] == "content_filter" || !choice["message"]["refusal"].is_null() {
                return Err("NVIDIA bu isteği yanıtlamadı. İsteği değiştirip tekrar dene.".into());
            }
            if !choice["message"].is_object() {
                return Err("NVIDIA beklenen mesaj biçimini göndermedi.".into());
            }
            limit = (limit * 2).max(1024);
        }

        Err("NVIDIA bağlantısı kuruldu ancak model yanıt metni üretmedi. Bir süre sonra tekrar dene.".into())
    }

    pub async fn test_connection(&self, raw_key: &str, secrets: &SecretStore) -> Value {
        let key = if raw_key.trim().is_empty() || raw_key.contains("••••") {
            secrets.retry_api_key()
        } else {
            raw_key.trim().to_string()
        };
        if key.is_empty() {
            return json!({
                "ok": false,
                "model": DEFAULT_MODEL,
                "error": if cfg!(target_os = "macos") {
                    "Anahtara erişilemedi. NVIDIA anahtarını gir veya Anahtar Zinciri erişimine izin verip tekrar dene."
                } else {
                    "API anahtarı boş. Ayarlar'dan NVIDIA NIM anahtarını gir."
                }
            });
        }
        let start = Instant::now();
        let msgs = vec![json!({ "role": "user", "content": "Sadece 'OK' yaz." })];
        let opts = CallOpts {
            max_tokens: 64,
            temperature: 0.1,
            timeout_secs: 45,
            json_mode: false,
            frequency_penalty: 0.0,
        };
        match self.call_nvidia(&key, msgs, opts).await {
            Ok(reply) => {
                if secrets.passive_key() == key {
                    secrets.set_verified_hash(&key_hash(&key));
                }
                json!({
                    "ok": true,
                    "model": DEFAULT_MODEL,
                    "latencyMs": start.elapsed().as_millis() as u64,
                    "response": reply.chars().take(60).collect::<String>()
                })
            }
            Err(err) => json!({ "ok": false, "model": DEFAULT_MODEL, "error": err }),
        }
    }

    pub async fn get_daily(&self, force: bool, db: &Database, secrets: &SecretStore) -> Value {
        let today = Local::now().format("%Y-%m-%d").to_string();
        if !force {
            if let Some(mut cached) = db.get_ai_cache(&today) {
                filter_proposals(&mut cached, "quickActions", Local::now().naive_local());
                return json!({ "cached": true, "fallback": false, "data": cached });
            }
        }

        let settings = db.preferences();
        let api_key = if force { secrets.get_api_key() } else { secrets.passive_key() };
        let daily_fallback = || {
            let (start, end) = week_bounds(&today);
            build_local_daily(&today, &db.calendar_items(&start, &end, None), &settings)
        };

        if api_key.is_empty() {
            let local = daily_fallback();
            return json!({ "cached": false, "fallback": true, "data": local });
        }

        let summary = build_context_summary(&today, &db.active_context(), &settings, "");
        let sys = format!(
            "Sen Aurora kişisel planlama asistanısın. {} Tek bir geçerli JSON nesnesi döndür; tekrar etme.\n\
             Şema: {{\"headline\":\"kısa başlık\",\"suggestion\":\"en fazla 2 cümle doğal Türkçe tavsiye\",\"quickActions\":[{{\"label\":\"kısa buton\",\"title\":\"etkinlik başlığı\",\"shortLabel\":\"tek kelime\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"priority\":2,\"tags\":[\"plan\"]}}]}}.\n\
             Bugün: {today} ({}). {}",
            planning_clock(),
            tr_weekday_today(),
            tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": format!("Kullanıcı özeti:\n{summary}\n\nBugün için 1-2 somut aksiyon öner.") }),
        ];
        let opts = CallOpts {
            max_tokens: 600,
            temperature: 0.3,
            timeout_secs: 45,
            json_mode: true,
            frequency_penalty: 0.35,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(mut obj) = extract_json_object(&raw) {
                    if obj.get("headline").is_some() && obj.get("suggestion").is_some() {
                        secrets.set_verified_hash(&key_hash(&api_key));
                        filter_proposals(&mut obj, "quickActions", Local::now().naive_local());
                        db.set_ai_cache(&today, &obj);
                        return json!({ "cached": false, "fallback": false, "data": obj });
                    }
                }
                let local = daily_fallback();
                json!({ "cached": false, "fallback": true, "errorReason": "AI çıktısı ayrıştırılamadı.", "data": local })
            }
            Err(err) => {
                let local = daily_fallback();
                json!({ "cached": false, "fallback": true, "errorReason": err, "data": local })
            }
        }
    }

    pub async fn get_ambient(&self, force: bool, db: &Database, secrets: &SecretStore) -> Value {
        let settings = db.preferences();
        if !settings.ai_ambient_enabled {
            return json!({ "ok": true, "disabled": true, "mode": "off", "insights": {} });
        }
        let today = Local::now().format("%Y-%m-%d").to_string();
        let ctx = build_context_summary(&today, &db.active_context(), &settings, "");
        let fp = key_hash(&format!("{ctx}\0{}", tone_directive(&settings)));

        if !force {
            if let Some(cached) = db.get_ai_cache("ambient_v4") {
                if cached["fingerprint"].as_str() == Some(&fp) {
                    return json!({
                        "ok": true,
                        "mode": cached["mode"].as_str().unwrap_or("ai"),
                        "cached": true,
                        "insights": cached["insights"],
                        "updatedAt": cached["updatedAt"]
                    });
                }
            }
        }

        let api_key = if force { secrets.get_api_key() } else { secrets.passive_key() };
        let (start, end) = week_bounds(&today);
        let local = build_local_ambient(
            &today,
            &db.calendar_items(&start, &end, None),
            &settings,
            db.unscheduled_count(),
        );
        if api_key.is_empty() {
            return json!({ "ok": true, "mode": "local", "cached": false, "insights": local, "updatedAt": utc_now_iso() });
        }

        let sys = format!(
            "Sen Aurora'nın sessiz inceleme motorusun. Tek bir geçerli JSON nesnesi döndür:\n\
             {{\"home\":\"...\",\"calendar\":\"...\",\"calendarDay\":\"...\",\"notes\":\"...\",\"holidays\":\"...\"}}.\n\
             Her alan tek cümle, sakin ve doğal Türkçe olsun. {}",
            tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": ctx }),
        ];
        let opts = CallOpts {
            max_tokens: 400,
            temperature: 0.25,
            timeout_secs: 35,
            json_mode: true,
            frequency_penalty: 0.3,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_json_object(&raw) {
                    if obj.get("home").is_some() {
                        secrets.set_verified_hash(&key_hash(&api_key));
                        let now = utc_now_iso();
                        db.set_ai_cache(
                            "ambient_v4",
                            &json!({ "fingerprint": fp, "mode": "ai", "insights": obj, "updatedAt": now }),
                        );
                        return json!({ "ok": true, "mode": "ai", "cached": false, "insights": obj, "updatedAt": now });
                    }
                }
                json!({ "ok": true, "mode": "local", "cached": false, "insights": local, "updatedAt": utc_now_iso() })
            }
            Err(_) => json!({ "ok": true, "mode": "local", "cached": false, "insights": local, "updatedAt": utc_now_iso() }),
        }
    }

    pub async fn plan_prompt(&self, payload: &Value, db: &Database, secrets: &SecretStore) -> Value {
        let prompt = payload["prompt"].as_str().unwrap_or("").trim();
        let today = payload["context"]["today"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
        if prompt.is_empty() {
            return json!({ "fallback": true, "summary": "Plan metni boş.", "actions": [] });
        }
        let settings = db.preferences();
        let api_key = secrets.get_api_key();

        let local_fb = || {
            json!({
                "fallback": true,
                "summary": "Yerel mod: metnin tek adım olarak hazırlandı.",
                "actions": [{
                    "title": prompt.chars().take(72).collect::<String>(),
                    "shortLabel": prompt.split_whitespace().next().unwrap_or("Plan").chars().take(12).collect::<String>(),
                    "content": "",
                    "type": "event",
                    "date": payload["context"]["detectedDate"].as_str().filter(|s| !s.is_empty()).unwrap_or(&today),
                    "time": payload["context"]["detectedTime"].as_str().unwrap_or(""),
                    "priority": 1,
                    "tags": ["plan"]
                }]
            })
        };

        if api_key.is_empty() {
            return local_fb();
        }

        let sys = format!(
            "Sen Aurora planlayıcısısın. Kullanıcının isteğini yapılandırılmış adımlara böl. Tek bir geçerli JSON nesnesi döndür:\n\
             {{\"summary\":\"kısa özet\",\"actions\":[{{\"title\":\"...\",\"shortLabel\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"priority\":0-3,\"tags\":[\"plan\"]}}]}}.\n\
             Bugün: {today} ({}). {} {}",
            tr_weekday_today(),
            planning_clock(),
            tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": prompt }),
        ];
        let opts = CallOpts {
            max_tokens: 700,
            temperature: 0.25,
            timeout_secs: 45,
            json_mode: true,
            frequency_penalty: 0.35,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(mut obj) = extract_json_object(&raw) {
                    secrets.set_verified_hash(&key_hash(&api_key));
                    filter_proposals(&mut obj, "actions", Local::now().naive_local());
                    return json!({
                        "fallback": false,
                        "summary": obj["summary"].as_str().unwrap_or("Plan hazırlandı."),
                        "actions": obj["actions"].as_array().cloned().unwrap_or_default()
                    });
                }
                let mut fb = local_fb();
                fb["errorReason"] = Value::String("AI çıktısı ayrıştırılamadı.".to_string());
                fb
            }
            Err(err) => {
                let mut fb = local_fb();
                fb["errorReason"] = Value::String(err);
                fb
            }
        }
    }

    pub async fn chat_reply(&self, payload: &Value, db: &Database, secrets: &SecretStore) -> Value {
        let message = payload["message"].as_str().unwrap_or("").trim();
        let session_id = payload["sessionId"].as_str().unwrap_or("").trim();
        let images: Vec<String> = payload["imageDataUrls"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str())
                    .filter(|s| s.starts_with("data:image/"))
                    .take(MAX_VISION_IMAGES)
                    .map(|s| s.to_string())
                    .collect()
            })
            .unwrap_or_default();

        if message.is_empty() && images.is_empty() {
            return json!({ "fallback": true, "reply": "Lütfen bir mesaj yaz veya görsel ekle.", "actions": [] });
        }

        let today = Local::now().format("%Y-%m-%d").to_string();
        let tomorrow = (Local::now().date_naive() + TimeDelta::days(1))
            .format("%Y-%m-%d")
            .to_string();
        let settings = db.preferences();
        let api_key = secrets.get_api_key();

        let (reply, actions, fallback) = if api_key.is_empty() {
            (
                if cfg!(target_os = "macos") {
                    "Ayarlar’dan NVIDIA anahtarını ekle veya kayıtlı anahtar için “Bağlantıyı Test Et”e bas."
                } else {
                    "Sohbete başlamak için Ayarlar’dan NVIDIA anahtarını ekle."
                }
                .to_string(),
                Vec::new(),
                true,
            )
        } else {
            // Pull all items so query-relevant records (e.g. a future week like 28 Aralık)
            // are never cut off by a small 28-item cap.
            let all_items = db.list_items();
            let history_text = collect_history_hint(payload);
            let search_query = format!("{message} {history_text}");
            let ctx = build_context_summary(&today, &all_items, &settings, &search_query);
            let clock = planning_clock();

            let sys = format!(
                "Sen Aurora kişisel planlama asistanısın. Yanıtını kısa ve sade Türkçeyle yaz. İlk cümlede sonucu söyle. {clock}\n\
                 Bugün: {today} ({}) | Yarın: {tomorrow}\n\n\
                 KULLANICI KAYITLARI:\n{ctx}\n\n\
                 KESİN KURALLAR:\n\
                 1. YALNIZCA tek bir geçerli JSON nesnesi döndür: {{\"reply\":\"...\",\"actions\":[...]}}. JSON dışına metin yazma ve JSON nesnesini ASLA tekrarlama.\n\
                 2. Takvimi doğrudan değiştiremezsin; arayüz `actions` dizisindeki her öneriyi kullanıcıya tıklanabilir onay butonu olarak sunar. Bu yüzden:\n\
                    - İşlemin zaten yapıldığını ASLA söyleme ('sildim/ekledim/kaldırdım' deme; 'aşağıdan onaylayabilirsin' veya 'kaldırma önerisini hazırladım' de).\n\
                    - Kullanıcı silme, kaldırma, ekleme veya taşıma istediğinde listede eşleşen kayıt(lar) varsa 'emin misiniz?' ya da gereksiz tarih/saat sorusu SORMA — doğrudan `actions` dizisine koy.\n\
                 3. Silme / kaldırma / 'tam tersini yap' istendiğinde geçmiş konuşmaya ve yukarıdaki kayıt listesine bak. Eşleşen TÜM kayıtlar için gerçek `itemId` ile silme aksiyonu üret:\n\
                    {{\"op\":\"delete\",\"itemId\":\"GERCEK_ID\",\"title\":\"Kayıt Başlığı\",\"label\":\"Kayıt Başlığı\"}}\n\
                    Eşleşen kayıt yoksa uydurma `itemId` yazma; listedeki yakın kayıtları kısaca bildir.\n\
                 4. Yeni etkinlik veya not ekleme istendiğinde:\n\
                    {{\"op\":\"add\",\"label\":\"...\",\"title\":\"...\",\"shortLabel\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM veya boş\",\"priority\":0-3,\"tags\":[\"plan\"]}}\n\
                 5. Kullanıcı tüm haftayı işaretlemek isterse tek bir işlem öner:\n\
                    {{\"op\":\"addWeek\",\"title\":\"Final haftası\",\"date\":\"YYYY-MM-DD\",\"endDate\":\"YYYY-MM-DD\"}} (başlangıç pazartesi, bitiş aynı haftanın pazarı).\n\
                 6. Özet istendiğinde takvimdeki gerçek kayıtları özetle; geçmiş saatler için ekleme teklif etme. Teknik kod veya ham hata gösterme.\n\
                 7. {}",
                tr_weekday_today(),
                tone_directive(&settings)
            );

            let mut msgs = vec![json!({ "role": "system", "content": sys })];
            if let Some(hist) = payload["history"].as_array() {
                for h in hist.iter().rev().take(8).rev() {
                    let role = h["role"].as_str().unwrap_or("");
                    let content = h["content"].as_str().unwrap_or("").trim();
                    if role == "user" && !content.is_empty() {
                        msgs.push(json!({ "role": "user", "content": content }));
                    } else if role == "assistant" && !content.is_empty() {
                        // Keep prior assistant turns in the exact JSON envelope requested by system prompt
                        let as_json = json!({ "reply": content, "actions": [] }).to_string();
                        msgs.push(json!({ "role": "assistant", "content": as_json }));
                    }
                }
            }

            if images.is_empty() {
                msgs.push(json!({ "role": "user", "content": message }));
            } else {
                let mut parts = vec![json!({
                    "type": "text",
                    "text": if message.is_empty() {
                        "Bu görselleri incele ve takvime eklenebilecek etkinlikleri JSON formatında çıkar."
                    } else {
                        message
                    }
                })];
                for img in &images {
                    parts.push(json!({ "type": "image_url", "image_url": { "url": img } }));
                }
                msgs.push(json!({ "role": "user", "content": parts }));
            }

            let opts = CallOpts {
                max_tokens: 900,
                temperature: 0.25,
                timeout_secs: 70,
                json_mode: true,
                frequency_penalty: 0.45,
            };

            match self.call_nvidia(&api_key, msgs, opts).await {
                Ok(raw) => {
                    secrets.set_verified_hash(&key_hash(&api_key));
                    let received = Local::now().naive_local();
                    let (parsed_reply, parsed_actions) =
                        parse_chat_response(&raw, &all_items, db, received);
                    (parsed_reply, parsed_actions, false)
                }
                Err(err) => (err, Vec::new(), true),
            }
        };

        let reply = proposal_reply(reply, &actions);
        let sess_meta = db.append_chat_turn(
            session_id,
            if message.is_empty() { "[Görsel]" } else { message },
            &reply,
            &actions,
            images.len(),
        );

        json!({
            "fallback": fallback,
            "reply": reply,
            "actions": actions,
            "session": sess_meta
        })
    }

    pub async fn analyze_vision(&self, payload: &Value, db: &Database, secrets: &SecretStore) -> Value {
        let mut images: Vec<String> = payload["imageDataUrls"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str())
                    .filter(|s| s.starts_with("data:image/"))
                    .take(MAX_VISION_IMAGES)
                    .map(|s| s.to_string())
                    .collect()
            })
            .unwrap_or_default();
        if images.is_empty() {
            if let Some(single) = payload["imageDataUrl"].as_str() {
                if single.starts_with("data:image/") {
                    images.push(single.to_string());
                }
            }
        }
        if images.is_empty() {
            return json!({ "fallback": true, "errorReason": "Analiz edilecek görsel bulunamadı.", "items": [] });
        }

        let api_key = secrets.get_api_key();
        if api_key.is_empty() {
            return json!({
                "fallback": true,
                "errorReason": "Görsel AI için Ayarlar sekmesinden NVIDIA API anahtarını eklemen gerekiyor.",
                "items": []
            });
        }

        let today = payload["context"]["today"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
        let hint = payload["hint"].as_str().unwrap_or("").trim();
        let settings = db.preferences();

        let sys = format!(
            "Sen Aurora Vision AI'sın. Görsellerdeki ders programı, sınav takvimi, uçak/tren bileti veya notları çıkar. \
             Biletlerde `time` alanına HER ZAMAN kalkış saatini yaz, varış saatini açıklamaya ekle. Bugün: {today}. \
             Tek bir geçerli JSON nesnesi döndür: {{\"summary\":\"kısa özet\",\"items\":[{{\"title\":\"...\",\"shortLabel\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"description\":\"...\",\"priority\":0-3,\"tags\":[\"plan\"]}}]}}. {}",
            tone_directive(&settings)
        );
        let mut parts = vec![json!({
            "type": "text",
            "text": if hint.is_empty() {
                "Görseldeki tüm etkinlik, sınav veya bilet bilgilerini JSON olarak çıkar.".to_string()
            } else {
                format!("Görseldeki bilgileri çıkar. Kullanıcı notu: {hint}")
            }
        })];
        for img in &images {
            parts.push(json!({ "type": "image_url", "image_url": { "url": img } }));
        }
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": parts }),
        ];
        let opts = CallOpts {
            max_tokens: 1500,
            temperature: 0.2,
            timeout_secs: 75,
            json_mode: true,
            frequency_penalty: 0.3,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                secrets.set_verified_hash(&key_hash(&api_key));
                if let Some(obj) = extract_json_object(&raw) {
                    return json!({
                        "fallback": false,
                        "summary": obj["summary"].as_str().unwrap_or("Görseller analiz edildi."),
                        "items": obj["items"].as_array().cloned().unwrap_or_default()
                    });
                }
                json!({ "fallback": true, "errorReason": "Görsel analizi JSON olarak ayrıştırılamadı.", "items": [] })
            }
            Err(err) => json!({ "fallback": true, "errorReason": err, "items": [] }),
        }
    }

    pub async fn parse_quick(&self, payload: &Value, secrets: &SecretStore) -> Value {
        let text = payload["text"].as_str().unwrap_or("").trim();
        let today = payload["today"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string());
        let weekday = payload["weekday"].as_str().unwrap_or("");
        let api_key = secrets.passive_key();

        if text.is_empty() || api_key.is_empty() {
            return json!({ "fallback": true, "parsed": Value::Null, "items": [] });
        }

        let sys = format!(
            "Türkçe plan metnini ayrıştır. Bugün: {today} ({weekday}). \
             Tek bir geçerli JSON nesnesi döndür: {{\"items\":[{{\"title\":\"...\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM veya null\",\"durationMin\":60,\"type\":\"event|note\",\"priority\":0-3,\"description\":\"...\",\"tags\":[\"plan\"]}}]}}."
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": text }),
        ];
        let opts = CallOpts {
            max_tokens: 450,
            temperature: 0.1,
            timeout_secs: 25,
            json_mode: true,
            frequency_penalty: 0.2,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_json_object(&raw) {
                    let arr = obj["items"].as_array().cloned().unwrap_or_default();
                    let first = arr.first().cloned().unwrap_or(Value::Null);
                    return json!({ "fallback": false, "parsed": first, "items": arr });
                }
                json!({ "fallback": true, "parsed": Value::Null, "items": [] })
            }
            Err(_) => json!({ "fallback": true, "parsed": Value::Null, "items": [] }),
        }
    }

    pub async fn organize_items(&self, db: &Database) -> Value {
        let items = db.list_items();
        let mut updated = 0usize;
        for it in items {
            let needs_label = it.short_label.trim().is_empty();
            let needs_tags = it.tags.is_empty();
            if needs_label || needs_tags {
                let before = (it.short_label.clone(), it.tags.clone(), it.priority);
                let enriched = local_enrich_item(it);
                if enriched.short_label != before.0
                    || enriched.tags != before.1
                    || enriched.priority != before.2
                {
                    db.update_item_enrichment(
                        &enriched.id,
                        &enriched.short_label,
                        &enriched.tags,
                        enriched.priority,
                    );
                    updated += 1;
                }
            }
        }
        json!({ "ok": true, "updated": updated, "mode": "local" })
    }

    pub async fn polish_item(&self, payload: &Value, db: &Database, secrets: &SecretStore) -> Value {
        let mode = payload["mode"].as_str().unwrap_or("note");
        let title = payload["title"].as_str().unwrap_or("").trim();
        let content = payload["content"].as_str().unwrap_or("").trim();
        let url = payload["url"].as_str().unwrap_or("").trim();
        let api_key = secrets.get_api_key();

        let fallback_item = || {
            let clean_title = if !title.is_empty() {
                title.chars().take(72).collect::<String>()
            } else {
                content.lines().next().unwrap_or("Not").trim().chars().take(72).collect()
            };
            let mut body = content.to_string();
            if !url.is_empty() && !body.contains(url) {
                if !body.is_empty() {
                    body.push('\n');
                }
                body.push_str(url);
            }
            json!({
                "ok": true,
                "item": {
                    "title": clean_title,
                    "content": body,
                    "type": "note",
                    "date": "",
                    "time": "",
                    "priority": 0,
                    "tags": ["not"],
                    "shortLabel": clean_title.split_whitespace().next().unwrap_or("Not").chars().take(12).collect::<String>()
                }
            })
        };

        if api_key.is_empty() {
            return fallback_item();
        }

        let today = Local::now().format("%Y-%m-%d").to_string();
        let settings = db.preferences();
        let sys = format!(
            "Notu/kaydı temizle, imlayı düzelt ve yapılandır. Mod: {mode}. Bugün: {today}. \
             Tek bir geçerli JSON nesnesi döndür: {{\"title\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD veya boş\",\"time\":\"HH:MM veya boş\",\"priority\":0-3,\"tags\":[\"not\"],\"shortLabel\":\"...\"}}. {}",
            tone_directive(&settings)
        );
        let user_msg = format!("Başlık: {title}\nİçerik: {content}\nURL: {url}");
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": user_msg }),
        ];
        let opts = CallOpts {
            max_tokens: 500,
            temperature: 0.25,
            timeout_secs: 35,
            json_mode: true,
            frequency_penalty: 0.25,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_json_object(&raw) {
                    return json!({ "ok": true, "item": obj });
                }
                fallback_item()
            }
            Err(_) => fallback_item(),
        }
    }

    pub async fn optimize_prompt(&self, payload: &Value, secrets: &SecretStore) -> Value {
        let instructions = payload["instructions"].as_str().unwrap_or("").trim();
        let tone = payload["tone"].as_str().unwrap_or("balanced");
        if instructions.is_empty() {
            return json!({ "ok": false, "error": "Önce bir talimat yaz." });
        }
        let api_key = secrets.get_api_key();
        if api_key.is_empty() {
            return json!({ "ok": false, "error": "Talimat düzenlemek için NVIDIA API anahtarı gerekli." });
        }
        let sys = "Kullanıcının yapay zekâ kişiselleştirme talimatını daha net, tutarlı ve en fazla 450 karakter olacak şekilde Türkçe yeniden yaz. Sadece düzenlenmiş talimat metnini döndür.";
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": format!("Üslup: {tone}\nHam talimat: {instructions}") }),
        ];
        let opts = CallOpts {
            max_tokens: 260,
            temperature: 0.25,
            timeout_secs: 30,
            json_mode: false,
            frequency_penalty: 0.25,
        };
        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(opt) => json!({ "ok": true, "optimized": opt.chars().take(500).collect::<String>() }),
            Err(err) => json!({ "ok": false, "error": err }),
        }
    }
}

// ==========================================================================
// Chat Response Parsing, Action Validation & Deduplication
// ==========================================================================

fn collect_history_hint(payload: &Value) -> String {
    payload["history"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .rev()
                .take(4)
                .filter_map(|m| m["content"].as_str())
                .collect::<Vec<_>>()
                .join(" ")
        })
        .unwrap_or_default()
}

fn parse_chat_response(
    raw: &str,
    items: &[Item],
    db: &Database,
    received: NaiveDateTime,
) -> (String, Vec<Value>) {
    if let Some(obj) = extract_json_object(raw) {
        let reply = obj["reply"]
            .as_str()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".to_string());
        let raw_acts = obj["actions"].as_array().cloned().unwrap_or_default();
        let actions = sanitize_chat_actions(raw_acts, items, db, received);
        return (reply, actions);
    }

    // Never leak raw JSON strings into the chat bubble even if the model truncated mid-output
    if let Some(recovered) = recover_reply_field(raw) {
        return (recovered, Vec::new());
    }

    let trimmed = raw.trim();
    if trimmed.starts_with('{') || trimmed.contains("\"reply\"") || trimmed.contains("\"actions\"") {
        return (
            "Yanıt biçimlendirilirken sorun oluştu. İsteğini kısaca tekrar yazar mısın?".to_string(),
            Vec::new(),
        );
    }
    (trimmed.to_string(), Vec::new())
}

fn sanitize_chat_actions(
    raw_acts: Vec<Value>,
    items: &[Item],
    db: &Database,
    received: NaiveDateTime,
) -> Vec<Value> {
    let by_id: HashMap<&str, &Item> = items.iter().map(|i| (i.id.as_str(), i)).collect();
    let mut seen_keys: HashSet<String> = HashSet::new();
    let mut out = Vec::new();

    for a in raw_acts {
        let op = a["op"].as_str().unwrap_or("").trim();
        if op == "delete" {
            let explicit_id = a["itemId"].as_str().unwrap_or("").trim();
            let resolved = if !explicit_id.is_empty() && db.item_exists(explicit_id) {
                by_id.get(explicit_id).copied()
            } else {
                // Fallback match by title + optional date if model omitted or mistyped itemId
                let want_title = tr_fold(
                    a["title"]
                        .as_str()
                        .or_else(|| a["label"].as_str())
                        .unwrap_or(""),
                );
                let want_date = a["date"].as_str().unwrap_or("").trim();
                if want_title.len() < 3 {
                    None
                } else {
                    items.iter().find(|it| {
                        let t = tr_fold(&it.title);
                        let title_ok =
                            t == want_title || t.contains(&want_title) || want_title.contains(&t);
                        let date_ok = want_date.is_empty() || it.date == want_date;
                        title_ok && date_ok
                    })
                }
            };

            if let Some(real) = resolved {
                if seen_keys.insert(format!("del:{}", real.id)) {
                    let display_date = format_tr_date(&real.date);
                    let label = match (display_date.is_empty(), real.time.is_empty()) {
                        (false, false) => format!("{} ({} {})", real.title, display_date, real.time),
                        (false, true) => format!("{} ({})", real.title, display_date),
                        _ => real.title.clone(),
                    };
                    out.push(json!({
                        "op": "delete",
                        "itemId": real.id,
                        "title": real.title,
                        "label": label,
                        "date": real.date,
                        "time": real.time
                    }));
                }
            }
        } else if op == "addWeek" {
            if let Some(start) = week_start(&a) {
                let title = a["title"]
                    .as_str()
                    .or_else(|| a["label"].as_str())
                    .unwrap_or("Hafta Planı")
                    .trim();
                if !title.is_empty() && seen_keys.insert(format!("week:{}|{}", tr_fold(title), start)) {
                    out.push(a);
                }
            }
        } else if op == "add" {
            let title = a["title"].as_str().unwrap_or("").trim();
            if !title.is_empty() && eligible_proposal(&a, received) {
                let date = a["date"].as_str().unwrap_or("").trim();
                let time = a["time"].as_str().unwrap_or("").trim();
                if seen_keys.insert(format!("add:{}|{}|{}", tr_fold(title), date, time)) {
                    out.push(a);
                }
            }
        }
    }

    out
}

fn format_tr_date(ymd: &str) -> String {
    NaiveDate::parse_from_str(ymd.trim(), "%Y-%m-%d")
        .map(|d| d.format("%d.%m.%Y").to_string())
        .unwrap_or_default()
}

fn planning_clock() -> String {
    format!(
        "Yerel tarih ve saat {}. Yeni etkinlik önerileri yalnızca gelecekte olsun. \
         Yanıt metnindeki tarihleri GG.AA.YYYY biçiminde, JSON date ve endDate alanlarını YYYY-MM-DD biçiminde yaz.",
        Local::now().format("%d.%m.%Y %H:%M")
    )
}

fn tr_weekday_today() -> &'static str {
    match Local::now().weekday() {
        chrono::Weekday::Mon => "Pazartesi",
        chrono::Weekday::Tue => "Salı",
        chrono::Weekday::Wed => "Çarşamba",
        chrono::Weekday::Thu => "Perşembe",
        chrono::Weekday::Fri => "Cuma",
        chrono::Weekday::Sat => "Cumartesi",
        chrono::Weekday::Sun => "Pazar",
    }
}

// Check at response time and again when reading cached suggestions. The UI
// checks at activation as a conversation may stay open past the proposed time.
fn eligible_proposal(action: &Value, now: NaiveDateTime) -> bool {
    if action["op"] == "delete" || action["mode"] == "open" || action["op"] == "addWeek" {
        return true;
    }
    let date = match action["date"].as_str().unwrap_or("").trim() {
        "" => now.date(),
        raw => match NaiveDate::parse_from_str(raw, "%Y-%m-%d") {
            Ok(date) => date,
            Err(_) => return false,
        },
    };
    let time = action["time"].as_str().unwrap_or("").trim();
    if time.is_empty() {
        return date >= now.date();
    }
    NaiveTime::parse_from_str(&time.replace('.', ":"), "%H:%M")
        .is_ok_and(|time| date.and_time(time) > now)
}

fn filter_proposals(data: &mut Value, key: &str, now: NaiveDateTime) {
    if let Some(actions) = data.get_mut(key).and_then(Value::as_array_mut) {
        actions.retain(|a| eligible_proposal(a, now));
    }
}

fn tone_directive(settings: &UserSettings) -> String {
    let base = match settings.ai_tone.as_str() {
        "concise" => "Çok kısa ve doğrudan yaz.",
        "motivating" => "Pozitif ve destekleyici bir dil kullan.",
        "formal" => "Resmi ve saygılı bir dil kullan.",
        _ => "Doğal, sakin ve dengeli bir Türkçe kullan.",
    };
    if settings.ai_personal_instructions.trim().is_empty() {
        base.to_string()
    } else {
        format!("{base} Kullanıcı talimatı: {}", settings.ai_personal_instructions.trim())
    }
}

fn build_context_summary(today: &str, items: &[Item], settings: &UserSettings, query: &str) -> String {
    let mut lines = vec![format!(
        "Kullanıcı: {} | Rol: {} | Bugün: {today} ({})",
        settings.name,
        settings.role,
        tr_weekday_today()
    )];

    let q_words: Vec<String> = tr_fold(query)
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() >= 2)
        .map(|w| w.to_string())
        .collect();

    let mut ranked: Vec<(i32, &Item)> = items
        .iter()
        .map(|it| {
            let mut score = 0i32;
            if !it.completed {
                score += 20;
            }
            if !it.date.is_empty() && it.date.as_str() >= today {
                score += 15;
            }
            if !q_words.is_empty() {
                let tr_d = format_tr_date(&it.date);
                let hay = tr_fold(&format!(
                    "{} {} {} {}",
                    it.title,
                    it.date,
                    tr_d,
                    it.tags.join(" ")
                ));
                for w in &q_words {
                    if hay.contains(w.as_str()) {
                        score += 60;
                    }
                }
            }
            (score, it)
        })
        .collect();

    ranked.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.date.cmp(&b.1.date)));

    if ranked.is_empty() {
        lines.push("Kayıtlı etkinlik veya not yok.".to_string());
    } else {
        lines.push("Kayıtlar (itemId | tarih saat | durum | başlık | önem):".to_string());
        for (_, it) in ranked.into_iter().take(60) {
            let date_lbl = if it.date.is_empty() { "tarihsiz" } else { &it.date };
            let time_lbl = if it.time.is_empty() { "tüm-gün" } else { &it.time };
            let status_lbl = if it.completed { "bitti" } else { "aktif" };
            lines.push(format!(
                "- {} | {} {} | {} | {} | önem:{}",
                it.id, date_lbl, time_lbl, status_lbl, it.title, it.priority
            ));
        }
    }
    lines.join("\n")
}

fn build_local_daily(today: &str, items: &[Item], settings: &UserSettings) -> Value {
    let active_today = items.iter().any(|i| !i.completed && i.date == today);
    let sched = analyze_day_schedule(today, items, settings);
    let has_conflict = sched["conflicts"].as_array().map(|a| !a.is_empty()).unwrap_or(false);
    let tomorrow = (Local::now().date_naive() + TimeDelta::days(1))
        .format("%Y-%m-%d")
        .to_string();

    let (headline, suggestion) = if has_conflict {
        (
            "Saat Çakışması Tespit Edildi",
            "Bugün üst üste binen etkinliklerin var. Takvim → Günlük Akış görünümünden tek tıkla çakışmaları çözebilirsin.",
        )
    } else if active_today {
        (
            "Günün Planı Hazır",
            "Bugünkü öncelikli görevine odaklanıp aralarda kısa molalar vererek sakin bir tempo yakalayabilirsin.",
        )
    } else {
        (
            "Sakin Bir Gün",
            "Bugün için bekleyen kayıt görünmüyor; dinlenebilir veya yaklaşan hedeflerin için kısa bir odak bloğu ekleyebilirsin.",
        )
    };

    json!({
        "headline": headline,
        "suggestion": suggestion,
        "quickActions": [{
            "label": "45 Dk Odaklanma Bloğu",
            "title": "Odaklanma Bloğu",
            "shortLabel": "Odak",
            "date": tomorrow,
            "time": "14:00",
            "priority": 2,
            "tags": ["plan"]
        }]
    })
}

fn build_local_ambient(today: &str, items: &[Item], settings: &UserSettings, unscheduled: usize) -> Value {
    let sched = analyze_day_schedule(today, items, settings);
    json!({
        "home": sched["dayInsight"].as_str().unwrap_or("Günün sakin görünüyor."),
        "calendar": "Aylık görünüm ile 24 saatlik Günlük Akış arasında geçerek çakışmaları kolayca yönetebilirsin.",
        "calendarDay": sched["dayInsight"].as_str().unwrap_or("Bugün sakin görünüyor."),
        "notes": if unscheduled > 0 {
            format!("Tarihsiz duran {unscheduled} notun var; önemlilerine tarih ekleyip takvimine bağlayabilirsin.")
        } else {
            "Notların düzenli duruyor; metin içine tarih yazarsan takvimine otomatik işlenir.".to_string()
        },
        "holidays": "Resmi tatil dönemlerini sınav ve çalışma düzenini bölmeden dinlenme bloklarına dönüştürebilirsin."
    })
}

fn visible_answer(choice: &Value) -> String {
    let content = &choice["message"]["content"];
    let text = match content {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts
            .iter()
            .filter(|part| part["type"] == "text" || part["type"] == "output_text")
            .filter_map(|part| part["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    };
    strip_think_tags(&text)
}

fn strip_think_tags(s: &str) -> String {
    let mut out = s.to_string();
    while let Some(start) = out.find("<think>") {
        if let Some(end) = out[start..].find("</think>") {
            out.replace_range(start..start + end + 8, "");
        } else {
            out.truncate(start);
            break;
        }
    }
    out.trim().to_string()
}

/// String-aware balanced-brace scanner that extracts the FIRST complete valid JSON object.
/// Fixes repeated `{...}\n{...}\n{...` model outputs that broke naive first-`{`..last-`}` slicing.
fn extract_json_object(raw: &str) -> Option<Value> {
    let cleaned = raw
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();

    if let Ok(v) = serde_json::from_str::<Value>(cleaned) {
        if v.is_object() {
            return Some(v);
        }
    }

    let bytes = cleaned.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'{' {
            let start = i;
            let mut depth: i32 = 0;
            let mut in_string = false;
            let mut escaped = false;
            let mut j = start;
            while j < bytes.len() {
                let b = bytes[j];
                if in_string {
                    if escaped {
                        escaped = false;
                    } else if b == b'\\' {
                        escaped = true;
                    } else if b == b'"' {
                        in_string = false;
                    }
                } else {
                    match b {
                        b'"' => in_string = true,
                        b'{' => depth += 1,
                        b'}' => {
                            depth -= 1;
                            if depth == 0 {
                                if let Some(slice) = cleaned.get(start..=j) {
                                    if let Ok(val) = serde_json::from_str::<Value>(slice) {
                                        if val.is_object() {
                                            return Some(val);
                                        }
                                    }
                                }
                                break;
                            }
                        }
                        _ => {}
                    }
                }
                j += 1;
            }
        }
        i += 1;
    }
    None
}

fn recover_reply_field(raw: &str) -> Option<String> {
    let marker = "\"reply\"";
    let pos = raw.find(marker)?;
    let rest = &raw[pos + marker.len()..];
    let colon = rest.find(':')?;
    let after_colon = rest[colon + 1..].trim_start();
    if !after_colon.starts_with('"') {
        return None;
    }
    let mut out = String::new();
    let mut escaped = false;
    for ch in after_colon[1..].chars() {
        if escaped {
            match ch {
                'n' => out.push('\n'),
                't' => out.push('\t'),
                '"' => out.push('"'),
                '\\' => out.push('\\'),
                other => out.push(other),
            }
            escaped = false;
        } else if ch == '\\' {
            escaped = true;
        } else if ch == '"' {
            let trimmed = out.trim().to_string();
            return if trimmed.is_empty() { None } else { Some(trimmed) };
        } else {
            out.push(ch);
        }
    }
    None
}

#[cfg(test)]
mod nvidia_tests {
    use super::*;

    #[test]
    fn proposals_cannot_report_calendar_writes() {
        assert!("Tüm kayıtları sildim.".to_string() != proposal_reply("Tüm kayıtları sildim.".into(), &[]));
        assert!(proposal_reply("Ekledim.".into(), &[json!({"op":"add"})]).contains("Önerileri"));
        assert_eq!(proposal_reply("Bugün toplantın var.".into(), &[]), "Bugün toplantın var.");
    }

    #[test]
    fn no_past_slots_in_chat_or_cached_daily_actions() {
        let now = NaiveDate::from_ymd_opt(2026, 12, 21).unwrap().and_hms_opt(15, 8, 0).unwrap();
        let mut daily = json!({"quickActions":[]});
        for time in ["09:00", "11:00", "14:00", "14.30", "15:08", "15:09"] {
            let action = json!({"op":"add", "date":"2026-12-21", "time":time});
            assert_eq!(eligible_proposal(&action, now), time == "15:09");
            daily["quickActions"].as_array_mut().unwrap().push(action);
        }
        filter_proposals(&mut daily, "quickActions", now);
        assert_eq!(daily["quickActions"].as_array().unwrap().len(), 1);
        assert!(!eligible_proposal(&json!({"time":"09:00"}), now));
        assert!(eligible_proposal(&json!({"date":"2026-12-22","time":"09:00"}), now));
        assert!(eligible_proposal(&json!({"date":"2026-12-21","time":""}), now));
        assert!(eligible_proposal(&json!({"op":"delete","date":"2026-12-21","time":"09:00"}), now));
    }

    #[test]
    fn only_display_final_text() {
        for content in [Value::Null, json!(" "), json!("<think>partial"), json!("<think>done</think>")] {
            assert!(visible_answer(&json!({"message":{"content":content,"reasoning_content":"private"}})).is_empty());
        }
        assert_eq!(visible_answer(&json!({"message":{"content":"<think>hidden</think> OK"}})), "OK");
        assert_eq!(visible_answer(&json!({"message":{"content":[{"type":"reasoning","text":"hidden"},{"type":"text","text":"OK"}]}})), "OK");
    }

    #[test]
    fn extracts_first_json_from_repeated_output() {
        let broken = concat!(
            r#"{"reply":"Final Haftası kaydını kaldırmak için aşağıdan onaylayabilirsin.","actions":[{"op":"delete","itemId":"item_1","label":"Final Haftası"}]}"#,
            "\n",
            r#"{"reply":"Tekrar eden kopya","actions":[{"op":"delete","itemId":"item_1"}]}"#,
            "\n",
            r#"{"reply":"Kesilmiş kopya"#
        );
        let obj = extract_json_object(broken).expect("should extract first valid JSON object");
        assert_eq!(obj["actions"].as_array().unwrap().len(), 1);
        assert_eq!(obj["actions"][0]["itemId"], "item_1");
    }

    #[test]
    fn recovers_reply_when_json_truncated() {
        let truncated = r#"{"reply":"Kısa yanıt burada.","actions":[{"op":"add","title":"yarım"#;
        assert!(extract_json_object(truncated).is_none());
        assert_eq!(recover_reply_field(truncated).as_deref(), Some("Kısa yanıt burada."));
    }
}

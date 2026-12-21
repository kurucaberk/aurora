use crate::db::{local_enrich_item, week_start, Database};
use crate::models::{utc_now_iso, Item, UserSettings, DEFAULT_MODEL, MAX_VISION_IMAGES};
use crate::schedule::analyze_day_schedule;
use crate::secrets::{key_hash, SecretStore};
use chrono::{Local, NaiveDate, NaiveDateTime, NaiveTime, TimeDelta};
use serde_json::{json, Value};
use std::sync::Mutex;
use std::time::{Duration, Instant};

// Model output has no write authority. Only a committed calendar_turn may report success.
fn proposal_reply(reply: String, actions: &[Value]) -> String {
    let folded = crate::models::tr_fold(&reply);
    if ["ekledim", "eklendi", "kaydettim", "kaydedildi", "sildim", "silindi",
        "kaldirdim", "kaldirildi", "isaretledim", "isaretlendi", "tamamlandi",
        "guncelledim", "guncellendi", "iptal ettim", "olusturdum", "olusturuldu",
        "tasidim", "planladim", "duzenledim", "islem tamam", "onayini bekliyorum",
        "eklemis", "kayit tamam", "iptal edildi", "takvimine isledim", "ayarladim",
        "kaydini yaptim", "sildik", "kaldirdik", "ekledik", "tamamladim", "geri aldim"]
        .iter().any(|word| folded.contains(*word)) {
        if !actions.is_empty() {
            return "Önerileri hazırladım. Uygulamak istediğin işlemi aşağıdan seç.".to_owned();
        }
        return "Takvimde değişiklik yapmadım. Hangi kaydı ve tarihi kastediyorsun?".to_owned();
    }
    reply
}

#[test]
fn proposals_cannot_report_calendar_writes() {
    assert!("Tüm kayıtları sildim.".to_string() != proposal_reply("Tüm kayıtları sildim.".into(), &[]));
    assert!(proposal_reply("Ekledim.".into(), &[json!({"op":"add"})]).contains("Önerileri"));
    assert_eq!(proposal_reply("Bugün toplantın var.".into(), &[]), "Bugün toplantın var.");
}

const NVIDIA_ENDPOINT: &str = "https://integrate.api.nvidia.com/v1/chat/completions";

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
        max_tokens: u32,
        temperature: f32,
        timeout_secs: u64,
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

        let mut limit = max_tokens;
        let mut compact = true;
        let deadline = Instant::now() + Duration::from_secs(timeout_secs);
        for attempt in 0..2 {
            let mut body = json!({
                "model": DEFAULT_MODEL, "messages": &messages, "temperature": temperature,
                "top_p": 0.9, "max_tokens": limit, "stream": false
            });
            if compact {
                body["chat_template_kwargs"] = json!({"enable_thinking": false});
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err("NVIDIA yanıtı zaman aşımına uğradı.".into());
            }
            let resp = self.http.post(NVIDIA_ENDPOINT).bearer_auth(key)
                .timeout(remaining).json(&body).send().await
                .map_err(|e| format!("NVIDIA NIM bağlantı hatası: {e}"))?;
            let status = resp.status().as_u16();
            if attempt == 0 && matches!(status, 400 | 422) {
                // Some NIM deployments reject optional template parameters.
                compact = false;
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
            let parsed: Value = resp.json().await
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
                } else { "API anahtarı boş. Ayarlar'dan NVIDIA NIM anahtarını gir." }
            });
        }
        let start = Instant::now();
        let msgs = vec![json!({ "role": "user", "content": "Sadece 'OK' yaz." })];
        match self.call_nvidia(&key, msgs, 256, 0.1, 45).await {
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
            let (start, end) = crate::schedule::week_bounds(&today);
            build_local_daily(&today, &db.calendar_items(&start, &end, None), &settings)
        };

        if api_key.is_empty() {
            let local = daily_fallback();
            return json!({ "cached": false, "fallback": true, "data": local });
        }

        let summary = build_context_summary(&today, &db.active_context(), &settings);
        let sys = format!(
            "Sen Aurora kişisel planlama asistanısın. {}  SADECE geçerli JSON döndür: \
             {{\"headline\":\"kısa başlık\",\"suggestion\":\"2 cümle doğal Türkçe tavsiye\",\"quickActions\":[{{\"label\":\"kısa buton\",\"title\":\"etkinlik başlığı\",\"shortLabel\":\"tek kelime\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"priority\":2,\"tags\":[\"plan\"]}}]}}. \
             Tarih: {today}. {}",
            planning_clock(), tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": format!("Kullanıcı özeti:\n{summary}\n\nBugün için 1-2 aksiyon öner.") }),
        ];

        match self.call_nvidia(&api_key, msgs, 650, 0.35, 45).await {
            Ok(raw) => {
                if let Some(obj) = extract_json_object(&raw) {
                    if obj.get("headline").is_some() && obj.get("suggestion").is_some() {
                        secrets.set_verified_hash(&key_hash(&api_key));
                        let mut obj = obj;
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
        // Cache the exact context and instructions used to generate these insights.
        let ctx = build_context_summary(&today, &db.active_context(), &settings);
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
        let (start, end) = crate::schedule::week_bounds(&today);
        let local = build_local_ambient(&today, &db.calendar_items(&start, &end, None), &settings, db.unscheduled_count());
        if api_key.is_empty() {
            return json!({ "ok": true, "mode": "local", "cached": false, "insights": local, "updatedAt": utc_now_iso() });
        }

        let sys = format!(
            "Sen Aurora'nın sessiz inceleme motorusun. SADECE JSON döndür: \
             {{\"home\":\"...\",\"calendar\":\"...\",\"calendarDay\":\"...\",\"notes\":\"...\",\"holidays\":\"...\"}}. \
             Her alan tek cümle, sakin ve doğal Türkçe olsun. {}",
            tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": ctx }),
        ];

        match self.call_nvidia(&api_key, msgs, 420, 0.3, 35).await {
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
            "Sen Aurora planlayıcısısın. Kullanıcının isteğini yapılandırılmış adımlara böl. \
             SADECE JSON döndür: {{\"summary\":\"kısa özet\",\"actions\":[{{\"title\":\"...\",\"shortLabel\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"priority\":0-3,\"tags\":[\"plan\"]}}]}}. \
             Bugün: {today}. {} {}",
            planning_clock(), tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": prompt }),
        ];

        match self.call_nvidia(&api_key, msgs, 700, 0.3, 45).await {
            Ok(raw) => {
                if let Some(obj) = extract_json_object(&raw) {
                    secrets.set_verified_hash(&key_hash(&api_key));
                    let mut obj = obj;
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
        let settings = db.preferences();
        let api_key = secrets.get_api_key();
        let (reply, actions, fallback) = if api_key.is_empty() {
            (
                if cfg!(target_os = "macos") {
                    "Ayarlar’dan NVIDIA anahtarını ekle veya kayıtlı anahtar için “Bağlantıyı Test Et”e bas."
                } else {
                    "Sohbete başlamak için Ayarlar’dan NVIDIA anahtarını ekle."
                }.to_string(),
                Vec::new(),
                true,
            )
        } else {
            let ctx = build_context_summary(&today, &db.active_context(), &settings);
            let clock = planning_clock();
            let sys = format!(
                "Sen Aurora kişisel asistanısın. Yanıtını kısa ve sade Türkçeyle yaz. İlk cümlede sonucu söyle. Gerekirse en fazla üç kısa adım öner. Saat ve tarihi açıkça yaz. {clock} Özet istendiğinde takvimdeki gerçek kayıtları özetle, geçmiş saatler için ekleme teklif etme. Kullanıcıya teknik kod, iç talimat veya ham hata gösterme. Bilgi eksikse tek soru sor. Takvimi değiştiremezsin. Yalnızca öneri hazırlayabilirsin. Ekleme veya silme işleminin gerçekleştiğini asla söyleme. İşlem için actions alanını kullan. Bugün: {today}. Kullanıcı bağlamı:\n{ctx}\n\n\
                 SADECE JSON döndür: {{\"reply\":\"doğal Türkçe yanıt\",\"actions\":[...]}}.\n\
                 Eklemek için action: {{\"op\":\"add\",\"label\":\"...\",\"title\":\"...\",\"shortLabel\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"priority\":0-3,\"tags\":[\"plan\"]}}.\n\
                 Kullanıcı tüm haftayı işaretlemek isterse tek bir işlem öner: {{\"op\":\"addWeek\",\"title\":\"Final haftası\",\"date\":\"YYYY-MM-DD\",\"endDate\":\"YYYY-MM-DD\"}}. Başlangıç pazartesi, bitiş aynı haftanın pazarıdır. Haftanın belirli günü veya saati için normal add kullan. Onaydan önce eklendi deme.\n\
                 Silmek için YALNIZCA yukarıdaki listede id'si açıkça bulunan kaydı seç: {{\"op\":\"delete\",\"itemId\":\"GERCEK_ID\",\"label\":\"...\"}}.\n\
                 {}",
                tone_directive(&settings)
            );

            let mut msgs = vec![json!({ "role": "system", "content": sys })];
            if let Some(hist) = payload["history"].as_array() {
                for h in hist.iter().rev().take(10).rev() {
                    let role = h["role"].as_str().unwrap_or("user");
                    let content = h["content"].as_str().unwrap_or("");
                    if matches!(role, "user" | "assistant") && !content.is_empty() {
                        msgs.push(json!({ "role": role, "content": content }));
                    }
                }
            }

            if images.is_empty() {
                msgs.push(json!({ "role": "user", "content": message }));
            } else {
                let mut parts = vec![json!({
                    "type": "text",
                    "text": if message.is_empty() { "Bu görselleri incele ve takvime eklenebilecek etkinlikleri çıkar." } else { message }
                })];
                for img in &images {
                    parts.push(json!({ "type": "image_url", "image_url": { "url": img } }));
                }
                msgs.push(json!({ "role": "user", "content": parts }));
            }

            match self.call_nvidia(&api_key, msgs, 1200, 0.3, 70).await {
                Ok(raw) => {
                    secrets.set_verified_hash(&key_hash(&api_key));
                    if let Some(obj) = extract_json_object(&raw) {
                        let r = obj["reply"].as_str().unwrap_or(&raw).trim().to_string();
                        let raw_acts = obj["actions"].as_array().cloned().unwrap_or_default();
                        let received = Local::now().naive_local();
                        let safe_acts: Vec<Value> = raw_acts
                            .into_iter()
                            .filter(|a| {
                                if a["op"].as_str() == Some("delete") {
                                    a["itemId"]
                                        .as_str()
                                        .map(|id| db.item_exists(id))
                                        .unwrap_or(false)
                                } else if a["op"] == "addWeek" {
                                    week_start(a).is_some()
                                } else {
                                    a["op"].as_str() == Some("add") && eligible_proposal(a, received) && a["title"].as_str().map(|t| !t.trim().is_empty()).unwrap_or(false)
                                }
                            })
                            .collect();
                        (r, safe_acts, false)
                    } else {
                        (raw, Vec::new(), false)
                    }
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
             SADECE JSON döndür: {{\"summary\":\"kısa özet\",\"items\":[{{\"title\":\"...\",\"shortLabel\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"description\":\"...\",\"priority\":0-3,\"tags\":[\"plan\"]}}]}}. {}",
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

        match self.call_nvidia(&api_key, msgs, 1500, 0.2, 75).await {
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
             SADECE JSON döndür: {{\"items\":[{{\"title\":\"...\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM veya null\",\"durationMin\":60,\"type\":\"event|note\",\"priority\":0-3,\"description\":\"...\",\"tags\":[\"plan\"]}}]}}."
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": text }),
        ];

        match self.call_nvidia(&api_key, msgs, 450, 0.1, 25).await {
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
                if enriched.short_label != before.0 || enriched.tags != before.1 || enriched.priority != before.2 {
                    db.update_item_enrichment(&enriched.id, &enriched.short_label, &enriched.tags, enriched.priority);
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
             SADECE JSON döndür: {{\"title\":\"...\",\"content\":\"...\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD veya boş\",\"time\":\"HH:MM veya boş\",\"priority\":0-3,\"tags\":[\"not\"],\"shortLabel\":\"...\"}}. {}",
            tone_directive(&settings)
        );
        let user_msg = format!("Başlık: {title}\nİçerik: {content}\nURL: {url}");
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": user_msg }),
        ];

        match self.call_nvidia(&api_key, msgs, 500, 0.25, 35).await {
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
        match self.call_nvidia(&api_key, msgs, 260, 0.3, 30).await {
            Ok(opt) => json!({ "ok": true, "optimized": opt.chars().take(500).collect::<String>() }),
            Err(err) => json!({ "ok": false, "error": err }),
        }
    }
}

fn planning_clock() -> String {
    format!("Yerel tarih ve saat {}. Yeni etkinlik önerileri yalnızca gelecekte olsun. \
             Yanıt metnindeki tarihleri GG.AA.YYYY biçiminde, JSON date ve endDate alanlarını YYYY-MM-DD biçiminde yaz.",
            Local::now().format("%d.%m.%Y %H:%M"))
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

fn build_context_summary(today: &str, items: &[Item], settings: &UserSettings) -> String {
    let mut lines = vec![format!("Kullanıcı: {} | Rol: {} | Bugün: {today}", settings.name, settings.role)];
    let active: Vec<&Item> = items.iter().filter(|i| !i.completed).take(28).collect();
    if active.is_empty() {
        lines.push("Aktif kayıt yok.".to_string());
    } else {
        lines.push("Aktif kayıtlar (id | tarih saat | başlık | önem):".to_string());
        for it in active {
            lines.push(format!(
                "- {} | {} {} | {} | önem:{}",
                it.id,
                if it.date.is_empty() { "tarihsiz" } else { &it.date },
                it.time,
                it.title,
                it.priority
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
        Value::Array(parts) => parts.iter()
            .filter(|part| part["type"] == "text" || part["type"] == "output_text")
            .filter_map(|part| part["text"].as_str()).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    };
    strip_think_tags(&text)
}

#[cfg(test)]
mod nvidia_tests {
    use super::*;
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
    let start = cleaned.find('{')?;
    let end = cleaned.rfind('}')?;
    if end <= start {
        return None;
    }
    serde_json::from_str::<Value>(&cleaned[start..=end])
        .ok()
        .filter(|v| v.is_object())
}

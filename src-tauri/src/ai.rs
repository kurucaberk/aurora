use crate::db::{local_enrich_item, Database};
use crate::models::{
    normalize_date, normalize_duration, normalize_priority, normalize_time, tr_fold, utc_now_iso,
    Item, UserSettings, DEFAULT_MODEL, MAX_VISION_IMAGES,
};
use crate::schedule::analyze_day_schedule;
use crate::secrets::{key_hash, SecretStore};
use chrono::{Datelike, Local, TimeDelta};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const NVIDIA_ENDPOINT: &str = "https://integrate.api.nvidia.com/v1/chat/completions";

pub struct AiClient {
    http: reqwest::Client,
    last_call: Mutex<Option<Instant>>,
}

#[derive(Clone, Copy)]
struct CallOpts {
    max_tokens: u32,
    temperature: f32,
    timeout_secs: u64,
    json_mode: bool,
    frequency_penalty: f32,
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

    async fn throttle(&self) {
        let wait = {
            let mut guard = self.last_call.lock().unwrap();
            let now = Instant::now();
            let delay = guard
                .and_then(|prev| Duration::from_millis(900).checked_sub(now.duration_since(prev)));
            *guard = Some(now + delay.unwrap_or_default());
            delay
        };
        if let Some(d) = wait {
            tokio::time::sleep(d).await;
        }
    }

    async fn send_nvidia_request(
        &self,
        key: &str,
        body: &Value,
        timeout_secs: u64,
    ) -> Result<(reqwest::StatusCode, String), String> {
        let resp = self
            .http
            .post(NVIDIA_ENDPOINT)
            .bearer_auth(key)
            .timeout(Duration::from_secs(timeout_secs))
            .json(body)
            .send()
            .await
            .map_err(|e| format!("NVIDIA NIM bağlantı hatası: {e}"))?;
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        Ok((status, text))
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

        self.throttle().await;

        let build_body = |strict_extras: bool| -> Value {
            let mut obj = Map::new();
            obj.insert("model".into(), json!(DEFAULT_MODEL));
            obj.insert("messages".into(), Value::Array(messages.clone()));
            obj.insert("temperature".into(), json!(opts.temperature));
            obj.insert("top_p".into(), json!(0.9));
            obj.insert("max_tokens".into(), json!(opts.max_tokens));
            obj.insert("stream".into(), json!(false));

            if strict_extras {
                if opts.frequency_penalty > 0.0 {
                    obj.insert("frequency_penalty".into(), json!(opts.frequency_penalty));
                    obj.insert("presence_penalty".into(), json!(0.15));
                }
                if opts.json_mode {
                    obj.insert("response_format".into(), json!({ "type": "json_object" }));
                }
                // Disable verbose reasoning traces so JSON responses stay fast and never loop
                obj.insert(
                    "chat_template_kwargs".into(),
                    json!({ "enable_thinking": false }),
                );
            }
            Value::Object(obj)
        };

        let (mut status, mut text) = self
            .send_nvidia_request(key, &build_body(true), opts.timeout_secs)
            .await?;

        // Some NIM deployments reject extra fields (400/422); retry cleanly with minimal payload
        if matches!(status.as_u16(), 400 | 422) {
            let retry = self
                .send_nvidia_request(key, &build_body(false), opts.timeout_secs)
                .await?;
            status = retry.0;
            text = retry.1;
        }

        if !status.is_success() {
            let msg = match status.as_u16() {
                401 | 403 => "NVIDIA API anahtarı geçersiz veya yetkisiz (401/403).".to_string(),
                429 => "NVIDIA API hız sınırına ulaşıldı (429). Kısa süre sonra tekrar dene.".to_string(),
                code => format!("NVIDIA API hatası (HTTP {code})"),
            };
            return Err(msg);
        }

        let parsed: Value = serde_json::from_str(&text)
            .map_err(|_| "NVIDIA API geçersiz JSON döndürdü.".to_string())?;
        let msg_obj = &parsed["choices"][0]["message"];
        let content = msg_obj["content"].as_str().unwrap_or("").trim();
        let cleaned = strip_think_tags(content);
        if cleaned.is_empty() {
            return Err("NVIDIA API boş yanıt döndürdü.".to_string());
        }
        Ok(cleaned)
    }

    pub async fn test_connection(&self, raw_key: &str, secrets: &SecretStore) -> Value {
        let key = if raw_key.trim().is_empty() || raw_key.contains("••••") {
            secrets.get_api_key()
        } else {
            raw_key.trim().to_string()
        };
        if key.is_empty() {
            return json!({
                "ok": false,
                "model": DEFAULT_MODEL,
                "error": "API anahtarı boş. Ayarlar'dan NVIDIA NIM anahtarını gir."
            });
        }
        let start = Instant::now();
        let msgs = vec![json!({ "role": "user", "content": "Sadece 'OK' yaz." })];
        let opts = CallOpts {
            max_tokens: 16,
            temperature: 0.0,
            timeout_secs: 25,
            json_mode: false,
            frequency_penalty: 0.0,
        };
        match self.call_nvidia(&key, msgs, opts).await {
            Ok(reply) => {
                secrets.set_verified_hash(&key_hash(&key));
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
            if let Some(cached) = db.get_ai_cache(&today) {
                return json!({ "cached": true, "fallback": false, "data": cached });
            }
        }

        let settings = db.get_settings(secrets, false);
        let items = db.list_items();
        let api_key = secrets.get_api_key();

        if api_key.is_empty() {
            let local = build_local_daily(&today, &items, &settings);
            return json!({ "cached": false, "fallback": true, "data": local });
        }

        let summary = build_context_summary(&today, &items, &settings, "");
        let sys = format!(
            "Sen Aurora kişisel planlama asistanısın. Tek bir geçerli JSON nesnesi döndür; tekrar etme.\n\
             Şema: {{\"headline\":\"kısa başlık\",\"suggestion\":\"en fazla 2 cümle doğal Türkçe tavsiye\",\"quickActions\":[{{\"label\":\"kısa buton\",\"title\":\"etkinlik başlığı\",\"shortLabel\":\"tek kelime\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM\",\"priority\":2,\"tags\":[\"plan\"]}}]}}.\n\
             Tarih: {today} ({}). {}",
            tr_weekday_today(),
            tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": format!("Kullanıcı özeti:\n{summary}\n\nBugün için 1-2 somut aksiyon öner.") }),
        ];
        let opts = CallOpts {
            max_tokens: 550,
            temperature: 0.3,
            timeout_secs: 45,
            json_mode: true,
            frequency_penalty: 0.35,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_first_json_object(&raw) {
                    if obj.get("headline").is_some() && obj.get("suggestion").is_some() {
                        secrets.set_verified_hash(&key_hash(&api_key));
                        db.set_ai_cache(&today, &obj);
                        return json!({ "cached": false, "fallback": false, "data": obj });
                    }
                }
                let local = build_local_daily(&today, &items, &settings);
                json!({ "cached": false, "fallback": true, "errorReason": "AI çıktısı ayrıştırılamadı.", "data": local })
            }
            Err(err) => {
                let local = build_local_daily(&today, &items, &settings);
                json!({ "cached": false, "fallback": true, "errorReason": err, "data": local })
            }
        }
    }

    pub async fn get_ambient(&self, force: bool, db: &Database, secrets: &SecretStore) -> Value {
        let settings = db.get_settings(secrets, false);
        if !settings.ai_ambient_enabled {
            return json!({ "ok": true, "disabled": true, "mode": "off", "insights": {} });
        }
        let today = Local::now().format("%Y-%m-%d").to_string();
        let items = db.list_items();
        let fp = format!("{today}|{}|{}|{}", items.len(), settings.role, settings.ai_tone);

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

        let api_key = secrets.get_api_key();
        let local = build_local_ambient(&today, &items, &settings);
        if api_key.is_empty() {
            return json!({ "ok": true, "mode": "local", "cached": false, "insights": local, "updatedAt": utc_now_iso() });
        }

        let ctx = build_context_summary(&today, &items, &settings, "");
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
            max_tokens: 380,
            temperature: 0.25,
            timeout_secs: 35,
            json_mode: true,
            frequency_penalty: 0.3,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_first_json_object(&raw) {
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
        let settings = db.get_settings(secrets, false);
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
             Bugün: {today} ({}). {}",
            tr_weekday_today(),
            tone_directive(&settings)
        );
        let msgs = vec![
            json!({ "role": "system", "content": sys }),
            json!({ "role": "user", "content": prompt }),
        ];
        let opts = CallOpts {
            max_tokens: 650,
            temperature: 0.25,
            timeout_secs: 45,
            json_mode: true,
            frequency_penalty: 0.35,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_first_json_object(&raw) {
                    secrets.set_verified_hash(&key_hash(&api_key));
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
        let settings = db.get_settings(secrets, false);
        let items = db.list_items();
        let api_key = secrets.get_api_key();

        let (reply, actions, fallback) = if api_key.is_empty() {
            (
                "Canlı AI sohbeti için Ayarlar sekmesinden NVIDIA NIM API anahtarını eklemen gerekiyor. Anahtar yalnızca cihazının güvenli kasasında (keyring) saklanır.".to_string(),
                Vec::new(),
                true,
            )
        } else {
            let ctx = build_context_summary(&today, &items, &settings, message);
            let sys = format!(
                "Sen Aurora kişisel planlama asistanısın.\n\
                 Bugün: {today} ({}) | Yarın: {tomorrow}\n\n\
                 KULLANICI TAKVİM VE NOT KAYITLARI:\n{ctx}\n\n\
                 KESİN KURALLAR:\n\
                 1. YALNIZCA tek bir geçerli JSON nesnesi döndür: {{\"reply\":\"...\",\"actions\":[...]}}. JSON dışına metin yazma, JSON nesnesini asla tekrarlama.\n\
                 2. Aurora arayüzünde her action kullanıcıya tıklanabilir onay butonu olarak gösterilir. Bu yüzden kullanıcı ekleme, silme veya taşıma istediğinde 'emin misiniz?' ya da gereksiz tarih/saat sorusu SORMA — eşleşen kayıt(lar) listede varsa doğrudan `actions` dizisine ekle ve kısa, net bir yanıt yaz.\n\
                 3. Kullanıcı 'kaldır', 'sil', 'iptal et', 'tam tersini yap' gibi bir ifade kullanırsa önce geçmiş konuşmaya ve yukarıdaki kayıt listesine bak. Eşleşen kaydın gerçek `id` değerini bulup silme aksiyonu üret:\n\
                    {{\"op\":\"delete\",\"itemId\":\"GERCEK_ID\",\"title\":\"Kayıt Başlığı\",\"label\":\"Kayıt Başlığı\"}}\n\
                    Listede eşleşen kayıt yoksa asla uydurma `itemId` yazma; hangi kayıtların bulunduğunu kısaca söyle.\n\
                 4. Kullanıcı yeni etkinlik/not eklemek isterse ekleme aksiyonu üret:\n\
                    {{\"op\":\"add\",\"label\":\"Kısa Başlık\",\"title\":\"Tam Başlık\",\"shortLabel\":\"Tek Kelime\",\"content\":\"Detay\",\"type\":\"event|note\",\"date\":\"YYYY-MM-DD\",\"time\":\"HH:MM veya boş\",\"durationMin\":60,\"priority\":0-3,\"tags\":[\"plan\"]}}\n\
                 5. Kullanıcı mevcut bir kaydın tarih/saatini değiştirmek isterse eski kayıt için `op\":\"delete\"` ve yeni tarih/saat için `op\":\"add\"` aksiyonlarını birlikte üret.\n\
                 6. {}",
                tr_weekday_today(),
                tone_directive(&settings)
            );

            let mut msgs = vec![json!({ "role": "system", "content": sys })];

            // Prefer persisted DB session history (includes prior actions!) so follow-ups like
            // "tam tersini yap kaldır" have full context; fall back to client-provided history.
            let db_history = if !session_id.is_empty() {
                db.get_chat_session(session_id).map(|s| s.messages)
            } else {
                None
            };

            if let Some(saved_msgs) = db_history.filter(|m| !m.is_empty()) {
                for m in saved_msgs.iter().rev().take(8).rev() {
                    if m.role == "user" && !m.content.is_empty() {
                        msgs.push(json!({ "role": "user", "content": m.content }));
                    } else if m.role == "assistant" && !m.content.is_empty() {
                        // Keep assistant history in the same JSON format demanded by the system prompt
                        let as_json = json!({
                            "reply": m.content,
                            "actions": m.actions
                        })
                        .to_string();
                        msgs.push(json!({ "role": "assistant", "content": as_json }));
                    }
                }
            } else if let Some(hist) = payload["history"].as_array() {
                for h in hist.iter().rev().take(8).rev() {
                    let role = h["role"].as_str().unwrap_or("");
                    let content = h["content"].as_str().unwrap_or("").trim();
                    if role == "user" && !content.is_empty() {
                        msgs.push(json!({ "role": "user", "content": content }));
                    } else if role == "assistant" && !content.is_empty() {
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
                max_tokens: 750,
                temperature: 0.25,
                timeout_secs: 65,
                json_mode: true,
                frequency_penalty: 0.45,
            };

            match self.call_nvidia(&api_key, msgs, opts).await {
                Ok(raw) => {
                    secrets.set_verified_hash(&key_hash(&api_key));
                    let (clean_reply, clean_actions) = parse_chat_response(&raw, &items);
                    (clean_reply, clean_actions, false)
                }
                Err(err) => (err, Vec::new(), true),
            }
        };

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
        let settings = db.get_settings(secrets, false);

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
            max_tokens: 1400,
            temperature: 0.2,
            timeout_secs: 75,
            json_mode: true,
            frequency_penalty: 0.3,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                secrets.set_verified_hash(&key_hash(&api_key));
                if let Some(obj) = extract_first_json_object(&raw) {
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
        let api_key = secrets.get_api_key();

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
            max_tokens: 420,
            temperature: 0.1,
            timeout_secs: 25,
            json_mode: true,
            frequency_penalty: 0.2,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_first_json_object(&raw) {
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
                let enriched = local_enrich_item(it.clone());
                if enriched.short_label != it.short_label
                    || enriched.tags != it.tags
                    || enriched.priority != it.priority
                {
                    db.update_item_enrichment(
                        &it.id,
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
        let settings = db.get_settings(secrets, false);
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
            max_tokens: 460,
            temperature: 0.2,
            timeout_secs: 35,
            json_mode: true,
            frequency_penalty: 0.25,
        };

        match self.call_nvidia(&api_key, msgs, opts).await {
            Ok(raw) => {
                if let Some(obj) = extract_first_json_object(&raw) {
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
// Response Parsing, Action Validation & Deduplication
// ==========================================================================

fn parse_chat_response(raw: &str, items: &[Item]) -> (String, Vec<Value>) {
    if let Some(obj) = extract_first_json_object(raw) {
        let reply = obj["reply"]
            .as_str()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "İşlem hazırlandı.".to_string());
        let raw_acts = obj["actions"].as_array().cloned().unwrap_or_default();
        let actions = sanitize_chat_actions(raw_acts, items);
        return (reply, actions);
    }

    // Never leak raw JSON strings into the chat bubble even if the response was truncated
    if let Some(recovered_reply) = recover_reply_field(raw) {
        return (recovered_reply, Vec::new());
    }

    let trimmed = raw.trim();
    if trimmed.starts_with('{') || trimmed.contains("\"reply\"") || trimmed.contains("\"actions\"") {
        return (
            "Yanıt ayrıştırılırken biçim hatası oluştu. İsteğini kısaca tekrar yazar mısın?".to_string(),
            Vec::new(),
        );
    }
    (trimmed.to_string(), Vec::new())
}

fn sanitize_chat_actions(raw_acts: Vec<Value>, items: &[Item]) -> Vec<Value> {
    let by_id: HashMap<&str, &Item> = items.iter().map(|i| (i.id.as_str(), i)).collect();
    let mut seen_keys: HashSet<String> = HashSet::new();
    let mut out = Vec::new();

    for act in raw_acts {
        let op = act["op"].as_str().unwrap_or("add").trim().to_lowercase();
        if op == "delete" {
            let explicit_id = act["itemId"].as_str().unwrap_or("").trim();
            let matched_item = by_id.get(explicit_id).copied().or_else(|| {
                let want_title = tr_fold(
                    act["title"]
                        .as_str()
                        .or_else(|| act["label"].as_str())
                        .unwrap_or(""),
                );
                let want_date = normalize_date(act["date"].as_str().unwrap_or(""));
                if want_title.len() < 3 {
                    return None;
                }
                items.iter().find(|it| {
                    let t = tr_fold(&it.title);
                    let title_ok = t == want_title || t.contains(&want_title) || want_title.contains(&t);
                    let date_ok = want_date.is_empty() || it.date == want_date;
                    title_ok && date_ok
                })
            });

            if let Some(real) = matched_item {
                let dedup = format!("del:{}", real.id);
                if seen_keys.insert(dedup) {
                    let when_label = match (real.date.is_empty(), real.time.is_empty()) {
                        (false, false) => format!("{} ({} {})", real.title, real.date, real.time),
                        (false, true) => format!("{} ({})", real.title, real.date),
                        _ => real.title.clone(),
                    };
                    out.push(json!({
                        "op": "delete",
                        "itemId": real.id,
                        "title": real.title,
                        "label": when_label,
                        "date": real.date,
                        "time": real.time,
                        "type": real.item_type
                    }));
                }
            }
            continue;
        }

        let title = act["title"]
            .as_str()
            .or_else(|| act["label"].as_str())
            .unwrap_or("")
            .trim()
            .chars()
            .take(100)
            .collect::<String>();
        if title.is_empty() {
            continue;
        }
        let date = normalize_date(act["date"].as_str().unwrap_or(""));
        let time = normalize_time(act["time"].as_str().unwrap_or(""));
        let dedup = format!("add:{}|{}|{}", tr_fold(&title), date, time);
        if !seen_keys.insert(dedup) {
            continue;
        }

        let item_type = if act["type"].as_str() == Some("note") { "note" } else { "event" };
        let label = act["label"]
            .as_str()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| title.clone());
        let short_label = act["shortLabel"]
            .as_str()
            .map(|s| s.trim().chars().take(18).collect::<String>())
            .unwrap_or_default();
        let content = act["content"].as_str().unwrap_or("").trim().to_string();
        let priority = normalize_priority(act["priority"].as_i64().unwrap_or(0));
        let duration_min = normalize_duration(act["durationMin"].as_i64().unwrap_or(60));
        let tags: Vec<String> = act["tags"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str())
                    .map(|s| s.trim().to_lowercase())
                    .filter(|s| !s.is_empty())
                    .take(3)
                    .collect()
            })
            .filter(|v: &Vec<String>| !v.is_empty())
            .unwrap_or_else(|| vec![if item_type == "note" { "not".into() } else { "plan".into() }]);

        out.push(json!({
            "op": "add",
            "label": label,
            "title": title,
            "shortLabel": short_label,
            "content": content,
            "type": item_type,
            "date": date,
            "time": time,
            "durationMin": duration_min,
            "priority": priority,
            "tags": tags
        }));
    }

    out
}

/// Scans string-aware `{ ... }` brace depth and returns the FIRST complete valid JSON object.
/// Prevents failures when an LLM repeats `{...}\n{...}` back-to-back or adds trailing prose.
fn extract_first_json_object(raw: &str) -> Option<Value> {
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

fn strip_think_tags(s: &str) -> String {
    let mut out = s.to_string();
    while let Some(start) = out.find("<think>") {
        if let Some(end) = out[start..].find("</think>") {
            out.replace_range(start..start + end + 8, "");
        } else {
            // Truncated unclosed <think> block: strip to end
            out.truncate(start);
            break;
        }
    }
    out.trim().to_string()
}

// ==========================================================================
// Context & Local Fallback Helpers
// ==========================================================================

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
        format!(
            "{base} Kullanıcı talimatı: {}",
            settings.ai_personal_instructions.trim()
        )
    }
}

fn build_context_summary(
    today: &str,
    items: &[Item],
    settings: &UserSettings,
    query: &str,
) -> String {
    let mut lines = vec![format!(
        "Kullanıcı: {} | Rol: {} | Bugün: {today} ({})",
        if settings.name.trim().is_empty() { "Kullanıcı" } else { settings.name.trim() },
        settings.role,
        tr_weekday_today()
    )];

    // Include student exams from settings.role_config if present
    if settings.role == "student" {
        if let Some(exams) = settings.role_config.get("exams").and_then(|v| v.as_array()) {
            if !exams.is_empty() {
                lines.push("Ayarlardaki sınavlar (bilgi amaçlı, itemId değildir):".to_string());
                for ex in exams.iter().take(12) {
                    let course = ex["course"].as_str().unwrap_or("Sınav");
                    let et = ex["type"].as_str().unwrap_or("");
                    let sd = ex["startDate"].as_str().or_else(|| ex["date"].as_str()).unwrap_or("");
                    let tm = ex["time"].as_str().unwrap_or("");
                    lines.push(format!("- {sd} {tm} | {course} ({et})"));
                }
            }
        }
    }

    // Score items so query-relevant, upcoming, and recently updated items always fit in context
    let q_words: Vec<String> = tr_fold(query)
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() >= 3)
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
                let hay = tr_fold(&format!("{} {} {} {}", it.title, it.content, it.date, it.tags.join(" ")));
                for w in &q_words {
                    if hay.contains(w.as_str()) {
                        score += 60;
                    }
                }
            }
            (score, it)
        })
        .collect();

    ranked.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| a.1.date.cmp(&b.1.date))
            .then_with(|| b.1.updated_at.cmp(&a.1.updated_at))
    });

    if ranked.is_empty() {
        lines.push("Kayıtlı etkinlik veya not yok.".to_string());
    } else {
        lines.push("Kayıtlar (itemId | tarih saat | tür | durum | başlık | önem):".to_string());
        for (_, it) in ranked.into_iter().take(60) {
            let date_lbl = if it.date.is_empty() { "tarihsiz" } else { &it.date };
            let time_lbl = if it.time.is_empty() { "tüm-gün" } else { &it.time };
            let status_lbl = if it.completed { "bitti" } else { "aktif" };
            let detail: String = it.content.replace('\n', " ").chars().take(60).collect();
            let detail_suffix = if detail.is_empty() || detail == it.title {
                String::new()
            } else {
                format!(" — {detail}")
            };
            lines.push(format!(
                "- {} | {} {} | {} | {} | {}{} | önem:{}",
                it.id, date_lbl, time_lbl, it.item_type, status_lbl, it.title, detail_suffix, it.priority
            ));
        }
    }

    lines.join("\n")
}

fn build_local_daily(today: &str, items: &[Item], settings: &UserSettings) -> Value {
    let active_today: Vec<&Item> = items.iter().filter(|i| !i.completed && i.date == today).collect();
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
    } else if !active_today.is_empty() {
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

fn build_local_ambient(today: &str, items: &[Item], settings: &UserSettings) -> Value {
    let sched = analyze_day_schedule(today, items, settings);
    let unscheduled = items.iter().filter(|i| !i.completed && i.date.is_empty()).count();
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

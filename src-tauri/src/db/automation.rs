//! Recurring calendar automations. Only explicit local chat commands create rules.
// The high-water mark is advanced with the occurrences, never with a preview.
use super::{row_to_item, sanitize_item, Database};
use crate::models::{tr_fold, Item};
use crate::routine::{parse_rule, Day, Rule};
use crate::schedule::min_to_time;
use chrono::{NaiveDateTime, TimeDelta, Timelike};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

const HELP: &str = "Önce “Otomasyon önizle: Her salı 18.30 45 dk Koşu” ile dene. Etkinleştirmek için “Otomasyon kur: Her salı 18.30 45 dk Koşu” yaz. Mevcut kurallar için “Otomasyonlarımı göster” diyebilirsin.";

fn fill(conn: &Connection, id: Option<i64>, rule: &Rule, through: &str, now: NaiveDateTime,
        added: &mut Vec<Item>) -> rusqlite::Result<String> {
    let mut lines = Vec::new();
    let key = tr_fold(&rule.title);
    let mut events = conn.prepare_cached(
        "SELECT id,type,title,content,date,time,tags,source,updated_at,priority,completed,short_label,COALESCE(duration_min,60)
         FROM items WHERE date BETWEEN ?1 AND ?2")?;
    let mut checked = false;
    for offset in 0..7 {
        let day = now.date() + TimeDelta::days(offset);
        let date = day.to_string();
        if date.as_str() <= through || !rule.applies(day) { continue; }
        checked = true;
        let time = min_to_time(rule.start);
        let label = format!("{} {time}", day.format("%d.%m"));
        if offset == 0 && rule.start <= (now.hour()*60 + now.minute()) as i32 {
            lines.push(format!("{label} · Saat geçti"));
            continue;
        }
        let mut calendar = Day::default();
        let prev = (day - TimeDelta::days(1)).to_string();
        for row in events.query_map(params![prev, date], row_to_item)? {
            calendar.include(&row?, day);
        }
        if calendar.booked(&key) {
            lines.push(format!("{label} · Zaten var"));
        } else if !calendar.available(rule.start, rule.duration) {
            lines.push(format!("{label} · Saat dolu"));
        } else if id.is_none() {
            lines.push(format!("{label} · Uygun"));
        } else {
            let uid: String = conn.query_row("SELECT 'item_' || lower(hex(randomblob(16)))", [], |r| r.get(0))?;
            let item = sanitize_item(&json!({"type":"event","date":date,"time":time,"title":rule.title,
                "durationMin":rule.duration,"source":"automation"}), Some(&uid));
            Database::write_item(conn, &item).map_err(|e| rusqlite::Error::ToSqlConversionFailure(e.into()))?;
            added.push(item);
            lines.push(format!("{label} · Eklendi"));
        }
    }
    let summary = lines.join("\n");
    if let Some(id) = id {
        let until = (now.date() + TimeDelta::days(6)).to_string();
        conn.execute("UPDATE routine_rules SET through=max(through,?1),
            report=CASE WHEN ?2 THEN ?3 ELSE report END WHERE id=?4",
            params![until,checked,summary,id])?;
    }
    Ok(summary)
}

pub(super) fn command(conn: &Connection, raw: &str, now: NaiveDateTime, added: &mut Vec<Item>,
                      actions: &mut Vec<Value>) -> rusqlite::Result<String> {
    let text = raw.trim().trim_end_matches(['.', '!']);
    let folded = tr_fold(text);
    if matches!(folded.as_str(),"otomasyonlarimi goster" | "otomasyonlari goster" | "otomasyonlarim" | "otomasyonlar") {
        let mut q = conn.prepare("SELECT id,pattern,enabled,report FROM routine_rules ORDER BY id")?;
        let lines = q.query_map([], |r| {
            let status = if r.get::<_,bool>(2)? { "Açık" } else { "Duraklatıldı" };
            Ok(format!("{} · {} · {status}\n{}", r.get::<_,i64>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(3)?))
        })?.collect::<rusqlite::Result<Vec<_>>>()?;
        if lines.is_empty() { return Ok(format!("Kayıtlı otomasyon yok. {HELP}")); }
        return Ok(format!("{}\n\nNumarasını kullanarak yönetebilirsin. Örneğin “Otomasyon 1 durdur” veya “Otomasyon 1 devam ettir”.", lines.join("\n\n")));
    }
    let words: Vec<_> = folded.split_whitespace().collect();
    if let ["otomasyon", number, rest @ ..] = words.as_slice() {
        if let Ok(id) = number.parse::<i64>() {
            let enabled = match rest {
                ["durdur"] | ["duraklat"] | ["kapat"] => false,
                ["devam","ettir"] | ["baslat"] | ["ac"] => true,
                _ => return Ok(HELP.into()),
            };
            let row = conn.query_row("SELECT pattern,through FROM routine_rules WHERE id=?1",[id],
                |r| Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).optional()?;
            let Some((pattern,through)) = row else {return Ok("Bu numarada otomasyon yok.".into())};
            conn.execute("UPDATE routine_rules SET enabled=?1 WHERE id=?2",params![enabled,id])?;
            if !enabled {return Ok(format!("Otomasyon {id} durdu. Önceden oluşturulan planlarını korudum."));}
            let Some(rule) = parse_rule(&pattern) else {return Err(rusqlite::Error::InvalidQuery)};
            let report = fill(conn,Some(id),&rule,&through,now,added)?;
            return Ok(format!("Otomasyon {id} açık.\n{report}"));
        }
    }
    let Some((verb,pattern)) = text.split_once(':') else { return Ok(HELP.into()) };
    let verb = tr_fold(verb.trim());
    let preview = verb == "otomasyon onizle";
    if !preview && verb != "otomasyon kur" {return Ok(HELP.into());}
    if text.len() > 250 || text.contains(['\n',';','?']) || words.iter().any(|w|
        matches!(*w,"ve"|"veya"|"ekleme"|"kurma"|"istemiyorum"|"belki"|"haric"|"sadece"|"disinda"|"kadar")) {
        return Ok(HELP.into());
    }
    let Some(rule) = parse_rule(pattern) else {return Ok(HELP.into())};
    if preview {
        let report = fill(conn,None,&rule,"",now,added)?;
        return Ok(format!("{} · {} dk · Önizleme\n{report}\nHenüz kayıt oluşturmadım.",rule.title,rule.duration));
    }
    let key = format!("{:?}|{}|{}|{}",rule.weekday,rule.start,rule.duration,tr_fold(&rule.title));
    let inserted = conn.execute("INSERT OR IGNORE INTO routine_rules (pattern,identity) VALUES (?1,?2)",params![pattern.trim(),key])?;
    if inserted == 0 {
        return Ok("Bu kural zaten var. Durumunu görmek için “Otomasyonlarımı göster” yaz.".into());
    }
    let id = conn.last_insert_rowid();
    let report = fill(conn,Some(id),&rule,"",now,added)?;
    actions.push(json!({"op":"savedAutomation","ruleId":id,"date":now.date().to_string(),
        "endDate":(now.date()+TimeDelta::days(6)).to_string(),"created":added}));
    Ok(format!("Otomasyon {id} açık · {}\n{report}\nAurora açıldığında ve gün değiştiğinde önündeki 7 günü kontrol eder. Yeni kayıtları durdurmak için “Otomasyon {id} durdur” yaz.", pattern.trim()))
}

impl Database {
    pub(crate) fn run_automations(&self, now: NaiveDateTime) -> Result<Vec<Item>, String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let rules = {
            let mut q = tx.prepare("SELECT id,pattern,through FROM routine_rules
                WHERE enabled=1 AND through < ?1 ORDER BY id").map_err(|e| e.to_string())?;
            let rows = q.query_map([(now.date()+TimeDelta::days(6)).to_string()], |r|
                Ok((r.get::<_,i64>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?))).map_err(|e| e.to_string())?;
            rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())?
        };
        let mut added = Vec::new();
        super::annual::advance(&tx, now.date(), &mut added)?;
        for (id,pattern,through) in rules {
            if let Some(rule) = parse_rule(&pattern) {
                fill(&tx,Some(id),&rule,&through,now,&mut added).map_err(|e| e.to_string())?;
            }
        }
        if !added.is_empty() {
            tx.execute("DELETE FROM ai_cache WHERE cache_date='ambient_v4'",[]).map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(added)
    }
}

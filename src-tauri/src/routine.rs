//! Local, explainable predictions. A forecast is never a calendar write.
use crate::models::{normalize_duration, tr_fold, Item};
use crate::schedule::{min_to_time, time_to_min};
use chrono::{Datelike, NaiveDate, NaiveDateTime, TimeDelta, Timelike};
use std::collections::BTreeMap;

pub(crate) const WINDOW: i64 = 42;

pub(crate) struct Routine {
    pub title: String,
    pub duration: i32,
    pub usual: i32,
    pub slot: Option<i32>,
    observations: Option<(usize, usize)>,
    scheduled: bool,
}

impl Routine {
    pub fn describe(&self) -> String {
        let time = min_to_time(self.usual);
        let status = match self.slot {
            _ if self.scheduled => "Zaten takviminde.".to_string(),
            Some(t) if t == self.usual => "Bu saat boş.".to_string(),
            Some(t) => format!("Bu saat uygun görünmüyor. En yakın boş saat {}.", min_to_time(t)),
            None => "Yakın bir boşluk bulamadım.".to_string(),
        };
        match self.observations {
            Some((n, done)) => format!("{} · Son 6 haftada aynı gün {n} kez planlandı. Tamamlandı olarak işaretlenen kayıt sayısı {done}. Genelde {time} civarında, {} dk. {status}", self.title, self.duration),
            None => format!("{} · Kişisel talimatlarında {time} için {} dk ayırdın. {status}", self.title, self.duration),
        }
    }
}

// Do not infer success from a deadline, an untouched suggestion, or a future booking.
pub(crate) fn past_day(item: &Item, today: NaiveDate) -> Option<NaiveDate> {
    if item.item_type != "event" { return None; }
    let date = item.date.parse::<NaiveDate>().ok()?;
    (1..=WINDOW).contains(&(today - date).num_days()).then_some(date)
}

// Each opt-in instruction occupies one full line. Free-form conversation,
// generated memories and embedded calendar content cannot define a rule.
pub(crate) struct Rule {
    pub weekday: Option<u32>,
    pub start: i32,
    pub duration: i32,
    pub title: String,
}

impl Rule {
    pub fn applies(&self, target: NaiveDate) -> bool {
        self.weekday.map_or(true, |d| d == target.weekday().num_days_from_monday())
    }
}

pub(crate) fn parse_rule(line: &str) -> Option<Rule> {
    let weekdays = ["pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar"];
    let mut words = line.trim_end().trim_end_matches('.').split_whitespace();
    if tr_fold(words.next()?) != "her" { return None; }
    let day = tr_fold(words.next()?);
    let weekday = if day == "gun" { None } else {
        Some(weekdays.iter().position(|&d| d == day)? as u32)
    };
    let mut clock = words.next()?;
    if tr_fold(clock) == "saat" { clock = words.next()?; }
    let start = time_to_min(clock)?;
    let duration = words.next()?.parse::<i32>().ok()?;
    if !(15..=960).contains(&duration) || start + duration > 1440
        || !matches!(tr_fold(words.next()?).as_str(), "dk" | "dakika") { return None; }
    let title = words.collect::<Vec<_>>().join(" ");
    if title.is_empty() || title.chars().count() > 100 || title.contains(['?', ';', '!']) { return None; }
    Some(Rule { weekday, start, duration, title })
}

fn declared(line: &str, target: NaiveDate) -> Option<(String, i32, i32)> {
    let rule = parse_rule(line)?;
    rule.applies(target).then_some((rule.title, rule.start, rule.duration))
}

#[derive(Default)]
pub(crate) struct Day {
    busy: Vec<(i32, i32)>,
    booked: std::collections::HashSet<String>,
}

impl Day {
    pub fn include(&mut self, item: &Item, target: NaiveDate) {
        let Ok(date) = item.date.parse::<NaiveDate>() else { return };
        if date == target && item.item_type == "event" {
            self.booked.insert(tr_fold(item.title.trim()));
        }
        if let Some(start) = time_to_min(&item.time) {
            let offset = (date - target).num_days();
            if (-1..=0).contains(&offset) {
                let start = start + offset as i32 * 1440;
                self.busy.push((start, start + normalize_duration(item.duration_min as i64)));
            }
        } else if date == target && item.item_type == "event" && !item.completed {
            self.busy.push((0, 1440));
        }
    }

    pub fn booked(&self, key: &str) -> bool { self.booked.contains(key) }

    pub fn available(&self, start: i32, duration: i32) -> bool {
        start >= 0 && start + duration <= 1440
            && self.busy.iter().all(|&(a, b)| start >= b || start + duration <= a)
    }
}

// Count distinct weeks. Duplicates on a single day must never create a routine.
pub(crate) fn forecast(items: &[Item], target: NaiveDate, now: NaiveDateTime, instructions: &str) -> Vec<Routine> {
    let mut groups = BTreeMap::<String, BTreeMap<NaiveDate, &Item>>::new();
    let mut calendar = Day::default();
    for item in items {
        if let Some(day) = past_day(item, now.date()) {
            if day.weekday() == target.weekday() && (item.completed || !matches!(item.source.as_str(), "ai-hub" | "automation" | "daily-ai" | "ai_daily"))
                && !item.title.trim().is_empty() && time_to_min(&item.time).is_some()
            {
                let days = groups.entry(tr_fold(item.title.trim())).or_default();
                days.entry(day).and_modify(|prev| {
                    if (!item.completed, &item.time, &item.id) < (!prev.completed, &prev.time, &prev.id) { *prev = item; }
                }).or_insert(item);
            }
        }
        calendar.include(item, target);
    }
    let earliest = if target == now.date() {
        (now.hour() * 60 + now.minute()) as i32 + 15
    } else if target > now.date() { 0 } else { 1440 };
    let mut candidates = BTreeMap::new();
    for (key, days) in groups {
        if days.len() < 3 { continue; }
        let mut samples: Vec<_> = days.iter().filter_map(|(day, item)| {
            Some((time_to_min(&item.time)?, *day, *item))
        }).collect();
        samples.sort_by_key(|s| s.0);
        // One vote per planned day, two for a checked event. A cluster
        // must carry a majority of all evidence and reach five votes.
        let mut times = Vec::new();
        for (time, _, item) in &samples {
            times.push(*time);
            if item.completed { times.push(*time); }
        }
        let center = times[times.len() / 2];
        samples.retain(|s| (s.0 - center).abs() <= 45);
        let done = samples.iter().filter(|s| s.2.completed).count();
        let score = samples.len() + done;
        if score < 5 || score * 2 <= times.len() { continue; }
        let Some((_, day, latest)) = samples.iter().max_by_key(|s| s.1) else { continue };
        if (now.date() - *day).num_days() > 14 { continue; }
        times.retain(|&time| (time - center).abs() <= 45);
        let usual = times[times.len() / 2];
        let mut durations: Vec<_> = samples.iter().map(|s| normalize_duration(s.2.duration_min as i64)).collect();
        durations.sort_unstable();
        let duration = durations[durations.len() / 2];
        candidates.insert(key, (latest.title.trim().to_owned(), usual, duration, Some((samples.len(), done))));
    }
    for (title, start, duration) in instructions.lines().filter_map(|line| declared(line, target)) {
        candidates.insert(tr_fold(&title), (title, start, duration, None));
    }
    let mut result = Vec::new();
    for (key, (title, usual, duration, observations)) in candidates {
        let scheduled = calendar.booked(&key);
        // Keep the original minute. Prefer the later option in a tie, never cross midnight.
        let slot = (0..=8).flat_map(|i| [usual + i * 15, usual - i * 15]).find(|&start| {
            !scheduled && start >= earliest && calendar.available(start, duration)
        });
        result.push(Routine { title, usual, slot, observations, scheduled, duration });
    }
    result.sort_by_key(|r| (r.observations.is_some(), std::cmp::Reverse(r.observations.map(|(n,done)| n + done)), r.usual));
    result
}

pub(crate) fn overview(message: &str, items: &[Item], now: NaiveDateTime, instructions: &str) -> Option<String> {
    let input = tr_fold(message);
    let (target, label) = match input.trim().trim_end_matches(['?', '.', '!']) {
        "bugunku rutinlerim" | "bugunku rutinlerimi goster" | "bugun rutinlerim neler"
            | "bugunku rutinlerim neler" | "rutinlerimi goster" => (now.date(), "Bugün"),
        "yarinki rutinlerim" | "yarinki rutinlerimi goster" | "yarin rutinlerim neler"
            | "yarinki rutinlerim neler" => (now.date() + TimeDelta::days(1), "Yarın"),
        _ => return None,
    };
    let routines = forecast(items, target, now, instructions);
    if routines.is_empty() {
        return Some(format!("{label} için henüz belirgin bir rutin bulamadım. Son 6 haftada aynı gün ve yakın saatlerde tekrarlanan planlara bakıyorum. Tamamladıkların daha çok ağırlık taşıyor. İstersen Kişiselleştir bölümünde ayrı bir satıra “Her gün 18.30 45 dk Koşu” gibi bir rutin yaz."));
    }
    let mut lines = vec![format!("{label} · {}", target.format("%d.%m.%Y"))];
    lines.extend(routines.iter().take(5).map(Routine::describe));
    if let Some(r) = routines.iter().take(5).find(|r| r.slot.is_some()) {
        let when = if r.slot == Some(r.usual) { "" } else { "uygun saate " };
        lines.push(format!("Takvime eklemek için “{label} {} rutinimi {when}ekle” yazabilirsin.", r.title));
    }
    Some(lines.join("\n"))
}

pub(crate) struct Booking {
    pub date: NaiveDate,
    pub time: String,
    pub title: String,
    pub duration: i32,
    pub reason: String,
}

// Match the whole title, with an optional Turkish accusative suffix.
pub(crate) fn title_matches(query: &str, title: &str) -> bool {
    let key = tr_fold(title.trim());
    if key.is_empty() { return false; }
    let Some(tail) = query.strip_prefix(&key) else { return false };
    if tail.is_empty() { return true; }
    let suffix = tail.trim_start_matches(['’', '\'']);
    if key.ends_with(['a','e','i','o','u']) { matches!(suffix, "yi" | "yu") }
    else { matches!(suffix, "i" | "u") }
}

// Reparse the user's own words inside the transaction. Never accept a model-supplied
// title, date, duration or permission to shift a booking.
pub(crate) fn booking(message: &str, items: &[Item], now: NaiveDateTime, instructions: &str) -> Result<Booking, String> {
    let folded = tr_fold(message.trim().trim_end_matches(['.', '!']));
    let invalid = "Örneğin “Yarın koşu rutinimi ekle” yazabilirsin. Takvimi değiştirmedim.";
    let (when, body) = folded.split_once(' ').ok_or(invalid)?;
    let date = match when {
        "bugun" | "bugunku" => now.date(),
        "yarin" | "yarinki" => now.date() + TimeDelta::days(1),
        _ => return Err(invalid.into()),
    };
    let (title, flexible) = if let Some(t) = body.strip_suffix(" eklesene") {
        (t, false)
    } else if let Some(t) = body.strip_suffix("rutinimi uygun saate ekle") {
        (t, true)
    } else {
        (body.strip_suffix("rutinimi ekle").ok_or(invalid)?, false)
    };
    if !body.ends_with(" eklesene") && !title.is_empty() && !title.ends_with(' ') { return Err(invalid.into()); }
    let query = title.trim();
    let when = if date == now.date() { "Bugün" } else { "Yarın" };
    let mut matches = forecast(items, date, now, instructions).into_iter()
        .filter(|r| query.is_empty() || title_matches(query, &r.title));
    let Some(r) = matches.next() else {
        return Err("Bu gün ve başlık için yeterli geçmiş bulamadım. Takvime bir şey eklemedim.".into());
    };
    if matches.next().is_some() {
        return Err(format!("Birden fazla rutin var. Hangisini istiyorsun? Örneğin “{when} {} rutinimi ekle” yazabilirsin.", r.title));
    }
    let description = r.describe();
    let Some(start) = r.slot else { return Err(description) };
    if !flexible && start != r.usual {
        return Err(format!("{description} Takvime eklemedim. Alternatif için “{when} {} rutinimi uygun saate ekle” yazabilirsin.", r.title));
    }
    Ok(Booking { date, time: min_to_time(start), title: r.title, duration: r.duration,
        reason: match r.observations {
            Some((count, done)) => format!("Son 6 haftada aynı güne denk gelen {count} planın var. Bunların {done} tanesini tamamlandı olarak işaretledin. Süreyi {} dakika seçtim.", r.duration),
            None => format!("Kişisel talimatlarındaki gibi {} dakika ayırdım.", r.duration),
        } })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::sanitize_item;
    use serde_json::json;

    fn example() -> (NaiveDateTime, Vec<Item>) {
        let now = NaiveDate::from_ymd_opt(2026, 12, 31).unwrap().and_hms_opt(15, 0, 0).unwrap();
        let mut items = Vec::new();
        for (i, time) in ["18:30","18:15","18:45","08:00"].iter().enumerate() {
            let date = now.date() + TimeDelta::days(1 - 7 * (i as i64 + 1));
            items.push(sanitize_item(&json!({"title":"Yüzme","type":"event","time":time,
                "date":date.to_string(),"completed":true,"durationMin":45}), None));
        }
        (now, items)
    }

    #[test]
    fn predictions_need_recent_distinct_days_and_stable_times() {
        let (now, items) = example();
        let target = now.date() + TimeDelta::days(1);
        let msg = "Yarın yüzme rutinimi ekle";
        let plan = booking(msg, &items, now, "").unwrap();
        assert_eq!(plan.date.to_string(), "2027-01-01");
        assert_eq!(plan.time, "18:30");
        assert_eq!(plan.duration, 45);
        assert!(overview("Yarınki rutinlerim neler?", &items, now, "").unwrap().contains("3 kez"));
        assert!(forecast(&vec![items[0].clone(); 6], target, now, "").is_empty());
        let mut sparse = items;
        sparse[0].completed = false;
        sparse[1].completed = false;
        assert!(forecast(&sparse, target, now, "").is_empty());
    }

    #[test]
    fn personal_instructions_work_immediately_and_override_observed_hours() {
        let (now, items) = example();
        let rules = "Kısa cevap ver.\nHer cuma saat 09.15 30 dk Yüzme\nHer salı 10:00 60 dakika Ders";
        for history in [&items[..], &[][..]] {
            let plan = booking("Yarın yüzme rutinimi ekle", history, now, rules).unwrap();
            assert_eq!(plan.time, "09:15");
            assert_eq!(plan.duration, 30);
            assert!(plan.reason.contains("talimat"));
            assert!(booking("Yarın ders rutinimi ekle", history, now, rules).is_err());
        }
        for line in ["Her gün 10.00 5 dk Ara", "Her gün 23.45 60 dk Ders", "Her gün 15.00 30 dk Prova?"] {
            assert!(declared(line, now.date()).is_none());
        }
    }

    #[test]
    fn unverified_repetition_is_weaker_and_not_reported_as_completed() {
        let (now, _) = example();
        let tomorrow = now.date() + TimeDelta::days(1);
        let mut weekly = Vec::new();
        for i in 1..=5 {
            let day = tomorrow - TimeDelta::days(i * 7);
            weekly.push(sanitize_item(&json!({"type":"event","title":"Koşu","date":day.to_string(),
                "time":"17:30","durationMin":45}), None));
        }
        let msg = "yarınki koşuyu eklesene";
        assert!(booking(msg, &weekly[..4], now, "").is_err());
        let plan = booking(msg, &weekly, now, "").unwrap();
        assert_eq!(plan.title, "Koşu");
        assert_eq!(plan.time, "17:30");
        assert!(plan.reason.contains("0 tanesini"));
        assert!(booking("yarınki koşuyu ekleme", &weekly, now, "").is_err());
        weekly[0].source = "ai-hub".into();
        assert!(booking(msg, &weekly, now, "").is_err());
        weekly[0].completed = true;
        weekly[1].completed = true;
        assert!(booking(msg, &weekly[..3], now, "").is_ok());
    }

    #[test]
    fn questions_negation_and_ambiguous_requests_never_book() {
        let (now, mut items) = example();
        for text in ["Yarın yüzme rutinimi ekleme", "Yarın yüzme rutinimi ekle?",
            "Yarın belki yüzme rutinimi ekle", "Yarın rutinlerimi göster"] {
            assert!(booking(text, &items, now, "").is_err());
        }
        let mut another = items.clone();
        for item in &mut another { item.title = "Yoga".into(); }
        items.extend(another);
        assert!(booking("Yarın rutinimi ekle", &items, now, "").is_err());
        assert!(booking("Yarın yoga rutinimi ekle", &items, now, "").is_ok());
        items.push(sanitize_item(&json!({"type":"event","date":"2027-01-01","title":"Tatil"}), None));
        assert!(booking("Yarın yoga rutinimi uygun saate ekle", &items, now, "").is_err());
    }
}

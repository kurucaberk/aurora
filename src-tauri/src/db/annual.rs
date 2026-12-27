use super::row_to_item;
use crate::models::{utc_now_iso, Item};
use chrono::{Datelike, NaiveDate};
use rusqlite::{params, Connection};
use serde_json::Value;

fn origin(source: &str) -> Option<i32> {
    let year = source.strip_suffix(":leap").unwrap_or(source).strip_prefix("annual:anniversary:")?;
    if year.len() != 4 || !year.bytes().all(|b| b.is_ascii_digit()) { return None; }
    year.parse().ok().filter(|y| *y > 0)
}

pub(super) fn display_title(title: String, source: &str, date: &str) -> String {
    if let (Some(first), Ok(day)) = (origin(source), NaiveDate::parse_from_str(date, "%Y-%m-%d")) {
        let n = day.year() - first;
        if n > 0 { return format!("{title} · {n}. senesi"); }
    }
    title
}

pub(super) fn is_annual(source: &str) -> bool {
    if origin(source).is_some() { return true; }
    matches!(source.strip_suffix(":leap").unwrap_or(source),
        "annual:birthday" | "annual:anniversary" | "annual:reminder")
}

pub(super) fn source(plan: &Value, date: NaiveDate) -> Result<String, String> {
    let kind = plan["kind"].as_str().unwrap_or_default();
    if !matches!(kind, "birthday" | "anniversary" | "reminder") {
        return Err("Hatırlatıcı türü geçersiz.".into());
    }
    let leap = plan["leap"] == true || (date.month(), date.day()) == (2, 29);
    if leap && date != last_february(date.year()) {
        return Err("29 Şubat hatırlatıcısı için tarihi kontrol et.".into());
    }
    let suffix = if leap { ":leap" } else { "" };
    if kind == "anniversary" {
        let first = match plan["startDate"].as_str() {
            Some(s) => NaiveDate::parse_from_str(s,"%Y-%m-%d").map_err(|_| "Başlangıç tarihi geçersiz.")?,
            None => date,
        };
        if first > date || first.year() < 1 || occurrence(first,suffix,date.year()) != Some(date) {
            return Err("Yıl dönümünün başlangıç tarihini kontrol et.".into());
        }
        return Ok(format!("annual:anniversary:{:04}{suffix}",first.year()));
    }
    Ok(format!("annual:{kind}{suffix}"))
}

fn last_february(year: i32) -> NaiveDate {
    NaiveDate::from_ymd_opt(year, 3, 1).unwrap().pred_opt().unwrap()
}

fn occurrence(date: NaiveDate, source: &str, year: i32) -> Option<NaiveDate> {
    if source.ends_with(":leap") { Some(last_february(year)) } else { date.with_year(year) }
}

// The native scheduler replaces the local day preview. Project into its
// requested window too, without creating extra persistent events.
pub(super) fn project(item: &Item, start: &str, end: &str, extra: Option<&str>, out: &mut Vec<Item>) {
    if !is_annual(&item.source) { return; }
    let Ok(date) = NaiveDate::parse_from_str(&item.date, "%Y-%m-%d") else { return };
    let parse = |s: &str| NaiveDate::parse_from_str(s,"%Y-%m-%d").ok();
    let (Some(first),Some(last)) = (parse(start),parse(end)) else { return };
    let single = extra.and_then(parse).filter(|d| *d < first || *d > last);
    let mut push = |day: NaiveDate| {
        let mut copy = item.clone();
        copy.date = day.to_string();
        copy.completed = false;
        out.push(copy);
    };
    let initial = origin(&item.source).unwrap_or(date.year());
    for year in initial.max(first.year())..=last.year() {
        if year == date.year() { continue; }
        if let Some(day) = occurrence(date,&item.source,year).filter(|d| *d >= first && *d <= last) {
            push(day);
        }
    }
    if let Some(day) = single.filter(|d| d.year()>=initial && d.year()!=date.year() && occurrence(date,&item.source,d.year()) == Some(*d)) {
        push(day);
    }
}

// Move the same ID to its next local calendar date, even after multiple
// offline years. Never infer a leap-day series from an ordinary February 28.
pub(super) fn advance(tx: &Connection, today: NaiveDate, changed: &mut Vec<Item>) -> Result<(),String> {
    let mut q = tx.prepare("SELECT id,type,title,content,date,time,tags,source,updated_at,priority,
        completed,short_label,COALESCE(duration_min,60) FROM items
        WHERE type='event' AND source GLOB 'annual:*' AND date < ?1")
        .map_err(|e| e.to_string())?;
    let past = q.query_map([today.to_string()],row_to_item).map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())?;
    for mut item in past {
        if !is_annual(&item.source) { continue; }
        let Ok(date) = NaiveDate::parse_from_str(&item.date, "%Y-%m-%d") else { continue };
        let Some(next) = occurrence(date,&item.source,today.year()).filter(|d| *d >= today)
            .or_else(|| occurrence(date,&item.source,today.year()+1)) else { continue };
        item.date = next.to_string();
        item.completed = false;
        item.updated_at = utc_now_iso();
        tx.execute("UPDATE items SET date=?1,completed=0,updated_at=?2 WHERE id=?3",
            params![item.date,item.updated_at,item.id]).map_err(|e| e.to_string())?;
        changed.push(item);
    }
    Ok(())
}

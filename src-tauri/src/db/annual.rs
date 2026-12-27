use super::row_to_item;
use crate::models::{utc_now_iso, Item};
use chrono::{Datelike, NaiveDate};
use rusqlite::{params, Connection};
use serde_json::Value;

pub(super) fn is_annual(source: &str) -> bool {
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
    Ok(format!("annual:{kind}{}", if leap { ":leap" } else { "" }))
}

fn last_february(year: i32) -> NaiveDate {
    NaiveDate::from_ymd_opt(year, 3, 1).unwrap().pred_opt().unwrap()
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
        let leap = item.source.ends_with(":leap");
        let occurrence = |y| if leap { Some(last_february(y)) } else { date.with_year(y) };
        let Some(next) = occurrence(today.year()).filter(|d| *d >= today)
            .or_else(|| occurrence(today.year()+1)) else { continue };
        item.date = next.to_string();
        item.completed = false;
        item.updated_at = utc_now_iso();
        tx.execute("UPDATE items SET date=?1,completed=0,updated_at=?2 WHERE id=?3",
            params![item.date,item.updated_at,item.id]).map_err(|e| e.to_string())?;
        changed.push(item);
    }
    Ok(())
}

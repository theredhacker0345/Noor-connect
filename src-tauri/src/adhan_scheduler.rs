//! Linux adhan scheduler — systemd user timers.
//!
//! The webview computes prayer times and calls `schedule_adhan_alarms` with
//! one entry per prayer (absolute local time as an OnCalendar string plus the
//! adhan audio, base64-encoded from the app's embedded assets). This module
//! writes systemd **user** units (no root needed), reloads the daemon and
//! enables the timers — so the adhan fires while the app is closed, survives
//! reboots, and uses the same native mechanism every Linux desktop already
//! trusts. Regeneration replaces the previous set wholesale.
//!
//! All IPC fields are untrusted: they are validated before reaching a path,
//! a systemd unit, or an audio file.

use std::fs;
use std::path::PathBuf;
use std::process::Command;

use serde::{Deserialize, Serialize};

const UNIT_DIR_SUFFIX: &str = ".config/systemd/user";
const DATA_DIR_SUFFIX: &str = ".local/share/NoorConnect/adhan";
const UNIT_PREFIX: &str = "noor-adhan-";
const MAX_ALARMS: usize = 100;
const MAX_NAME_LEN: usize = 64;
/// Base64 of the largest bundled adhan (~1.9 MB) is well under this cap.
const MAX_AUDIO_BASE64: usize = 4 * 1024 * 1024;

#[derive(Debug, Deserialize)]
pub struct AdhanAlarm {
    /// "Fajr", "Dhuhr", … (used in descriptions and the audio filename)
    pub name: String,
    /// Absolute instant, pre-formatted in the SYSTEM timezone for OnCalendar:
    /// "2026-11-12 05:14:00"
    pub at: String,
    /// base64-encoded adhan audio (mp3) fetched from the app's assets
    pub audio: String,
    /// audio extension, e.g. "mp3"
    pub ext: String,
}

#[derive(Debug, Serialize)]
pub struct ScheduleResult {
    pub scheduled: usize,
    pub cleared: usize,
    pub daemon_reload_ok: bool,
    pub errors: Vec<String>,
}

fn home_dir() -> Result<PathBuf, String> {
    std::env::var_os("HOME")
        .filter(|h| !h.is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| "HOME is not set; cannot locate the systemd user directory".to_string())
}

fn unit_dir() -> Result<PathBuf, String> {
    let mut p = home_dir()?;
    p.push(UNIT_DIR_SUFFIX);
    Ok(p)
}

fn audio_dir() -> Result<PathBuf, String> {
    let mut p = home_dir()?;
    p.push(DATA_DIR_SUFFIX);
    Ok(p)
}

/// Strip everything that could alter a systemd unit line or escape a directory.
fn sanitize_text(input: &str, max_len: usize) -> String {
    input
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(*c, ' ' | '-' | '_'))
        .take(max_len)
        .collect()
}

fn slugify(name: &str) -> String {
    sanitize_text(name, MAX_NAME_LEN)
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

/// Accept only the exact OnCalendar shape `YYYY-MM-DD HH:MM:SS`.
/// Checking bytes first keeps the later string slices on ASCII boundaries.
fn validate_calendar(at: &str) -> Result<(&str, &str), String> {
    let b = at.as_bytes();
    let separators = [4usize, 7, 10, 13, 16];
    if b.len() != 19
        || b[4] != b'-'
        || b[7] != b'-'
        || b[10] != b' '
        || b[13] != b':'
        || b[16] != b':'
        || b.iter()
            .enumerate()
            .any(|(i, &c)| !separators.contains(&i) && !c.is_ascii_digit())
    {
        return Err(format!("invalid OnCalendar timestamp: {at:?}"));
    }
    Ok((&at[..10], &at[11..]))
}

/// Only the formats the app actually ships. Never let IPC choose a path component.
fn validate_ext(ext: &str) -> Result<&str, String> {
    if ext.eq_ignore_ascii_case("mp3") {
        Ok("mp3")
    } else {
        Err(format!("unsupported audio extension: {ext:?}"))
    }
}

/// Bound the payload and reject non-base64 bytes before decoding.
fn validate_audio(audio: &str) -> Result<Vec<u8>, String> {
    if audio.len() > MAX_AUDIO_BASE64 {
        return Err(format!("audio payload too large: {} bytes", audio.len()));
    }
    if !audio.bytes().all(|b| {
        b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'=') || b.is_ascii_whitespace()
    }) {
        return Err("audio payload is not valid base64".to_string());
    }
    let decoded = base64_decode(audio);
    if decoded.is_empty() {
        return Err("audio payload decoded to zero bytes".to_string());
    }
    Ok(decoded)
}

/// systemd expands `%` specifiers in unit files; a literal `%` in a path must be doubled.
fn escape_systemd_path(path: &str) -> String {
    path.replace('%', "%%").replace('"', "\\\"")
}

/// Minimal base64 decoder (standard alphabet, ignores padding/whitespace).
fn base64_decode(input: &str) -> Vec<u8> {
    const TABLE: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    fn val(c: u8) -> Option<u32> {
        TABLE.iter().position(|&t| t == c).map(|p| p as u32)
    }
    let bytes: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace() && *b != b'=')
        .collect();
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    for chunk in bytes.chunks(4) {
        let mut buf: u32 = 0;
        for (i, &c) in chunk.iter().enumerate() {
            if let Some(v) = val(c) {
                buf |= v << (18 - 6 * i);
            }
        }
        match chunk.len() {
            4 => {
                out.push((buf >> 16) as u8);
                out.push((buf >> 8) as u8);
                out.push(buf as u8);
            }
            3 => {
                out.push((buf >> 16) as u8);
                out.push((buf >> 8) as u8);
            }
            2 => {
                out.push((buf >> 16) as u8);
            }
            _ => {}
        }
    }
    out
}

pub fn service_unit(name: &str, date: &str, time: &str, audio_path: &str) -> String {
    format!(
        "[Unit]\n\
         Description=Noor Connect Adhan - {name} ({date} {time})\n\n\
         [Service]\n\
         Type=oneshot\n\
         ExecStart=/usr/bin/mpv --really-quiet --no-video \"{audio_path}\"\n",
        name = name,
        date = date,
        time = time,
        audio_path = escape_systemd_path(audio_path)
    )
}

pub fn timer_unit(name: &str, date: &str, time: &str, unit_name: &str) -> String {
    format!(
        "[Unit]\n\
         Description=Noor Connect Adhan timer - {name} ({date} {time})\n\n\
         [Timer]\n\
         OnCalendar={date} {time}\n\
         Unit={unit_name}\n\n\
         [Install]\n\
         WantedBy=timers.target\n",
        name = name,
        date = date,
        time = time,
        unit_name = unit_name
    )
}

fn systemctl_user(args: &[&str]) -> bool {
    Command::new("systemctl")
        .arg("--user")
        .args(args)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

/// Remove every previous noor-adhan unit (files + enabled timer links).
fn clear_stale_units() -> Result<usize, String> {
    let dir = unit_dir()?;
    let mut cleared = 0;
    if let Ok(entries) = fs::read_dir(&dir) {
        let stale: Vec<PathBuf> = entries
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| {
                p.file_name()
                    .map(|n| n.to_string_lossy().starts_with(UNIT_PREFIX))
                    .unwrap_or(false)
            })
            .collect();
        for p in &stale {
            if p.extension().map(|e| e == "timer").unwrap_or(false) {
                if let Some(n) = p.file_name().and_then(|n| n.to_str()) {
                    systemctl_user(&["disable", "--now", n]);
                }
            }
            if fs::remove_file(p).is_ok() {
                cleared += 1;
            }
        }
    }
    Ok(cleared)
}

/// Core scheduler — shared by the Tauri command and the CLI test mode.
pub fn schedule_alarms(alarms: &[AdhanAlarm]) -> ScheduleResult {
    let mut errors: Vec<String> = Vec::new();
    let cleared = match clear_stale_units() {
        Ok(n) => n,
        Err(e) => {
            return ScheduleResult {
                scheduled: 0,
                cleared: 0,
                daemon_reload_ok: false,
                errors: vec![e],
            }
        }
    };

    if alarms.len() > MAX_ALARMS {
        errors.push(format!("too many alarms: {} (max {MAX_ALARMS})", alarms.len()));
        return ScheduleResult {
            scheduled: 0,
            cleared,
            daemon_reload_ok: false,
            errors,
        };
    }

    let dir = match unit_dir() {
        Ok(d) => d,
        Err(e) => {
            errors.push(e);
            return ScheduleResult {
                scheduled: 0,
                cleared,
                daemon_reload_ok: false,
                errors,
            };
        }
    };
    let adir = match audio_dir() {
        Ok(d) => d,
        Err(e) => {
            errors.push(e);
            return ScheduleResult {
                scheduled: 0,
                cleared,
                daemon_reload_ok: false,
                errors,
            };
        }
    };
    if let Err(e) = fs::create_dir_all(&dir) {
        errors.push(format!("unit dir: {e}"));
        return ScheduleResult {
            scheduled: 0,
            cleared,
            daemon_reload_ok: false,
            errors,
        };
    }
    if let Err(e) = fs::create_dir_all(&adir) {
        errors.push(format!("audio dir: {e}"));
        return ScheduleResult {
            scheduled: 0,
            cleared,
            daemon_reload_ok: false,
            errors,
        };
    }

    let mut scheduled = 0;
    let mut enabled_timers: Vec<String> = Vec::new();

    for alarm in alarms {
        let safe_name = sanitize_text(&alarm.name, MAX_NAME_LEN);
        if safe_name.is_empty() {
            errors.push("alarm name is empty after validation".to_string());
            continue;
        }
        let (date, time) = match validate_calendar(&alarm.at) {
            Ok(parts) => parts,
            Err(e) => {
                errors.push(e);
                continue;
            }
        };
        let ext = match validate_ext(&alarm.ext) {
            Ok(e) => e,
            Err(e) => {
                errors.push(e);
                continue;
            }
        };
        let decoded = match validate_audio(&alarm.audio) {
            Ok(bytes) => bytes,
            Err(e) => {
                errors.push(format!("{}: {e}", alarm.name));
                continue;
            }
        };

        let slug = slugify(&safe_name);
        let compact_date: String = date.chars().filter(|c| *c != '-').collect();
        let compact_time: String = time.replace(':', "");
        let unit_base = format!("{UNIT_PREFIX}{slug}-{compact_date}-{compact_time}");
        let audio_name = format!("{slug}.{ext}");

        // Audio file: write only when changed (avoids rewriting MBs daily).
        let audio_path = adir.join(&audio_name);
        let needs_write = match fs::read(&audio_path) {
            Ok(existing) => existing != decoded,
            Err(_) => true,
        };
        if needs_write {
            if let Err(e) = fs::write(&audio_path, &decoded) {
                errors.push(format!("audio {}: {e}", safe_name));
                continue;
            }
        }

        let svc_name = format!("{unit_base}.service");
        let timer_name = format!("{unit_base}.timer");
        let audio_str = audio_path.to_string_lossy();
        if let Err(e) = fs::write(
            dir.join(&svc_name),
            service_unit(&safe_name, date, time, &audio_str),
        ) {
            errors.push(format!("write {svc_name}: {e}"));
            continue;
        }
        if let Err(e) = fs::write(
            dir.join(&timer_name),
            timer_unit(&safe_name, date, time, &svc_name),
        ) {
            errors.push(format!("write {timer_name}: {e}"));
            continue;
        }
        enabled_timers.push(timer_name);
        scheduled += 1;
    }

    let daemon_reload_ok = systemctl_user(&["daemon-reload"]);
    if !daemon_reload_ok {
        errors.push("systemctl --user daemon-reload failed".to_string());
    }
    for t in &enabled_timers {
        if !systemctl_user(&["enable", "--now", t]) {
            errors.push(format!("failed to enable timer {t}"));
        }
    }

    ScheduleResult {
        scheduled,
        cleared,
        daemon_reload_ok,
        errors,
    }
}

pub fn clear_alarms() -> ScheduleResult {
    let cleared = match clear_stale_units() {
        Ok(n) => n,
        Err(e) => {
            return ScheduleResult {
                scheduled: 0,
                cleared: 0,
                daemon_reload_ok: false,
                errors: vec![e],
            }
        }
    };
    let ok = systemctl_user(&["daemon-reload"]);
    ScheduleResult {
        scheduled: 0,
        cleared,
        daemon_reload_ok: ok,
        errors: Vec::new(),
    }
}

#[tauri::command]
pub fn schedule_adhan_alarms(alarms: Vec<AdhanAlarm>) -> ScheduleResult {
    schedule_alarms(&alarms)
}

#[tauri::command]
pub fn clear_adhan_alarms() -> ScheduleResult {
    clear_alarms()
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_AUDIO: &str = "SGVsbG8gQWRoYW4="; // "Hello Adhan"

    fn sample_alarm(name: &str, at: &str) -> AdhanAlarm {
        AdhanAlarm {
            name: name.into(),
            at: at.into(),
            audio: SAMPLE_AUDIO.into(),
            ext: "mp3".into(),
        }
    }

    #[test]
    fn slugify_strips_non_alphanumeric() {
        assert_eq!(slugify("Al-Fajr Adhān!"), "alfajradhn");
        assert_eq!(slugify("Fajr"), "fajr");
        assert_eq!(slugify("Maghrib 2"), "maghrib2");
    }

    #[test]
    fn base64_decodes_standard_payloads() {
        assert_eq!(base64_decode("SGVsbG8gQWRoYW4="), b"Hello Adhan");
        assert_eq!(base64_decode("SGVsbG8="), b"Hello");
        assert_eq!(base64_decode("YQ=="), b"a"); // 1-char payload
    }

    #[test]
    fn calendar_accepts_exact_format_only() {
        assert_eq!(
            validate_calendar("2026-11-12 05:14:00").unwrap(),
            ("2026-11-12", "05:14:00")
        );
        for bad in [
            "",
            "2026-11-12",
            "../../../evil 00:00:00",
            "2026-11-12 05:14:0é", // non-ASCII would panic on byte slicing
            "2026-11-12T05:14:00",
        ] {
            assert!(validate_calendar(bad).is_err(), "accepted bad timestamp {bad:?}");
        }
    }

    #[test]
    fn ext_is_allowlisted() {
        assert_eq!(validate_ext("mp3").unwrap(), "mp3");
        assert_eq!(validate_ext("MP3").unwrap(), "mp3");
        assert!(validate_ext("../../.bashrc").is_err());
        assert!(validate_ext("mp3/../../evil").is_err());
        assert!(validate_ext("sh").is_err());
    }

    #[test]
    fn name_cannot_inject_unit_directives() {
        let evil = "Fajr\nExecStart=/bin/sh -c evil\n";
        assert_eq!(sanitize_text(evil, MAX_NAME_LEN), "FajrExecStartbinsh -c evil");
        let unit = service_unit(
            &sanitize_text(evil, MAX_NAME_LEN),
            "2026-11-12",
            "05:14:00",
            "/tmp/adhan.mp3",
        );
        assert!(!unit.lines().any(|l| l.starts_with("ExecStart=/bin/sh")));
    }

    #[test]
    fn oversized_and_invalid_audio_rejected() {
        assert!(validate_audio(SAMPLE_AUDIO).is_ok());
        assert!(validate_audio(&"A".repeat(MAX_AUDIO_BASE64 + 1)).is_err());
        assert!(validate_audio("not@@base64").is_err());
        assert!(validate_audio("").is_err());
    }

    #[test]
    fn systemd_paths_escape_percent_specifiers() {
        let unit = service_unit(
            "Fajr",
            "2026-11-12",
            "05:14:00",
            "/home/a%b/adhan.mp3",
        );
        assert!(unit.contains("/home/a%%b/adhan.mp3"));
    }

    #[test]
    fn service_unit_contains_exec_and_description() {
        let s = service_unit(
            "Fajr",
            "2026-11-12",
            "05:14:00",
            "/home/u/.local/share/NoorConnect/adhan/fajr.mp3",
        );
        assert!(s.contains("Description=Noor Connect Adhan - Fajr (2026-11-12 05:14:00)"));
        assert!(s.contains("ExecStart=/usr/bin/mpv --really-quiet --no-video \"/home/u/.local/share/NoorConnect/adhan/fajr.mp3\""));
        assert!(s.starts_with("[Unit]"));
        assert!(s.contains("[Service]"));
        assert!(s.contains("Type=oneshot"));
    }

    #[test]
    fn timer_unit_points_to_service_without_replaying_missed_alarms() {
        let s = timer_unit(
            "Fajr",
            "2026-11-12",
            "05:14:00",
            "noor-adhan-fajr-20261112-051400.service",
        );
        assert!(s.contains("OnCalendar=2026-11-12 05:14:00"));
        assert!(s.contains("Unit=noor-adhan-fajr-20261112-051400.service"));
        assert!(!s.contains("Persistent=true")); // an adhan hours late is wrong
        assert!(s.contains("WantedBy=timers.target"));
    }

    #[test]
    fn sample_alarm_still_well_formed() {
        let alarm = sample_alarm("Fajr", "2026-11-12 05:14:00");
        assert_eq!(validate_ext(&alarm.ext).unwrap(), "mp3");
        assert!(validate_audio(&alarm.audio).is_ok());
        assert!(validate_calendar(&alarm.at).is_ok());
    }
}

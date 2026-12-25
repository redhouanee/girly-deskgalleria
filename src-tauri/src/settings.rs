//! User settings: a JSON object merged over defaults, saved shortly after each change.
use crate::AppState;
use serde_json::{json, Map, Value};
use std::{fs, path::Path, sync::mpsc, thread, time::Duration};
use tauri::{AppHandle, Manager, State};

const PINK: &str = "#d63384";

pub fn defaults() -> Map<String, Value> {
    let v = json!({
        "themeVersion": 2,
        "theme": "light", "accent": PINK,
        "albumSize": 200, "itemSize": 150,
        "animations": true, "animSpeed": 1, "hoverMotion": true, "drawerOpen": true,
        "folders": [], "hiddenAlbums": [],
        "albumSort": "date", "albumSortDir": "desc", "itemSort": "date", "itemSortDir": "desc",
        "slideshowInterval": 4, "videoAutoplay": true, "videoLoop": false, "videoMuted": false,
        "wheelAction": "zoom", "showInfo": false, "showFilmstrip": true,
        "cacheLimitMB": 500, "showVideos": true, "showGifs": true,
        "favorites": []
    });
    match v { Value::Object(m) => m, _ => unreachable!() }
}

/// Merge saved values over the defaults. Unknown keys and wrongly typed values are ignored.
pub fn merge(raw: Map<String, Value>) -> Map<String, Value> {
    let mut out = defaults();
    let migrated = raw.get("themeVersion").and_then(Value::as_i64).unwrap_or(0) >= 2;
    for (k, v) in raw {
        // Settings from the Electron versions get the pink look once; everything else is kept.
        if !migrated && (k == "theme" || k == "accent") { continue; }
        set(&mut out, &k, v);
    }
    out
}

pub fn set(target: &mut Map<String, Value>, key: &str, value: Value) {
    if let Some(cur) = target.get_mut(key) {
        if std::mem::discriminant(cur) == std::mem::discriminant(&value) { *cur = value; }
    }
}

pub fn load(file: &Path) -> Map<String, Value> {
    match fs::read(file).ok().and_then(|b| serde_json::from_slice(&b).ok()) {
        Some(Value::Object(raw)) => merge(raw),
        _ => defaults(),
    }
}

pub fn write_atomic(file: &Path, data: &[u8]) {
    let tmp = file.with_extension("json.tmp");
    if let Err(e) = fs::write(&tmp, data).and_then(|_| fs::rename(&tmp, file)) {
        eprintln!("could not save {}: {e}", file.display());
    }
}

pub fn save_now(state: &AppState) {
    let data = serde_json::to_vec(&*state.settings.lock().unwrap()).unwrap_or_default();
    write_atomic(&state.settings_file, &data);
}

/// Background saver: groups bursts of changes (dragging a slider) into one write.
pub fn start_saver(app: AppHandle, rx: mpsc::Receiver<()>) {
    thread::spawn(move || {
        while rx.recv().is_ok() {
            thread::sleep(Duration::from_millis(300));
            while rx.try_recv().is_ok() {}
            save_now(&app.state::<AppState>());
        }
    });
}

#[tauri::command]
pub fn settings_get(state: State<AppState>) -> Value {
    Value::Object(state.settings.lock().unwrap().clone())
}

#[tauri::command]
pub fn settings_set(app: AppHandle, state: State<AppState>, patch: Map<String, Value>) {
    let prune = patch.contains_key("cacheLimitMB");
    {
        let mut s = state.settings.lock().unwrap();
        for (k, v) in patch { set(&mut s, &k, v); }
    }
    let _ = state.save_tx.lock().unwrap().send(());
    if prune { thread::spawn(move || crate::thumbs::prune(&app.state::<AppState>())); }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn electron_settings_keep_data_but_get_the_pink_look() {
        let raw = json!({"theme":"dark","accent":"#8b7cf6","radius":16,"folders":["C:\\Pics"],"favorites":["a"],"albumSize":300});
        let s = merge(raw.as_object().unwrap().clone());
        assert_eq!(s["theme"], "light");
        assert_eq!(s["accent"], PINK);
        assert_eq!(s["folders"], json!(["C:\\Pics"]));
        assert_eq!(s["favorites"], json!(["a"]));
        assert_eq!(s["albumSize"], 300);
        assert!(!s.contains_key("radius"));
    }

    #[test]
    fn choices_made_after_the_update_are_kept() {
        let raw = json!({"themeVersion":2,"theme":"dark","accent":"#123456","folders":"broken"});
        let s = merge(raw.as_object().unwrap().clone());
        assert_eq!(s["theme"], "dark");
        assert_eq!(s["accent"], "#123456");
        assert_eq!(s["folders"], json!([]));
    }
}

//! Things you can do with a file or folder: open, show, delete, copy, read camera details.
use crate::{library::media_kind, AppState};
use exif::{In, Tag, Value as Exif};
use serde_json::{json, Map, Value};
use std::{fs::File, io::BufReader, path::{Path, PathBuf}, process::Command};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[tauri::command(async)]
pub fn pick_folders(app: AppHandle) -> Vec<String> {
    let mut d = app.dialog().file().set_title("Add a folder to Girly DeskGalleria");
    if let Some(w) = app.get_webview_window("main") { d = d.set_parent(&w); }
    d.blocking_pick_folders().unwrap_or_default().into_iter()
        .filter_map(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

#[tauri::command]
pub fn default_folders(app: AppHandle) -> Vec<String> {
    [app.path().picture_dir(), app.path().video_dir()].into_iter().flatten()
        .filter(|p| p.is_dir())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

#[tauri::command(async)]
pub fn show_in_folder(state: State<AppState>, path: PathBuf) {
    if !state.is_allowed(&path) { return; }
    let mut c = Command::new("explorer.exe");
    #[cfg(windows)]
    {
        // Explorer has its own quoting rules; Windows paths can never contain a quote.
        use std::os::windows::process::CommandExt;
        c.raw_arg(format!("/select,\"{}\"", path.display()));
    }
    let _ = c.spawn();
}

/// Opens a photo or video with the default Windows app. Nothing else can be launched from here.
#[tauri::command(async)]
pub fn open_external(state: State<AppState>, path: PathBuf) {
    if !state.is_allowed(&path) || media_kind(&path).is_none() { return; }
    let _ = Command::new("explorer.exe").arg(&path).spawn();
}

#[tauri::command(async)]
pub fn trash(state: State<AppState>, path: PathBuf) -> bool {
    state.is_allowed(&path) && media_kind(&path).is_some() && trash::delete(&path).is_ok()
}

#[tauri::command(async)]
pub fn copy_text(text: String) -> bool {
    arboard::Clipboard::new().and_then(|mut c| c.set_text(text)).is_ok()
}

#[tauri::command(async)]
pub fn copy_image(state: State<AppState>, path: PathBuf) -> bool {
    if !state.is_allowed(&path) || media_kind(&path).is_none() { return false; }
    let Ok(Ok(img)) = image::ImageReader::open(&path).and_then(|r| r.with_guessed_format()).map(|r| r.decode()) else { return false };
    let img = img.into_rgba8();
    let data = arboard::ImageData { width: img.width() as usize, height: img.height() as usize, bytes: img.into_raw().into() };
    arboard::Clipboard::new().and_then(|mut c| c.set_image(data)).is_ok()
}

#[tauri::command(async)]
pub fn get_exif(state: State<AppState>, path: PathBuf) -> Option<Map<String, Value>> {
    if !state.is_allowed(&path) || media_kind(&path).is_none() { return None; }
    read_exif(&path)
}

fn read_exif(path: &Path) -> Option<Map<String, Value>> {
    let ex = exif::Reader::new().read_from_container(&mut BufReader::new(File::open(path).ok()?)).ok()?;
    let mut out = Map::new();
    let text = |t| match &ex.get_field(t, In::PRIMARY)?.value {
        Exif::Ascii(v) => Some(String::from_utf8_lossy(v.first()?).trim_matches(['\0', ' ']).to_string()).filter(|s| !s.is_empty()),
        _ => None,
    };
    let num = |t| match &ex.get_field(t, In::PRIMARY)?.value {
        Exif::Rational(v) => v.first().map(|r| r.to_f64()).filter(|n| n.is_finite()),
        v => v.get_uint(0).map(f64::from),
    };
    for (k, t) in [("Make", Tag::Make), ("Model", Tag::Model), ("LensModel", Tag::LensModel)] {
        if let Some(s) = text(t) { out.insert(k.into(), json!(s)); }
    }
    for (k, t) in [("FNumber", Tag::FNumber), ("ExposureTime", Tag::ExposureTime), ("ISO", Tag::PhotographicSensitivity), ("FocalLength", Tag::FocalLength)] {
        if let Some(n) = num(t) { out.insert(k.into(), json!((n * 1e6).round() / 1e6)); }
    }
    // "2024:05:01 12:30:00" -> "2024-05-01T12:30:00" (local time)
    if let Some(d) = text(Tag::DateTimeOriginal).filter(|d| d.len() >= 19 && d.is_ascii() && !d.starts_with("0000")) {
        out.insert("DateTimeOriginal".into(), json!(format!("{}T{}", d[..10].replace(':', "-"), &d[11..19])));
    }
    let coord = |t, r, neg| match &ex.get_field(t, In::PRIMARY)?.value {
        Exif::Rational(v) if v.len() >= 3 => {
            let d = v[0].to_f64() + v[1].to_f64() / 60.0 + v[2].to_f64() / 3600.0;
            d.is_finite().then(|| if text(r).as_deref() == Some(neg) { -d } else { d })
        }
        _ => None,
    };
    if let (Some(a), Some(b)) = (coord(Tag::GPSLatitude, Tag::GPSLatitudeRef, "S"), coord(Tag::GPSLongitude, Tag::GPSLongitudeRef, "W")) {
        out.insert("latitude".into(), json!(a));
        out.insert("longitude".into(), json!(b));
    }
    (!out.is_empty()).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use exif::{experimental::Writer, Field, Rational};

    #[test]
    fn camera_details() {
        let f = |tag, value| Field { tag, ifd_num: In::PRIMARY, value };
        let dms = |d| Exif::Rational(vec![Rational { num: d, denom: 1 }, Rational { num: 30, denom: 1 }, Rational { num: 0, denom: 1 }]);
        let fields = [
            f(Tag::Model, Exif::Ascii(vec![b"Pink Cam".to_vec()])),
            f(Tag::FNumber, Exif::Rational(vec![Rational { num: 18, denom: 10 }])),
            f(Tag::DateTimeOriginal, Exif::Ascii(vec![b"2024:05:01 12:30:00".to_vec()])),
            f(Tag::GPSLatitude, dms(33)), f(Tag::GPSLatitudeRef, Exif::Ascii(vec![b"S".to_vec()])),
            f(Tag::GPSLongitude, dms(7)), f(Tag::GPSLongitudeRef, Exif::Ascii(vec![b"E".to_vec()])),
        ];
        let mut w = Writer::new();
        fields.iter().for_each(|x| w.push_field(x));
        let mut buf = std::io::Cursor::new(Vec::new());
        w.write(&mut buf, false).unwrap();
        let p = std::env::temp_dir().join(format!("dg-exif-{}.tif", std::process::id()));
        std::fs::write(&p, buf.into_inner()).unwrap();
        let e = read_exif(&p).unwrap();
        std::fs::remove_file(&p).unwrap();
        assert_eq!(e["Model"], "Pink Cam");
        assert_eq!(e["FNumber"], 1.8);
        assert_eq!(e["DateTimeOriginal"], "2024-05-01T12:30:00");
        assert_eq!(e["latitude"], -33.5);
        assert_eq!(e["longitude"], 7.5);
    }
}

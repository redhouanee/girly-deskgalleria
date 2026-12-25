//! Finds every folder with photos or videos inside the chosen folders.
use crate::{settings::write_atomic, AppState};
use serde::Serialize;
use sha1::{Digest, Sha1};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::{atomic::{AtomicU64, Ordering}, Mutex},
    time::{Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{ipc::Response, AppHandle, Emitter, Manager};

const IMAGE_EXT: &[&str] = &["jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "avif", "svg", "ico", "tif", "tiff"];
const VIDEO_EXT: &[&str] = &["mp4", "m4v", "webm", "mov", "mkv", "ogv", "avi", "wmv", "3gp"];
const SKIP_DIRS: &[&str] = &["node_modules", "appdata", "system volume information", "$recycle.bin"];
const MAX_DEPTH: usize = 12;

#[derive(Serialize)]
pub struct Album { pub id: String, pub name: String, pub path: String, pub root: String }

#[derive(Serialize)]
pub struct Item {
    pub path: String,
    pub name: String,
    pub ext: String,
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub size: u64,
    pub mtime: u64,
    pub album: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Library { pub albums: Vec<Album>, pub items: Vec<Item>, pub scanned_at: u64 }

#[derive(Serialize, Clone)]
struct Progress { dirs: u64, files: u64 }

pub fn sha1_hex(s: &str) -> String {
    Sha1::digest(s.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

pub fn millis(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub fn media_kind(p: &Path) -> Option<&'static str> {
    let ext = p.extension()?.to_str()?.to_lowercase();
    if IMAGE_EXT.contains(&ext.as_str()) { Some("image") }
    else if VIDEO_EXT.contains(&ext.as_str()) { Some("video") }
    else { None }
}

struct Scan<'a> {
    out: Mutex<(Vec<Album>, Vec<Item>)>,
    seen: Mutex<HashSet<String>>,
    dirs: AtomicU64,
    files: AtomicU64,
    last: Mutex<Instant>,
    report: &'a (dyn Fn(u64, u64) + Sync),
}

impl Scan<'_> {
    fn ping(&self) {
        // whoever holds the lock is already reporting
        if let Ok(mut last) = self.last.try_lock() {
            if last.elapsed().as_millis() >= 120 {
                *last = Instant::now();
                (self.report)(self.dirs.load(Ordering::Relaxed), self.files.load(Ordering::Relaxed));
            }
        }
    }

    fn walk<'s>(&'s self, scope: &rayon::Scope<'s>, dir: PathBuf, depth: usize, root: &'s str) {
        let key = dir.to_string_lossy().to_lowercase();
        if !self.seen.lock().unwrap().insert(key.clone()) { return; }
        let Ok(entries) = fs::read_dir(&dir) else { return };
        self.dirs.fetch_add(1, Ordering::Relaxed);
        let id = sha1_hex(&key)[..16].to_string();
        let mut items = Vec::new();
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || name.starts_with('$') { continue; }
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_dir() {
                if depth < MAX_DEPTH && !SKIP_DIRS.contains(&name.to_lowercase().as_str()) {
                    let sub = e.path();
                    scope.spawn(move |s| self.walk(s, sub, depth + 1, root));
                }
            } else if ft.is_file() {
                let path = e.path();
                let Some(kind) = media_kind(&path) else { continue };
                // On Windows this comes with the directory listing: no extra disk access per file.
                let Ok(md) = e.metadata() else { continue };
                items.push(Item {
                    ext: path.extension().map(|x| format!(".{}", x.to_string_lossy().to_lowercase())).unwrap_or_default(),
                    path: path.to_string_lossy().into_owned(),
                    name,
                    kind,
                    size: md.len(),
                    mtime: md.modified().map(millis).unwrap_or(0),
                    album: id.clone(),
                });
            }
        }
        if !items.is_empty() {
            self.files.fetch_add(items.len() as u64, Ordering::Relaxed);
            let path = dir.to_string_lossy().into_owned();
            let name = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.clone());
            let mut out = self.out.lock().unwrap();
            out.0.push(Album { id, name, path, root: root.to_string() });
            out.1.append(&mut items);
        }
        self.ping();
    }
}

pub fn scan(folders: &[String], report: &(dyn Fn(u64, u64) + Sync)) -> Library {
    let roots: Vec<String> = folders.iter()
        .filter_map(|f| std::path::absolute(f).ok())
        .filter(|p| p.is_dir())
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    let s = Scan {
        out: Mutex::default(), seen: Mutex::default(),
        dirs: AtomicU64::new(0), files: AtomicU64::new(0),
        last: Mutex::new(Instant::now()), report,
    };
    // One root at a time, so overlapping roots always give an album the same owner.
    for r in &roots { rayon::scope(|sc| s.walk(sc, PathBuf::from(r), 0, r)); }
    report(s.dirs.load(Ordering::Relaxed), s.files.load(Ordering::Relaxed));
    let (mut albums, mut items) = s.out.into_inner().unwrap();
    // The parallel walk finishes in random order; sort so equal dates never shuffle between scans.
    albums.sort_by(|a, b| a.path.cmp(&b.path));
    items.sort_by(|a, b| a.path.cmp(&b.path));
    Library { albums, items, scanned_at: millis(SystemTime::now()) }
}

#[tauri::command(async)]
pub fn library_get(app: AppHandle) -> Response {
    let text = fs::read_to_string(&app.state::<AppState>().library_file).ok()
        .filter(|t| serde_json::from_str::<serde::de::IgnoredAny>(t).is_ok());
    Response::new(text.unwrap_or_else(|| "null".into()))
}

#[tauri::command(async)]
pub fn library_scan(app: AppHandle) -> Response {
    let state = app.state::<AppState>();
    // Scans run one after another, so a folder added during a scan is picked up by the next one.
    let _one = state.scan_lock.lock().unwrap_or_else(|e| e.into_inner());
    let lib = scan(&state.folders(), &|dirs, files| { let _ = app.emit("scan-progress", Progress { dirs, files }); });
    let text = serde_json::to_string(&lib).unwrap_or_else(|_| "null".into());
    write_atomic(&state.library_file, text.as_bytes());
    Response::new(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scan_groups_media_by_folder_and_skips_the_rest() {
        let root = std::env::temp_dir().join(format!("dg-scan-{}", std::process::id()));
        for d in ["A", "A/Sub", "Empty", "node_modules", ".hidden"] { fs::create_dir_all(root.join(d)).unwrap(); }
        for f in ["A/1.JPG", "A/2.mp4", "A/note.txt", "A/Sub/é.png", "node_modules/x.png", ".hidden/x.png"] {
            fs::write(root.join(f), b"x").unwrap();
        }
        let r = root.to_string_lossy().into_owned();
        // the same folder twice, once nested: nothing may be listed twice
        let lib = scan(&[r.clone(), format!("{r}\\A")], &|_, _| {});
        fs::remove_dir_all(&root).unwrap();
        let mut names: Vec<_> = lib.albums.iter().map(|a| a.name.as_str()).collect();
        names.sort();
        assert_eq!(names, ["A", "Sub"]);
        let mut items: Vec<_> = lib.items.iter().map(|i| (i.name.as_str(), i.kind, i.ext.as_str())).collect();
        items.sort();
        assert_eq!(items, [("1.JPG", "image", ".jpg"), ("2.mp4", "video", ".mp4"), ("é.png", "image", ".png")]);
    }
}

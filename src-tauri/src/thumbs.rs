//! Thumbnails: Windows' own thumbnail engine first, our decoder as fallback, cached as JPEG files.
use crate::{library::{millis, sha1_hex}, AppState};
use image::{codecs::jpeg::JpegEncoder, imageops::FilterType, DynamicImage, ImageDecoder, ImageReader, RgbImage};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    panic::{catch_unwind, AssertUnwindSafe},
    path::{Path, PathBuf},
    sync::{atomic::{AtomicBool, AtomicUsize, Ordering}, Arc, Condvar, Mutex},
    thread,
};
use tauri::{AppHandle, Manager, State};

pub const SIZES: [u32; 3] = [256, 400, 640];
type Reply = Box<dyn FnOnce(Option<Arc<Vec<u8>>>) + Send>;

struct Job { key: String, path: PathBuf, size: u32 }

#[derive(Default)]
struct Queue {
    /// Newest first: while scrolling fast, the tiles on screen now matter most.
    stack: Vec<Job>,
    waiting: HashMap<String, Vec<Reply>>,
    failed: HashSet<String>,
}

#[derive(Default)]
pub struct Thumbs { queue: Mutex<Queue>, wake: Condvar, made: AtomicUsize, pruning: AtomicBool }

pub fn start_workers(app: &AppHandle) {
    let n = thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
    for _ in 0..n.saturating_sub(1).clamp(2, 6) {
        let app = app.clone();
        thread::spawn(move || {
            #[cfg(windows)]
            unsafe { let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_APARTMENTTHREADED); }
            work(&app);
        });
    }
}

fn work(app: &AppHandle) {
    let state = app.state::<AppState>();
    let t = &state.thumbs;
    loop {
        let job = {
            let mut q = t.queue.lock().unwrap();
            loop {
                if let Some(j) = q.stack.pop() { break j; }
                q = t.wake.wait(q).unwrap();
            }
        };
        // a damaged file must never take a worker down
        let data = catch_unwind(AssertUnwindSafe(|| make(&job.path, job.size))).ok().flatten().map(Arc::new);
        if let Some(d) = &data { let _ = fs::write(state.thumb_dir.join(format!("{}.jpg", job.key)), d.as_slice()); }
        let replies = {
            let mut q = t.queue.lock().unwrap();
            if data.is_none() { q.failed.insert(job.key.clone()); }
            q.waiting.remove(&job.key).unwrap_or_default()
        };
        for r in replies { r(data.clone()); }
        if data.is_some() && (t.made.fetch_add(1, Ordering::Relaxed) + 1) % 150 == 0 { prune(&state); }
    }
}

pub fn get(state: &AppState, path: &Path, want: u32, mtime: &str, reply: Reply) {
    let size = SIZES.into_iter().find(|s| *s >= want).unwrap_or(SIZES[2]);
    let key = format!("{}_{size}r", sha1_hex(&format!("{}|{mtime}", path.to_string_lossy().to_lowercase())));
    if let Ok(b) = fs::read(state.thumb_dir.join(format!("{key}.jpg"))) { return reply(Some(Arc::new(b))); }
    let mut q = state.thumbs.queue.lock().unwrap();
    if q.failed.contains(&key) { drop(q); return reply(None); }
    if let Some(w) = q.waiting.get_mut(&key) { w.push(reply); return; }
    q.waiting.insert(key.clone(), vec![reply]);
    q.stack.push(Job { key, path: path.to_path_buf(), size });
    drop(q);
    state.thumbs.wake.notify_one();
}

fn make(path: &Path, size: u32) -> Option<Vec<u8>> {
    // Tiles are cropped squares, so ask for extra pixels: wide photos stay sharp.
    let img = shell_thumb(path, size * 3 / 2).or_else(|| decode_thumb(path, size))?;
    let mut out = Vec::new();
    JpegEncoder::new_with_quality(&mut out, 84).encode_image(&img).ok()?;
    Some(out)
}

fn decode_thumb(path: &Path, size: u32) -> Option<RgbImage> {
    let mut dec = ImageReader::open(path).ok()?.with_guessed_format().ok()?.into_decoder().ok()?;
    let orientation = dec.orientation().ok()?;
    let mut img = DynamicImage::from_decoder(dec).ok()?;
    let short = img.width().min(img.height());
    if short > size {
        let k = size as f64 / short as f64;
        img = img.resize_exact(((img.width() as f64 * k) as u32).max(1), ((img.height() as f64 * k) as u32).max(1), FilterType::Triangle);
    }
    img.apply_orientation(orientation);
    Some(on_white(img))
}

/// JPEG has no transparency, so transparent pictures go on white.
fn on_white(img: DynamicImage) -> RgbImage {
    if !img.color().has_alpha() { return img.into_rgb8(); }
    let src = img.into_rgba8();
    RgbImage::from_fn(src.width(), src.height(), |x, y| {
        let [r, g, b, a] = src.get_pixel(x, y).0;
        let f = |c: u8| ((c as u32 * a as u32 + 255 * (255 - a as u32)) / 255) as u8;
        image::Rgb([f(r), f(g), f(b)])
    })
}

/// Windows hands out both kinds of transparency: colours already multiplied by alpha, or not.
/// A colour brighter than its own alpha is only possible in the second kind.
fn bgra_on_white(buf: &[u8], alpha: bool) -> Vec<u8> {
    let straight = alpha && buf.chunks_exact(4).any(|p| p[..3].iter().any(|c| *c > p[3]));
    buf.chunks_exact(4).flat_map(|p| {
        let a = if alpha { p[3] as u32 } else { 255 };
        [p[2], p[1], p[0]].map(|c| {
            let c = if straight { c as u32 * a / 255 } else { c as u32 };
            (c + 255 - a).min(255) as u8
        })
    }).collect()
}

#[cfg(windows)]
fn shell_thumb(path: &Path, size: u32) -> Option<RgbImage> {
    use windows::{
        core::HSTRING,
        Win32::{
            Foundation::SIZE,
            Graphics::Gdi::{DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS},
            UI::Shell::{IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK, SIIGBF_THUMBNAILONLY},
        },
    };
    unsafe {
        let item: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(path), None).ok()?;
        let hbmp = item.GetImage(SIZE { cx: size as i32, cy: size as i32 }, SIIGBF_THUMBNAILONLY | SIIGBF_BIGGERSIZEOK).ok()?;
        let mut bm = BITMAP::default();
        GetObjectW(hbmp.into(), size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut _));
        let (w, h) = (bm.bmWidth, bm.bmHeight.abs());
        let mut buf = vec![0u8; (w.max(0) as usize) * (h as usize) * 4];
        let mut bi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32,
                ..Default::default()
            },
            ..Default::default()
        };
        let dc = GetDC(None);
        let lines = GetDIBits(dc, hbmp, 0, h as u32, Some(buf.as_mut_ptr() as *mut _), &mut bi, DIB_RGB_COLORS);
        ReleaseDC(None, dc);
        let _ = DeleteObject(hbmp.into());
        if lines == 0 || w < 2 || h < 2 { return None; }
        // An all-zero alpha channel means "no alpha", not "invisible".
        let alpha = bm.bmBitsPixel == 32 && buf.chunks_exact(4).any(|p| p[3] != 0);
        let img = RgbImage::from_raw(w as u32, h as u32, bgra_on_white(&buf, alpha))?;
        // "Bigger is ok" can return a much larger cached bitmap: bring it back to size.
        let long = img.width().max(img.height());
        if long > size {
            let k = size as f64 / long as f64;
            let (nw, nh) = (((w as f64 * k) as u32).max(1), ((h as f64 * k) as u32).max(1));
            return Some(image::imageops::resize(&img, nw, nh, FilterType::Triangle));
        }
        Some(img)
    }
}
#[cfg(not(windows))]
fn shell_thumb(_: &Path, _: u32) -> Option<RgbImage> { None }

// ---------------------------------------------------------------- disk cache

fn cached(dir: &Path) -> Vec<(PathBuf, u64, u64)> {
    fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| {
        let md = e.metadata().ok()?;
        let used = md.accessed().or_else(|_| md.modified()).map(millis).unwrap_or(0);
        md.is_file().then(|| (e.path(), md.len(), used))
    }).collect()
}

pub fn prune(state: &AppState) {
    if state.thumbs.pruning.swap(true, Ordering::AcqRel) { return; }
    let limit = state.settings.lock().unwrap().get("cacheLimitMB").and_then(|v| v.as_u64()).unwrap_or(500) * 1024 * 1024;
    prune_dir(&state.thumb_dir, limit);
    state.thumbs.pruning.store(false, Ordering::Release);
}

fn prune_dir(dir: &Path, limit: u64) {
    let mut files = cached(dir);
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    if total <= limit { return; }
    files.sort_by_key(|f| f.2);
    for (p, size, _) in files {
        if total <= limit / 100 * 85 { break; }
        if fs::remove_file(p).is_ok() { total -= size; }
    }
}

#[derive(Serialize)]
pub struct CacheInfo { count: usize, bytes: u64 }

#[tauri::command(async)]
pub fn cache_info(state: State<AppState>) -> CacheInfo {
    let f = cached(&state.thumb_dir);
    CacheInfo { count: f.len(), bytes: f.iter().map(|x| x.1).sum() }
}

#[tauri::command(async)]
pub fn cache_clear(state: State<AppState>) {
    for (p, _, _) in cached(&state.thumb_dir) { let _ = fs::remove_file(p); }
    state.thumbs.queue.lock().unwrap().failed.clear();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn makes_a_jpeg_and_transparent_becomes_white() {
        let f = std::env::temp_dir().join(format!("dg-thumb-{}.png", std::process::id()));
        image::RgbaImage::from_pixel(1200, 600, image::Rgba([0, 0, 0, 0])).save(&f).unwrap();
        let img = decode_thumb(&f, 256).unwrap();
        let jpg = make(&f, 256).unwrap();
        fs::remove_file(&f).unwrap();
        assert_eq!(img.dimensions(), (512, 256));
        assert_eq!(img.get_pixel(5, 5).0, [255, 255, 255]);
        let back = image::load_from_memory(&jpg).unwrap().into_rgb8();
        assert!(back.get_pixel(5, 5).0.iter().all(|c| *c > 245), "{:?}", back.get_pixel(5, 5));
    }

    #[test]
    fn both_kinds_of_transparency_give_the_same_pink() {
        let expect = [255u8, 236, 239];
        for px in [[203u8, 192, 255, 76], [60, 57, 76, 76]] {
            let out = bgra_on_white(&px, true);
            assert!(out.iter().zip(expect).all(|(a, b)| a.abs_diff(b) <= 1), "{out:?}");
        }
        assert_eq!(bgra_on_white(&[1, 2, 3, 0], false), [3, 2, 1]);
    }

    #[test]
    fn damaged_files_give_no_thumbnail() {
        let f = std::env::temp_dir().join(format!("dg-bad-{}.jpg", std::process::id()));
        fs::write(&f, b"not a picture").unwrap();
        assert!(make(&f, 256).is_none());
        fs::remove_file(&f).unwrap();
    }

    #[test]
    fn prune_keeps_the_cache_under_its_limit() {
        let d = std::env::temp_dir().join(format!("dg-prune-{}", std::process::id()));
        fs::create_dir_all(&d).unwrap();
        for i in 0..10 { fs::write(d.join(format!("{i}.jpg")), vec![0; 1000]).unwrap(); }
        prune_dir(&d, 20_000);
        assert_eq!(cached(&d).len(), 10);
        prune_dir(&d, 5_000);
        let left = cached(&d).len();
        fs::remove_dir_all(&d).unwrap();
        assert!((1..=5).contains(&left), "{left}");
    }
}

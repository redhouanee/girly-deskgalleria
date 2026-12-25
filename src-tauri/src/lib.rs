mod files;
mod library;
mod protocol;
mod settings;
mod thumbs;

use serde_json::{json, Map, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{mpsc, Mutex},
    thread,
    time::Duration,
};
use tauri::{window::Color, AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub struct AppState {
    settings: Mutex<Map<String, Value>>,
    settings_file: PathBuf,
    library_file: PathBuf,
    thumb_dir: PathBuf,
    save_tx: Mutex<mpsc::Sender<()>>,
    scan_lock: Mutex<()>,
    thumbs: thumbs::Thumbs,
}

impl AppState {
    fn folders(&self) -> Vec<String> {
        self.settings.lock().unwrap().get("folders").and_then(Value::as_array).into_iter().flatten()
            .filter_map(|v| v.as_str().map(String::from))
            .collect()
    }

    /// Only files inside the folders the user added may be read, opened or deleted.
    fn is_allowed(&self, p: &Path) -> bool { inside(p, &self.folders()) }
}

fn inside(p: &Path, roots: &[String]) -> bool {
    // `absolute` also resolves "..", so a path cannot climb out of its folder
    let low = |p: &Path| std::path::absolute(p).ok().map(|p| PathBuf::from(p.to_string_lossy().to_lowercase()));
    let Some(p) = low(p) else { return false };
    roots.iter().filter_map(|r| low(Path::new(r))).any(|r| p.starts_with(r))
}

// ---------------------------------------------------------------- window buttons (the title bar is drawn by the app)
#[tauri::command]
fn win_drag(window: WebviewWindow) { let _ = window.start_dragging(); }
#[tauri::command]
fn win_minimize(window: WebviewWindow) { let _ = window.minimize(); }
#[tauri::command]
fn win_toggle_max(window: WebviewWindow) {
    let _ = if window.is_maximized().unwrap_or(false) { window.unmaximize() } else { window.maximize() };
}
#[tauri::command]
fn win_is_max(window: WebviewWindow) -> bool { window.is_maximized().unwrap_or(false) }
#[tauri::command]
fn win_close(window: WebviewWindow) { let _ = window.close(); }

#[tauri::command]
fn app_info(app: AppHandle) -> Value {
    json!({ "version": app.package_info().version.to_string(), "tauri": tauri::VERSION, "webview": tauri::webview_version().unwrap_or_default() })
}

fn build_window(app: &AppHandle, test_dir: Option<&Path>) -> tauri::Result<()> {
    let state = app.state::<AppState>();
    let dark = {
        let s = state.settings.lock().unwrap();
        s["theme"] == "dark"
    };
    // Visible from the start, already pink: no waiting for a "ready" signal and no white flash.
    let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("Girly DeskGalleria")
        .inner_size(1320.0, 860.0)
        .min_inner_size(760.0, 520.0)
        .center()
        .decorations(false)
        .shadow(true)
        .background_color(if dark { Color(0x24, 0x14, 0x1f, 255) } else { Color(0xff, 0xf6, 0xfa, 255) });
    if let Some(d) = test_dir {
        b = b.data_directory(d.join("webview"));
        // Automated tests drive the test profile through this port. Only in builds made with `--features testing`.
        #[cfg(feature = "testing")]
        if let Some(port) = std::env::var("DG_TEST_PORT").ok().and_then(|p| p.parse::<u16>().ok()) {
            b = b.additional_browser_args(&format!("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required --remote-debugging-port={port}"));
        }
    }
    b.build()?;
    Ok(())
}

pub fn run() {
    // Optional separate profile, used for testing: DG_USER_DATA=<folder>
    let test_dir = std::env::var_os("DG_USER_DATA").map(PathBuf::from);
    let mut builder = tauri::Builder::default();
    if test_dir.is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.show(); let _ = w.set_focus(); }
        }));
    }
    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("dg", |ctx, req, responder| protocol::handle(ctx.app_handle(), req, responder))
        .invoke_handler(tauri::generate_handler![
            settings::settings_get, settings::settings_set,
            library::library_get, library::library_scan,
            thumbs::cache_info, thumbs::cache_clear,
            files::pick_folders, files::default_folders, files::show_in_folder, files::open_external,
            files::trash, files::copy_text, files::copy_image, files::get_exif,
            win_drag, win_minimize, win_toggle_max, win_is_max, win_close, app_info
        ])
        .setup(move |app| {
            // Still the folder name from before the app was renamed, so folders and favorites carry over.
            let dir = match &test_dir { Some(d) => d.clone(), None => app.path().data_dir()?.join("DeskGalleria") };
            let thumb_dir = dir.join("thumbs");
            fs::create_dir_all(&thumb_dir)?;
            let settings_file = dir.join("settings.json");
            let (tx, rx) = mpsc::channel();
            app.manage(AppState {
                settings: Mutex::new(settings::load(&settings_file)),
                settings_file,
                library_file: dir.join("library.json"),
                thumb_dir,
                save_tx: Mutex::new(tx),
                scan_lock: Mutex::new(()),
                thumbs: Default::default(),
            });
            let h = app.handle().clone();
            settings::start_saver(h.clone(), rx);
            thumbs::start_workers(&h);
            build_window(&h, test_dir.as_deref())?;
            thread::spawn(move || {
                thread::sleep(Duration::from_secs(5));
                thumbs::prune(&h.state::<AppState>());
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Girly DeskGalleria could not start");
    app.run(|app, event| {
        if let RunEvent::Exit = event { settings::save_now(&app.state::<AppState>()); }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_files_in_added_folders_are_allowed() {
        let roots = vec!["C:\\Users\\Me\\Pictures".to_string(), "D:\\".to_string()];
        let ok = |p: &str| inside(Path::new(p), &roots);
        assert!(ok("c:\\users\\me\\pictures\\a.jpg"));
        assert!(ok("C:\\Users\\Me\\Pictures"));
        assert!(ok("D:\\x\\y.png"));
        assert!(!ok("C:\\Users\\Me\\Pictures2\\a.jpg"));
        assert!(!ok("C:\\Users\\Me\\Pictures\\..\\secret.jpg"));
        assert!(!ok("C:\\Windows\\a.jpg"));
        assert!(!ok(""));
    }
}

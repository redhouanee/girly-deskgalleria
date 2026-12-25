//! `http://dg.localhost/…`: serves photos, videos (with seeking) and thumbnails from allowed folders only.
use crate::{library::media_kind, thumbs, AppState};
use std::{collections::HashMap, fs::File, io::{Read, Seek, SeekFrom}, path::{Path, PathBuf}};
use tauri::{http::{header, Request, Response, StatusCode}, AppHandle, Manager, UriSchemeResponder};

/// Videos are sent in pieces; the player asks for the next one as it needs it.
const CHUNK: u64 = 4 * 1024 * 1024;

fn status(code: StatusCode) -> Response<Vec<u8>> {
    Response::builder().status(code).body(Vec::new()).unwrap()
}

pub fn handle(app: &AppHandle, req: Request<Vec<u8>>, responder: UriSchemeResponder) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let q: HashMap<String, String> = form_urlencoded::parse(req.uri().query().unwrap_or("").as_bytes()).into_owned().collect();
        let state = app.state::<AppState>();
        let path = PathBuf::from(q.get("p").map(String::as_str).unwrap_or(""));
        if !state.is_allowed(&path) || media_kind(&path).is_none() { return responder.respond(status(StatusCode::FORBIDDEN)); }
        match req.uri().path() {
            "/media" => {
                let range = req.headers().get(header::RANGE).and_then(|v| v.to_str().ok());
                responder.respond(serve(&path, range).unwrap_or_else(|_| status(StatusCode::NOT_FOUND)));
            }
            "/thumb" => {
                let size = q.get("s").and_then(|s| s.parse().ok()).unwrap_or(256);
                let mtime = q.get("m").map(String::as_str).unwrap_or("0");
                thumbs::get(&state, &path, size, mtime, Box::new(move |data| responder.respond(match data {
                    Some(d) => Response::builder()
                        .header(header::CONTENT_TYPE, "image/jpeg")
                        .header(header::CACHE_CONTROL, "max-age=31536000, immutable")
                        .body(take(d)).unwrap(),
                    None => status(StatusCode::NOT_FOUND),
                })));
            }
            _ => responder.respond(status(StatusCode::BAD_REQUEST)),
        }
    });
}

fn take(d: std::sync::Arc<Vec<u8>>) -> Vec<u8> {
    std::sync::Arc::try_unwrap(d).unwrap_or_else(|d| d.as_ref().clone())
}

/// Parses `bytes=a-b`, `bytes=a-` and `bytes=-n`. `None` means the range cannot be served.
fn parse_range(h: &str, len: u64) -> Option<(u64, u64)> {
    let (a, b) = h.strip_prefix("bytes=")?.split(',').next()?.trim().split_once('-')?;
    let (start, end) = match (a.parse::<u64>().ok(), b.parse::<u64>().ok()) {
        (Some(s), e) => (s, e.unwrap_or(u64::MAX).min(len.checked_sub(1)?)),
        (None, Some(n)) if n > 0 => (len.saturating_sub(n), len.checked_sub(1)?),
        _ => return None,
    };
    (start <= end).then_some((start, end))
}

fn serve(p: &Path, range: Option<&str>) -> std::io::Result<Response<Vec<u8>>> {
    let mut f = File::open(p)?;
    let len = f.metadata()?.len();
    let res = Response::builder().header(header::CONTENT_TYPE, mime(p)).header(header::ACCEPT_RANGES, "bytes");
    let partial = range.or((media_kind(p) == Some("video") && len > CHUNK).then_some("bytes=0-"));
    let Some(h) = partial else {
        let mut body = Vec::with_capacity(len as usize);
        f.read_to_end(&mut body)?;
        return Ok(res.body(body).unwrap());
    };
    let Some((start, end)) = parse_range(h, len) else {
        return Ok(res.status(StatusCode::RANGE_NOT_SATISFIABLE).header(header::CONTENT_RANGE, format!("bytes */{len}")).body(Vec::new()).unwrap());
    };
    let end = end.min(start + CHUNK - 1);
    let mut body = vec![0; (end - start + 1) as usize];
    f.seek(SeekFrom::Start(start))?;
    f.read_exact(&mut body)?;
    Ok(res.status(StatusCode::PARTIAL_CONTENT).header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{len}")).body(body).unwrap())
}

fn mime(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str() {
        "jpg" | "jpeg" | "jfif" => "image/jpeg",
        "png" => "image/png",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "tif" | "tiff" => "image/tiff",
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mkv" => "video/x-matroska",
        "ogv" => "video/ogg",
        "avi" => "video/x-msvideo",
        "wmv" => "video/x-ms-wmv",
        "3gp" => "video/3gpp",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::parse_range;

    #[test]
    fn ranges() {
        assert_eq!(parse_range("bytes=0-", 100), Some((0, 99)));
        assert_eq!(parse_range("bytes=10-19", 100), Some((10, 19)));
        assert_eq!(parse_range("bytes=90-500", 100), Some((90, 99)));
        assert_eq!(parse_range("bytes=-10", 100), Some((90, 99)));
        assert_eq!(parse_range("bytes=100-", 100), None);
        assert_eq!(parse_range("bytes=0-", 0), None);
        assert_eq!(parse_range("bytes=-", 100), None);
        assert_eq!(parse_range("junk", 100), None);
    }
}

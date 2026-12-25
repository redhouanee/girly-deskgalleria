//! Builds the app icon from build/icon-source.webp: crops to the rounded square, makes the
//! corners transparent and writes icon.png and logo.png to the folder given as argument.
//! Run: npm run icon
use image::{imageops, Rgba, RgbaImage};

// the rounded square inside the 1254 px source picture: left, top, right, bottom
const BOX: [f32; 4] = [101.0, 100.5, 1151.5, 1146.5];
const CORNER: f32 = 262.0; // where the curve starts, from the corner
const POWER: f32 = 2.35; // 2 = plain circle, higher = softer "app icon" corner

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    let dir = std::path::PathBuf::from(std::env::args().nth(1).ok_or("output folder missing")?);
    let src = image::open(root.join("build/icon-source.webp"))?.into_rgba8();
    let [l, t, r, b] = BOX;
    let (w, h) = (r - l, b - t);
    let side = w.max(h).round() as u32;
    // small inset hides the bright rim blending into the background
    let inset = 2.0;
    let out = RgbaImage::from_fn(side, side, |x, y| {
        let (px, py) = (x as f32 + 0.5, y as f32 + 0.5);
        let mut hit = 0;
        for i in 0..16 {
            let (fx, fy) = (px - 0.5 + (i % 4) as f32 / 4.0 + 0.125, py - 0.5 + (i / 4) as f32 / 4.0 + 0.125);
            let edge = |v: f32, len: f32| (v - inset).min(len - inset - v);
            let (dx, dy) = (edge(fx, w), edge(fy, h));
            if dx < 0.0 || dy < 0.0 { continue; }
            let (cx, cy) = (((CORNER - dx) / CORNER).max(0.0), ((CORNER - dy) / CORNER).max(0.0));
            if cx.powf(POWER) + cy.powf(POWER) <= 1.0 { hit += 1; }
        }
        let (sx, sy) = (((l + px) as u32).min(src.width() - 1), ((t + py) as u32).min(src.height() - 1));
        let Rgba([cr, cg, cb, _]) = *src.get_pixel(sx, sy);
        Rgba([cr, cg, cb, (hit * 255 / 16) as u8])
    });
    imageops::resize(&out, 1024, 1024, imageops::FilterType::Lanczos3).save(dir.join("icon.png"))?;
    imageops::resize(&out, 128, 128, imageops::FilterType::Lanczos3).save(dir.join("logo.png"))?;
    Ok(())
}

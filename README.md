<p align="center"><img src="src/renderer/logo.png" width="96" alt=""></p>
<h1 align="center">Girly DeskGalleria</h1>
<p align="center">A fast photo and video gallery for Windows with a pastel pink look.</p>

![Albums in Girly DeskGalleria](docs/screenshot.png)

- Every folder with photos or videos becomes an album
- Square grids, fade transitions and albums that tilt under the mouse
- Viewer with zoom, slideshow, filmstrip, video playback and camera details
- Favorites, search, sorting and a side menu you can hide
- Pink light and plum dark themes, with a choice of accent colors
- Private: no account, no ads, no tracking ([privacy policy](PRIVACY.md))

## Build it

You need Windows 10 or 11, [Node.js](https://nodejs.org) 20.11 or later, [Rust](https://rustup.rs) and the
[Tauri requirements for Windows](https://tauri.app/start/prerequisites/#windows).

```powershell
npm install
npm run dev     # run with live reload
npm test        # Rust tests
npm run dist    # installer, in src-tauri/target/release/bundle/nsis
npm run icon    # rebuild the icons from build/icon-source.webp
```

**If the build says "file not found" or "access denied" on the Desktop or in Documents:** Windows' Controlled folder
access is blocking the compiler. Move the project elsewhere, or create `.cargo/config.toml` with a build folder outside:

```toml
[build]
target-dir = "C:/cargo-target/girly-deskgalleria"
```

## Code

| File | Purpose |
| --- | --- |
| `src-tauri/src/lib.rs` | Starts the app and its window |
| `src-tauri/src/library.rs` | Folder scan |
| `src-tauri/src/thumbs.rs` | Thumbnails |
| `src-tauri/src/protocol.rs` | Photo and video streaming |
| `src-tauri/src/files.rs` | Open, delete, copy, camera details |
| `src-tauri/src/settings.rs` | Settings |
| `src/renderer/` | React interface; `bridge.js` is the only file that talks to Rust |

Settings, favorites and thumbnails are in `%APPDATA%\DeskGalleria`, the name used before the app was renamed.

## More

[Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Privacy](PRIVACY.md) ·
[Third-party notices](THIRD_PARTY_NOTICES.md) · [MIT License](LICENSE)

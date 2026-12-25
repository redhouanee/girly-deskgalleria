// Runs before every Rust build. Does nothing unless .cargo/config.toml moves the build folder (see README).
// Tauri generates files in src-tauri/gen; this links that folder to one
// outside the Desktop, where Windows' "Controlled folder access" lets the build write.
import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const gen = path.resolve(import.meta.dirname, '../src-tauri/gen');
const moved = existsSync(path.resolve(import.meta.dirname, '../.cargo/config.toml'));
if (moved && !existsSync(gen)) {
  const real = path.join(homedir(), '.cargo-target', 'deskgalleria-gen');
  mkdirSync(real, { recursive: true });
  symlinkSync(real, gen, 'junction');
}

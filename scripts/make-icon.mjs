// npm run icon: build/icon-source.webp -> app icon, installer icon and in-app logo.
// The Rust tool writes to a temp folder and Node copies the result, because Windows'
// "Controlled folder access" does not let freshly built programs write to the Desktop.
import { execSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = mkdtempSync(path.join(tmpdir(), 'dg-icon-'));
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });
run(`cargo run --release --manifest-path src-tauri/Cargo.toml --example make-icon -- "${out}"`);
copyFileSync(path.join(out, 'icon.png'), path.join(root, 'build/icon.png'));
copyFileSync(path.join(out, 'logo.png'), path.join(root, 'src/renderer/logo.png'));
rmSync(out, { recursive: true });
run('npx tauri icon build/icon.png -o src-tauri/icons');
for (const extra of ['android', 'ios']) rmSync(path.join(root, 'src-tauri/icons', extra), { recursive: true, force: true });

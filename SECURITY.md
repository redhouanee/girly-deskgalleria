# Security policy

## Supported versions

Only the latest version receives security fixes.

## Report a problem

Please do not describe a vulnerability in a public issue. Use
[Report a vulnerability](https://github.com/redhouanee/girly-deskgalleria/security/advisories/new) instead, which is
private. Include the version, the steps to reproduce it and what an attacker could do.

## How the app protects your files

- The Rust side reads, opens and deletes only photos and videos inside the folders you added.
- Deleting always goes through the Windows Recycle Bin.
- A content security policy blocks remote scripts, and the interface makes no requests to the internet.
- The window has no access to Tauri's file or shell plugins, only to the app's own commands.

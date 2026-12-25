// no console window next to the app
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    girly_deskgalleria::run()
}

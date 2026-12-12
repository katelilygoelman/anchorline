// Anchorline for Mac: the same app as the website, running in its own window.
// Data saved in "This Mac only" mode stays inside this app's own storage.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("error while running Anchorline");
}

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

fn main() {
  tauri::Builder::default()
    .setup(|app| {
      // The bundled Vite dist is served by Tauri's asset protocol.
      // Cloud features (Share Links, QR, AI Analysis, Gift Redemption) call
      // the live server when online and degrade gracefully offline.
      let _ = app;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
//! ACE Desktop shell.
//!
//! Kept deliberately small (docs/ARCHITECTURE.md §2.2): it starts the ACE engine as a sidecar
//! (`ace serve --desktop`), hands its port and one-time token to the UI, shows a tray icon,
//! and stops the engine when the app exits. All product logic lives in the TypeScript engine.

use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Manager, RunEvent, WindowEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[derive(Clone, Serialize, Deserialize)]
struct EngineInfo {
    port: u16,
    token: String,
}

#[derive(Default)]
struct Engine {
    info: Mutex<Option<EngineInfo>>,
    error: Mutex<Option<String>>,
    child: Mutex<Option<CommandChild>>,
}

/// Returns the engine's port and token once the sidecar has started (waits up to 20 seconds).
#[tauri::command]
async fn engine_info(engine: tauri::State<'_, Engine>) -> Result<EngineInfo, String> {
    for _ in 0..200 {
        if let Some(info) = engine.info.lock().map_err(|e| e.to_string())?.clone() {
            return Ok(info);
        }
        if let Some(err) = engine.error.lock().map_err(|e| e.to_string())?.clone() {
            return Err(err);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("The ACE engine did not start in time.".into())
}

/// Stops the engine before an update, because Windows cannot replace a running program.
#[tauri::command]
fn stop_engine(engine: tauri::State<'_, Engine>) -> Result<(), String> {
    if let Some(child) = engine.child.lock().map_err(|e| e.to_string())?.take() {
        child.kill().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn start_engine(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let (mut rx, child) = app.shell().sidecar("ace")?.args(["serve", "--desktop"]).spawn()?;
    *app.state::<Engine>().child.lock().unwrap() = Some(child);

    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut buffer = String::new();
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(bytes) => {
                    buffer.push_str(&String::from_utf8_lossy(&bytes));
                    // The engine prints one JSON line: {"port":1234,"token":"..."}
                    for line in buffer.split('\n') {
                        if let Ok(info) = serde_json::from_str::<EngineInfo>(line.trim()) {
                            *handle.state::<Engine>().info.lock().unwrap() = Some(info);
                        }
                    }
                    if let Some(pos) = buffer.rfind('\n') {
                        buffer = buffer[pos + 1..].to_string();
                    }
                }
                CommandEvent::Terminated(status) => {
                    *handle.state::<Engine>().error.lock().unwrap() =
                        Some(format!("The ACE engine stopped (code {:?}).", status.code));
                    break;
                }
                _ => {}
            }
        }
    });
    Ok(())
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Engine::default())
        .invoke_handler(tauri::generate_handler![engine_info, stop_engine])
        .setup(|app| {
            start_engine(app.handle())?;

            let open = MenuItem::with_id(app, "open", "Open ACE", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit ACE", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            let mut tray = TrayIconBuilder::with_id("ace-tray")
                .tooltip("ACE: AI Cloud Engineer")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => show_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps ACE in the tray; "Quit ACE" in the tray menu exits.
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to build ACE Desktop");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            if let Some(child) = handle.state::<Engine>().child.lock().unwrap().take() {
                let _ = child.kill();
            }
        }
    });
}

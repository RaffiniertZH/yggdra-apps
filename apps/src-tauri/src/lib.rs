use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WebviewUrl, WebviewWindowBuilder,
};

mod ollama;

const APP_URL: &str = "https://app.yggdra.pro/app/";

fn fenster_zeigen(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Zweiter Start (z. B. Doppelklick auf das Symbol) holt das offene Fenster nach vorne.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            fenster_zeigen(app);
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![ollama::ollama_anfrage, ollama::ollama_strom])
        .setup(|app| {
            let url: tauri::Url = APP_URL.parse().expect("App-Adresse");
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("Yggdra")
                .inner_size(1360.0, 860.0)
                .min_inner_size(900.0, 600.0)
                .center()
                // Links ausserhalb von yggdra.pro im normalen Browser öffnen.
                .on_navigation(|ziel| {
                    let host = ziel.host_str().unwrap_or("");
                    let eigen = host == "app.yggdra.pro" || host == "yggdra.pro";
                    if eigen || ziel.scheme() == "about" || ziel.scheme() == "blob" || ziel.scheme() == "data" {
                        return true;
                    }
                    // Anmeldungen (Microsoft, Google) laufen im Fenster weiter.
                    let anmeldung = host.ends_with("login.microsoftonline.com")
                        || host.ends_with("login.live.com")
                        || host.ends_with("accounts.google.com");
                    if anmeldung {
                        return true;
                    }
                    let _ = tauri_plugin_opener::open_url(ziel.as_str(), None::<&str>);
                    false
                })
                .build()?;

            let oeffnen = MenuItem::with_id(app, "oeffnen", "Yggdra öffnen", true, None::<&str>)?;
            let neu_laden = MenuItem::with_id(app, "neu", "Neu laden", true, None::<&str>)?;
            let beenden = MenuItem::with_id(app, "beenden", "Beenden", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&oeffnen, &neu_laden, &beenden])?;

            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Yggdra")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ereignis| match ereignis.id.as_ref() {
                    "oeffnen" => fenster_zeigen(app),
                    "neu" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.eval("location.reload()");
                        }
                    }
                    "beenden" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ereignis| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ereignis
                    {
                        fenster_zeigen(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Yggdra konnte nicht starten");
}

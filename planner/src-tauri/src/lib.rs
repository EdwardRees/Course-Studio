use std::sync::Mutex;
use tauri::Manager;
use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::CommandChild;

const PORT: u16 = 3747;

// Injected at document-start for every page load in the main window.
//
// When a target="_blank" link pointing at localhost is clicked, the WKWebView
// never fires a same-window navigation — it issues a *new-window* request that
// Tauri currently ignores, so nothing opens.  To work around this we:
//   1. Intercept the click in JS and synthesise a same-window navigation to the
//      custom `popup://` scheme, encoding the real URL in the query string.
//   2. Catch that navigation in the Rust `on_navigation` handler below, cancel
//      it (so the main window stays on the SvelteKit app), and open the real
//      URL as a new Tauri WebviewWindow.
//
// This approach needs no IPC or Tauri JS APIs and is fully transparent to the
// web build (initialization_script is only wired up in the WebviewWindowBuilder).
const POPUP_INTERCEPT_JS: &str = r#"
(function () {
  if (window.__tauriPopupInterceptor) return;
  window.__tauriPopupInterceptor = true;
  document.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el.tagName !== 'A') el = el.parentElement;
    if (!el || el.getAttribute('target') !== '_blank' || !el.href) return;
    try {
      var u = new URL(el.href);
      if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      window.location.href = 'popup://open?url=' + encodeURIComponent(el.href);
    } catch (_) {}
  }, true);
})();
"#;

struct ServerProcess(Mutex<Option<CommandChild>>);

impl Drop for ServerProcess {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.0.lock() {
            if let Some(child) = guard.take() {
                let _ = child.kill();
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_log::Builder::default().build())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;

            let resource_dir = app.path().resource_dir()?;
            let client_dir = resource_dir.join("client");

            let data_dir_str = data_dir.to_string_lossy().to_string();
            let client_dir_str = client_dir.to_string_lossy().to_string();

            let (_rx, child) = app
                .shell()
                .sidecar("server")?
                .env("PORT", PORT.to_string())
                .env("PLANNER_DATA_DIR", &data_dir_str)
                .env("PLANNER_CLIENT_DIR", &client_dir_str)
                .spawn()?;

            app.manage(ServerProcess(Mutex::new(Some(child))));

            // Build the main window via the builder so we can attach an
            // initialization_script (click interceptor) and an on_navigation
            // handler (popup:// scheme → new window).
            let app_for_nav = app.handle().clone();
            tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::External(
                    url::Url::parse("about:blank").expect("valid url"),
                ),
            )
            .title("Course Studio")
            .inner_size(1400.0, 900.0)
            .min_inner_size(800.0, 600.0)
            .resizable(true)
            .visible(false)
            .initialization_script(POPUP_INTERCEPT_JS)
            .on_navigation(move |url| {
                if url.scheme() != "popup" {
                    return true; // allow all normal navigations
                }
                // Extract the real URL and open it in a new app window.
                let target = url
                    .query_pairs()
                    .find(|(k, _)| k == "url")
                    .map(|(_, v)| v.into_owned());

                if let Some(target_str) = target {
                    if let Ok(parsed) = target_str.parse::<url::Url>() {
                        let label = format!(
                            "popup{}",
                            std::time::SystemTime::now()
                                .duration_since(std::time::UNIX_EPOCH)
                                .unwrap_or_default()
                                .as_millis()
                        );
                        let handle = app_for_nav.clone();
                        // Run window creation on the main thread to avoid
                        // reentrancy with the WKWebView delegate.
                        let _ = app_for_nav.run_on_main_thread(move || {
                            let _ = tauri::WebviewWindowBuilder::new(
                                &handle,
                                &label,
                                tauri::WebviewUrl::External(parsed),
                            )
                            .title("Course Studio")
                            .inner_size(1200.0, 900.0)
                            .build();
                        });
                    }
                }
                false // cancel the dummy popup:// navigation
            })
            .build()?;

            // Show the main window only after the sidecar server is ready.
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                let addr = format!("127.0.0.1:{PORT}");
                let deadline = std::time::Instant::now() + std::time::Duration::from_secs(30);

                loop {
                    if std::net::TcpStream::connect(&addr).is_ok() {
                        break;
                    }
                    if std::time::Instant::now() > deadline {
                        eprintln!("[course-studio] server did not start within 30s");
                        std::process::exit(1);
                    }
                    std::thread::sleep(std::time::Duration::from_millis(100));
                }

                if let Some(window) = app_handle.get_webview_window("main") {
                    let url = url::Url::parse(&format!("http://localhost:{PORT}")).unwrap();
                    let _ = window.navigate(url);
                    let _ = window.show();
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

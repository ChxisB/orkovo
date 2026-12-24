//! The desktop app: a window of its own for the Orkovo dashboard.
//! The app carries the server behind it along: the Node program in `server/`. Closing the window leaves that running, so tasks
//! and schedules go on.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    env,
    io::{BufRead, BufReader},
    path::PathBuf,
    process::{Command, Stdio},
    sync::mpsc,
    thread,
    time::Duration,
};
use tauri::{
    AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    webview::{NewWindowResponse, PageLoadEvent},
};
use tauri_plugin_window_state::StateFlags;

/// The page in `start/`. It shows while the server starts, or why it did not.
const START: &str = if cfg!(windows) { "http://tauri.localhost/" } else { "tauri://localhost/" };
const NO_NODE: &str = "Orkovo needs Node 22.13 or newer, and could not find Node on this computer. Install it, then try again.";

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            // Opened a second time: show the window that is there.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .setup(|app| {
            #[cfg(target_os = "macos")]
            menu(app.handle())?;
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Orkovo")
                .inner_size(1440.0, 900.0)
                .min_inner_size(1024.0, 640.0)
                .center()
                .prevent_overflow()
                .disable_drag_drop_handler() // the dashboard takes dropped files itself
                .zoom_hotkeys_enabled(cfg!(windows)) // macOS has them in the menu
                .on_new_window(|url, _| {
                    // Orkovo's own pictures, which the browser has no key for.
                    if url.host_str() == Some("127.0.0.1") && url.path().starts_with("/picture/") {
                        return NewWindowResponse::Allow;
                    }
                    if matches!(url.scheme(), "http" | "https" | "mailto") {
                        let _ = tauri_plugin_opener::open_url(url, None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .on_page_load(|window, page| {
                    if page.event() == PageLoadEvent::Finished && page.url().as_str().starts_with(START) {
                        let place = page.url().fragment().map(str::to_owned);
                        thread::spawn(move || connect(&window, place.as_deref()));
                    }
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(error) = app {
        eprintln!("Orkovo could not open its window: {error}");
        std::process::exit(1);
    }
}

/// Makes sure the server runs and shows the dashboard, at the place the person was before.
fn connect(window: &WebviewWindow, place: Option<&str>) {
    let answer = start(window.app_handle()).unwrap_or_else(|| NO_NODE.into());
    let shown = match Url::parse(&answer) {
        Ok(mut link) if link.scheme() == "http" => {
            link.set_fragment(place);
            window.navigate(link)
        }
        _ => window.eval(format!("problem({})", serde_json::json!(answer))),
    };
    if let Err(error) = shown {
        eprintln!("{error}");
    }
}

/// Runs the server's start.mjs. Returns the link to the dashboard, or in words why there is none. None: no Node here.
fn start(app: &AppHandle) -> Option<String> {
    let script = app.path().resource_dir().ok()?.join("server/start.mjs");
    // Windows can put this in front of a path, and Node can not read it.
    let script = script.to_string_lossy().trim_start_matches(r"\\?\").to_owned();
    let mut command = node(&script);
    command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    if !cfg!(debug_assertions)
        && let Some(path) = own_path()
    {
        command.env("ORKOVO_APP", path);
    }
    let mut child = command.spawn().ok()?;
    let output = BufReader::new(child.stdout.take()?);
    let (tell, told) = mpsc::channel();
    thread::spawn(move || {
        // Not until the end of the output: on Windows the server can hold on to it.
        let line = output
            .split(b'\n')
            .map_while(Result::ok)
            .find_map(|line| String::from_utf8_lossy(&line).trim_end().strip_prefix("orkovo-app ").map(str::to_owned));
        if let Some(line) = line {
            let _ = tell.send(line);
        }
    });
    let answer = told.recv_timeout(Duration::from_secs(30)).ok();
    if answer.is_none() {
        let _ = child.kill();
    }
    thread::spawn(move || child.wait());
    answer
}

/// Node, with the script to run. An app does not get what the person's terminal knows, such as where nvm put Node or where
/// Claude Code is. So outside Windows this goes through their shell, and the server passes it on.
#[cfg(not(windows))]
fn node(script: &str) -> Command {
    let shell = env::var("SHELL").unwrap_or_default();
    let known = ["zsh", "bash", "fish", "ksh", "dash", "sh"].contains(&shell.rsplit('/').next().unwrap_or_default());
    let mut command = Command::new(if known { &shell } else { "/bin/sh" });
    command.args(["-lic", r#"node "$ORKOVO_START" --app"#]).env("ORKOVO_START", script);
    command
}

#[cfg(windows)]
fn node(script: &str) -> Command {
    use std::os::windows::process::CommandExt;
    let mut command = Command::new("node");
    command.args([script, "--app"]).creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    command
}

/// The .app on macOS, the .AppImage on Linux, or the program. When this is gone, the server no longer starts at login.
fn own_path() -> Option<PathBuf> {
    if let Some(image) = env::var_os("APPIMAGE") {
        return Some(image.into());
    }
    let program = env::current_exe().ok()?;
    let bundle = program.ancestors().find(|path| path.extension().is_some_and(|end| end == "app"));
    Some(bundle.unwrap_or(&program).to_owned())
}

/// Tauri's own menu, with Reload and zoom under View.
#[cfg(target_os = "macos")]
fn menu(app: &AppHandle) -> tauri::Result<()> {
    use std::sync::atomic::{AtomicI8, Ordering};
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};

    let menu = Menu::default(app)?;
    let view = menu
        .items()?
        .into_iter()
        .filter_map(|item| item.as_submenu().cloned())
        .find(|menu| menu.text().is_ok_and(|text| text == "View"));
    if let Some(view) = view {
        view.prepend_items(&[
            &MenuItem::with_id(app, "reload", "Reload", true, Some("Cmd+R"))?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "size", "Actual Size", true, Some("Cmd+0"))?,
            &MenuItem::with_id(app, "larger", "Zoom In", true, Some("Cmd+="))?,
            &MenuItem::with_id(app, "smaller", "Zoom Out", true, Some("Cmd+-"))?,
            &PredefinedMenuItem::separator(app)?,
        ])?;
    }
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| {
        static ZOOM: AtomicI8 = AtomicI8::new(0); // steps of 10%
        let Some(window) = app.get_webview_window("main") else { return };
        let zoom = match event.id().as_ref() {
            "reload" => {
                // Through the start page, because the server can be gone.
                let place = window.url().ok().and_then(|url| url.fragment().map(str::to_owned));
                if let Ok(mut start) = Url::parse(START) {
                    start.set_fragment(place.as_deref());
                    let _ = window.navigate(start);
                }
                return;
            }
            "size" => 0,
            "larger" => (ZOOM.load(Ordering::Relaxed) + 1).min(10),
            "smaller" => (ZOOM.load(Ordering::Relaxed) - 1).max(-5),
            _ => return,
        };
        ZOOM.store(zoom, Ordering::Relaxed);
        let _ = window.set_zoom(1.0 + f64::from(zoom) / 10.0);
    });
    Ok(())
}

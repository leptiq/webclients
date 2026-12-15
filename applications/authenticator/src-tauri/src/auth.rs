use std::{
    str::FromStr,
    sync::{Arc, Mutex},
};

use tauri::{Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder};

use crate::error::TauriError;
use crate::store;

/// The account app the sign-in runs on: the `sso_url` is `<account>/authorize?...`.
/// Leptiq serves apps on their own hosts (`account.example.com`) or under paths
/// of one host (`example.com/account`), so the account app is an origin plus a
/// base path.
fn get_account_base(sso_url: &Url) -> (String, String) {
    let origin = sso_url.origin().ascii_serialization();
    let path = sso_url.path().trim_end_matches('/');
    let base = path.strip_suffix("/authorize").unwrap_or(path);
    (origin, base.to_string())
}

/// Whether `url` is account's redirect back to the app once signed in: a
/// `/login` route (the app's fork callback) outside the account app itself.
/// Account's own `/login` page (`example.com/account/login`) is not one.
fn is_login_callback(url: &Url, account: &(String, String)) -> bool {
    let path = url.path().trim_end_matches('/');
    if !path.ends_with("/login") {
        return false;
    }

    let (origin, base) = account;
    let in_account = url.origin().ascii_serialization() == *origin
        && (base.is_empty() || path == base || path.starts_with(&format!("{base}/")));

    !in_account
}

/// Leptiq: the server's SRP modulus key, which the user trusted in the app's
/// server step, handed to the account page so it does not ask again (and it
/// could not: the login window shows no `window.confirm`). Only on the
/// account page's origin; the page reads it from this localStorage entry
/// (`webModulusTrust.ts`).
fn modulus_trust_script(origin: &str, key: &str) -> String {
    let origin = serde_json::to_string(origin).unwrap_or_default();
    let key = serde_json::to_string(key).unwrap_or_default();
    format!(
        "if (window.location.origin === {origin}) {{ try {{ window.localStorage.setItem('leptiq:trusted-modulus-key', {key}); }} catch (e) {{}} }}"
    )
}

pub fn get_user_agent(version: String) -> String {
    #[cfg(target_os = "macos")]
    let os_part = "Macintosh; Intel Mac OS X 10_15_7";
    #[cfg(target_os = "windows")]
    let os_part = "Windows NT 10.0; Win64; x64";
    #[cfg(target_os = "linux")]
    let os_part = "X11; Linux x86_64";
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    let os_part = "";

    let product_part = format!("ProtonAuthenticator/{version}");
    let electron_part = "Electron/1.0.0";

    format!("Mozilla/5.0 ({os_part}) {product_part} {electron_part}")
}

#[tauri::command(async)]
#[specta::specta]
pub fn log_in(
    app: tauri::AppHandle,
    window_title: String,
    sso_url: String,
    trusted_modulus_key: Option<String>,
) -> Result<(), TauriError> {
    let parsed_url = Url::from_str(&sso_url).map_err(|err| TauriError::from(err.to_string()))?;
    let account = get_account_base(&parsed_url);
    let trust_script = trusted_modulus_key.map(|key| modulus_trust_script(&account.0, &key));
    let theme = store::get_theme(app.clone()).unwrap_or_default();

    let tauri_theme = store::into_tauri_theme(&theme);
    let version = app.package_info().version.to_string();
    let should_send_destroyed = Arc::new(Mutex::new(true));
    let should_send_destroyed_clone = should_send_destroyed.clone();

    let webview_handle = app.clone();
    let mut builder = WebviewWindowBuilder::new(&app, "login", WebviewUrl::External(parsed_url.clone()));
    if let Some(script) = trust_script {
        builder = builder.initialization_script(&script);
    }
    let window = builder
        .theme(tauri_theme)
        .title(&window_title)
        .user_agent(&get_user_agent(version))
        .inner_size(400.0, 600.0)
        .resizable(true)
        .always_on_top(true)
        .on_navigation(move |url| {
            // Catch Account callback and pass it back to the app window
            if is_login_callback(url, &account) {
                let fragment = url.fragment().unwrap_or_default();

                let result = webview_handle
                    .emit_to("main", "authenticator:login", fragment)
                    .and_then(|_| {
                        let mut should_send_destroyed = should_send_destroyed_clone.lock().unwrap();
                        *should_send_destroyed = false;

                        if let Some(window) = webview_handle.get_webview_window("login") {
                            window.close()?;
                        }

                        Ok(())
                    });

                if let Err(err) = result {
                    log::error!("Login flow error: {}", err);
                }

                return false;
            }

            true
        })
        .build()
        .map_err(TauriError::from)?;

    let events_handle = app.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            if *should_send_destroyed.lock().unwrap() {
                let _ = events_handle.emit_to("main", "authenticator:login:destroyed", true);
            }
        }
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(value: &str) -> Url {
        Url::from_str(value).unwrap()
    }

    #[test]
    fn subdomain_layout() {
        let account = get_account_base(&url("https://account.example.com/authorize?app=x"));
        assert!(is_login_callback(&url("https://authenticator.example.com/login#selector=x"), &account));
        assert!(!is_login_callback(&url("https://account.example.com/login"), &account));
        assert!(!is_login_callback(&url("https://authenticator.example.com/other"), &account));
    }

    #[test]
    fn path_layout() {
        let account = get_account_base(&url("https://example.com/account/authorize?app=x"));
        assert_eq!(account.1, "/account");
        assert!(is_login_callback(&url("https://example.com/authenticator/login#selector=x"), &account));
        assert!(!is_login_callback(&url("https://example.com/account/login"), &account));
        assert!(!is_login_callback(&url("https://example.com/account/u/0/login"), &account));
    }

    #[test]
    fn modulus_trust_only_on_the_account_origin() {
        let script = super::modulus_trust_script("https://example.com", "-----BEGIN PGP-----\n\"x\"");
        assert!(script.starts_with("if (window.location.origin === \"https://example.com\")"));
        assert!(script.contains("'leptiq:trusted-modulus-key', \"-----BEGIN PGP-----\\n\\\"x\\\"\""));
    }
}

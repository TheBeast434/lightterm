mod applog;
mod log;
mod mcp;
mod portable;
mod pty;
mod vault;
mod transfer;
mod vscode;

/// `LightTerm.exe --mcp`: ponte stdio verso il server MCP del LightTerm in esecuzione.
pub fn mcp_stdio() -> i32 {
    mcp::stdio_bridge()
}

pub fn run() {
    applog::install_panic_hook();
    pty::clear_states();
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(log::LogState::default())
        .manage(transfer::TransferState::default())
        .manage(pty::PtyState::default())
        .manage(mcp::McpState::default())
        .setup(|app| {
            // Finestra creata qui per salvare i dati della WebView accanto all'exe (portable)
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("LightTerm")
                .inner_size(1100.0, 700.0)
                .min_inner_size(420.0, 260.0)
                // niente barra del titolo di Windows: l'header dell'app fa da barra (trascinabile)
                .decorations(false)
                .shadow(true)
                .background_color(tauri::window::Color(30, 31, 36, 255))
                .data_directory(portable::data_dir().join("webview"))
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            pty::list_profiles,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            pty::tab_state,
            vault::vault_set,
            vault::vault_get,
            vault::vault_delete,
            vault::sessions_list,
            vault::session_set_opts,
            vscode::vscode_themes,
            vscode::vscode_theme_load,
            log::log_default_dir,
            log::log_open,
            log::log_write,
            log::log_close,
            log::open_folder,
            log::open_url,
            applog::app_log,
            applog::app_info,
            transfer::transfer_start,
            transfer::transfer_cancel,
            transfer::download_dir,
            transfer::unique_path,
            transfer::path_is_dir,
            transfer::local_info,
            mcp::mcp_configure,
            mcp::mcp_info,
            mcp::mcp_new_token,
            mcp::mcp_open_result,
            mcp::mcp_tabs_meta
        ])
        .run(tauri::generate_context!())
        .expect("errore all'avvio di LightTerm");
}

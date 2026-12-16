// Niente finestra console aggiuntiva su Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // ponte stdio per i client MCP (Claude Desktop, Claude Code…): nessuna finestra
    if std::env::args().nth(1).as_deref() == Some("--mcp") {
        std::process::exit(lightterm_lib::mcp_stdio());
    }
    lightterm_lib::run()
}

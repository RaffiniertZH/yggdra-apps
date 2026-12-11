fn main() {
    // App-Befehle, für die Tauri eine Berechtigung «allow-…» erzeugt.
    let attribute = tauri_build::Attributes::new()
        .app_manifest(tauri_build::AppManifest::new().commands(&["ollama_anfrage", "ollama_strom"]));
    tauri_build::try_build(attribute).expect("tauri-build fehlgeschlagen");
}

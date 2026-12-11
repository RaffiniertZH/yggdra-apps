// Brücke zu Ollama auf dem eigenen Rechner (Yggdra lokal).
// Streng begrenzt auf http://127.0.0.1:11434/api/… : kein anderer Host, kein Proxy,
// keine Weiterleitung, nur geprüfte Pfade und Methoden.
use futures_util::StreamExt;
use std::time::Duration;
use tauri::ipc::Channel;

const OLLAMA: &str = "http://127.0.0.1:11434";

pub fn pfad_erlaubt(pfad: &str) -> bool {
    pfad.starts_with("/api/")
        && pfad.len() <= 200
        && !pfad.contains("..")
        && !pfad.contains("//")
        && !pfad.contains('@')
        && !pfad.contains('\\')
        && !pfad.contains('#')
        && pfad
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "/_-.?=&%:".contains(c))
}

fn methode_lesen(methode: &str) -> Result<reqwest::Method, String> {
    match methode.to_ascii_uppercase().as_str() {
        "GET" => Ok(reqwest::Method::GET),
        "POST" => Ok(reqwest::Method::POST),
        "DELETE" => Ok(reqwest::Method::DELETE),
        "HEAD" => Ok(reqwest::Method::HEAD),
        _ => Err(format!("Methode nicht erlaubt: {methode}")),
    }
}

async fn senden(
    pfad: &str,
    methode: Option<String>,
    body: Option<String>,
) -> Result<reqwest::Response, String> {
    if !pfad_erlaubt(pfad) {
        return Err(format!("Pfad nicht erlaubt: {pfad}"));
    }
    let methode = methode_lesen(methode.as_deref().unwrap_or("GET"))?;
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .build()
        .map_err(|e| format!("Ollama nicht erreichbar: {e}"))?;
    let mut anfrage = client.request(methode, format!("{OLLAMA}{pfad}"));
    if let Some(body) = body {
        anfrage = anfrage
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(body);
    }
    anfrage
        .send()
        .await
        .map_err(|e| format!("Ollama nicht erreichbar: {e}"))
}

#[tauri::command]
pub async fn ollama_anfrage(
    pfad: String,
    methode: Option<String>,
    body: Option<String>,
) -> Result<String, String> {
    let antwort = senden(&pfad, methode, body).await?;
    let status = antwort.status();
    let text = antwort
        .text()
        .await
        .map_err(|e| format!("Ollama nicht erreichbar: {e}"))?;
    if status.is_success() {
        Ok(text)
    } else {
        Err(format!("Ollama {}: {}", status.as_u16(), text))
    }
}

#[tauri::command]
pub async fn ollama_strom(
    pfad: String,
    methode: Option<String>,
    body: Option<String>,
    zeile: Channel<String>,
) -> Result<String, String> {
    let antwort = senden(&pfad, methode, body).await?;
    let status = antwort.status();
    let mut strom = antwort.bytes_stream();
    let mut puffer: Vec<u8> = Vec::new();
    let mut letzte = String::new();
    let weiterreichen = |roh: &[u8], letzte: &mut String| -> Result<(), String> {
        let text = String::from_utf8_lossy(roh);
        let text = text.trim();
        if !text.is_empty() {
            zeile.send(text.to_string()).map_err(|e| e.to_string())?;
            *letzte = text.to_string();
        }
        Ok(())
    };
    while let Some(stueck) = strom.next().await {
        let stueck = stueck.map_err(|e| format!("Ollama nicht erreichbar: {e}"))?;
        puffer.extend_from_slice(&stueck);
        while let Some(pos) = puffer.iter().position(|&b| b == b'\n') {
            let rest = puffer.split_off(pos + 1);
            weiterreichen(&puffer[..pos], &mut letzte)?;
            puffer = rest;
        }
    }
    weiterreichen(&puffer, &mut letzte)?;
    if status.is_success() {
        Ok(letzte)
    } else {
        Err(format!("Ollama {}: {}", status.as_u16(), letzte))
    }
}

#[cfg(test)]
mod tests {
    use super::pfad_erlaubt;

    #[test]
    fn pfade() {
        assert!(pfad_erlaubt("/api/tags"));
        assert!(pfad_erlaubt("/api/pull"));
        assert!(pfad_erlaubt("/api/show?name=qwen3:8b"));
        assert!(!pfad_erlaubt("/api/../x"));
        assert!(!pfad_erlaubt("/v1/chat"));
        assert!(!pfad_erlaubt("/api//evil"));
        assert!(!pfad_erlaubt("/api/@evil.com"));
        assert!(!pfad_erlaubt("http://evil/api/x"));
        assert!(!pfad_erlaubt("/api/x\nHost: evil"));
    }
}

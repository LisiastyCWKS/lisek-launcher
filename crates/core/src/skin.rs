//! Publiczny skin gracza do podglądu w launcherze. Nie wymaga logowania i niczego nie potwierdza.
use crate::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::Value;

#[derive(Debug, Clone, Serialize)]
pub struct Skin {
    pub name: String,
    /// `data:` z obrazem PNG. Puste, gdy gracz nie ma własnego skina.
    pub png: Option<String>,
    pub slim: bool,
}

fn valid_name(n: &str) -> bool {
    (1..=16).contains(&n.len()) && n.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// Adres i rodzaj skina z odpowiedzi serwera sesji. Pliki przyjmujemy tylko z serwera tekstur Mojang.
fn texture(profile: &Value) -> Option<(String, bool)> {
    let raw = profile["properties"].as_array()?.iter().find(|p| p["name"] == "textures")?["value"].as_str()?;
    let t: Value = serde_json::from_slice(&STANDARD.decode(raw).ok()?).ok()?;
    let s = &t["textures"]["SKIN"];
    let hash = s["url"].as_str()?.split_once("://textures.minecraft.net/texture/")?.1;
    if hash.is_empty() || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    Some((hash.into(), s["metadata"]["model"] == "slim"))
}

impl Core {
    pub async fn player_skin(&self, name: &str) -> Result<Skin> {
        let name = name.trim();
        if !valid_name(name) {
            bail!("Nick ma od 1 do 16 znaków: litery bez polskich znaków, cyfry i _");
        }
        let p: Value = self.http.json_cached(&format!("https://api.mojang.com/users/profiles/minecraft/{name}")).await.map_err(|e| {
            let missing = e.chain().any(|c| c.downcast_ref::<reqwest::Error>().is_some_and(|r| r.status().is_some_and(|s| s.as_u16() == 404)));
            if missing { anyhow!("Nie ma gracza o nicku {name}") } else { e.context("Nie udało się pobrać skina") }
        })?;
        let id = p["id"].as_str().filter(|i| i.len() == 32 && i.bytes().all(|b| b.is_ascii_hexdigit())).ok_or_else(|| anyhow!("Nie ma gracza o nicku {name}"))?;
        let profile: Value = self.http.json_cached(&format!("https://sessionserver.mojang.com/session/minecraft/profile/{id}")).await?;
        let name = p["name"].as_str().unwrap_or(name).to_string();
        let Some((hash, slim)) = texture(&profile) else { return Ok(Skin { name, png: None, slim: false }) };
        let file = util::safe_name(&self.dir("cache"), &format!("skin-{hash}.png"))?;
        self.http.download(&net::Download::new(format!("https://textures.minecraft.net/texture/{hash}"), file.clone(), None, None)).await?;
        Ok(Skin { name, png: Some(format!("data:image/png;base64,{}", STANDARD.encode(std::fs::read(file)?))), slim })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_only_mojang_textures() {
        let p = |url: &str| serde_json::json!({"properties": [{"name": "textures", "value": STANDARD.encode(format!(r#"{{"textures":{{"SKIN":{{"url":"{url}","metadata":{{"model":"slim"}}}}}}}}"#))}]});
        assert_eq!(texture(&p("http://textures.minecraft.net/texture/ab12")), Some(("ab12".into(), true)));
        assert_eq!(texture(&p("http://zly.pl/texture/ab12")), None);
        assert_eq!(texture(&p("http://textures.minecraft.net/texture/../x")), None);
        assert_eq!(texture(&serde_json::json!({})), None);
        assert!(valid_name("Gracz_1") && !valid_name("a/b") && !valid_name("") && !valid_name("zażółć"));
    }
}

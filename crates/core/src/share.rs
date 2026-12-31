//! Kod profilu: cała lista modów mieści się w samym kodzie, więc działa bez serwera.
use crate::{content::Provider, loader::Loader, pack::Installed, *};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use serde::Deserialize;
use std::io::{Read, Write};

const PREFIX: &str = "LISEK1-";

#[derive(Debug, Serialize, Deserialize, PartialEq)]
pub struct Shared {
    #[serde(rename = "n")]
    pub name: String,
    #[serde(rename = "g")]
    pub mc: String,
    #[serde(rename = "l")]
    pub loader: Loader,
    #[serde(rename = "v")]
    pub loader_version: String,
    #[serde(rename = "m", default)]
    pub modrinth: Vec<String>,
    #[serde(rename = "c", default)]
    pub curseforge: Vec<String>,
    /// Pliki spoza katalogów: odbiorca zobaczy ich nazwy.
    #[serde(rename = "x", default)]
    pub missing: Vec<String>,
}

pub fn encode(s: &Shared) -> Result<String> {
    let mut e = flate2::write::DeflateEncoder::new(vec![], flate2::Compression::best());
    e.write_all(&serde_json::to_vec(s)?)?;
    Ok(format!("{PREFIX}{}", B64.encode(e.finish()?)))
}
pub fn decode(code: &str) -> Result<Shared> {
    let c = code.trim().trim_start_matches("lisek://import/").trim_end_matches('/');
    let b = c.strip_prefix(PREFIX).ok_or_else(|| anyhow!("To nie jest kod profilu"))?;
    let raw = B64.decode(b).map_err(|_| anyhow!("Kod profilu jest niepełny lub uszkodzony"))?;
    let mut out = vec![];
    flate2::read::DeflateDecoder::new(&raw[..]).take(1 << 20).read_to_end(&mut out).map_err(|_| anyhow!("Kod profilu jest uszkodzony"))?;
    serde_json::from_slice(&out).map_err(|_| anyhow!("Kod profilu jest uszkodzony"))
}

impl Core {
    pub fn share_code(&self, id: &str) -> Result<String> {
        let i = self.instance(id)?;
        let mut s = Shared { name: i.name, mc: i.mc, loader: i.loader, loader_version: i.loader_version, modrinth: vec![], curseforge: vec![], missing: vec![] };
        for c in self.content(id)?.into_iter().filter(|c| c.enabled && c.kind != content::Kind::Datapack && c.name != "lisek-hud.jar") {
            match c.source {
                Some(t) if t.provider == Provider::Modrinth => s.modrinth.push(t.version),
                Some(t) => s.curseforge.push(t.version),
                None => s.missing.push(c.name),
            }
        }
        encode(&s)
    }
    pub async fn import_code(&self, code: &str) -> Result<Installed> {
        let s = decode(code)?;
        let inst = self.create_instance(&s.name, &s.mc, s.loader, Some(s.loader_version)).await?;
        let mut manual = s.missing;
        let r = async {
            for (p, ids) in [(Provider::Modrinth, &s.modrinth), (Provider::Curseforge, &s.curseforge)] {
                if !ids.is_empty() {
                    let rel = self.releases_bulk(p, ids).await?;
                    self.place_releases(&inst.id, p, rel, &mut manual).await?;
                }
            }
            Ok(())
        }
        .await;
        if let Err(e) = r {
            let _ = self.delete_instance(&inst.id).await;
            return Err(e);
        }
        self.progress("modpack", "Gotowe", 1, 1);
        Ok(Installed { instance: inst, manual })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn roundtrip() {
        let s = Shared { name: "Mój".into(), mc: "1.21.1".into(), loader: Loader::Fabric, loader_version: "0.16".into(), modrinth: vec!["AbC".into()], curseforge: vec![], missing: vec![] };
        let c = encode(&s).unwrap();
        assert_eq!(decode(&format!("lisek://import/{c}")).unwrap(), s);
        assert!(decode("LISEK1-@@@").is_err());
        assert!(decode(&c[..c.len() - 6]).is_err());
    }
}

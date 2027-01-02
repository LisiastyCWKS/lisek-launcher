//! Tekstury Minecrafta do świata w tle. Należą do Mojangu, więc nie ma ich w repozytorium ani w
//! instalatorze: bierzemy je z pliku gry na komputerze gracza, a gdy go brak, z serwera Mojangu.
use crate::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{collections::BTreeMap, io::Read, path::Path};

const BLOCKS: [&str; 42] = [
    "grass_block_top", "grass_block_side", "grass_block_side_overlay", "dirt", "stone", "oak_log", "oak_log_top", "oak_leaves", "short_grass", "poppy",
    "dandelion", "cornflower", "sand", "sandstone", "cactus_side", "cactus_top", "dead_bush", "snow", "grass_block_snow", "spruce_log", "spruce_log_top",
    "spruce_leaves", "cherry_log", "cherry_log_top", "cherry_leaves", "pink_tulip", "crimson_nylium", "crimson_nylium_side", "netherrack", "crimson_stem",
    "crimson_stem_top", "nether_wart_block", "shroomlight", "crimson_roots", "crimson_fungus", "jungle_log", "jungle_log_top", "jungle_leaves", "fern",
    "lantern", "oxeye_daisy", "azure_bluet",
];
/// Słońce, księżyc i chmury zmieniały miejsce między wersjami, więc mogą nie istnieć.
const SKY: [(&str, &str); 3] = [("sun", "celestial/sun"), ("moon", "celestial/moon/full_moon"), ("clouds", "clouds")];
const MAX: u64 = 1 << 20;

/// `None`, gdy to nie jest plik gry albo wersja nie ma jeszcze wszystkich bloków.
fn extract(jar: &Path) -> Option<BTreeMap<String, String>> {
    let mut z = zip::ZipArchive::new(std::fs::File::open(jar).ok()?).ok()?;
    let mut read = |path: String| -> Option<String> {
        let mut b = vec![];
        z.by_name(&format!("assets/minecraft/textures/{path}.png")).ok()?.take(MAX).read_to_end(&mut b).ok()?;
        Some(format!("data:image/png;base64,{}", STANDARD.encode(b)))
    };
    let mut out = BTreeMap::new();
    for n in BLOCKS {
        out.insert(n.to_string(), read(format!("block/{n}"))?);
    }
    for (n, p) in SKY {
        if let Some(t) = read(format!("environment/{p}")) {
            out.insert(n.to_string(), t);
        }
    }
    Some(out)
}

/// Pliki gry z katalogów `versions`, od najnowszego.
fn jars(dirs: &[PathBuf]) -> Vec<PathBuf> {
    let mut v: Vec<_> = dirs
        .iter()
        .flat_map(|d| std::fs::read_dir(d).into_iter().flatten().flatten())
        .filter_map(|e| {
            let p = e.path().join(format!("{}.jar", e.file_name().to_string_lossy()));
            Some((p.metadata().ok()?.modified().ok()?, p))
        })
        .collect();
    v.sort();
    v.into_iter().rev().map(|(_, p)| p).collect()
}

impl Core {
    pub async fn textures(&self) -> Result<BTreeMap<String, String>> {
        let cache = self.dir("cache").join("textures-1.json");
        if let Ok(t) = util::read_json::<BTreeMap<String, String>>(&cache) {
            return Ok(t);
        }
        let mut dirs = vec![self.dir("versions")];
        dirs.extend(official::dir().map(|d| d.join("versions")));
        let found = tokio::task::spawn_blocking(move || jars(&dirs).iter().find_map(|p| extract(p))).await?;
        let t = match found {
            Some(t) => t,
            None => {
                let mc = self.manifest().await?.latest.get("release").cloned().ok_or_else(|| anyhow!("Mojang nie podał najnowszej wersji"))?;
                let v = self.vanilla(&mc).await?;
                let jar = self.ensure_client(&v, &mc).await?;
                tokio::task::spawn_blocking(move || extract(&jar)).await?.ok_or_else(|| anyhow!("W pliku gry brakuje tekstur"))?
            }
        };
        util::write_atomic(&cache, &serde_json::to_vec(&t)?)?;
        Ok(t)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn jar(dir: &Path, name: &str, blocks: &[&str]) {
        std::fs::create_dir_all(dir.join(name)).unwrap();
        let mut z = zip::ZipWriter::new(std::fs::File::create(dir.join(name).join(format!("{name}.jar"))).unwrap());
        for b in blocks {
            z.start_file(format!("assets/minecraft/textures/block/{b}.png"), zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(b.as_bytes()).unwrap();
        }
        z.finish().unwrap();
    }

    #[test]
    fn takes_textures_only_from_complete_game_files() {
        let d = tempfile::tempdir().unwrap();
        jar(d.path(), "pelna", &BLOCKS);
        jar(d.path(), "stara", &BLOCKS[..5]);
        std::fs::create_dir_all(d.path().join("pusta")).unwrap();
        let list = jars(&[d.path().into(), d.path().join("nie-ma")]);
        assert_eq!(list.len(), 2);
        let t = list.iter().find_map(|p| extract(p)).unwrap();
        assert_eq!(t.len(), BLOCKS.len());
        assert_eq!(t["dirt"], format!("data:image/png;base64,{}", STANDARD.encode("dirt")));
        assert!(extract(&d.path().join("stara/stara.jar")).is_none());
    }
}

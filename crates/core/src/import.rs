//! Import z MultiMC/Prism, CurseForge i Modrinth App. Źródło jest tylko czytane.
use crate::{instance::Instance, loader::Loader, *};
use serde::Deserialize;
use serde_json::Value;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Found {
    pub launcher: String,
    pub name: String,
    pub mc: String,
    pub loader: Loader,
    pub loader_version: Option<String>,
    pub game_dir: PathBuf,
}

/// Np. `forge-47.2.0`, `neoforge-21.1.1`, `fabric-0.16.0-1.21.1`.
pub fn parse_loader(id: &str, mc: &str) -> (Loader, Option<String>) {
    let (l, v) = id.split_once('-').unwrap_or((id, ""));
    match Loader::parse(l) {
        Some(Loader::Vanilla) | None => (Loader::Vanilla, None),
        Some(l) => {
            let v = v.strip_suffix(&format!("-{mc}")).unwrap_or(v);
            let v = v.strip_prefix(&format!("{mc}-")).unwrap_or(v);
            (l, (!v.is_empty()).then(|| v.into()))
        }
    }
}

fn multimc(dir: &Path) -> Option<Found> {
    let pack: Value = util::read_json(&dir.join("mmc-pack.json")).ok()?;
    let cfg = std::fs::read_to_string(dir.join("instance.cfg")).unwrap_or_default();
    let name = cfg.lines().find_map(|l| l.strip_prefix("name=")).map(String::from).unwrap_or_else(|| dir.file_name().unwrap_or_default().to_string_lossy().into_owned());
    let (mut mc, mut loader, mut lv) = (None, Loader::Vanilla, None);
    for c in pack["components"].as_array()? {
        let v = c["version"].as_str().or(c["cachedVersion"].as_str()).map(String::from);
        let l = match c["uid"].as_str()? {
            "net.minecraft" => {
                mc = v;
                continue;
            }
            "net.fabricmc.fabric-loader" => Loader::Fabric,
            "org.quiltmc.quilt-loader" => Loader::Quilt,
            "net.minecraftforge" => Loader::Forge,
            "net.neoforged" => Loader::Neoforge,
            _ => continue,
        };
        loader = l;
        lv = v;
    }
    let game_dir = [".minecraft", "minecraft"].iter().map(|d| dir.join(d)).find(|p| p.is_dir())?;
    Some(Found { launcher: "MultiMC / Prism".into(), name, mc: mc?, loader, loader_version: lv, game_dir })
}

fn curseforge(dir: &Path) -> Option<Found> {
    let v: Value = util::read_json(&dir.join("minecraftinstance.json")).ok()?;
    let mc = v["gameVersion"].as_str().or(v["baseModLoader"]["minecraftVersion"].as_str())?.to_string();
    let (loader, lv) = parse_loader(v["baseModLoader"]["name"].as_str().unwrap_or(""), &mc);
    Some(Found { launcher: "CurseForge".into(), name: v["name"].as_str()?.into(), mc, loader, loader_version: lv, game_dir: dir.into() })
}

fn modrinth(root: &Path) -> Result<Vec<Found>> {
    let db = rusqlite::Connection::open_with_flags(root.join("app.db"), rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let mut st = db.prepare("SELECT path, name, game_version, mod_loader, mod_loader_version FROM profiles")?;
    let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, Option<String>>(4)?)))?;
    Ok(rows
        .flatten()
        .filter_map(|(path, name, mc, l, lv)| {
            let game_dir = util::safe_name(&root.join("profiles"), &path).ok().filter(|p| p.is_dir())?;
            Some(Found { launcher: "Modrinth App".into(), name, mc, loader: Loader::parse(&l)?, loader_version: lv, game_dir })
        })
        .collect())
}

/// Rozpoznaje jeden katalog wskazany przez użytkownika albo katalog z wieloma instancjami.
pub fn scan_dir(d: &Path) -> Vec<Found> {
    if let Some(f) = multimc(d).or_else(|| curseforge(d)) {
        return vec![f];
    }
    if d.join("app.db").exists() {
        return modrinth(d).unwrap_or_default();
    }
    let sub = ["instances", "Instances"].iter().map(|s| d.join(s)).find(|p| p.is_dir()).unwrap_or(d.into());
    std::fs::read_dir(sub).into_iter().flatten().flatten().filter_map(|e| multimc(&e.path()).or_else(|| curseforge(&e.path()))).collect()
}

pub fn detect() -> Vec<Found> {
    let mut roots = vec![];
    for base in [dirs::data_dir(), dirs::data_local_dir()].into_iter().flatten() {
        for n in ["PrismLauncher", "MultiMC", "multimc", "ModrinthApp", "com.modrinth.theseus"] {
            roots.push(base.join(n));
        }
    }
    if let Some(h) = dirs::home_dir() {
        roots.push(h.join("curseforge/minecraft/Instances"));
        roots.push(h.join("Documents/curseforge/minecraft/Instances"));
    }
    roots.sort();
    roots.dedup();
    roots.iter().filter(|r| r.is_dir()).flat_map(|r| scan_dir(r)).collect()
}

impl Core {
    pub async fn import_found(&self, f: &Found) -> Result<Instance> {
        let mut i = self.create_instance(&f.name, &f.mc, f.loader, f.loader_version.clone()).await?;
        i.source = Some(f.launcher.clone());
        self.save_instance(&i)?;
        self.progress(&i.id, "Kopiowanie plików", 0, 1);
        let (a, b) = (f.game_dir.clone(), self.game_dir(&i.id)?);
        if let Err(e) = util::blocking(move || util::copy_dir(&a, &b)).await {
            let _ = self.delete_instance(&i.id).await;
            return Err(e);
        }
        // Dopasowanie modów do Modrinth, żeby od razu działały aktualizacje i kody.
        let _ = self.identify(&i.id).await;
        self.progress(&i.id, "Gotowe", 1, 1);
        Ok(i)
    }

    pub async fn identify(&self, id: &str) -> Result<usize> {
        use content::*;
        let game = self.game_dir(id)?;
        let mut by = HashMap::new();
        for c in self.content(id)?.into_iter().filter(|c| c.source.is_none()) {
            let p = util::safe_join(&game, &if c.enabled { c.path.clone() } else { format!("{}.disabled", c.path) })?;
            if p.is_file() {
                by.insert(util::sha1_file(&p)?, c);
            }
        }
        if by.is_empty() {
            return Ok(0);
        }
        let body = serde_json::json!({"hashes": by.keys().collect::<Vec<_>>(), "algorithm": "sha1"});
        let found: HashMap<String, Value> = self.http.client.post("https://api.modrinth.com/v2/version_files").json(&body).send().await?.error_for_status()?.json().await?;
        let rel: Vec<_> = found.iter().filter_map(|(h, v)| Some((by.get(h)?, mr_release(v)?))).collect();
        let info = self.project_info(Provider::Modrinth, &rel.iter().map(|r| r.1.project.clone()).collect::<Vec<_>>()).await?;
        let mut idx = self.index(id)?;
        for (c, r) in &rel {
            let (title, icon) = info.get(&r.project).map(|i| (i.0.clone(), i.1.clone())).unwrap_or((r.name.clone(), None));
            idx.insert(c.path.clone(), Tracked { provider: Provider::Modrinth, kind: c.kind, project: r.project.clone(), version: r.id.clone(), title, icon, number: r.number.clone() });
        }
        self.save_index(id, &idx)?;
        Ok(rel.len())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn loaders() {
        assert_eq!(parse_loader("forge-47.2.0", "1.20.1"), (Loader::Forge, Some("47.2.0".into())));
        assert_eq!(parse_loader("fabric-0.16.0-1.21.1", "1.21.1"), (Loader::Fabric, Some("0.16.0".into())));
        assert_eq!(parse_loader("neoforge-1.20.1-47.1.3", "1.20.1"), (Loader::Neoforge, Some("47.1.3".into())));
        assert_eq!(parse_loader("", "1.20.1").0, Loader::Vanilla);
    }
    #[test]
    fn prism() {
        let t = tempfile::tempdir().unwrap();
        let d = t.path().join("instances/A");
        std::fs::create_dir_all(d.join(".minecraft/mods")).unwrap();
        std::fs::write(d.join("instance.cfg"), "[General]\nname=Moja\n").unwrap();
        std::fs::write(d.join("mmc-pack.json"), r#"{"components":[{"uid":"org.lwjgl3","version":"3"},{"uid":"net.minecraft","version":"1.21.1"},{"uid":"net.fabricmc.fabric-loader","version":"0.16"}]}"#).unwrap();
        let f = scan_dir(t.path());
        assert_eq!((f[0].name.as_str(), f[0].mc.as_str(), f[0].loader), ("Moja", "1.21.1", Loader::Fabric));
    }
}

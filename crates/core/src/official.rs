//! Granie przez oficjalny launcher. Profil z loaderem i modami trafia na jego listę, a logowanie,
//! sprawdzenie licencji i start gry należą do niego. Tokenów oficjalnego launchera nie czytamy.
use crate::{loader::Loader, *};
use serde_json::{json, Map, Value};
use std::path::Path;

/// Wersja ze sklepu Microsoft może używać osobnego pliku.
const FILES: [&str; 2] = ["launcher_profiles.json", "launcher_profiles_microsoft_store.json"];

/// `LISEK_MC_DIR` podmienia katalog w testach.
pub fn dir() -> Option<PathBuf> {
    if let Some(d) = std::env::var_os("LISEK_MC_DIR") {
        return Some(d.into());
    }
    Some(match std::env::consts::OS {
        "windows" => dirs::data_dir()?.join(".minecraft"),
        "macos" => dirs::data_dir()?.join("minecraft"),
        _ => dirs::home_dir()?.join(".minecraft"),
    })
}
pub fn available() -> bool {
    dir().is_some_and(|d| FILES.iter().any(|f| d.join(f).is_file()))
}

/// Otwarty launcher trzyma listę profili w pamięci i nadpisałby naszą zmianę.
fn is_running() -> bool {
    let mut s = sysinfo::System::new();
    s.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let found = s.processes().values().any(|p| {
        let n = p.name().to_string_lossy().to_lowercase();
        let n = n.strip_suffix(".exe").unwrap_or(&n);
        // Linux skraca nazwy procesów do 15 znaków.
        n == "minecraft" || n == "minecraftlauncher" || n.starts_with("minecraft-launc")
    });
    found
}

/// Otwiera launcher. `false`, gdy trzeba go otworzyć ręcznie.
pub fn open() -> bool {
    if std::env::var_os("LISEK_MC_DIR").is_some() {
        return false;
    }
    let run = |p: &Path, args: &[&str]| std::process::Command::new(p).args(args).spawn().is_ok();
    match std::env::consts::OS {
        "windows" => {
            let classic = std::env::var_os("ProgramFiles(x86)").map(|p| PathBuf::from(p).join("Minecraft Launcher").join("MinecraftLauncher.exe"));
            match classic.filter(|p| p.is_file()) {
                Some(p) => run(&p, &[]),
                None => run(Path::new("explorer.exe"), &["shell:AppsFolder\\Microsoft.4297127D64EC6_8wekyb3d8bbwe!Minecraft"]),
            }
        }
        "macos" => run(Path::new("open"), &["-a", "Minecraft"]),
        _ => run(Path::new("minecraft-launcher"), &[]),
    }
}

/// Zmienia listę profili, zachowując wszystko, czego nie znamy. `None` usuwa wpis.
fn edit(mc: &Path, key: &str, entry: Option<&Value>, game: &str) -> Result<()> {
    for f in FILES.iter().map(|f| mc.join(f)).filter(|f| f.is_file()) {
        let mut v: Value = util::read_json(&f)?;
        let root = v.as_object_mut().ok_or_else(|| anyhow!("Uszkodzony plik {}", f.display()))?;
        let list = root.entry("profiles").or_insert_with(|| json!({})).as_object_mut().ok_or_else(|| anyhow!("Uszkodzony plik {}", f.display()))?;
        match entry {
            Some(e) => {
                let old = list.entry(key).or_insert_with(|| Value::Object(Map::new()));
                if !old.is_object() {
                    *old = json!({});
                }
                for (k, x) in e.as_object().into_iter().flatten() {
                    // Ikonę i datę utworzenia gracz mógł już mieć swoje.
                    if !(old.get(k).is_some() && (k == "icon" || k == "created")) {
                        old[k] = x.clone();
                    }
                }
            }
            None if list.get(key).is_some_and(|e| e["gameDir"] == game) => {
                list.remove(key);
            }
            None => continue,
        }
        let copy = f.with_extension("json.lisek-backup");
        if !copy.exists() {
            std::fs::copy(&f, copy)?;
        }
        util::write_atomic(&f, &serde_json::to_vec_pretty(&v)?)?;
    }
    Ok(())
}

impl Core {
    /// Przygotowuje profil i dodaje go do oficjalnego launchera.
    pub async fn export_official(&self, id: &str) -> Result<()> {
        let mc_dir = dir().filter(|_| available()).ok_or_else(|| anyhow!("Nie znaleziono oficjalnego launchera. Zainstaluj go z minecraft.net, zaloguj się w nim i spróbuj ponownie."))?;
        if is_running() {
            bail!("Zamknij oficjalny launcher Minecrafta i spróbuj ponownie. Otwarty nie zauważy zmian w profilu.");
        }
        if self.running.lock().await.contains_key(id) {
            bail!("Ten profil jest już uruchomiony");
        }
        let mut i = self.instance(id)?;
        if i.backup_on_launch {
            self.progress(id, "Kopia zapasowa światów", 0, 1);
            self.backup_all(id).await?;
        }
        if self.settings().install_hud {
            self.ensure_hud(&i).await?;
        }
        let version = {
            let _g = self.install_lock.lock().await;
            self.export_version(&i, &mc_dir).await?
        };
        let set = self.settings();
        let mut java = format!("-Xmx{}M {}", i.memory_mb.unwrap_or(set.memory_mb).max(512), i.jvm_args.as_deref().unwrap_or(&set.jvm_args));
        if matches!(i.loader, Loader::Forge | Loader::Neoforge) {
            java += " -Dfml.ignoreInvalidMinecraftCertificates=true -Dfml.ignorePatchDiscrepancies=true";
        }
        let now = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        let game = self.game_dir(id)?.to_string_lossy().into_owned();
        let mut e = json!({"name": i.name, "type": "custom", "icon": "Grass", "created": now, "lastUsed": now,
            "lastVersionId": version, "gameDir": game, "javaArgs": java.split_whitespace().collect::<Vec<_>>().join(" ")});
        if let Some(j) = i.java_path.clone().filter(|j| !j.is_empty()) {
            e["javaDir"] = j.into();
        }
        edit(&mc_dir, &format!("lisek-{id}"), Some(&e), &game)?;
        i.last_played = Some(chrono::Utc::now().timestamp());
        self.save_instance(&i)?;
        self.progress(id, "Gotowe", 1, 1);
        Ok(())
    }

    /// Zwraca identyfikator wersji w oficjalnym launcherze. Samą grę pobierze on.
    async fn export_version(&self, i: &instance::Instance, mc_dir: &Path) -> Result<String> {
        if i.loader == Loader::Vanilla {
            return Ok(i.mc.clone());
        }
        self.resolve_version(&i.id, &i.mc, i.loader, &i.loader_version).await?;
        let mut v: Value = util::read_json(&self.version_json(&format!("{}-{}-{}", i.loader.id(), i.mc, i.loader_version))?)?;
        let vid = v["id"].as_str().filter(|s| !s.is_empty()).ok_or_else(|| anyhow!("Loader bez identyfikatora wersji"))?.to_string();
        // Najstarsze Forge nie wskazują gry, na której się opierają.
        if v["inheritsFrom"].is_null() {
            v["inheritsFrom"] = i.mc.clone().into();
        }
        let own: Vec<version::Library> = serde_json::from_value(v["libraries"].clone())?;
        let (from, to) = (self.dir("libraries"), mc_dir.join("libraries"));
        let mut files: Vec<PathBuf> = self.ensure_libs(&i.id, &own).await?.into_iter().map(|l| l.download.path).collect();
        if matches!(i.loader, Loader::Forge | Loader::Neoforge) {
            for f in self.forge_files(&i.mc, i.loader, &i.loader_version).await? {
                files.push(util::safe_join(&from, &f)?);
            }
        }
        self.progress(&i.id, "Kopiowanie loadera", 0, 1);
        util::blocking(move || {
            for f in files.iter().filter(|f| f.is_file()) {
                let t = to.join(f.strip_prefix(&from)?);
                if t.metadata().is_ok_and(|m| m.len() == f.metadata().map(|m| m.len()).unwrap_or(0)) {
                    continue;
                }
                std::fs::create_dir_all(t.parent().unwrap_or(&to))?;
                std::fs::copy(f, &t).with_context(|| format!("Nie można zapisać {}", t.display()))?;
            }
            Ok(())
        })
        .await?;
        let out = util::safe_name(&mc_dir.join("versions"), &vid)?.join(format!("{vid}.json"));
        // Wersja o tej samej nazwie mogła powstać z instalatora loadera i ma tę samą treść.
        if !out.exists() {
            util::write_atomic(&out, &serde_json::to_vec_pretty(&v)?)?;
        }
        Ok(vid)
    }

    /// Po usunięciu profilu wpis w oficjalnym launcherze wskazywałby pusty katalog.
    pub(crate) fn forget_official(&self, id: &str) -> Result<()> {
        match dir().filter(|_| available() && !is_running()) {
            Some(d) => edit(&d, &format!("lisek-{id}"), None, &self.game_dir(id)?.to_string_lossy()),
            None => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn edits_only_own_entry() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join(FILES[0]);
        std::fs::write(&f, r#"{"profiles":{"moj":{"name":"Mój","nowe":[1]}},"settings":{"x":true},"version":6}"#).unwrap();
        let read = || util::read_json::<Value>(&f).unwrap();
        edit(d.path(), "lisek-a", Some(&json!({"name": "A", "icon": "Grass", "gameDir": "g"})), "g").unwrap();
        edit(d.path(), "lisek-a", Some(&json!({"name": "B", "icon": "Dirt", "gameDir": "g"})), "g").unwrap();
        let v = read();
        assert_eq!((&v["profiles"]["lisek-a"]["name"], &v["profiles"]["lisek-a"]["icon"]), (&json!("B"), &json!("Grass")));
        // Wpis o tej samej nazwie, ale z innym katalogiem, zostaje.
        edit(d.path(), "lisek-a", None, "inny").unwrap();
        assert!(read()["profiles"]["lisek-a"].is_object());
        edit(d.path(), "lisek-a", None, "g").unwrap();
        assert_eq!(read(), json!({"profiles":{"moj":{"name":"Mój","nowe":[1]}},"settings":{"x":true},"version":6}));
        // Uszkodzonego pliku nie nadpisujemy.
        std::fs::write(&f, "{").unwrap();
        assert!(edit(d.path(), "lisek-a", Some(&json!({})), "g").is_err());
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "{");
    }
}

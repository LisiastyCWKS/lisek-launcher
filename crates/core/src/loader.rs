use crate::{
    net::Download,
    version::{maven_path, Library, VersionInfo},
    *,
};
use serde::Deserialize;
use serde_json::Value;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Loader {
    Vanilla,
    Fabric,
    Quilt,
    Forge,
    Neoforge,
}
impl Loader {
    pub fn id(self) -> &'static str {
        match self {
            Loader::Vanilla => "vanilla",
            Loader::Fabric => "fabric",
            Loader::Quilt => "quilt",
            Loader::Forge => "forge",
            Loader::Neoforge => "neoforge",
        }
    }
    pub fn parse(s: &str) -> Option<Self> {
        Some(match s.to_lowercase().as_str() {
            "vanilla" | "" => Loader::Vanilla,
            "fabric" => Loader::Fabric,
            "quilt" => Loader::Quilt,
            "forge" => Loader::Forge,
            "neoforge" => Loader::Neoforge,
            _ => return None,
        })
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct LoaderVersion {
    pub version: String,
    pub stable: bool,
}

/// NeoForge koduje wersję gry w swojej: 21.1.5 -> 1.21.1, 26.4.1.7 -> 26.4.1, 26.4.0.3 -> 26.4.
pub fn neoforge_mc(v: &str) -> Option<String> {
    let core = v.split(['-', '+']).next()?;
    let p: Vec<u32> = core.split('.').map(|x| x.parse().ok()).collect::<Option<_>>()?;
    match p.as_slice() {
        [a, b, ..] if *a < 26 => Some(if *b == 0 { format!("1.{a}") } else { format!("1.{a}.{b}") }),
        [a, b, c, _, ..] => Some(if *c == 0 { format!("{a}.{b}") } else { format!("{a}.{b}.{c}") }),
        _ => None,
    }
}

impl Core {
    pub async fn loader_versions(&self, loader: Loader, mc: &str) -> Result<Vec<LoaderVersion>> {
        let simple = |v: String, stable| LoaderVersion { version: v, stable };
        Ok(match loader {
            Loader::Vanilla => vec![],
            Loader::Fabric | Loader::Quilt => {
                let base = if loader == Loader::Fabric { "https://meta.fabricmc.net/v2" } else { "https://meta.quiltmc.org/v3" };
                let l: Vec<Value> = self.http.json_cached(&format!("{base}/versions/loader/{mc}")).await.unwrap_or_default();
                l.iter()
                    .filter_map(|x| {
                        let v = x["loader"]["version"].as_str()?.to_string();
                        let stable = x["loader"]["stable"].as_bool().unwrap_or(!v.contains("beta"));
                        Some(simple(v, stable))
                    })
                    .collect()
            }
            Loader::Forge => {
                let m: HashMap<String, Vec<String>> =
                    self.http.json_cached("https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json").await?;
                let promo: Value = self
                    .http
                    .json_cached("https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json")
                    .await
                    .unwrap_or_default();
                let rec = promo["promos"][format!("{mc}-recommended")].as_str().unwrap_or("").to_string();
                let mut v: Vec<_> = m
                    .get(mc)
                    .cloned()
                    .unwrap_or_default()
                    .into_iter()
                    .map(|full| {
                        let short = full.strip_prefix(&format!("{mc}-")).unwrap_or(&full).to_string();
                        let stable = !rec.is_empty() && short.starts_with(&rec);
                        simple(short, stable)
                    })
                    .collect();
                v.reverse();
                v
            }
            Loader::Neoforge => {
                let art = if mc == "1.20.1" { "forge" } else { "neoforge" };
                let l: Value = self
                    .http
                    .json_cached(&format!("https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/{art}"))
                    .await?;
                let mut v: Vec<_> = l["versions"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|x| x.as_str())
                    .filter_map(|x| {
                        if art == "forge" {
                            return x.strip_prefix("1.20.1-").map(|s| simple(s.into(), true));
                        }
                        (neoforge_mc(x).as_deref() == Some(mc)).then(|| simple(x.into(), !x.contains('-')))
                    })
                    .collect();
                v.reverse();
                v
            }
        })
    }

    pub async fn best_loader(&self, loader: Loader, mc: &str) -> Result<String> {
        let l = self.loader_versions(loader, mc).await?;
        l.iter()
            .find(|v| v.stable)
            .or(l.first())
            .map(|v| v.version.clone())
            .ok_or_else(|| anyhow!("{} nie ma jeszcze wydania dla Minecrafta {mc}", loader.id()))
    }

    /// Pełny opis wersji: vanilla z nałożonym loaderem. Instaluje loader, jeśli go brakuje.
    pub async fn resolve_version(&self, task: &str, mc: &str, loader: Loader, lv: &str) -> Result<VersionInfo> {
        let base = self.vanilla(mc).await?;
        if loader == Loader::Vanilla {
            return Ok(base);
        }
        let id = format!("{}-{mc}-{lv}", loader.id());
        let p = self.version_json(&id)?;
        if !net::exists(&p) {
            self.progress(task, format!("Instalacja: {} {lv}", loader.id()), 0, 1);
            match loader {
                Loader::Fabric | Loader::Quilt => {
                    let host = if loader == Loader::Fabric { "https://meta.fabricmc.net/v2" } else { "https://meta.quiltmc.org/v3" };
                    let v: Value = self.http.json(&format!("{host}/versions/loader/{mc}/{lv}/profile/json")).await?;
                    util::write_atomic(&p, &serde_json::to_vec(&v)?)?;
                }
                _ => self.install_forge(task, &base, mc, loader, lv, &p).await?,
            }
        }
        let child: VersionInfo = util::read_json(&p)?;
        Ok(child.merge(base))
    }

    async fn forge_installer(&self, mc: &str, loader: Loader, lv: &str) -> Result<PathBuf> {
        let mut urls = vec![];
        let file;
        if loader == Loader::Forge {
            // Niektóre stare wydania mają przyrostek z wersją gry.
            for full in [format!("{mc}-{lv}"), format!("{mc}-{lv}-{mc}")] {
                urls.push(format!("https://maven.minecraftforge.net/net/minecraftforge/forge/{full}/forge-{full}-installer.jar"));
            }
            file = format!("forge-{mc}-{lv}-installer.jar");
        } else if mc == "1.20.1" {
            urls.push(format!("https://maven.neoforged.net/releases/net/neoforged/forge/1.20.1-{lv}/forge-1.20.1-{lv}-installer.jar"));
            file = format!("neoforge-1.20.1-{lv}-installer.jar");
        } else {
            urls.push(format!("https://maven.neoforged.net/releases/net/neoforged/neoforge/{lv}/neoforge-{lv}-installer.jar"));
            file = format!("neoforge-{lv}-installer.jar");
        }
        let installer = util::safe_name(&self.dir("cache"), &file)?;
        self.http.download(&Download { urls, path: installer.clone(), ..Default::default() }).await?;
        Ok(installer)
    }

    /// Pliki loadera, których inny launcher nie pobierze sam: powstały u nas albo były w instalatorze.
    pub(crate) async fn forge_files(&self, mc: &str, loader: Loader, lv: &str) -> Result<Vec<String>> {
        let installer = self.forge_installer(mc, loader, lv).await?;
        let profile: Value = serde_json::from_slice(&util::zip_read(&installer, "install_profile.json")?)?;
        let mut out = vec![];
        if let Some(c) = profile["install"]["path"].as_str() {
            out.push(maven_path(c)?);
        }
        let data = profile["data"].as_object().into_iter().flatten().filter_map(|(_, v)| v["client"].as_str());
        for c in data.filter_map(|c| c.strip_prefix('[')?.strip_suffix(']')) {
            out.push(maven_path(c)?);
        }
        for l in serde_json::from_value::<Vec<Library>>(profile["libraries"].clone()).unwrap_or_default() {
            out.push(l.downloads.and_then(|d| d.artifact?.path).map_or_else(|| maven_path(&l.name), Ok)?);
        }
        Ok(out)
    }

    async fn install_forge(&self, task: &str, base: &VersionInfo, mc: &str, loader: Loader, lv: &str, out: &Path) -> Result<()> {
        let libs_dir = self.dir("libraries");
        let installer = self.forge_installer(mc, loader, lv).await?;
        let profile: Value = serde_json::from_slice(&util::zip_read(&installer, "install_profile.json")?)?;

        // Format sprzed 1.13: gotowy opis wersji i jeden plik uniwersalny.
        if let Some(vi) = profile.get("versionInfo") {
            let path = maven_path(profile["install"]["path"].as_str().unwrap_or_default())?;
            let data = util::zip_read(&installer, profile["install"]["filePath"].as_str().unwrap_or_default())?;
            util::write_atomic(&util::safe_join(&libs_dir, &path)?, &data)?;
            return util::write_atomic(out, &serde_json::to_vec(vi)?);
        }

        let vname = profile["json"].as_str().unwrap_or("version.json");
        let vjson = util::zip_read(&installer, vname)?;
        let vinfo: VersionInfo = serde_json::from_slice(&vjson)?;
        let (i2, l2) = (installer.clone(), libs_dir.clone());
        util::blocking(move || util::unzip_prefix(&i2, "maven/", &l2)).await?;

        let mut libs = vinfo.libraries.clone();
        libs.extend(serde_json::from_value::<Vec<Library>>(profile["libraries"].clone()).unwrap_or_default());
        // Biblioteki bez adresu powstają dopiero w procesorach albo były w archiwum.
        libs.retain(|l| l.downloads.as_ref().and_then(|d| d.artifact.as_ref()).is_none_or(|a| !a.url.is_empty()));
        self.ensure_libs(task, &libs).await?;

        let client = self.ensure_client(base, mc).await?;
        let java = self.ensure_java(task, base).await?;
        self.run_processors(task, &profile, &installer, &client, mc, &java).await?;
        util::write_atomic(out, &vjson)
    }

    async fn run_processors(&self, task: &str, profile: &Value, installer: &Path, client: &Path, mc: &str, java: &Path) -> Result<()> {
        let libs = self.dir("libraries");
        let work = self.dir("cache").join(format!("installer-{:08x}", rand::random::<u32>()));
        std::fs::create_dir_all(&work)?;
        let lib = |c: &str| -> Result<String> { Ok(util::safe_join(&libs, &maven_path(c)?)?.to_string_lossy().into_owned()) };
        let mut data: HashMap<String, String> = HashMap::from([
            ("SIDE".into(), "client".into()),
            ("MINECRAFT_JAR".into(), client.to_string_lossy().into_owned()),
            ("MINECRAFT_VERSION".into(), mc.into()),
            ("ROOT".into(), self.root.to_string_lossy().into_owned()),
            ("INSTALLER".into(), installer.to_string_lossy().into_owned()),
            ("LIBRARY_DIR".into(), libs.to_string_lossy().into_owned()),
        ]);
        for (k, v) in profile["data"].as_object().into_iter().flatten() {
            let raw = v["client"].as_str().unwrap_or("");
            let val = if let Some(c) = raw.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
                lib(c)?
            } else if let Some(s) = raw.strip_prefix('\'').and_then(|s| s.strip_suffix('\'')) {
                s.into()
            } else {
                let to = util::safe_join(&work, raw.trim_start_matches('/'))?;
                util::write_atomic(&to, &util::zip_read(installer, raw)?)?;
                to.to_string_lossy().into_owned()
            };
            data.insert(k.clone(), val);
        }
        let expand = |s: &str| -> Result<String> {
            if let Some(c) = s.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
                return lib(c);
            }
            let mut out = s.to_string();
            for (k, v) in &data {
                out = out.replace(&format!("{{{k}}}"), v);
            }
            Ok(out)
        };
        let java = if cfg!(windows) { java.with_file_name("java.exe") } else { java.to_path_buf() };
        let procs: Vec<&Value> = profile["processors"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|p| p["sides"].as_array().is_none_or(|s| s.iter().any(|x| x == "client")))
            .collect();
        let total = procs.len() as u64;
        for (i, p) in procs.iter().enumerate() {
            self.progress(task, "Przygotowanie loadera", i as u64, total);
            let jar = lib(p["jar"].as_str().unwrap_or_default())?;
            let manifest = String::from_utf8_lossy(&util::zip_read(Path::new(&jar), "META-INF/MANIFEST.MF")?).replace("\r\n", "\n").replace("\n ", "");
            let main = manifest
                .lines()
                .find_map(|l| l.strip_prefix("Main-Class:"))
                .ok_or_else(|| anyhow!("Procesor bez klasy głównej: {jar}"))?
                .trim()
                .to_string();
            let mut cp = vec![jar.clone()];
            for c in p["classpath"].as_array().into_iter().flatten().filter_map(|c| c.as_str()) {
                cp.push(lib(c)?);
            }
            let mut args = vec![];
            for a in p["args"].as_array().into_iter().flatten().filter_map(|a| a.as_str()) {
                args.push(expand(a)?);
            }
            let mut cmd = tokio::process::Command::new(&java);
            cmd.arg("-cp").arg(cp.join(if cfg!(windows) { ";" } else { ":" })).arg(&main).args(&args).current_dir(&work).kill_on_drop(true);
            #[cfg(windows)]
            cmd.creation_flags(0x0800_0000);
            let o = cmd.output().await.context("Nie udało się uruchomić procesora loadera")?;
            if !o.status.success() {
                let tail: String = String::from_utf8_lossy(&o.stderr).lines().chain(String::from_utf8_lossy(&o.stdout).lines()).rev().take(8).collect::<Vec<_>>().join(" | ");
                bail!("Instalacja loadera nie powiodła się ({main}): {tail}");
            }
            for (k, v) in p["outputs"].as_object().into_iter().flatten() {
                let (f, want) = (expand(k)?, expand(v.as_str().unwrap_or(""))?);
                let want = want.trim_matches('\'').to_string();
                if util::sha1_file(Path::new(&f))? != want {
                    bail!("Plik loadera ma złą sumę kontrolną: {f}");
                }
            }
        }
        let _ = std::fs::remove_dir_all(&work);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn neoforge_versions() {
        for (v, mc) in [("21.1.5", "1.21.1"), ("21.0.10-beta", "1.21"), ("20.2.86", "1.20.2"), ("26.4.1.7-beta", "26.4.1"), ("26.4.0.18-beta", "26.4")] {
            assert_eq!(neoforge_mc(v).as_deref(), Some(mc));
        }
    }
}

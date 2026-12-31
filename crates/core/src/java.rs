use crate::{net::Download, version::VersionInfo, *};
use serde::Deserialize;
use serde_json::Value;
use std::path::Path;

const RUNTIMES: &str = "https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json";

#[derive(Deserialize)]
struct RtManifest {
    files: HashMap<String, RtFile>,
}
#[derive(Deserialize)]
struct RtFile {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    #[allow(dead_code)]
    executable: bool,
    #[serde(default)]
    downloads: HashMap<String, version::Artifact>,
    #[allow(dead_code)]
    target: Option<String>,
}

fn platforms() -> &'static [&'static str] {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", "aarch64") => &["windows-arm64", "windows-x64"],
        ("windows", "x86") => &["windows-x86"],
        ("windows", _) => &["windows-x64"],
        // Java 8 na Apple Silicon działa przez Rosettę.
        ("macos", "aarch64") => &["mac-os-arm64", "mac-os"],
        ("macos", _) => &["mac-os"],
        ("linux", "x86_64") => &["linux"],
        ("linux", "x86") => &["linux-i386"],
        _ => &[],
    }
}

fn java_bin(home: &Path) -> Option<PathBuf> {
    let exe = if cfg!(windows) { "bin/javaw.exe" } else { "bin/java" };
    [home.join(exe), home.join("jre.bundle/Contents/Home").join(exe), home.join("Contents/Home").join(exe)]
        .into_iter()
        .find(|p| p.exists())
}

impl Core {
    /// Zwraca ścieżkę do Javy pasującej do wersji gry i w razie potrzeby ją pobiera.
    pub async fn ensure_java(&self, task: &str, v: &VersionInfo) -> Result<PathBuf> {
        let (component, major) = v
            .java_version
            .as_ref()
            .map(|j| (j.component.clone(), j.major_version))
            .unwrap_or(("jre-legacy".into(), 8));
        let home = util::safe_name(&self.dir("java"), &component)?;
        let done = home.join(".complete");
        if done.exists() {
            if let Some(b) = java_bin(&home) {
                return Ok(b);
            }
        }
        let all: Value = self.http.json_cached(RUNTIMES).await?;
        let url = platforms().iter().find_map(|p| all[p][&component][0]["manifest"]["url"].as_str());
        match url {
            Some(u) => self.mojang_java(task, u, &home).await?,
            None => self.adoptium_java(task, major, &home).await?,
        }
        std::fs::write(&done, b"")?;
        java_bin(&home).ok_or_else(|| anyhow!("Pobrana Java {major} jest niekompletna"))
    }

    async fn mojang_java(&self, task: &str, url: &str, home: &Path) -> Result<()> {
        let m: RtManifest = self.http.json(url).await?;
        let mut list = vec![];
        for (rel, f) in &m.files {
            let p = util::safe_join(home, rel)?;
            match f.kind.as_str() {
                "directory" => std::fs::create_dir_all(&p)?,
                "file" => {
                    let r = f.downloads.get("raw").ok_or_else(|| anyhow!("Brak pliku Javy: {rel}"))?;
                    list.push(Download::new(&r.url, p, r.sha1.clone(), r.size));
                }
                _ => {}
            }
        }
        // Puste pliki nie przejdą testu „rozmiar > 0”, ale mają podany rozmiar 0, więc są uznawane za gotowe.
        self.download_all(task, "Java", list).await?;
        #[cfg(unix)]
        for (rel, f) in &m.files {
            use std::os::unix::fs::PermissionsExt;
            let p = util::safe_join(home, rel)?;
            if f.kind == "file" && f.executable {
                std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755))?;
            } else if let (true, Some(t)) = (f.kind == "link", &f.target) {
                let resolved = p.parent().unwrap_or(home).join(t);
                if !t.starts_with('/') && resolved.components().count() > home.components().count() {
                    if let Some(d) = p.parent() {
                        std::fs::create_dir_all(d)?;
                    }
                    let _ = std::os::unix::fs::symlink(t, &p);
                }
            }
        }
        Ok(())
    }

    async fn adoptium_java(&self, task: &str, major: u32, home: &Path) -> Result<()> {
        let os = match std::env::consts::OS {
            "windows" => "windows",
            "macos" => "mac",
            _ => "linux",
        };
        let arch = match std::env::consts::ARCH {
            "x86_64" => "x64",
            a => a,
        };
        self.progress(task, format!("Java {major} (Adoptium)"), 0, 1);
        let q = format!("https://api.adoptium.net/v3/assets/latest/{major}/hotspot?os={os}&architecture={arch}&image_type=jre");
        let list: Value = self.http.json(&q).await?;
        let pkg = &list[0]["binary"]["package"];
        let (Some(link), Some(name), Some(sha)) = (pkg["link"].as_str(), pkg["name"].as_str(), pkg["checksum"].as_str()) else {
            bail!("Brak Javy {major} dla tego systemu");
        };
        let file = util::safe_name(&self.dir("cache"), name)?;
        self.http.download(&Download::new(link, file.clone(), None, None)).await?;
        let (home, sha) = (home.to_path_buf(), sha.to_string());
        util::blocking(move || {
            use sha2::Digest;
            if util::hex(&sha2::Sha256::digest(std::fs::read(&file)?)) != sha {
                let _ = std::fs::remove_file(&file);
                bail!("Suma kontrolna Javy się nie zgadza");
            }
            let tmp = home.with_extension("unpack");
            let _ = std::fs::remove_dir_all(&tmp);
            std::fs::create_dir_all(&tmp)?;
            if file.extension().is_some_and(|e| e == "zip") {
                util::unzip_prefix(&file, "", &tmp)?;
            } else {
                tar::Archive::new(flate2::read::GzDecoder::new(std::fs::File::open(&file)?)).unpack(&tmp)?;
            }
            let inner = std::fs::read_dir(&tmp)?.next().ok_or_else(|| anyhow!("Puste archiwum Javy"))??.path();
            let _ = std::fs::remove_dir_all(&home);
            std::fs::rename(inner, &home)?;
            let _ = std::fs::remove_dir_all(&tmp);
            let _ = std::fs::remove_file(&file);
            Ok(())
        })
        .await
    }
}

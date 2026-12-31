use crate::{net::Download, *};
use serde::Deserialize;
use serde_json::Value;
use std::path::Path;

const MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const RESOURCES: &str = "https://resources.download.minecraft.net";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Manifest {
    pub latest: HashMap<String, String>,
    pub versions: Vec<ManifestVersion>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestVersion {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub url: String,
    pub sha1: String,
    pub release_time: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Artifact {
    pub path: Option<String>,
    pub url: String,
    pub sha1: Option<String>,
    pub size: Option<u64>,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct LibDownloads {
    pub artifact: Option<Artifact>,
    pub classifiers: HashMap<String, Artifact>,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Library {
    pub name: String,
    pub downloads: Option<LibDownloads>,
    pub url: Option<String>,
    pub sha1: Option<String>,
    pub natives: HashMap<String, String>,
    pub rules: Vec<Rule>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Rule {
    pub action: String,
    #[serde(default)]
    pub os: HashMap<String, String>,
    #[serde(default)]
    pub features: HashMap<String, bool>,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AssetIndexRef {
    pub id: String,
    pub url: String,
    pub sha1: String,
    pub size: u64,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Arguments {
    pub game: Vec<Value>,
    pub jvm: Vec<Value>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaVersion {
    pub component: String,
    pub major_version: u32,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VersionInfo {
    pub id: String,
    pub inherits_from: Option<String>,
    #[serde(rename = "type")]
    pub kind: Option<String>,
    pub main_class: Option<String>,
    pub asset_index: Option<AssetIndexRef>,
    pub downloads: HashMap<String, Artifact>,
    pub libraries: Vec<Library>,
    pub arguments: Option<Arguments>,
    pub minecraft_arguments: Option<String>,
    pub java_version: Option<JavaVersion>,
    pub logging: Option<Value>,
}

pub fn os_name() -> &'static str {
    match std::env::consts::OS {
        "windows" => "windows",
        "macos" => "osx",
        _ => "linux",
    }
}

pub fn allowed(rules: &[Rule], features: &HashMap<String, bool>) -> bool {
    if rules.is_empty() {
        return true;
    }
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x86_64",
        "aarch64" => "arm64",
        a => a,
    };
    let mut ok = false;
    for r in rules {
        // Reguły `version` dotyczą tylko obejść dla bardzo starych systemów.
        let os_ok = r.os.get("name").is_none_or(|n| n == os_name())
            && r.os.get("arch").is_none_or(|a| a == arch)
            && !r.os.contains_key("version");
        let f_ok = r.features.iter().all(|(k, v)| features.get(k).copied().unwrap_or(false) == *v);
        if os_ok && f_ok {
            ok = r.action == "allow";
        }
    }
    ok
}

/// `group:artifact:version[:classifier][@ext]` na ścieżkę w repozytorium maven.
pub fn maven_path(coord: &str) -> Result<String> {
    let (c, ext) = coord.split_once('@').unwrap_or((coord, "jar"));
    let p: Vec<_> = c.split(':').collect();
    if p.len() < 3 {
        bail!("Zła nazwa biblioteki: {coord}");
    }
    let cl = p.get(3).map(|c| format!("-{c}")).unwrap_or_default();
    Ok(format!("{}/{}/{}/{}-{}{}.{}", p[0].replace('.', "/"), p[1], p[2], p[1], p[2], cl, ext))
}

fn lib_key(name: &str) -> String {
    let c = name.split('@').next().unwrap_or(name);
    let p: Vec<_> = c.split(':').collect();
    format!("{}:{}:{}", p.first().unwrap_or(&""), p.get(1).unwrap_or(&""), p.get(3).unwrap_or(&""))
}

impl VersionInfo {
    /// Nakłada loader (self) na wersję bazową.
    pub fn merge(mut self, base: VersionInfo) -> VersionInfo {
        let own: std::collections::HashSet<_> = self.libraries.iter().map(|l| lib_key(&l.name)).collect();
        self.libraries.extend(base.libraries.into_iter().filter(|l| !own.contains(&lib_key(&l.name))));
        self.inherits_from = None;
        self.main_class = self.main_class.or(base.main_class);
        self.asset_index = self.asset_index.or(base.asset_index);
        self.java_version = self.java_version.or(base.java_version);
        self.logging = self.logging.filter(|l| l.get("client").is_some()).or(base.logging);
        self.kind = self.kind.or(base.kind);
        self.downloads = base.downloads;
        self.minecraft_arguments = self.minecraft_arguments.or(base.minecraft_arguments);
        self.arguments = match (self.arguments, base.arguments) {
            (Some(a), Some(b)) => Some(Arguments {
                game: b.game.into_iter().chain(a.game).collect(),
                jvm: b.jvm.into_iter().chain(a.jvm).collect(),
            }),
            (a, b) => a.or(b),
        };
        self
    }
}

pub struct ResolvedLib {
    pub download: Download,
    pub native: bool,
}

pub fn resolve_libs(libs: &[Library], root: &Path) -> Result<Vec<ResolvedLib>> {
    let none = HashMap::new();
    let mut out = vec![];
    for l in libs.iter().filter(|l| allowed(&l.rules, &none)) {
        let bits = if cfg!(target_pointer_width = "64") { "64" } else { "32" };
        let classifier = l.natives.get(os_name()).map(|c| c.replace("${arch}", bits));
        if !l.natives.is_empty() {
            if let Some(c) = &classifier {
                let coord = format!("{}:{}", l.name, c);
                let art = l.downloads.as_ref().and_then(|d| d.classifiers.get(c));
                out.push(ResolvedLib { download: lib_download(&coord, art, l, root)?, native: true });
            }
        }
        let art = l.downloads.as_ref().and_then(|d| d.artifact.as_ref());
        // Wpis, który ma tylko natywne pliki, nie trafia na classpath.
        if l.natives.is_empty() || art.is_some() {
            out.push(ResolvedLib { download: lib_download(&l.name, art, l, root)?, native: false });
        }
    }
    Ok(out)
}

fn lib_download(coord: &str, art: Option<&Artifact>, l: &Library, root: &Path) -> Result<Download> {
    let mp = maven_path(coord)?;
    let rel = art.and_then(|a| a.path.clone()).unwrap_or_else(|| mp.clone());
    let path = util::safe_join(root, &rel)?;
    if let Some(a) = art {
        let urls = if a.url.is_empty() { vec![] } else { vec![a.url.clone()] };
        return Ok(Download { urls, path, sha1: a.sha1.clone().filter(|s| !s.is_empty()), size: a.size.filter(|s| *s > 0) });
    }
    let mut urls = vec![];
    if let Some(u) = &l.url {
        urls.push(format!("{}/{}", u.trim_end_matches('/').replace("http://", "https://"), mp));
    }
    for r in ["https://libraries.minecraft.net", "https://maven.minecraftforge.net", "https://repo1.maven.org/maven2"] {
        urls.push(format!("{r}/{mp}"));
    }
    Ok(Download { urls, path, sha1: l.sha1.clone(), size: None })
}

#[derive(Deserialize)]
struct AssetIndex {
    objects: HashMap<String, AssetObject>,
    #[serde(default)]
    r#virtual: bool,
    #[serde(default)]
    map_to_resources: bool,
}
#[derive(Deserialize)]
struct AssetObject {
    hash: String,
    size: u64,
}

impl Core {
    pub async fn manifest(&self) -> Result<Manifest> {
        self.http.json_cached(MANIFEST).await
    }

    pub fn version_json(&self, id: &str) -> Result<PathBuf> {
        util::safe_join(&self.dir("versions"), &format!("{id}/{id}.json"))
    }

    pub async fn vanilla(&self, id: &str) -> Result<VersionInfo> {
        let p = self.version_json(id)?;
        if !net::exists(&p) {
            let m = self.manifest().await?;
            let v = m.versions.iter().find(|v| v.id == id).ok_or_else(|| anyhow!("Nie ma takiej wersji Minecrafta: {id}"))?;
            self.http.download(&Download::new(&v.url, p.clone(), Some(v.sha1.clone()), None)).await?;
        }
        util::read_json(&p)
    }

    pub fn client_jar(&self, mc: &str) -> Result<PathBuf> {
        util::safe_join(&self.dir("versions"), &format!("{mc}/{mc}.jar"))
    }

    pub async fn ensure_client(&self, v: &VersionInfo, mc: &str) -> Result<PathBuf> {
        let p = self.client_jar(mc)?;
        let c = v.downloads.get("client").ok_or_else(|| anyhow!("Wersja {mc} nie ma pliku klienta"))?;
        self.http.download(&Download::new(&c.url, p.clone(), c.sha1.clone(), c.size)).await?;
        Ok(p)
    }

    pub async fn ensure_libs(&self, task: &str, libs: &[Library]) -> Result<Vec<ResolvedLib>> {
        let r = resolve_libs(libs, &self.dir("libraries"))?;
        self.download_all(task, "Biblioteki", r.iter().map(|l| l.download.clone()).collect()).await?;
        Ok(r)
    }

    /// Pobiera zasoby i zwraca katalog dla starych wersji (`game_assets`).
    pub async fn ensure_assets(&self, task: &str, v: &VersionInfo, game_dir: &Path) -> Result<PathBuf> {
        let assets = self.dir("assets");
        let Some(ix) = &v.asset_index else { return Ok(assets) };
        let ip = util::safe_join(&assets, &format!("indexes/{}.json", ix.id))?;
        self.http.download(&Download::new(&ix.url, ip.clone(), Some(ix.sha1.clone()), Some(ix.size))).await?;
        let index: AssetIndex = util::read_json(&ip)?;
        let object = |o: &AssetObject| -> Result<PathBuf> {
            if o.hash.len() != 40 || !o.hash.bytes().all(|b| b.is_ascii_hexdigit()) {
                bail!("Zły skrót zasobu");
            }
            Ok(assets.join("objects").join(&o.hash[..2]).join(&o.hash))
        };
        let mut list = vec![];
        for o in index.objects.values() {
            list.push(Download::new(format!("{RESOURCES}/{}/{}", &o.hash.get(..2).unwrap_or(""), o.hash), object(o)?, Some(o.hash.clone()), Some(o.size)));
        }
        self.download_all(task, "Zasoby gry", list).await?;
        if index.r#virtual || index.map_to_resources {
            let dst = if index.map_to_resources { game_dir.join("resources") } else { assets.join("virtual").join(&ix.id) };
            for (name, o) in &index.objects {
                let to = util::safe_join(&dst, name)?;
                if !to.exists() {
                    if let Some(p) = to.parent() {
                        std::fs::create_dir_all(p)?;
                    }
                    std::fs::copy(object(o)?, &to)?;
                }
            }
            return Ok(dst);
        }
        Ok(assets)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn maven() {
        assert_eq!(maven_path("a.b:c:1.0").unwrap(), "a/b/c/1.0/c-1.0.jar");
        assert_eq!(maven_path("a.b:c:1.0:x@zip").unwrap(), "a/b/c/1.0/c-1.0-x.zip");
        assert!(maven_path("a:b").is_err());
    }
    #[test]
    fn rules_and_merge() {
        let r: Vec<Rule> = serde_json::from_str(r#"[{"action":"allow"},{"action":"disallow","os":{"name":"nope"}}]"#).unwrap();
        assert!(allowed(&r, &HashMap::new()));
        let r: Vec<Rule> = serde_json::from_str(r#"[{"action":"allow","features":{"is_demo_user":true}}]"#).unwrap();
        assert!(!allowed(&r, &HashMap::new()));
        assert!(allowed(&r, &HashMap::from([("is_demo_user".into(), true)])));
        let lib = |n: &str| Library { name: n.into(), ..Default::default() };
        let base = VersionInfo { libraries: vec![lib("o:asm:9.0"), lib("o:lwjgl:3"), lib("o:lwjgl:3:natives-windows")], main_class: Some("base".into()), ..Default::default() };
        let child = VersionInfo { libraries: vec![lib("o:asm:9.9")], main_class: Some("child".into()), ..Default::default() };
        let m = child.merge(base);
        assert_eq!(m.main_class.as_deref(), Some("child"));
        assert_eq!(m.libraries.iter().map(|l| l.name.as_str()).collect::<Vec<_>>(), ["o:asm:9.9", "o:lwjgl:3", "o:lwjgl:3:natives-windows"]);
    }
}

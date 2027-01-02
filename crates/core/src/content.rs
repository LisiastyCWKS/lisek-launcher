use crate::{loader::Loader, net::Download, *};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};

const MR: &str = "https://api.modrinth.com/v2";
const CF: &str = "https://api.curseforge.com/v1";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Modrinth,
    Curseforge,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Mod,
    Resourcepack,
    Shader,
    Datapack,
    Modpack,
}
impl Kind {
    fn id(self) -> &'static str {
        match self {
            Kind::Mod => "mod",
            Kind::Resourcepack => "resourcepack",
            Kind::Shader => "shader",
            Kind::Datapack => "datapack",
            Kind::Modpack => "modpack",
        }
    }
    fn cf_class(self) -> u32 {
        match self {
            Kind::Mod => 6,
            Kind::Resourcepack => 12,
            Kind::Shader => 6552,
            Kind::Datapack => 6945,
            Kind::Modpack => 4471,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tracked {
    pub provider: Provider,
    pub kind: Kind,
    pub project: String,
    pub version: String,
    pub title: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub number: String,
}
#[derive(Debug, Clone, Serialize)]
pub struct Item {
    pub path: String,
    pub name: String,
    pub kind: Kind,
    pub enabled: bool,
    pub size: u64,
    pub source: Option<Tracked>,
}
#[derive(Debug, Clone, Deserialize)]
pub struct Search {
    pub provider: Provider,
    pub kind: Kind,
    #[serde(default)]
    pub query: String,
    pub mc: Option<String>,
    pub loader: Option<Loader>,
    #[serde(default)]
    pub offset: u32,
    /// Kategoria Modrinth. CurseForge ma własne i na razie ich nie pokazujemy.
    #[serde(default)]
    pub category: Option<String>,
    #[serde(default)]
    pub sort: Sort,
}
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sort {
    #[default]
    Relevance,
    Downloads,
    Updated,
    Newest,
}
/// Strona projektu w katalogu.
#[derive(Debug, Clone, Serialize)]
pub struct Project {
    pub title: String,
    pub description: String,
    /// Opis od autora: Markdown z Modrinth albo HTML z CurseForge. Przed pokazaniem trzeba go oczyścić.
    pub body: String,
    pub icon: Option<String>,
    pub downloads: u64,
    pub updated: String,
    pub license: String,
    pub gallery: Vec<(String, String)>,
    pub links: Vec<(String, String)>,
}
#[derive(Debug, Clone, Serialize)]
pub struct Hit {
    pub provider: Provider,
    pub id: String,
    pub title: String,
    pub description: String,
    pub author: String,
    pub icon: Option<String>,
    pub downloads: u64,
    pub url: String,
    pub banner: Option<String>,
}
#[derive(Debug, Clone, Serialize)]
pub struct Release {
    pub id: String,
    pub project: String,
    pub name: String,
    pub number: String,
    pub date: String,
    pub channel: String,
    pub filename: String,
    pub url: Option<String>,
    pub sha1: Option<String>,
    pub size: u64,
    pub requires: Vec<String>,
}
#[derive(Debug, Clone, Serialize)]
pub struct Update {
    pub path: String,
    pub title: String,
    pub from: String,
    pub to: String,
    pub version: String,
}

fn cf_loader(l: Loader) -> u32 {
    match l {
        Loader::Vanilla => 0,
        Loader::Forge => 1,
        Loader::Fabric => 4,
        Loader::Quilt => 5,
        Loader::Neoforge => 6,
    }
}
fn mr_loaders(kind: Kind, l: Loader) -> Vec<&'static str> {
    match kind {
        Kind::Mod if l == Loader::Quilt => vec!["quilt", "fabric"],
        Kind::Mod | Kind::Modpack if l != Loader::Vanilla => vec![l.id()],
        Kind::Datapack => vec!["datapack"],
        _ => vec![],
    }
}
fn s(v: &Value) -> String {
    match v {
        Value::String(x) => x.clone(),
        Value::Null => String::new(),
        x => x.to_string(),
    }
}
pub fn mr_release(v: &Value) -> Option<Release> {
    let files = v["files"].as_array()?;
    let f = files.iter().find(|f| f["primary"] == true).or(files.first())?;
    Some(Release {
        id: s(&v["id"]),
        project: s(&v["project_id"]),
        name: s(&v["name"]),
        number: s(&v["version_number"]),
        date: s(&v["date_published"]),
        channel: s(&v["version_type"]),
        filename: s(&f["filename"]),
        url: f["url"].as_str().map(Into::into),
        sha1: f["hashes"]["sha1"].as_str().map(Into::into),
        size: f["size"].as_u64().unwrap_or(0),
        requires: v["dependencies"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|d| d["dependency_type"] == "required")
            .filter_map(|d| d["project_id"].as_str().map(Into::into))
            .collect(),
    })
}
fn cf_release(f: &Value) -> Release {
    Release {
        id: s(&f["id"]),
        project: s(&f["modId"]),
        name: s(&f["displayName"]),
        number: s(&f["displayName"]),
        date: s(&f["fileDate"]),
        channel: match f["releaseType"].as_u64() {
            Some(1) => "release",
            Some(2) => "beta",
            _ => "alpha",
        }
        .into(),
        filename: s(&f["fileName"]),
        url: f["downloadUrl"].as_str().map(Into::into),
        sha1: f["hashes"].as_array().into_iter().flatten().find(|h| h["algo"] == 1).and_then(|h| h["value"].as_str().map(Into::into)),
        size: f["fileLength"].as_u64().unwrap_or(0),
        requires: f["dependencies"].as_array().into_iter().flatten().filter(|d| d["relationType"] == 3).map(|d| s(&d["modId"])).collect(),
    }
}

/// Zestawy startowe: id, nazwa, opis i projekty Modrinth.
pub const PRESETS: &[(&str, &str, &str, &[&str])] = &[
    ("optimize", "Optymalizacja", "Więcej FPS i krótsze wczytywanie", &["sodium", "lithium", "ferrite-core", "immediatelyfast", "entityculling", "modernfix"]),
    ("shaders", "Shadery", "Sodium z Irisem", &["sodium", "iris"]),
    ("comfort", "Wygoda", "Lista modów, podgląd jedzenia, przepisy", &["modmenu", "appleskin", "mouse-tweaks", "jei"]),
];

type Index = BTreeMap<String, Tracked>;

impl Core {
    async fn cf(&self, path: &str, body: Option<Value>) -> Result<Value> {
        let key = self.settings().curseforge_key;
        if key.trim().is_empty() {
            bail!("CurseForge wymaga klucza API. Dodaj go w Ustawieniach.");
        }
        let url = format!("{CF}{path}");
        let rq = match body {
            Some(b) => self.http.client.post(url).json(&b),
            None => self.http.client.get(url),
        };
        let r = rq.header("x-api-key", key.trim()).send().await?;
        if matches!(r.status().as_u16(), 401 | 403) {
            bail!("CurseForge odrzucił klucz API");
        }
        Ok(r.error_for_status()?.json().await?)
    }

    pub async fn search(&self, q: &Search) -> Result<(Vec<Hit>, u64)> {
        match q.provider {
            Provider::Modrinth => {
                let mut facets = vec![vec![format!("project_type:{}", q.kind.id())]];
                if let Some(v) = q.mc.as_ref().filter(|v| !v.is_empty()) {
                    facets.push(vec![format!("versions:{v}")]);
                }
                if let Some(l) = q.loader.filter(|_| matches!(q.kind, Kind::Mod | Kind::Modpack)) {
                    let ls = mr_loaders(q.kind, l);
                    if !ls.is_empty() {
                        facets.push(ls.iter().map(|l| format!("categories:{l}")).collect());
                    }
                }
                if let Some(c) = q.category.as_ref().filter(|c| !c.is_empty()) {
                    facets.push(vec![format!("categories:{c}")]);
                }
                let index = match q.sort {
                    Sort::Relevance if q.query.is_empty() => "downloads",
                    Sort::Relevance => "relevance",
                    Sort::Downloads => "downloads",
                    Sort::Updated => "updated",
                    Sort::Newest => "newest",
                };
                let u = url::Url::parse_with_params(
                    &format!("{MR}/search"),
                    [("query", q.query.as_str()), ("facets", &serde_json::to_string(&facets)?), ("offset", &q.offset.to_string()), ("limit", "20"),
                     ("index", index)],
                )?;
                let v: Value = self.http.json_cached(u.as_str()).await?;
                let hits = v["hits"].as_array().into_iter().flatten().map(|h| Hit {
                    provider: q.provider,
                    id: s(&h["project_id"]),
                    title: s(&h["title"]),
                    description: s(&h["description"]),
                    author: s(&h["author"]),
                    icon: h["icon_url"].as_str().filter(|x| !x.is_empty()).map(Into::into),
                    downloads: h["downloads"].as_u64().unwrap_or(0),
                    url: format!("https://modrinth.com/{}/{}", q.kind.id(), s(&h["slug"])),
                    banner: h["featured_gallery"].as_str().or(h["gallery"][0].as_str()).map(Into::into),
                });
                Ok((hits.collect(), v["total_hits"].as_u64().unwrap_or(0)))
            }
            Provider::Curseforge => {
                let sort = match q.sort {
                    Sort::Relevance => 2,
                    Sort::Downloads => 6,
                    Sort::Updated => 3,
                    Sort::Newest => 11,
                };
                let mut p = format!("/mods/search?gameId=432&classId={}&index={}&pageSize=20&sortField={sort}&sortOrder=desc", q.kind.cf_class(), q.offset);
                p += &format!("&searchFilter={}", url::form_urlencoded::byte_serialize(q.query.as_bytes()).collect::<String>());
                if let Some(v) = q.mc.as_ref().filter(|v| !v.is_empty()) {
                    p += &format!("&gameVersion={v}");
                    if let Some(l) = q.loader.filter(|l| *l != Loader::Vanilla && q.kind == Kind::Mod) {
                        p += &format!("&modLoaderType={}", cf_loader(l));
                    }
                }
                let v = self.cf(&p, None).await?;
                let hits = v["data"].as_array().into_iter().flatten().map(|h| Hit {
                    provider: q.provider,
                    id: s(&h["id"]),
                    title: s(&h["name"]),
                    description: s(&h["summary"]),
                    author: s(&h["authors"][0]["name"]),
                    icon: h["logo"]["thumbnailUrl"].as_str().map(Into::into),
                    downloads: h["downloadCount"].as_f64().unwrap_or(0.0) as u64,
                    url: s(&h["links"]["websiteUrl"]),
                    banner: h["screenshots"][0]["thumbnailUrl"].as_str().map(Into::into),
                });
                Ok((hits.collect(), v["pagination"]["totalCount"].as_u64().unwrap_or(0)))
            }
        }
    }

    pub async fn project(&self, p: Provider, project: &str) -> Result<Project> {
        if project.is_empty() || !project.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c)) {
            bail!("Zły identyfikator projektu");
        }
        let links = |v: &Value, names: &[(&str, &str)]| names.iter().filter_map(|(k, n)| Some((n.to_string(), v[*k].as_str().filter(|u| u.starts_with("https://"))?.to_string()))).collect();
        match p {
            Provider::Modrinth => {
                let v: Value = self.http.json_cached(&format!("{MR}/project/{project}")).await?;
                let lic = &v["license"];
                Ok(Project {
                    title: s(&v["title"]),
                    description: s(&v["description"]),
                    body: s(&v["body"]),
                    icon: v["icon_url"].as_str().map(Into::into),
                    downloads: v["downloads"].as_u64().unwrap_or(0),
                    updated: s(&v["updated"]),
                    license: lic["name"].as_str().filter(|n| !n.is_empty()).map(Into::into).unwrap_or_else(|| s(&lic["id"]).replace("LicenseRef-", "")),
                    gallery: v["gallery"].as_array().into_iter().flatten().map(|g| (s(&g["url"]), s(&g["title"]))).collect(),
                    links: links(&v, &[("source_url", "Kod źródłowy"), ("issues_url", "Zgłoszenia błędów"), ("wiki_url", "Wiki"), ("discord_url", "Discord")]),
                })
            }
            Provider::Curseforge => {
                let v = self.cf(&format!("/mods/{project}"), None).await?;
                let (v, body) = (&v["data"], self.cf(&format!("/mods/{project}/description"), None).await?);
                Ok(Project {
                    title: s(&v["name"]),
                    description: s(&v["summary"]),
                    body: s(&body["data"]),
                    icon: v["logo"]["thumbnailUrl"].as_str().map(Into::into),
                    downloads: v["downloadCount"].as_f64().unwrap_or(0.0) as u64,
                    updated: s(&v["dateModified"]),
                    license: String::new(),
                    gallery: v["screenshots"].as_array().into_iter().flatten().map(|g| (s(&g["url"]), s(&g["title"]))).collect(),
                    links: links(&v["links"], &[("sourceUrl", "Kod źródłowy"), ("issuesUrl", "Zgłoszenia błędów"), ("wikiUrl", "Wiki")]),
                })
            }
        }
    }

    pub async fn releases(&self, p: Provider, kind: Kind, project: &str, mc: Option<&str>, loader: Option<Loader>) -> Result<Vec<Release>> {
        if !project.chars().all(|c| c.is_ascii_alphanumeric() || "-_.!@$()`+".contains(c)) {
            bail!("Zły identyfikator projektu");
        }
        match p {
            Provider::Modrinth => {
                let mut u = url::Url::parse(&format!("{MR}/project/{project}/version"))?;
                if let Some(mc) = mc {
                    u.query_pairs_mut().append_pair("game_versions", &json!([mc]).to_string());
                }
                let ls = loader.map(|l| mr_loaders(kind, l)).unwrap_or_default();
                if !ls.is_empty() {
                    u.query_pairs_mut().append_pair("loaders", &serde_json::to_string(&ls)?);
                }
                let v: Vec<Value> = self.http.json(u.as_str()).await?;
                Ok(v.iter().filter_map(mr_release).collect())
            }
            Provider::Curseforge => {
                let mut q = format!("/mods/{project}/files?pageSize=50");
                if let Some(mc) = mc {
                    q += &format!("&gameVersion={mc}");
                }
                if let Some(l) = loader.filter(|l| kind == Kind::Mod && *l != Loader::Vanilla) {
                    q += &format!("&modLoaderType={}", cf_loader(l));
                }
                Ok(self.cf(&q, None).await?["data"].as_array().into_iter().flatten().map(cf_release).collect())
            }
        }
    }

    async fn release_by_id(&self, p: Provider, project: &str, id: &str) -> Result<Release> {
        if !id.chars().all(|c| c.is_ascii_alphanumeric()) || !project.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c)) {
            bail!("Zły identyfikator wersji");
        }
        match p {
            Provider::Modrinth => mr_release(&self.http.json(&format!("{MR}/version/{id}")).await?).ok_or_else(|| anyhow!("Wersja bez plików")),
            Provider::Curseforge => Ok(cf_release(&self.cf(&format!("/mods/{project}/files/{id}"), None).await?["data"])),
        }
    }

    /// Wiele wersji naraz: (projekt, wersja).
    pub async fn releases_bulk(&self, p: Provider, ids: &[String]) -> Result<Vec<Release>> {
        let mut out = vec![];
        for c in ids.chunks(200) {
            match p {
                Provider::Modrinth => {
                    let u = url::Url::parse_with_params(&format!("{MR}/versions"), [("ids", serde_json::to_string(c)?)])?;
                    let v: Vec<Value> = self.http.json(u.as_str()).await?;
                    out.extend(v.iter().filter_map(mr_release));
                }
                Provider::Curseforge => {
                    let n: Vec<u64> = c.iter().filter_map(|x| x.parse().ok()).collect();
                    let v = self.cf("/mods/files", Some(json!({ "fileIds": n }))).await?;
                    out.extend(v["data"].as_array().into_iter().flatten().map(cf_release));
                }
            }
        }
        Ok(out)
    }

    /// Projekt -> (tytuł, ikona, rodzaj).
    pub async fn project_info(&self, p: Provider, ids: &[String]) -> Result<HashMap<String, (String, Option<String>, Kind)>> {
        let mut out = HashMap::new();
        for c in ids.chunks(200) {
            match p {
                Provider::Modrinth => {
                    let u = url::Url::parse_with_params(&format!("{MR}/projects"), [("ids", serde_json::to_string(c)?)])?;
                    for v in self.http.json::<Vec<Value>>(u.as_str()).await? {
                        let k = match v["project_type"].as_str() {
                            Some("resourcepack") => Kind::Resourcepack,
                            Some("shader") => Kind::Shader,
                            _ => Kind::Mod,
                        };
                        let e = (s(&v["title"]), v["icon_url"].as_str().map(Into::into), k);
                        out.insert(s(&v["slug"]), e.clone());
                        out.insert(s(&v["id"]), e);
                    }
                }
                Provider::Curseforge => {
                    let n: Vec<u64> = c.iter().filter_map(|x| x.parse().ok()).collect();
                    let v = self.cf("/mods", Some(json!({ "modIds": n }))).await?;
                    for m in v["data"].as_array().into_iter().flatten() {
                        let k = match m["classId"].as_u64() {
                            Some(12) => Kind::Resourcepack,
                            Some(6552) => Kind::Shader,
                            _ => Kind::Mod,
                        };
                        out.insert(s(&m["id"]), (s(&m["name"]), m["logo"]["thumbnailUrl"].as_str().map(Into::into), k));
                    }
                }
            }
        }
        Ok(out)
    }

    pub fn index(&self, id: &str) -> Result<Index> {
        let p = self.instance_dir(id)?.join("content.json");
        if p.exists() { util::read_json(&p) } else { Ok(Index::new()) }
    }
    pub fn save_index(&self, id: &str, i: &Index) -> Result<()> {
        util::write_atomic(&self.instance_dir(id)?.join("content.json"), &serde_json::to_vec_pretty(i)?)
    }
    pub fn content_rel(kind: Kind, world: Option<&str>, file: &str) -> Result<String> {
        if file.contains(['/', '\\']) || file.starts_with('.') || file.is_empty() {
            bail!("Zła nazwa pliku");
        }
        Ok(match kind {
            Kind::Mod => format!("mods/{file}"),
            Kind::Resourcepack => format!("resourcepacks/{file}"),
            Kind::Shader => format!("shaderpacks/{file}"),
            Kind::Datapack => {
                let w = world.filter(|w| !w.is_empty() && !w.contains(['/', '\\'])).ok_or_else(|| anyhow!("Wybierz świat dla data packa"))?;
                format!("saves/{w}/datapacks/{file}")
            }
            Kind::Modpack => bail!("Modpack instaluje się jako osobny profil"),
        })
    }

    pub fn has_mod(&self, id: &str, project: &str, prefix: &str) -> Result<bool> {
        Ok(self.content(id)?.iter().any(|i| {
            i.kind == Kind::Mod && (i.source.as_ref().is_some_and(|t| t.project == project) || i.name.to_lowercase().starts_with(prefix))
        }))
    }

    pub fn content(&self, id: &str) -> Result<Vec<Item>> {
        let game = self.game_dir(id)?;
        let idx = self.index(id)?;
        let mut dirs = vec![(Kind::Mod, "mods".to_string()), (Kind::Resourcepack, "resourcepacks".into()), (Kind::Shader, "shaderpacks".into())];
        for w in std::fs::read_dir(game.join("saves")).into_iter().flatten().flatten() {
            dirs.push((Kind::Datapack, format!("saves/{}/datapacks", w.file_name().to_string_lossy())));
        }
        let mut out = vec![];
        for (kind, d) in dirs {
            for e in std::fs::read_dir(game.join(&d)).into_iter().flatten().flatten() {
                let f = e.file_name().to_string_lossy().into_owned();
                let base = f.strip_suffix(".disabled").unwrap_or(&f).to_string();
                let ext = base.rsplit('.').next().unwrap_or("").to_lowercase();
                let dir_ok = kind != Kind::Mod && e.path().is_dir();
                if !(dir_ok || ext == "jar" && matches!(kind, Kind::Mod | Kind::Datapack) || ext == "zip" && kind != Kind::Mod) {
                    continue;
                }
                let path = format!("{d}/{base}");
                out.push(Item { name: base.clone(), kind, enabled: base == f, size: e.metadata()?.len(), source: idx.get(&path).cloned(), path });
            }
        }
        out.sort_by_key(|i| i.source.as_ref().map(|s| s.title.clone()).unwrap_or(i.name.clone()).to_lowercase());
        Ok(out)
    }

    fn check_path(&self, id: &str, path: &str) -> Result<PathBuf> {
        let ok = ["mods/", "resourcepacks/", "shaderpacks/"].iter().any(|p| path.starts_with(p)) || path.starts_with("saves/") && path.contains("/datapacks/");
        if !ok {
            bail!("Niedozwolona ścieżka: {path}");
        }
        util::safe_join(&self.game_dir(id)?, path)
    }
    pub fn toggle_content(&self, id: &str, path: &str, enabled: bool) -> Result<()> {
        let on = self.check_path(id, path)?;
        let off = PathBuf::from(format!("{}.disabled", on.display()));
        let (a, b) = if enabled { (off, on) } else { (on, off) };
        if a.exists() {
            std::fs::rename(a, b)?;
        }
        Ok(())
    }
    pub fn remove_content(&self, id: &str, path: &str) -> Result<()> {
        let on = self.check_path(id, path)?;
        for p in [PathBuf::from(format!("{}.disabled", on.display())), on] {
            if p.is_dir() {
                std::fs::remove_dir_all(p)?;
            } else if p.exists() {
                std::fs::remove_file(p)?;
            }
        }
        let mut i = self.index(id)?;
        i.remove(path);
        self.save_index(id, &i)
    }
    pub fn add_local_content(&self, id: &str, kind: Kind, file: &std::path::Path, world: Option<&str>) -> Result<()> {
        let name = file.file_name().unwrap_or_default().to_string_lossy();
        let to = self.check_path(id, &Self::content_rel(kind, world, &name)?)?;
        std::fs::create_dir_all(to.parent().unwrap())?;
        std::fs::copy(file, to)?;
        Ok(())
    }

    /// Instaluje projekt razem z wymaganymi zależnościami. Zwraca tytuły zainstalowanych.
    pub async fn install_content(&self, id: &str, p: Provider, kind: Kind, project: &str, version: Option<&str>, world: Option<&str>) -> Result<Vec<String>> {
        let inst = self.instance(id)?;
        if kind == Kind::Mod && inst.loader == Loader::Vanilla {
            bail!("Mody wymagają profilu z loaderem, np. Fabric");
        }
        let mut todo = vec![(project.to_string(), version.map(String::from), kind)];
        let mut seen = HashSet::new();
        let mut done = vec![];
        while let Some((proj, ver, kind)) = todo.pop() {
            if !seen.insert(proj.clone()) {
                continue;
            }
            let r = match ver {
                Some(v) => self.release_by_id(p, &proj, &v).await?,
                None => {
                    let l = self.releases(p, kind, &proj, Some(&inst.mc), Some(inst.loader)).await?;
                    let best = l.iter().find(|r| r.channel == "release").or(l.first()).cloned();
                    best.ok_or_else(|| anyhow!("Brak wersji „{proj}” dla {} {}", inst.loader.id(), inst.mc))?
                }
            };
            if !seen.insert(r.project.clone()) && r.project != proj {
                continue;
            }
            let info = self.project_info(p, &[r.project.clone()]).await?.remove(&r.project);
            let (title, icon) = info.map(|i| (i.0, i.1)).unwrap_or((r.name.clone(), None));
            let rel = Self::content_rel(kind, world, &r.filename)?;
            let Some(url) = r.url.clone() else {
                bail!("Autor „{title}” wyłączył pobieranie przez inne programy. Pobierz plik ze strony CurseForge i przeciągnij go do profilu.");
            };
            self.progress(id, format!("Pobieranie: {title}"), done.len() as u64, (done.len() + todo.len() + 1) as u64);
            let path = self.check_path(id, &rel)?;
            self.http.download(&Download::new(url, path, r.sha1.clone(), Some(r.size))).await?;
            let mut idx = self.index(id)?;
            let old: Vec<String> = idx.iter().filter(|(k, t)| **k != rel && t.provider == p && t.project == r.project && t.kind == kind && k.rsplit_once('/').map(|x| x.0) == rel.rsplit_once('/').map(|x| x.0)).map(|(k, _)| k.clone()).collect();
            idx.insert(rel, Tracked { provider: p, kind, project: r.project.clone(), version: r.id.clone(), title: title.clone(), icon, number: r.number.clone() });
            self.save_index(id, &idx)?;
            for o in old {
                self.remove_content(id, &o)?;
            }
            done.push(title);
            if kind == Kind::Mod {
                let have: HashSet<String> = self.index(id)?.values().map(|t| t.project.clone()).collect();
                for d in r.requires.iter().filter(|d| !have.contains(*d)) {
                    // Quilt ma własny odpowiednik Fabric API, ale zwykłe też działa.
                    todo.push((d.clone(), None, Kind::Mod));
                }
            }
        }
        self.progress(id, "Gotowe", 1, 1);
        Ok(done)
    }

    /// Zwraca listę elementów zestawu, których nie ma dla tej wersji.
    pub async fn install_preset(&self, id: &str, preset: &str) -> Result<Vec<String>> {
        let p = PRESETS.iter().find(|p| p.0 == preset).ok_or_else(|| anyhow!("Nieznany zestaw"))?;
        let mut missing = vec![];
        for m in p.3 {
            if let Err(e) = self.install_content(id, Provider::Modrinth, Kind::Mod, m, None, None).await {
                missing.push(format!("{m}: {e:#}"));
            }
        }
        self.progress(id, "Gotowe", 1, 1);
        Ok(missing)
    }

    /// Sprawdza aktualizacje. Rozpoznaje po sumie SHA-1 także pliki dodane ręcznie.
    pub async fn updates(&self, id: &str) -> Result<Vec<Update>> {
        let inst = self.instance(id)?;
        let game = self.game_dir(id)?;
        let mut out = vec![];
        let mut by: HashMap<Kind2, Vec<(Item, String)>> = HashMap::new();
        for i in self.content(id)? {
            if i.source.as_ref().is_some_and(|s| s.provider == Provider::Curseforge) {
                let t = i.source.clone().unwrap();
                if let Ok(l) = self.releases(t.provider, t.kind, &t.project, Some(&inst.mc), Some(inst.loader)).await {
                    if let Some(r) = l.iter().find(|r| r.channel == "release").filter(|r| r.id.parse::<u64>().unwrap_or(0) > t.version.parse().unwrap_or(0)) {
                        out.push(Update { path: i.path, title: t.title, from: t.number, to: r.number.clone(), version: r.id.clone() });
                    }
                }
                continue;
            }
            let p = util::safe_join(&game, &if i.enabled { i.path.clone() } else { format!("{}.disabled", i.path) })?;
            if p.is_file() {
                let h = util::blocking(move || util::sha1_file(&p)).await?;
                by.entry(Kind2(i.kind)).or_default().push((i, h));
            }
        }
        for (k, items) in by {
            let mut body = json!({ "hashes": items.iter().map(|i| &i.1).collect::<Vec<_>>(), "algorithm": "sha1", "game_versions": [inst.mc] });
            let ls = mr_loaders(k.0, inst.loader);
            body["loaders"] = match k.0 {
                Kind::Resourcepack => json!(["minecraft"]),
                Kind::Shader => json!(["iris", "optifine", "canvas", "vanilla"]),
                _ => json!(ls),
            };
            let latest: HashMap<String, Value> = self.http.client.post(format!("{MR}/version_files/update")).json(&body).send().await?.error_for_status()?.json().await?;
            for (i, h) in items {
                let Some(r) = latest.get(&h).and_then(mr_release) else { continue };
                if r.sha1.as_deref() == Some(h.as_str()) {
                    continue;
                }
                // Nie proponuj przejścia z wydania stabilnego na testowe.
                if r.channel != "release" {
                    continue;
                }
                let (title, from) = i.source.as_ref().map(|s| (s.title.clone(), s.number.clone())).unwrap_or((i.name.clone(), i.name.clone()));
                out.push(Update { path: i.path, title, from, to: r.number, version: r.id });
            }
        }
        out.sort_by(|a, b| a.title.cmp(&b.title));
        Ok(out)
    }

    pub async fn apply_update(&self, id: &str, path: &str, version: &str) -> Result<()> {
        let item = self.content(id)?.into_iter().find(|i| i.path == path).ok_or_else(|| anyhow!("Nie ma takiego pliku"))?;
        let p = item.source.as_ref().map(|s| s.provider).unwrap_or(Provider::Modrinth);
        let project = item.source.as_ref().map(|s| s.project.clone()).unwrap_or_default();
        let world = path.strip_prefix("saves/").and_then(|x| x.split('/').next()).map(String::from);
        let r = self.release_by_id(p, &project, version).await?;
        self.install_content(id, p, item.kind, &r.project, Some(version), world.as_deref()).await?;
        let new = Self::content_rel(item.kind, world.as_deref(), &r.filename)?;
        if new != path {
            self.remove_content(id, path)?;
        }
        if !item.enabled {
            self.toggle_content(id, &new, false)?;
        }
        Ok(())
    }
}

#[derive(PartialEq, Eq)]
struct Kind2(Kind);
impl std::hash::Hash for Kind2 {
    fn hash<H: std::hash::Hasher>(&self, h: &mut H) {
        (self.0 as u8).hash(h)
    }
}

//! Modpacki: Modrinth (.mrpack) i CurseForge (.zip).
use crate::{
    content::{Kind, Provider, Tracked},
    instance::Instance,
    loader::Loader,
    net::Download,
    *,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::Write;
use std::path::Path;

const HOSTS: &[&str] = &["cdn.modrinth.com", "github.com", "raw.githubusercontent.com", "gitlab.com"];

#[derive(Serialize)]
pub struct Installed {
    pub instance: Instance,
    /// Pliki, których nie wolno pobrać automatycznie.
    pub manual: Vec<String>,
}

#[derive(Deserialize)]
struct MrIndex {
    name: String,
    files: Vec<MrFile>,
    dependencies: HashMap<String, String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MrFile {
    path: String,
    hashes: HashMap<String, String>,
    #[serde(default)]
    env: HashMap<String, String>,
    downloads: Vec<String>,
    #[serde(default)]
    file_size: Option<u64>,
}

fn allowed_url(u: &str) -> bool {
    url::Url::parse(u).is_ok_and(|u| u.scheme() == "https" && u.host_str().is_some_and(|h| HOSTS.contains(&h)))
}

/// Id wersji Modrinth z adresu cdn.modrinth.com/data/{projekt}/versions/{wersja}/plik.
fn mr_ids(u: &str) -> Option<(String, String)> {
    let u = url::Url::parse(u).ok()?;
    let p: Vec<_> = u.path_segments()?.collect();
    (u.host_str() == Some("cdn.modrinth.com") && p.len() == 5 && p[0] == "data" && p[2] == "versions").then(|| (p[1].into(), p[3].into()))
}

impl Core {
    pub async fn install_modpack(&self, p: Provider, project: &str, version: Option<&str>) -> Result<Installed> {
        let l = self.releases(p, Kind::Modpack, project, None, None).await?;
        let r = match version {
            Some(v) => l.iter().find(|r| r.id == v),
            None => l.iter().find(|r| r.channel == "release").or(l.first()),
        }
        .ok_or_else(|| anyhow!("Modpack nie ma wydań"))?;
        let url = r.url.clone().ok_or_else(|| anyhow!("Autor modpacka wyłączył pobieranie przez inne programy"))?;
        self.progress("modpack", format!("Pobieranie: {}", r.name), 0, 1);
        let f = self.dir("cache").join(format!("pack-{:08x}.zip", rand::random::<u32>()));
        self.http.download(&Download::new(url, f.clone(), r.sha1.clone(), Some(r.size))).await?;
        let res = self.install_pack_file(&f).await;
        let _ = std::fs::remove_file(&f);
        res
    }

    pub async fn install_pack_file(&self, f: &Path) -> Result<Installed> {
        let r = if let Ok(b) = util::zip_read(f, "modrinth.index.json") {
            self.install_mrpack(f, serde_json::from_slice(&b)?).await
        } else if let Ok(b) = util::zip_read(f, "manifest.json") {
            self.install_cf_pack(f, serde_json::from_slice(&b)?).await
        } else {
            bail!("To nie jest modpack Modrinth ani CurseForge")
        };
        self.progress("modpack", "Gotowe", 1, 1);
        r
    }

    /// Oznaczamy pochodzenie, żeby launcher pokazał profil wśród modpacków.
    async fn create_pack_instance(&self, name: &str, mc: &str, loader: Loader, version: Option<String>) -> Result<instance::Instance> {
        let mut i = self.create_instance(name, mc, loader, version).await?;
        i.source = Some("modpack".into());
        self.save_instance(&i)?;
        Ok(i)
    }

    async fn install_mrpack(&self, f: &Path, ix: MrIndex) -> Result<Installed> {
        let mc = ix.dependencies.get("minecraft").ok_or_else(|| anyhow!("Modpack bez wersji gry"))?;
        let (loader, lv) = [("fabric-loader", Loader::Fabric), ("quilt-loader", Loader::Quilt), ("forge", Loader::Forge), ("neoforge", Loader::Neoforge)]
            .iter()
            .find_map(|(k, l)| ix.dependencies.get(*k).map(|v| (*l, Some(v.clone()))))
            .unwrap_or((Loader::Vanilla, None));
        let inst = self.create_pack_instance(&ix.name, mc, loader, lv).await?;
        let r = async {
            let game = self.game_dir(&inst.id)?;
            let mut list = vec![];
            let mut ids = vec![];
            for x in ix.files.iter().filter(|x| x.env.get("client").map(String::as_str) != Some("unsupported")) {
                let urls: Vec<_> = x.downloads.iter().filter(|u| allowed_url(u)).cloned().collect();
                if urls.is_empty() {
                    bail!("Plik {} pochodzi z niedozwolonego adresu", x.path);
                }
                if let Some((p, v)) = urls.iter().find_map(|u| mr_ids(u)) {
                    ids.push((x.path.clone(), p, v));
                }
                list.push(Download { urls, path: util::safe_join(&game, &x.path)?, sha1: x.hashes.get("sha1").cloned(), size: x.file_size });
            }
            self.download_all("modpack", "Mody z paczki", list).await?;
            let (z, g) = (f.to_path_buf(), game.clone());
            util::blocking(move || {
                util::unzip_prefix(&z, "overrides/", &g)?;
                util::unzip_prefix(&z, "client-overrides/", &g)
            })
            .await?;
            self.track_modrinth(&inst.id, ids).await
        }
        .await;
        self.finish(inst, r, vec![]).await
    }

    async fn track_modrinth(&self, id: &str, ids: Vec<(String, String, String)>) -> Result<()> {
        let mut idx = self.index(id)?;
        // Tytuły i ikony są dodatkiem: ich brak nie psuje instalacji.
        let info = self.project_info(Provider::Modrinth, &ids.iter().map(|i| i.1.clone()).collect::<Vec<_>>()).await.unwrap_or_default();
        for (path, project, version) in ids {
            let kind = match path.split('/').next() {
                Some("mods") => Kind::Mod,
                Some("resourcepacks") => Kind::Resourcepack,
                Some("shaderpacks") => Kind::Shader,
                _ => continue,
            };
            let (title, icon) = info.get(&project).map(|i| (i.0.clone(), i.1.clone())).unwrap_or((path.clone(), None));
            idx.insert(path, Tracked { provider: Provider::Modrinth, kind, project, version, title, icon, number: String::new() });
        }
        self.save_index(id, &idx)
    }

    async fn install_cf_pack(&self, f: &Path, m: Value) -> Result<Installed> {
        let mc = m["minecraft"]["version"].as_str().ok_or_else(|| anyhow!("Modpack bez wersji gry"))?;
        let ml = m["minecraft"]["modLoaders"].as_array().into_iter().flatten().find(|l| l["primary"] != false).and_then(|l| l["id"].as_str()).unwrap_or("");
        let (loader, lv) = import::parse_loader(ml, mc);
        let inst = self.create_pack_instance(m["name"].as_str().unwrap_or("Modpack"), mc, loader, lv).await?;
        let mut manual = vec![];
        let r = async {
            let ids: Vec<String> = m["files"].as_array().into_iter().flatten().map(|x| x["fileID"].to_string()).collect();
            if !ids.is_empty() {
                let rel = self.releases_bulk(Provider::Curseforge, &ids).await?;
                self.place_releases(&inst.id, Provider::Curseforge, rel, &mut manual).await?;
            }
            let o = format!("{}/", m["overrides"].as_str().unwrap_or("overrides").trim_end_matches('/'));
            let (z, g) = (f.to_path_buf(), self.game_dir(&inst.id)?);
            util::blocking(move || util::unzip_prefix(&z, &o, &g)).await
        }
        .await;
        self.finish(inst, r, manual).await
    }

    /// Pobiera wskazane wydania do właściwych katalogów i zapisuje ich pochodzenie.
    pub async fn place_releases(&self, id: &str, p: Provider, rel: Vec<content::Release>, manual: &mut Vec<String>) -> Result<()> {
        let info = self.project_info(p, &rel.iter().map(|r| r.project.clone()).collect::<Vec<_>>()).await?;
        let game = self.game_dir(id)?;
        let mut idx = self.index(id)?;
        let mut list = vec![];
        for r in rel {
            let (title, icon, kind) = info.get(&r.project).cloned().unwrap_or((r.name.clone(), None, Kind::Mod));
            let Some(url) = r.url.clone() else {
                manual.push(format!("{title} ({})", r.filename));
                continue;
            };
            let path = Core::content_rel(kind, None, &r.filename)?;
            list.push(Download::new(url, util::safe_join(&game, &path)?, r.sha1.clone(), Some(r.size)));
            idx.insert(path, Tracked { provider: p, kind, project: r.project, version: r.id, title, icon, number: r.number });
        }
        self.download_all("modpack", "Pliki", list).await?;
        self.save_index(id, &idx)
    }

    async fn finish(&self, inst: Instance, r: Result<()>, manual: Vec<String>) -> Result<Installed> {
        if let Err(e) = r {
            let _ = self.delete_instance(&inst.id).await;
            return Err(e);
        }
        Ok(Installed { instance: inst, manual })
    }

    /// Tworzy .mrpack. Pliki z Modrinth są odnośnikami, a reszta trafia do `overrides`.
    pub async fn export_mrpack(&self, id: &str, version: &str, out: &Path) -> Result<()> {
        let inst = self.instance(id)?;
        let game = self.game_dir(id)?;
        let idx = self.index(id)?;
        let items = self.content(id)?;
        let mut linked = HashMap::new();
        let ids: Vec<String> = idx.values().filter(|t| t.provider == Provider::Modrinth).map(|t| t.version.clone()).collect();
        for r in self.releases_bulk(Provider::Modrinth, &ids).await? {
            linked.insert(r.id.clone(), r);
        }
        let mut files = vec![];
        let mut local = vec![];
        for i in items.iter().filter(|i| i.enabled && i.kind != Kind::Datapack && i.name != "lisek-hud.jar") {
            let p = util::safe_join(&game, &i.path)?;
            let r = i.source.as_ref().filter(|s| s.provider == Provider::Modrinth).and_then(|s| linked.get(&s.version));
            match r {
                Some(r) if p.is_file() && r.sha1.as_deref() == Some(&util::sha1_file(&p)?) => files.push(json!({
                    "path": i.path, "hashes": {"sha1": r.sha1, "sha512": util::sha512_file(&p)?},
                    "env": {"client":"required","server":"required"}, "downloads": [r.url], "fileSize": r.size })),
                _ => local.push(i.path.clone()),
            }
        }
        for extra in ["config", "options.txt"] {
            local.push(extra.into());
        }
        let mut deps = json!({"minecraft": inst.mc});
        let k = match inst.loader {
            Loader::Vanilla => None,
            Loader::Fabric => Some("fabric-loader"),
            Loader::Quilt => Some("quilt-loader"),
            Loader::Forge => Some("forge"),
            Loader::Neoforge => Some("neoforge"),
        };
        if let Some(k) = k {
            deps[k] = json!(inst.loader_version);
        }
        let index = json!({"formatVersion":1,"game":"minecraft","versionId":version,"name":inst.name,"files":files,"dependencies":deps});
        let out = out.to_path_buf();
        util::blocking(move || {
            let mut z = zip::ZipWriter::new(std::fs::File::create(&out)?);
            let o = zip::write::SimpleFileOptions::default();
            z.start_file("modrinth.index.json", o)?;
            z.write_all(&serde_json::to_vec_pretty(&index)?)?;
            for l in local {
                for e in walkdir::WalkDir::new(game.join(&l)).into_iter().flatten().filter(|e| e.file_type().is_file()) {
                    let rel = e.path().strip_prefix(&game)?.to_string_lossy().replace('\\', "/");
                    z.start_file(format!("overrides/{rel}"), o)?;
                    std::io::copy(&mut std::fs::File::open(e.path())?, &mut z)?;
                }
            }
            z.finish()?;
            Ok(())
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn urls() {
        assert!(allowed_url("https://cdn.modrinth.com/data/a/versions/b/c.jar"));
        assert!(!allowed_url("http://cdn.modrinth.com/a"));
        assert!(!allowed_url("https://cdn.modrinth.com.evil.io/a"));
        assert_eq!(mr_ids("https://cdn.modrinth.com/data/AA/versions/BB/c.jar"), Some(("AA".into(), "BB".into())));
    }
}

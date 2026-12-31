use crate::*;
use std::io::Write;
use std::path::Path;

#[derive(Serialize)]
pub struct World {
    pub folder: String,
    pub size: u64,
    pub modified: i64,
}
#[derive(Serialize)]
pub struct Backup {
    pub file: String,
    pub world: String,
    pub size: u64,
    pub created: i64,
}

fn zip_dir(src: &Path, out: &Path) -> Result<()> {
    let tmp = out.with_extension("part");
    let r = (|| {
        let mut z = zip::ZipWriter::new(std::fs::File::create(&tmp)?);
        let o = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).large_file(true);
        for e in walkdir::WalkDir::new(src) {
            let e = e?;
            let rel = e.path().strip_prefix(src)?.to_string_lossy().replace('\\', "/");
            // session.lock bywa zablokowany przez grę i nie jest potrzebny.
            if rel.is_empty() || rel == "session.lock" {
                continue;
            }
            if e.file_type().is_dir() {
                z.add_directory(rel, o)?;
            } else if e.file_type().is_file() {
                z.start_file(rel, o)?;
                std::io::copy(&mut std::fs::File::open(e.path())?, &mut z)?;
            }
        }
        z.finish()?.flush()?;
        std::fs::rename(&tmp, out)?;
        Ok(())
    })();
    if r.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    r
}

impl Core {
    fn backup_dir(&self, id: &str) -> Result<PathBuf> {
        util::safe_name(&self.dir("backups"), id)
    }
    pub fn worlds(&self, id: &str) -> Result<Vec<World>> {
        let mut v = vec![];
        for e in std::fs::read_dir(self.game_dir(id)?.join("saves")).into_iter().flatten().flatten() {
            if !e.path().join("level.dat").exists() {
                continue;
            }
            let size = walkdir::WalkDir::new(e.path()).into_iter().flatten().filter_map(|f| f.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).sum();
            let m = e.path().join("level.dat").metadata()?.modified()?.duration_since(std::time::UNIX_EPOCH)?.as_secs() as i64;
            v.push(World { folder: e.file_name().to_string_lossy().into_owned(), size, modified: m });
        }
        v.sort_by_key(|w| std::cmp::Reverse(w.modified));
        Ok(v)
    }
    pub fn backups(&self, id: &str) -> Result<Vec<Backup>> {
        let mut v = vec![];
        for e in std::fs::read_dir(self.backup_dir(id)?).into_iter().flatten().flatten() {
            let file = e.file_name().to_string_lossy().into_owned();
            let Some((world, ts)) = file.strip_suffix(".zip").and_then(|f| f.rsplit_once("__")) else { continue };
            let created = chrono::NaiveDateTime::parse_from_str(ts.get(..15).unwrap_or(ts), "%Y%m%d-%H%M%S").map(|t| t.and_utc().timestamp()).unwrap_or(0);
            v.push(Backup { world: world.into(), size: e.metadata()?.len(), created, file: file.clone() });
        }
        v.sort_by_key(|b| std::cmp::Reverse(b.created));
        Ok(v)
    }
    pub async fn backup_world(&self, id: &str, world: &str) -> Result<String> {
        let src = util::safe_name(&self.game_dir(id)?.join("saves"), world)?;
        if !src.join("level.dat").exists() {
            bail!("Nie ma takiego świata");
        }
        let dir = self.backup_dir(id)?;
        std::fs::create_dir_all(&dir)?;
        let file = format!("{world}__{}-{:04x}.zip", chrono::Utc::now().format("%Y%m%d-%H%M%S"), rand::random::<u16>());
        let out = util::safe_name(&dir, &file)?;
        util::blocking(move || zip_dir(&src, &out)).await?;
        Ok(file)
    }
    pub async fn backup_all(&self, id: &str) -> Result<()> {
        for w in self.worlds(id)? {
            self.backup_world(id, &w.folder).await?;
        }
        Ok(())
    }
    /// Przywraca świat. Obecny stan najpierw sam trafia do kopii, więc nic nie ginie.
    pub async fn restore_backup(&self, id: &str, file: &str) -> Result<()> {
        if self.running.lock().await.contains_key(id) {
            bail!("Najpierw zamknij grę");
        }
        let zip = util::safe_name(&self.backup_dir(id)?, file)?;
        let world = file.rsplit_once("__").ok_or_else(|| anyhow!("Zła nazwa kopii"))?.0.to_string();
        let saves = self.game_dir(id)?.join("saves");
        let dst = util::safe_name(&saves, &world)?;
        let tmp = saves.join(format!(".restore-{:08x}", rand::random::<u32>()));
        let (z, t) = (zip.clone(), tmp.clone());
        let r = util::blocking(move || util::unzip_prefix(&z, "", &t)).await;
        if r.is_err() || !tmp.join("level.dat").exists() {
            let _ = std::fs::remove_dir_all(&tmp);
            r?;
            bail!("Kopia jest uszkodzona");
        }
        if dst.exists() {
            self.backup_world(id, &world).await?;
            std::fs::remove_dir_all(&dst)?;
        }
        std::fs::rename(&tmp, &dst)?;
        Ok(())
    }
    pub fn delete_backup(&self, id: &str, file: &str) -> Result<()> {
        Ok(std::fs::remove_file(util::safe_name(&self.backup_dir(id)?, file)?)?)
    }
}

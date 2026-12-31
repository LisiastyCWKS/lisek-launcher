//! Kopiowanie wybranych ustawień i paczek między profilami.
use crate::*;

/// Dozwolone elementy: nazwa w UI i ścieżka w katalogu gry.
const ITEMS: &[(&str, &str)] = &[
    ("options", "options.txt"),
    ("servers", "servers.dat"),
    ("config", "config"),
    ("resourcepacks", "resourcepacks"),
    ("shaderpacks", "shaderpacks"),
];

impl Core {
    pub async fn sync_instances(&self, from: &str, to: &[String], items: &[String]) -> Result<u64> {
        let src = self.game_dir(from)?;
        self.instance(from)?;
        let mut n = 0;
        for t in to.iter().filter(|t| *t != from) {
            self.instance(t)?;
            if self.running.lock().await.contains_key(t) {
                bail!("Najpierw zamknij grę w profilu docelowym");
            }
            let dst = self.game_dir(t)?;
            let keep = self.instance_dir(t)?.join("sync-backup").join(chrono::Utc::now().format("%Y%m%d-%H%M%S").to_string());
            for i in items {
                let (_, rel) = ITEMS.iter().find(|x| x.0 == i).ok_or_else(|| anyhow!("Nieznany element: {i}"))?;
                let (a, b, k) = (src.join(rel), dst.join(rel), keep.join(rel));
                if !a.exists() {
                    continue;
                }
                n += util::blocking(move || {
                    // Nadpisywane pliki ustawień zostają w sync-backup.
                    for e in walkdir::WalkDir::new(&a).into_iter().flatten().filter(|e| e.file_type().is_file()) {
                        let r = e.path().strip_prefix(&a)?;
                        let old = if r.as_os_str().is_empty() { b.clone() } else { b.join(r) };
                        let small = old.metadata().is_ok_and(|m| m.len() < 4 << 20);
                        if small {
                            let to = if r.as_os_str().is_empty() { k.clone() } else { k.join(r) };
                            std::fs::create_dir_all(to.parent().unwrap())?;
                            std::fs::copy(&old, &to)?;
                        }
                    }
                    if a.is_file() {
                        std::fs::create_dir_all(b.parent().unwrap())?;
                        std::fs::copy(&a, &b)?;
                        return Ok(1);
                    }
                    util::copy_dir(&a, &b)
                })
                .await?;
            }
        }
        Ok(n)
    }
}

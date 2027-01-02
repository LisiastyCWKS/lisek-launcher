//! Zrzuty ekranu z folderu gry.
use crate::*;
use base64::{engine::general_purpose::STANDARD, Engine};

#[derive(Debug, Clone, Serialize)]
pub struct Shot {
    pub name: String,
    pub size: u64,
    pub modified: i64,
}
/// Większych plików gra nie tworzy, a podgląd trzyma obraz w pamięci.
const MAX: u64 = 40 << 20;

fn valid(name: &str) -> bool {
    let n = name.to_lowercase();
    !name.contains(['/', '\\']) && [".png", ".jpg", ".jpeg"].iter().any(|x| n.ends_with(x))
}

impl Core {
    pub fn screenshots(&self, id: &str) -> Result<Vec<Shot>> {
        let mut v = vec![];
        for e in std::fs::read_dir(self.game_dir(id)?.join("screenshots")).into_iter().flatten().flatten() {
            let (name, m) = (e.file_name().to_string_lossy().into_owned(), e.metadata()?);
            if !m.is_file() || !valid(&name) {
                continue;
            }
            let modified = m.modified()?.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs() as i64;
            v.push(Shot { name, size: m.len(), modified });
        }
        v.sort_by(|a, b| (b.modified, &b.name).cmp(&(a.modified, &a.name)));
        Ok(v)
    }
    fn shot_path(&self, id: &str, name: &str) -> Result<PathBuf> {
        if !valid(name) {
            bail!("To nie jest zrzut ekranu");
        }
        util::safe_join(&self.game_dir(id)?.join("screenshots"), name)
    }
    /// Obraz jako `data:`, żeby okno nie potrzebowało dostępu do dysku.
    pub fn screenshot(&self, id: &str, name: &str) -> Result<String> {
        let p = self.shot_path(id, name)?;
        if std::fs::metadata(&p)?.len() > MAX {
            bail!("Plik jest za duży na podgląd");
        }
        let kind = if name.to_lowercase().ends_with(".png") { "png" } else { "jpeg" };
        Ok(format!("data:image/{kind};base64,{}", STANDARD.encode(std::fs::read(p)?)))
    }
    pub fn delete_screenshot(&self, id: &str, name: &str) -> Result<()> {
        Ok(std::fs::remove_file(self.shot_path(id, name)?)?)
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn accepts_only_images_from_the_folder() {
        assert!(super::valid("2026-12-31_04.30.11.png") && super::valid("a.JPG"));
        assert!(!super::valid("../options.txt") && !super::valid("../a.png") && !super::valid("x\\a.png") && !super::valid("a.exe"));
    }
}

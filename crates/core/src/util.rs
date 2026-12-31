use crate::*;
use sha1::Digest;
use std::io::Read;
use std::path::{Component, Path};

/// Łączy ścieżkę z archiwum lub manifestu z katalogiem bazowym i odrzuca próby wyjścia poza niego.
pub fn safe_join(base: &Path, rel: &str) -> Result<PathBuf> {
    let rel = rel.replace('\\', "/");
    let mut out = base.to_path_buf();
    for c in Path::new(&rel).components() {
        match c {
            Component::Normal(p) => {
                if p.to_string_lossy().contains(':') {
                    bail!("Niedozwolona ścieżka: {rel}");
                }
                out.push(p)
            }
            Component::CurDir => {}
            _ => bail!("Niedozwolona ścieżka: {rel}"),
        }
    }
    if out == base {
        bail!("Pusta ścieżka");
    }
    Ok(out)
}

/// Pojedyncza nazwa pliku lub katalogu, bez separatorów.
pub fn safe_name(base: &Path, name: &str) -> Result<PathBuf> {
    if name.contains(['/', '\\']) {
        bail!("Niedozwolona nazwa: {name}");
    }
    safe_join(base, name)
}

pub fn slug(name: &str) -> String {
    let s: String = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let s = s.split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-");
    let s: String = s.chars().take(40).collect();
    if s.is_empty() { "profil".into() } else { s }
}

pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

pub fn sha1_file(p: &Path) -> Result<String> {
    hash_file::<sha1::Sha1>(p)
}
pub fn sha512_file(p: &Path) -> Result<String> {
    hash_file::<sha2::Sha512>(p)
}
fn hash_file<D: Digest>(p: &Path) -> Result<String> {
    let mut f = std::fs::File::open(p)?;
    let mut h = D::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(hex(&h.finalize()))
}

/// Zapis przez plik tymczasowy, żeby awaria w trakcie nie zostawiła uszkodzonego pliku.
pub fn write_atomic(p: &Path, data: &[u8]) -> Result<()> {
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d)?;
    }
    let tmp = p.with_extension(format!("tmp{:08x}", rand::random::<u32>()));
    std::fs::write(&tmp, data)?;
    std::fs::rename(&tmp, p).with_context(|| format!("Nie można zapisać {}", p.display()))
}

pub fn read_json<T: serde::de::DeserializeOwned>(p: &Path) -> Result<T> {
    let b = std::fs::read(p).with_context(|| format!("Nie można odczytać {}", p.display()))?;
    serde_json::from_slice(&b).with_context(|| format!("Uszkodzony plik {}", p.display()))
}

pub fn copy_dir(src: &Path, dst: &Path) -> Result<u64> {
    let mut n = 0;
    for e in walkdir::WalkDir::new(src) {
        let e = e?;
        let to = dst.join(e.path().strip_prefix(src)?);
        if e.file_type().is_dir() {
            std::fs::create_dir_all(&to)?;
        } else if e.file_type().is_file() {
            if let Some(p) = to.parent() {
                std::fs::create_dir_all(p)?;
            }
            std::fs::copy(e.path(), &to)?;
            n += 1;
        }
    }
    Ok(n)
}

/// Rozpakowuje z zipa wpisy zaczynające się od `prefix` (prefiks jest obcinany).
pub fn unzip_prefix(zip: &Path, prefix: &str, dst: &Path) -> Result<()> {
    let mut z = zip::ZipArchive::new(std::fs::File::open(zip)?)?;
    for i in 0..z.len() {
        let mut f = z.by_index(i)?;
        let name = f.name().replace('\\', "/");
        let Some(rel) = name.strip_prefix(prefix) else { continue };
        if rel.is_empty() || f.is_dir() {
            continue;
        }
        let to = safe_join(dst, rel)?;
        if let Some(p) = to.parent() {
            std::fs::create_dir_all(p)?;
        }
        std::io::copy(&mut f, &mut std::fs::File::create(&to)?)?;
    }
    Ok(())
}

pub fn zip_read(zip: &Path, name: &str) -> Result<Vec<u8>> {
    let mut z = zip::ZipArchive::new(std::fs::File::open(zip)?)?;
    let mut f = z.by_name(name.trim_start_matches('/')).with_context(|| format!("Brak {name} w archiwum"))?;
    let mut v = vec![];
    f.read_to_end(&mut v)?;
    Ok(v)
}

pub async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tokio::task::spawn_blocking(f).await?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blocks_traversal() {
        let b = Path::new("base");
        for bad in ["../x", "a/../../x", "/etc/x", "C:/x", "..\\x", "C:\\x", "a:b", ""] {
            assert!(safe_join(b, bad).is_err(), "{bad}");
        }
        assert!(safe_join(b, "config/a.json").is_ok());
        assert!(safe_name(b, "a/b").is_err());
        assert_eq!(slug("Mój  Świat 1.21!"), "m-j-wiat-1-21");
    }
}

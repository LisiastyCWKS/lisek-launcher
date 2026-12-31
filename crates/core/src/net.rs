use crate::*;
use futures_util::StreamExt;
use serde::de::DeserializeOwned;
use sha1::Digest;
use std::path::Path;
use tokio::io::AsyncWriteExt;

#[derive(Clone)]
pub struct Http {
    pub client: reqwest::Client,
    cache: PathBuf,
}

#[derive(Debug, Clone, Default)]
pub struct Download {
    /// Adresy próbowane po kolei.
    pub urls: Vec<String>,
    pub path: PathBuf,
    pub sha1: Option<String>,
    pub size: Option<u64>,
}

impl Download {
    pub fn new(url: impl Into<String>, path: PathBuf, sha1: Option<String>, size: Option<u64>) -> Self {
        Self { urls: vec![url.into()], path, sha1: sha1.filter(|s| !s.is_empty()), size }
    }
    fn present(&self) -> bool {
        match std::fs::metadata(&self.path) {
            Ok(m) => self.size.map_or(m.len() > 0, |s| s == m.len()),
            Err(_) => false,
        }
    }
}

impl Http {
    pub fn new(cache: PathBuf) -> Result<Self> {
        let client = reqwest::Client::builder()
            .user_agent(concat!("LisekLauncher/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(std::time::Duration::from_secs(10))
            .read_timeout(std::time::Duration::from_secs(30))
            .build()?;
        Ok(Self { client, cache })
    }

    pub async fn json<T: DeserializeOwned>(&self, url: &str) -> Result<T> {
        let r = self.client.get(url).send().await?.error_for_status()?;
        Ok(r.json().await?)
    }

    /// Najpierw sieć, a przy braku połączenia ostatnia zapisana odpowiedź (tryb offline).
    pub async fn json_cached<T: DeserializeOwned>(&self, url: &str) -> Result<T> {
        let file = self.cache.join(util::hex(&sha1::Sha1::digest(url.as_bytes())) + ".json");
        let net = async {
            let b = self.client.get(url).send().await?.error_for_status()?.bytes().await?;
            Ok::<_, reqwest::Error>(b)
        }
        .await;
        match net {
            Ok(b) => {
                let v = serde_json::from_slice(&b).with_context(|| format!("Zła odpowiedź: {url}"))?;
                let _ = util::write_atomic(&file, &b);
                Ok(v)
            }
            Err(e) => match std::fs::read(&file) {
                Ok(b) => Ok(serde_json::from_slice(&b)?),
                Err(_) => Err(anyhow!(e).context(format!("Brak połączenia i brak kopii w pamięci podręcznej: {url}"))),
            },
        }
    }

    pub async fn download(&self, d: &Download) -> Result<()> {
        if d.present() {
            return Ok(());
        }
        if let Some(p) = d.path.parent() {
            tokio::fs::create_dir_all(p).await?;
        }
        let mut last = anyhow!("Brak adresu pobierania dla {}", d.path.display());
        for attempt in 0..3u32 {
            for url in &d.urls {
                match self.try_download(url, d).await {
                    Ok(()) => return Ok(()),
                    Err(e) => last = e.context(format!("Pobieranie {url}")),
                }
            }
            tokio::time::sleep(std::time::Duration::from_millis(400 << attempt)).await;
        }
        Err(last)
    }

    async fn try_download(&self, url: &str, d: &Download) -> Result<()> {
        let r = self.client.get(url).send().await?.error_for_status()?;
        let mut name = d.path.file_name().unwrap_or_default().to_os_string();
        name.push(format!(".{:08x}.part", rand::random::<u32>()));
        let tmp = d.path.with_file_name(name);
        let res = async {
            let mut f = tokio::fs::File::create(&tmp).await?;
            let mut h = sha1::Sha1::new();
            let mut s = r.bytes_stream();
            while let Some(chunk) = s.next().await {
                let chunk = chunk?;
                h.update(&chunk);
                f.write_all(&chunk).await?;
            }
            f.flush().await?;
            drop(f);
            if let Some(want) = &d.sha1 {
                let got = util::hex(&h.finalize());
                if !got.eq_ignore_ascii_case(want) {
                    bail!("Suma kontrolna się nie zgadza");
                }
            }
            tokio::fs::rename(&tmp, &d.path).await?;
            Ok(())
        }
        .await;
        if res.is_err() {
            let _ = tokio::fs::remove_file(&tmp).await;
        }
        res
    }
}

impl Core {
    pub async fn download_all(&self, task: &str, stage: &str, list: Vec<Download>) -> Result<()> {
        let mut list: Vec<_> = list.into_iter().filter(|d| !d.present()).collect();
        list.sort_by(|a, b| a.path.cmp(&b.path));
        list.dedup_by(|a, b| a.path == b.path);
        let total = list.len() as u64;
        if total == 0 {
            return Ok(());
        }
        self.progress(task, stage, 0, total);
        let mut s = futures_util::stream::iter(list.into_iter().map(|d| {
            let http = self.http.clone();
            async move { http.download(&d).await }
        }))
            .buffer_unordered(24);
        let mut done = 0;
        while let Some(r) = s.next().await {
            r?;
            done += 1;
            if done % 8 == 0 || done == total || total < 50 {
                self.progress(task, stage, done, total);
            }
        }
        Ok(())
    }
}

pub fn exists(p: &Path) -> bool {
    p.metadata().map(|m| m.len() > 0).unwrap_or(false)
}

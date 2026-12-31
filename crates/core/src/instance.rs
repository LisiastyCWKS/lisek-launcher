use crate::{loader::Loader, *};
use serde::Deserialize;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Instance {
    pub id: String,
    pub name: String,
    pub mc: String,
    pub loader: Loader,
    pub loader_version: String,
    /// `None` oznacza wartość z ustawień globalnych.
    pub memory_mb: Option<u32>,
    pub jvm_args: Option<String>,
    pub java_path: Option<String>,
    pub icon: Option<String>,
    pub created: i64,
    pub last_played: Option<i64>,
    pub play_seconds: u64,
    pub backup_on_launch: bool,
    pub source: Option<String>,
}
impl Default for Instance {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            mc: String::new(),
            loader: Loader::Vanilla,
            loader_version: String::new(),
            memory_mb: None,
            jvm_args: None,
            java_path: None,
            icon: None,
            created: 0,
            last_played: None,
            play_seconds: 0,
            backup_on_launch: false,
            source: None,
        }
    }
}

impl Core {
    pub fn instance_dir(&self, id: &str) -> Result<PathBuf> {
        util::safe_name(&self.dir("instances"), id)
    }
    pub fn game_dir(&self, id: &str) -> Result<PathBuf> {
        Ok(self.instance_dir(id)?.join("minecraft"))
    }
    pub fn instances(&self) -> Result<Vec<Instance>> {
        let mut v: Vec<Instance> = std::fs::read_dir(self.dir("instances"))?
            .flatten()
            .filter(|e| !bisect::is_test(&e.file_name().to_string_lossy()))
            .filter_map(|e| util::read_json(&e.path().join("instance.json")).ok())
            .collect();
        v.sort_by_key(|i| std::cmp::Reverse(i.last_played.unwrap_or(i.created)));
        Ok(v)
    }
    pub fn instance(&self, id: &str) -> Result<Instance> {
        util::read_json(&self.instance_dir(id)?.join("instance.json"))
    }
    pub fn save_instance(&self, i: &Instance) -> Result<()> {
        util::write_atomic(&self.instance_dir(&i.id)?.join("instance.json"), &serde_json::to_vec_pretty(i)?)
    }
    pub async fn create_instance(&self, name: &str, mc: &str, loader: Loader, lv: Option<String>) -> Result<Instance> {
        let name = name.trim();
        if name.is_empty() {
            bail!("Podaj nazwę profilu");
        }
        let loader_version = match (loader, lv.filter(|v| !v.is_empty())) {
            (Loader::Vanilla, _) => String::new(),
            (_, Some(v)) => v,
            _ => self.best_loader(loader, mc).await?,
        };
        let base = util::slug(name);
        let mut id = base.clone();
        let mut n = 2;
        while self.instance_dir(&id)?.exists() {
            id = format!("{base}-{n}");
            n += 1;
        }
        let i = Instance {
            id: id.clone(),
            name: name.into(),
            mc: mc.into(),
            loader,
            loader_version,
            created: chrono::Utc::now().timestamp(),
            ..Default::default()
        };
        std::fs::create_dir_all(self.game_dir(&id)?)?;
        self.save_instance(&i)?;
        Ok(i)
    }
    pub async fn delete_instance(&self, id: &str) -> Result<()> {
        if self.running.lock().await.contains_key(id) {
            bail!("Najpierw zamknij grę");
        }
        self.instance(id)?;
        self.bisect_end(id, None).await?;
        let _ = self.forget_official(id);
        std::fs::remove_dir_all(self.instance_dir(id)?)?;
        Ok(())
    }
    pub async fn duplicate_instance(&self, id: &str) -> Result<Instance> {
        let src = self.instance(id)?;
        let mut n = self.create_instance(&format!("{} (kopia)", src.name), &src.mc, src.loader, Some(src.loader_version.clone())).await?;
        let (a, b) = (self.game_dir(id)?, self.game_dir(&n.id)?);
        util::blocking(move || util::copy_dir(&a, &b)).await?;
        let idx = self.instance_dir(id)?.join("content.json");
        if idx.exists() {
            std::fs::copy(idx, self.instance_dir(&n.id)?.join("content.json"))?;
        }
        n.memory_mb = src.memory_mb;
        n.jvm_args = src.jvm_args;
        n.java_path = src.java_path;
        n.icon = src.icon;
        self.save_instance(&n)?;
        Ok(n)
    }
}

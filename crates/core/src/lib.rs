//! Rdzeń Lisek Launchera. Nie zależy od Tauri, więc da się go testować i używać z CLI.
pub mod auth;
pub mod backup;
pub mod bisect;
pub mod content;
pub mod import;
pub mod instance;
pub mod java;
pub mod launch;
pub mod loader;
pub mod logs;
pub mod modmeta;
pub mod net;
pub mod official;
pub mod pack;
pub mod settings;
pub mod share;
pub mod shots;
pub mod textures;
pub mod skin;
pub mod social;
pub mod sync;
pub mod util;
pub mod version;

use serde::Serialize;
use std::{collections::HashMap, path::PathBuf, sync::Arc};
use tokio::sync::Mutex;

pub use anyhow::{anyhow, bail, Context, Result};

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Event {
    Progress { task: String, stage: String, done: u64, total: u64 },
    Log { instance: String, level: String, line: String },
    Started { instance: String },
    Exited { instance: String, code: Option<i32>, crash: Option<logs::Diagnosis> },
    Social { payload: serde_json::Value },
    Bisect { instance: String, state: bisect::View },
}

pub type EventSink = Arc<dyn Fn(Event) + Send + Sync>;

/// Wspólny stan: katalogi, klient HTTP, zdarzenia i uruchomione gry.
#[derive(Clone)]
pub struct Core {
    pub root: PathBuf,
    pub http: net::Http,
    pub sink: EventSink,
    pub running: Arc<Mutex<HashMap<String, tokio::sync::mpsc::Sender<()>>>>,
    pub social: Arc<Mutex<Option<social::Session>>>,
    /// Trwające próby szukania zepsutego moda i kanał na odpowiedź gracza.
    pub trials: Arc<Mutex<HashMap<String, tokio::sync::mpsc::Sender<Option<bool>>>>>,
    /// Blokada instalacji: dwie instalacje nie piszą naraz do wspólnych bibliotek.
    pub install_lock: Arc<Mutex<()>>,
}

impl Core {
    pub fn new(root: PathBuf, sink: EventSink) -> Result<Self> {
        for d in ["versions", "libraries", "assets", "java", "instances", "cache", "backups"] {
            std::fs::create_dir_all(root.join(d))?;
        }
        Ok(Self {
            http: net::Http::new(root.join("cache"))?,
            root,
            sink,
            running: Default::default(),
            social: Default::default(),
            trials: Default::default(),
            install_lock: Default::default(),
        })
    }
    pub fn default_root() -> PathBuf {
        dirs::data_dir().unwrap_or_else(|| PathBuf::from(".")).join("LisekLauncher")
    }
    pub fn dir(&self, name: &str) -> PathBuf {
        self.root.join(name)
    }
    pub fn progress(&self, task: &str, stage: impl Into<String>, done: u64, total: u64) {
        (self.sink)(Event::Progress { task: task.into(), stage: stage.into(), done, total });
    }
}

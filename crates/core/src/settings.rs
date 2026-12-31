use crate::*;
use serde::Deserialize;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub theme: String,
    pub memory_mb: u32,
    pub jvm_args: String,
    /// Id aplikacji z Microsoft Entra. Publiczny identyfikator, nie sekret.
    pub ms_client_id: String,
    pub curseforge_key: String,
    pub social_url: String,
    pub share_position: bool,
    /// Pozwala znajomym zobaczyć adres serwera i dołączyć.
    pub share_server: bool,
    pub hide_on_launch: bool,
    pub install_hud: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "system".into(),
            memory_mb: 4096,
            jvm_args: String::new(),
            ms_client_id: option_env!("LISEK_MS_CLIENT_ID").unwrap_or("").into(),
            curseforge_key: option_env!("LISEK_CURSEFORGE_KEY").unwrap_or("").into(),
            social_url: option_env!("LISEK_SOCIAL_URL").unwrap_or("").into(),
            share_position: false,
            share_server: false,
            hide_on_launch: false,
            install_hud: true,
        }
    }
}

impl Core {
    pub fn settings(&self) -> Settings {
        util::read_json(&self.root.join("settings.json")).unwrap_or_default()
    }
    pub fn save_settings(&self, s: &Settings) -> Result<()> {
        util::write_atomic(&self.root.join("settings.json"), &serde_json::to_vec_pretty(s)?)
    }
}

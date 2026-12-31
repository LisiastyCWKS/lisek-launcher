//! Logowanie Microsoft: przeglądarka + PKCE + lokalny port. Tokeny trafiają wyłącznie do Microsoft/Mojang
//! i na dysk w postaci zaszyfrowanej kluczem z systemowego magazynu haseł.
use crate::*;
use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::Digest;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

const AUTHORITY: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
/// Demo bez konta służy tylko do testów. Mojang wymaga logowania przed grą, więc wydania go nie
/// uruchamiają. Test wydania może je włączyć przez `LISEK_DEMO=1` podczas budowania.
pub const DEMO: bool = cfg!(debug_assertions) || option_env!("LISEK_DEMO").is_some();
const SCOPE: &str = "XboxLive.signin offline_access";

#[derive(Clone, Serialize, Deserialize)]
pub struct Account {
    pub uuid: String,
    pub name: String,
    pub access_token: String,
    pub refresh_token: String,
    /// Sekundy od epoki.
    pub expires: i64,
}
#[derive(Default, Serialize, Deserialize)]
struct Store {
    active: Option<String>,
    accounts: Vec<Account>,
}
/// Widok bez tokenów, bezpieczny do pokazania w UI.
#[derive(Serialize)]
pub struct AccountView {
    pub uuid: String,
    pub name: String,
    pub active: bool,
}

fn key() -> Result<[u8; 32]> {
    let e = keyring::Entry::new("LisekLauncher", "token-key")?;
    match e.get_secret() {
        Ok(k) if k.len() == 32 => Ok(k.try_into().unwrap()),
        Ok(_) | Err(keyring::Error::NoEntry) => {
            let k: [u8; 32] = rand::random();
            e.set_secret(&k)?;
            Ok(k)
        }
        Err(e) => Err(anyhow!(e).context("Systemowy magazyn haseł jest niedostępny")),
    }
}

pub fn seal(key: &[u8; 32], plain: &[u8]) -> Result<Vec<u8>> {
    let n: [u8; 12] = rand::random();
    let c = Aes256Gcm::new(key.into()).encrypt(Nonce::from_slice(&n), plain).map_err(|_| anyhow!("Błąd szyfrowania"))?;
    Ok([n.to_vec(), c].concat())
}
pub fn open(key: &[u8; 32], data: &[u8]) -> Result<Vec<u8>> {
    if data.len() < 12 {
        bail!("Uszkodzony plik kont");
    }
    Aes256Gcm::new(key.into())
        .decrypt(Nonce::from_slice(&data[..12]), &data[12..])
        .map_err(|_| anyhow!("Nie można odszyfrować kont. Zaloguj się ponownie."))
}

fn dashed(id: &str) -> String {
    if id.len() == 32 {
        format!("{}-{}-{}-{}-{}", &id[..8], &id[8..12], &id[12..16], &id[16..20], &id[20..])
    } else {
        id.into()
    }
}

impl Core {
    fn store(&self) -> Result<Store> {
        let p = self.root.join("accounts.bin");
        if !p.exists() {
            return Ok(Store::default());
        }
        Ok(serde_json::from_slice(&open(&key()?, &std::fs::read(p)?)?)?)
    }
    fn save_store(&self, s: &Store) -> Result<()> {
        util::write_atomic(&self.root.join("accounts.bin"), &seal(&key()?, &serde_json::to_vec(s)?)?)
    }
    pub fn accounts(&self) -> Result<Vec<AccountView>> {
        let s = self.store()?;
        Ok(s.accounts
            .iter()
            .map(|a| AccountView { uuid: a.uuid.clone(), name: a.name.clone(), active: s.active.as_ref() == Some(&a.uuid) })
            .collect())
    }
    pub fn select_account(&self, uuid: &str) -> Result<()> {
        let mut s = self.store()?;
        if !s.accounts.iter().any(|a| a.uuid == uuid) {
            bail!("Nie ma takiego konta");
        }
        s.active = Some(uuid.into());
        self.save_store(&s)
    }
    pub fn remove_account(&self, uuid: &str) -> Result<()> {
        // Gdy pliku nie da się odszyfrować, wylogowanie i tak musi zadziałać.
        let mut s = self.store().unwrap_or_default();
        s.accounts.retain(|a| a.uuid != uuid);
        if s.active.as_deref() == Some(uuid) {
            s.active = s.accounts.first().map(|a| a.uuid.clone());
        }
        self.save_store(&s)
    }

    fn client_id(&self) -> Result<String> {
        let id = self.settings().ms_client_id;
        if id.trim().is_empty() {
            bail!("Logowanie w Lisku jest jeszcze w przygotowaniu. Zainstaluj oficjalny launcher Minecraft i uruchom go raz, a Lisek będzie przekazywać mu profile.");
        }
        Ok(id.trim().into())
    }

    /// `open_url` otwiera przeglądarkę. Funkcja kończy się, gdy użytkownik wróci z logowania.
    pub async fn login(&self, open_url: impl FnOnce(&str) -> Result<()>) -> Result<AccountView> {
        let client_id = self.client_id()?;
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
        let redirect = format!("http://localhost:{}", listener.local_addr()?.port());
        let verifier = B64.encode(rand::random::<[u8; 32]>());
        let state = B64.encode(rand::random::<[u8; 16]>());
        let challenge = B64.encode(sha2::Sha256::digest(verifier.as_bytes()));
        let url = url::Url::parse_with_params(
            &format!("{AUTHORITY}/authorize"),
            [
                ("client_id", client_id.as_str()),
                ("response_type", "code"),
                ("redirect_uri", &redirect),
                ("scope", SCOPE),
                ("state", &state),
                ("code_challenge", &challenge),
                ("code_challenge_method", "S256"),
                ("prompt", "select_account"),
            ],
        )?;
        open_url(url.as_str())?;
        let code = tokio::time::timeout(std::time::Duration::from_secs(300), wait_code(listener, &state))
            .await
            .map_err(|_| anyhow!("Upłynął czas logowania"))??;
        let tok = self
            .token(&[
                ("client_id", &client_id),
                ("grant_type", "authorization_code"),
                ("code", &code),
                ("redirect_uri", &redirect),
                ("code_verifier", &verifier),
                ("scope", SCOPE),
            ])
            .await?;
        let acc = self.minecraft_login(tok).await?;
        let view = AccountView { uuid: acc.uuid.clone(), name: acc.name.clone(), active: true };
        self.put_account(acc, true)?;
        Ok(view)
    }

    fn put_account(&self, acc: Account, activate: bool) -> Result<()> {
        let mut s = self.store().unwrap_or_default();
        if activate {
            s.active = Some(acc.uuid.clone());
        }
        match s.accounts.iter_mut().find(|a| a.uuid == acc.uuid) {
            Some(a) => *a = acc,
            None => s.accounts.push(acc),
        }
        self.save_store(&s)
    }

    async fn token(&self, form: &[(&str, &str)]) -> Result<Value> {
        let r = self.http.client.post(format!("{AUTHORITY}/token")).form(form).send().await?;
        let ok = r.status().is_success();
        let v: Value = r.json().await?;
        if !ok {
            bail!("Microsoft odrzucił logowanie: {}", v["error_description"].as_str().unwrap_or("nieznany błąd").lines().next().unwrap_or(""));
        }
        Ok(v)
    }

    async fn minecraft_login(&self, tok: Value) -> Result<Account> {
        let c = &self.http.client;
        let ms = tok["access_token"].as_str().ok_or_else(|| anyhow!("Brak tokenu Microsoft"))?;
        let xbl: Value = c
            .post("https://user.auth.xboxlive.com/user/authenticate")
            .json(&json!({"Properties":{"AuthMethod":"RPS","SiteName":"user.auth.xboxlive.com","RpsTicket":format!("d={ms}")},
                "RelyingParty":"http://auth.xboxlive.com","TokenType":"JWT"}))
            .send()
            .await?
            .error_for_status()
            .context("Logowanie Xbox Live")?
            .json()
            .await?;
        let xsts: Value = c
            .post("https://xsts.auth.xboxlive.com/xsts/authorize")
            .json(&json!({"Properties":{"SandboxId":"RETAIL","UserTokens":[xbl["Token"]]},
                "RelyingParty":"rp://api.minecraftservices.com/","TokenType":"JWT"}))
            .send()
            .await?
            .json()
            .await?;
        if let Some(e) = xsts["XErr"].as_u64() {
            bail!(match e {
                2148916227 => "To konto jest zablokowane w Xbox Live.",
                2148916236 | 2148916237 => "To konto wymaga potwierdzenia wieku na xbox.com.",
                2148916233 => "To konto Microsoft nie ma profilu Xbox. Utwórz go na xbox.com i spróbuj ponownie.",
                2148916235 => "Xbox Live jest niedostępny w kraju tego konta.",
                2148916238 => "To konto dziecka. Dorosły musi dodać je do rodziny Microsoft.",
                _ => "Xbox Live odrzucił logowanie.",
            });
        }
        let uhs = xsts["DisplayClaims"]["xui"][0]["uhs"].as_str().unwrap_or("");
        let r = c
            .post("https://api.minecraftservices.com/authentication/login_with_xbox")
            .json(&json!({"identityToken": format!("XBL3.0 x={uhs};{}", xsts["Token"].as_str().unwrap_or(""))}))
            .send()
            .await?;
        if r.status().as_u16() == 403 {
            bail!("Aplikacja nie ma jeszcze zgody Mojang na użycie API Minecrafta (patrz docs/KONFIGURACJA.md).");
        }
        let mc: Value = r.error_for_status()?.json().await?;
        let access = mc["access_token"].as_str().ok_or_else(|| anyhow!("Brak tokenu Minecrafta"))?;
        let r = c.get("https://api.minecraftservices.com/minecraft/profile").bearer_auth(access).send().await?;
        if r.status().as_u16() == 404 {
            bail!("To konto nie ma kupionego Minecrafta: Java Edition albo nie wybrano jeszcze nicku.");
        }
        let p: Value = r.error_for_status()?.json().await?;
        Ok(Account {
            uuid: dashed(p["id"].as_str().ok_or_else(|| anyhow!("Brak profilu gracza"))?),
            name: p["name"].as_str().unwrap_or("Player").into(),
            access_token: access.into(),
            refresh_token: tok["refresh_token"].as_str().unwrap_or("").into(),
            expires: chrono::Utc::now().timestamp() + mc["expires_in"].as_i64().unwrap_or(3600),
        })
    }

    /// Aktywne konto z odświeżonym tokenem. Bez sieci zwraca ostatnio zapisane konto (gra offline).
    pub async fn active_account(&self) -> Result<Option<Account>> {
        let s = self.store()?;
        let Some(a) = s.accounts.into_iter().find(|a| s.active.as_ref() == Some(&a.uuid)) else { return Ok(None) };
        if a.expires > chrono::Utc::now().timestamp() + 600 {
            return Ok(Some(a));
        }
        let id = self.client_id()?;
        let r = async {
            let t = self
                .token(&[("client_id", &id), ("grant_type", "refresh_token"), ("refresh_token", &a.refresh_token), ("scope", SCOPE)])
                .await?;
            self.minecraft_login(t).await
        }
        .await;
        match r {
            Ok(n) => {
                self.put_account(n.clone(), false)?;
                Ok(Some(n))
            }
            Err(e) if is_offline(&e) => Ok(Some(a)),
            Err(e) => Err(e.context("Sesja wygasła, zaloguj się ponownie")),
        }
    }

    /// Zmiana skina przez oficjalne API Mojang: widzą go wszyscy gracze.
    pub async fn upload_skin(&self, png: Vec<u8>, slim: bool) -> Result<()> {
        let a = self.active_account().await?.ok_or_else(|| anyhow!("Najpierw się zaloguj"))?;
        let form = reqwest::multipart::Form::new()
            .text("variant", if slim { "slim" } else { "classic" })
            .part("file", reqwest::multipart::Part::bytes(png).file_name("skin.png").mime_str("image/png")?);
        let r = self
            .http
            .client
            .post("https://api.minecraftservices.com/minecraft/profile/skins")
            .bearer_auth(a.access_token)
            .multipart(form)
            .send()
            .await?;
        if !r.status().is_success() {
            bail!("Mojang odrzucił skin (HTTP {}). Wymagany PNG 64×64 lub 64×32.", r.status().as_u16());
        }
        Ok(())
    }
}

fn is_offline(e: &anyhow::Error) -> bool {
    e.chain().any(|c| c.downcast_ref::<reqwest::Error>().is_some_and(|r| r.is_connect() || r.is_timeout()))
}

async fn wait_code(l: tokio::net::TcpListener, state: &str) -> Result<String> {
    loop {
        let (mut s, _) = l.accept().await?;
        let mut buf = vec![];
        let mut chunk = [0u8; 2048];
        while !buf.windows(4).any(|w| w == b"\r\n\r\n") && buf.len() < 16384 {
            match tokio::time::timeout(std::time::Duration::from_secs(5), s.read(&mut chunk)).await {
                Ok(Ok(n)) if n > 0 => buf.extend_from_slice(&chunk[..n]),
                _ => break,
            }
        }
        let head = String::from_utf8_lossy(&buf);
        let path = head.split_whitespace().nth(1).unwrap_or("/");
        let q: HashMap<String, String> = url::Url::parse(&format!("http://localhost{path}"))
            .map(|u| u.query_pairs().into_owned().collect())
            .unwrap_or_default();
        // Obce żądania (favicon, inne programy) są ignorowane; liczy się tylko nasz `state`.
        let ours = q.get("state").map(String::as_str) == Some(state);
        let (status, msg) = if ours { ("200 OK", "Gotowe. Możesz zamknąć tę kartę i wrócić do launchera.") } else { ("404 Not Found", "") };
        let body = format!("<!doctype html><meta charset=utf-8><title>Lisek Launcher</title><body style='font:18px system-ui;display:grid;place-items:center;height:90vh'>{msg}");
        let _ = s
            .write_all(format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes())
            .await;
        let _ = s.shutdown().await;
        if ours {
            return match q.get("code") {
                Some(c) => Ok(c.clone()),
                None => bail!("Logowanie anulowane"),
            };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sealed_roundtrip() {
        let k = [7u8; 32];
        let s = seal(&k, b"token").unwrap();
        assert!(!s.windows(5).any(|w| w == b"token"));
        assert_eq!(open(&k, &s).unwrap(), b"token");
        assert!(open(&[8u8; 32], &s).is_err());
    }
    #[tokio::test]
    async fn callback_ignores_foreign_state() {
        let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = l.local_addr().unwrap().port();
        let h = tokio::spawn(async move { wait_code(l, "good").await });
        let get = |p: &'static str| async move {
            let mut s = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
            s.write_all(format!("GET {p} HTTP/1.1\r\n\r\n").as_bytes()).await.unwrap();
            let mut o = String::new();
            let _ = s.read_to_string(&mut o).await;
            o
        };
        assert!(get("/?code=evil&state=bad").await.starts_with("HTTP/1.1 404"));
        assert!(get("/?code=abc&state=good").await.starts_with("HTTP/1.1 200"));
        assert_eq!(h.await.unwrap().unwrap(), "abc");
    }
}

//! Klient serwera społeczności. Token Minecrafta nigdy tam nie trafia: tożsamość potwierdza
//! ten sam mechanizm `join`/`hasJoined`, którego używają serwery gry.
use crate::*;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::tungstenite::Message;

#[derive(Clone)]
pub struct Session {
    pub url: String,
    pub token: String,
    pub tx: tokio::sync::mpsc::Sender<Value>,
}

impl Core {
    fn social_base(&self) -> Result<String> {
        let u = self.settings().social_url.trim().trim_end_matches('/').to_string();
        if u.is_empty() {
            bail!("Nie ustawiono serwera społeczności (Ustawienia → Społeczność).");
        }
        let p = url::Url::parse(&u).map_err(|_| anyhow!("Zły adres serwera społeczności"))?;
        let local = matches!(p.host_str(), Some("localhost" | "127.0.0.1"));
        if p.scheme() != "https" && !(p.scheme() == "http" && local) {
            bail!("Serwer społeczności musi używać https");
        }
        Ok(u)
    }

    pub async fn social_connect(&self) -> Result<()> {
        let base = self.social_base()?;
        let acc = self.active_account().await?.ok_or_else(|| anyhow!("Zaloguj się, aby używać funkcji społecznościowych"))?;
        let c = &self.http.client;
        let ch: Value = c.post(format!("{base}/auth/challenge")).send().await?.error_for_status()?.json().await?;
        let nonce = ch["server_id"].as_str().ok_or_else(|| anyhow!("Zła odpowiedź serwera"))?;
        let r = c
            .post("https://sessionserver.mojang.com/session/minecraft/join")
            .json(&json!({"accessToken": acc.access_token, "selectedProfile": acc.uuid.replace('-', ""), "serverId": nonce}))
            .send()
            .await?;
        if !r.status().is_success() {
            bail!("Mojang nie potwierdził konta (HTTP {})", r.status().as_u16());
        }
        let v: Value = c.post(format!("{base}/auth/verify")).json(&json!({"name": acc.name, "server_id": nonce})).send().await?.error_for_status()?.json().await?;
        let token = v["token"].as_str().ok_or_else(|| anyhow!("Serwer odrzucił logowanie"))?.to_string();
        self.social_open(base, token).await
    }

    pub async fn social_open(&self, base: String, token: String) -> Result<()> {
        let ws = ws_connect(&base, &token).await?;
        let (tx, mut rx) = tokio::sync::mpsc::channel::<Value>(64);
        *self.social.lock().await = Some(Session { url: base.clone(), token: token.clone(), tx });
        let core = self.clone();
        tokio::spawn(async move {
            let mut ws = ws;
            loop {
                (core.sink)(Event::Social { payload: json!({"t":"connected"}) });
                let mut ping = tokio::time::interval(std::time::Duration::from_secs(30));
                let closed = loop {
                    tokio::select! {
                        m = ws.next() => match m {
                            Some(Ok(Message::Text(t))) => if let Ok(v) = serde_json::from_str(&t) { (core.sink)(Event::Social { payload: v }) },
                            Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break false,
                            _ => {}
                        },
                        o = rx.recv() => match o {
                            Some(v) => if ws.send(Message::Text(v.to_string())).await.is_err() { break false },
                            None => break true,
                        },
                        _ = ping.tick() => { let _ = ws.send(Message::Ping(vec![])).await; }
                    }
                };
                (core.sink)(Event::Social { payload: json!({"t":"disconnected"}) });
                if closed {
                    let _ = ws.close(None).await;
                    return;
                }
                // Ponawianie z rosnącym odstępem.
                let mut wait = 2;
                ws = loop {
                    tokio::time::sleep(std::time::Duration::from_secs(wait)).await;
                    if rx.is_closed() || core.social.lock().await.as_ref().is_none_or(|s| s.token != token) {
                        return;
                    }
                    if let Ok(w) = ws_connect(&base, &token).await {
                        break w;
                    }
                    wait = (wait * 2).min(60);
                };
            }
        });
        Ok(())
    }

    pub async fn social_disconnect(&self) {
        *self.social.lock().await = None;
    }
    async fn session(&self) -> Result<Session> {
        self.social.lock().await.clone().ok_or_else(|| anyhow!("Brak połączenia z serwerem społeczności"))
    }
    pub async fn social_send(&self, v: Value) -> Result<()> {
        self.session().await?.tx.send(v).await.map_err(|_| anyhow!("Połączenie zostało zamknięte"))
    }
    /// Zapytanie do API społeczności; ścieżki ogranicza serwer.
    pub async fn social_call(&self, method: &str, path: &str, body: Option<Value>) -> Result<Value> {
        let s = self.session().await?;
        if !path.starts_with('/') {
            bail!("Zła ścieżka");
        }
        let m = reqwest::Method::from_bytes(method.as_bytes())?;
        let mut r = self.http.client.request(m, format!("{}{path}", s.url)).bearer_auth(&s.token);
        if let Some(b) = body {
            r = r.json(&b);
        }
        let r = r.send().await?;
        let ok = r.status().is_success();
        let v: Value = r.json().await.unwrap_or(Value::Null);
        if !ok {
            bail!("{}", v["error"].as_str().unwrap_or("Serwer społeczności odrzucił żądanie"));
        }
        Ok(v)
    }
    pub async fn social_upload(&self, path: &str, data: Vec<u8>) -> Result<Value> {
        let s = self.session().await?;
        let r = self.http.client.put(format!("{}{path}", s.url)).bearer_auth(&s.token).body(data).send().await?;
        let ok = r.status().is_success();
        let v: Value = r.json().await.unwrap_or(Value::Null);
        if !ok {
            bail!("{}", v["error"].as_str().unwrap_or("Nie udało się wysłać pliku"));
        }
        Ok(v)
    }

    /// Hostuje profil jako modpack i zwraca link.
    pub async fn publish_pack(&self, id: &str) -> Result<String> {
        let f = self.dir("cache").join(format!("publish-{:08x}.mrpack", rand::random::<u32>()));
        self.export_mrpack(id, "1.0.0", &f).await?;
        let data = std::fs::read(&f)?;
        let _ = std::fs::remove_file(&f);
        let v = self.social_upload("/packs", data).await?;
        Ok(format!("lisek://pack/{}", v["id"].as_str().unwrap_or("")))
    }
    pub async fn install_hosted(&self, link: &str) -> Result<pack::Installed> {
        let id = link.trim().trim_start_matches("lisek://pack/").trim_end_matches('/');
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric()) {
            bail!("Zły link do modpacka");
        }
        let f = self.dir("cache").join(format!("hosted-{:08x}.mrpack", rand::random::<u32>()));
        self.http.download(&net::Download::new(format!("{}/packs/{id}", self.social_base()?), f.clone(), None, None)).await?;
        let r = self.install_pack_file(&f).await;
        let _ = std::fs::remove_file(&f);
        r
    }
}

type Ws = tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;
async fn ws_connect(base: &str, token: &str) -> Result<Ws> {
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;
    let mut rq = format!("{}/ws", base.replacen("http", "ws", 1)).into_client_request()?;
    rq.headers_mut().insert("Authorization", format!("Bearer {token}").parse()?);
    Ok(tokio_tungstenite::connect_async(rq).await.context("Nie można połączyć się z serwerem społeczności")?.0)
}

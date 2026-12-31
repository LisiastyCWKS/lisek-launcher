//! Serwer społeczności: znajomi, status, czat, pozycje znajomych, kosmetyki i modpacki.
//! Nie przyjmuje tokenów Microsoft ani Minecraft. Tożsamość potwierdza `hasJoined` Mojang.
use axum::{
    body::Bytes,
    extract::{ws::{Message, WebSocket}, DefaultBodyLimit, FromRequestParts, Path, Query, State, WebSocketUpgrade},
    http::{header, request::Parts, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post, put},
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use rand::Rng;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::sync::mpsc;

const HATS: &[&str] = &["none", "fox_ears", "crown", "halo"];

struct Live {
    conn: u64,
    tx: mpsc::Sender<String>,
}
/// Stan gracza widoczny dla znajomych. Pozycja żyje tylko w pamięci.
#[derive(Default)]
struct Presence {
    conns: Vec<Live>,
    detail: String,
    server: Option<String>,
    /// Serwer, do którego znajomi mogą dołączyć. Tylko za zgodą gracza.
    join: Option<Value>,
    /// Połączenie gry. Gdy zniknie, znika też wszystko, co o niej wiadomo.
    game: u64,
}
struct App {
    db: Mutex<Connection>,
    live: Mutex<HashMap<String, Presence>>,
    challenges: Mutex<HashMap<String, Instant>>,
    http: reqwest::Client,
    dev: bool,
}
type S = Arc<App>;

struct Fail(StatusCode, String);
impl IntoResponse for Fail {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}
impl<E: Into<anyhow::Error>> From<E> for Fail {
    fn from(e: E) -> Self {
        eprintln!("błąd: {:#}", e.into());
        Fail(StatusCode::INTERNAL_SERVER_ERROR, "Błąd serwera".into())
    }
}
type R<T = Json<Value>> = Result<T, Fail>;
fn bad<T>(m: &str) -> R<T> {
    Err(Fail(StatusCode::BAD_REQUEST, m.into()))
}

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() as i64
}
fn rid(n: usize) -> String {
    let mut r = rand::rng();
    (0..n).map(|_| r.sample(rand::distr::Alphanumeric) as char).collect()
}
fn token_hash(t: &str) -> Vec<u8> {
    // Token ma 48 losowych znaków, więc wystarczy zwykły SHA-256.
    use sha2::Digest;
    sha2::Sha256::digest(t.as_bytes()).to_vec()
}

struct User {
    uuid: String,
    name: String,
}
impl FromRequestParts<S> for User {
    type Rejection = Fail;
    async fn from_request_parts(p: &mut Parts, s: &S) -> Result<Self, Fail> {
        let t = p.headers.get(header::AUTHORIZATION).and_then(|h| h.to_str().ok()).and_then(|h| h.strip_prefix("Bearer ")).unwrap_or("");
        let db = s.db.lock().unwrap();
        db.query_row(
            "SELECT u.uuid,u.name FROM sessions s JOIN users u ON u.uuid=s.uuid WHERE s.token=? AND s.expires>?",
            params![token_hash(t), now()],
            |r| Ok(User { uuid: r.get(0)?, name: r.get(1)? }),
        )
        .optional()?
        .ok_or(Fail(StatusCode::UNAUTHORIZED, "Sesja wygasła".into()))
    }
}

fn init(path: &str) -> anyhow::Result<Connection> {
    let c = Connection::open(path)?;
    c.execute_batch(
        "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS users(uuid TEXT PRIMARY KEY, name TEXT NOT NULL, hat TEXT NOT NULL DEFAULT 'none', cape BLOB);
        CREATE INDEX IF NOT EXISTS users_name ON users(name COLLATE NOCASE);
        CREATE TABLE IF NOT EXISTS sessions(token BLOB PRIMARY KEY, uuid TEXT NOT NULL REFERENCES users, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS friends(a TEXT NOT NULL REFERENCES users, b TEXT NOT NULL REFERENCES users, accepted INTEGER NOT NULL, PRIMARY KEY(a,b));
        CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, sender TEXT NOT NULL, target TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS msg ON messages(sender,target,id);
        CREATE TABLE IF NOT EXISTS packs(id TEXT PRIMARY KEY, owner TEXT NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL);",
    )?;
    Ok(c)
}

impl App {
    /// Zaakceptowani znajomi. Każda relacja to jeden wiersz (a zaprosił b).
    fn friends(&self, u: &str) -> rusqlite::Result<Vec<String>> {
        let db = self.db.lock().unwrap();
        let mut q = db.prepare("SELECT CASE WHEN a=?1 THEN b ELSE a END FROM friends WHERE (a=?1 OR b=?1) AND accepted=1")?;
        let v = q.query_map([u], |r| r.get(0))?.collect();
        v
    }
    fn send(&self, to: &str, v: &Value) {
        if let Some(p) = self.live.lock().unwrap().get(to) {
            for c in &p.conns {
                // Zbyt wolny odbiorca traci wiadomość zamiast blokować resztę.
                let _ = c.tx.try_send(v.to_string());
            }
        }
    }
    fn presence(&self, u: &str) -> Value {
        let l = self.live.lock().unwrap();
        match l.get(u) {
            Some(p) => json!({"t":"presence","uuid":u,"online":true,"detail":p.detail,"join":p.join}),
            None => json!({"t":"presence","uuid":u,"online":false,"detail":"","join":null}),
        }
    }
    fn announce(&self, u: &str) {
        let v = self.presence(u);
        for f in self.friends(u).unwrap_or_default() {
            self.send(&f, &v);
        }
    }
}

async fn challenge(State(s): State<S>) -> R {
    let id = rid(40);
    let mut c = s.challenges.lock().unwrap();
    c.retain(|_, t| t.elapsed() < Duration::from_secs(60));
    if c.len() > 10_000 {
        return Err(Fail(StatusCode::TOO_MANY_REQUESTS, "Spróbuj za chwilę".into()));
    }
    c.insert(id.clone(), Instant::now());
    Ok(Json(json!({ "server_id": id })))
}

#[derive(Deserialize)]
struct Verify {
    name: String,
    server_id: String,
}
async fn verify(State(s): State<S>, Json(v): Json<Verify>) -> R {
    let fresh = s.challenges.lock().unwrap().remove(&v.server_id).is_some_and(|t| t.elapsed() < Duration::from_secs(60));
    if !fresh || v.name.is_empty() || v.name.len() > 16 || !v.name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return bad("Logowanie wygasło, spróbuj ponownie");
    }
    let (uuid, name) = if s.dev {
        (format!("dev-{}", v.name.to_lowercase()), v.name)
    } else {
        let r = s.http.get("https://sessionserver.mojang.com/session/minecraft/hasJoined").query(&[("username", &v.name), ("serverId", &v.server_id)]).send().await?;
        if r.status() != 200 {
            return Err(Fail(StatusCode::UNAUTHORIZED, "Mojang nie potwierdził konta".into()));
        }
        let p: Value = r.json().await?;
        let id = p["id"].as_str().unwrap_or("");
        if id.len() != 32 {
            return Err(Fail(StatusCode::UNAUTHORIZED, "Mojang nie potwierdził konta".into()));
        }
        (format!("{}-{}-{}-{}-{}", &id[..8], &id[8..12], &id[12..16], &id[16..20], &id[20..]), p["name"].as_str().unwrap_or("").to_string())
    };
    let token = rid(48);
    let db = s.db.lock().unwrap();
    db.execute("INSERT INTO users(uuid,name) VALUES(?1,?2) ON CONFLICT(uuid) DO UPDATE SET name=?2", params![uuid, name])?;
    db.execute("DELETE FROM sessions WHERE expires<?", [now()])?;
    db.execute("INSERT INTO sessions VALUES(?,?,?)", params![token_hash(&token), uuid, now() + 30 * 86400])?;
    Ok(Json(json!({ "token": token, "uuid": uuid })))
}

async fn list_friends(State(s): State<S>, u: User) -> R {
    let rows: Vec<(String, String, bool, bool, String)> = {
        let db = s.db.lock().unwrap();
        let mut q = db.prepare(
            "SELECT u.uuid,u.name,f.accepted,f.a=?1,u.hat FROM friends f JOIN users u ON u.uuid=CASE WHEN f.a=?1 THEN f.b ELSE f.a END WHERE f.a=?1 OR f.b=?1 ORDER BY u.name COLLATE NOCASE",
        )?;
        let v = q.query_map([&u.uuid], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?.collect::<Result<_, _>>()?;
        v
    };
    let out: Vec<Value> = rows
        .into_iter()
        .map(|(id, name, acc, mine, hat)| {
            // Status widać dopiero po przyjęciu zaproszenia.
            let p = if acc { s.presence(&id) } else { json!({}) };
            json!({"uuid":id,"name":name,"state": if acc {"friend"} else if mine {"sent"} else {"received"},"online":p["online"]==true,"detail":p["detail"].as_str().unwrap_or(""),"join":p["join"],"hat":hat})
        })
        .collect();
    Ok(Json(json!({ "me": {"uuid":u.uuid,"name":u.name}, "friends": out })))
}

#[derive(Deserialize)]
struct Who {
    #[serde(default)]
    name: String,
    #[serde(default)]
    uuid: String,
}
async fn request_friend(State(s): State<S>, u: User, Json(w): Json<Who>) -> R {
    let other: Option<String> = s.db.lock().unwrap().query_row("SELECT uuid FROM users WHERE name=? COLLATE NOCASE", [&w.name], |r| r.get(0)).optional()?;
    let Some(o) = other else { return Err(Fail(StatusCode::NOT_FOUND, "Ten gracz nie używa jeszcze Lisek Launchera".into())) };
    if o == u.uuid {
        return bad("Nie możesz zaprosić siebie");
    }
    {
        let db = s.db.lock().unwrap();
        // Zaproszenie w drugą stronę oznacza zgodę obu osób.
        let n = db.execute("UPDATE friends SET accepted=1 WHERE a=? AND b=?", params![o, u.uuid])?;
        if n == 0 {
            db.execute("INSERT OR IGNORE INTO friends VALUES(?,?,0)", params![u.uuid, o])?;
        }
    }
    s.send(&o, &json!({"t":"friends_changed"}));
    s.send(&u.uuid, &json!({"t":"friends_changed"}));
    Ok(Json(json!({ "ok": true })))
}
async fn accept_friend(State(s): State<S>, u: User, Json(w): Json<Who>) -> R {
    let n = s.db.lock().unwrap().execute("UPDATE friends SET accepted=1 WHERE a=? AND b=?", params![w.uuid, u.uuid])?;
    if n == 0 {
        return bad("Nie ma takiego zaproszenia");
    }
    s.send(&w.uuid, &json!({"t":"friends_changed"}));
    s.send(&u.uuid, &json!({"t":"friends_changed"}));
    Ok(Json(json!({ "ok": true })))
}
async fn remove_friend(State(s): State<S>, u: User, Json(w): Json<Who>) -> R {
    s.db.lock().unwrap().execute("DELETE FROM friends WHERE (a=?1 AND b=?2) OR (a=?2 AND b=?1)", params![u.uuid, w.uuid])?;
    s.send(&w.uuid, &json!({"t":"friends_changed"}));
    s.send(&u.uuid, &json!({"t":"friends_changed"}));
    Ok(Json(json!({ "ok": true })))
}

async fn history(State(s): State<S>, u: User, Path(o): Path<String>) -> R {
    let db = s.db.lock().unwrap();
    let mut q = db.prepare("SELECT sender,text,ts FROM messages WHERE (sender=?1 AND target=?2) OR (sender=?2 AND target=?1) ORDER BY id DESC LIMIT 100")?;
    let mut v: Vec<Value> = q
        .query_map([&u.uuid, &o], |r| Ok(json!({"from":r.get::<_,String>(0)?,"text":r.get::<_,String>(1)?,"ts":r.get::<_,i64>(2)?})))?
        .collect::<Result<_, _>>()?;
    v.reverse();
    Ok(Json(json!(v)))
}

/// Dekoduje i koduje PNG od nowa, więc na serwerze nie zostają obce dane ani metadane.
fn clean_cape(data: &[u8]) -> Option<Vec<u8>> {
    let mut d = png::Decoder::new_with_limits(data, png::Limits { bytes: 8 << 20 });
    d.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
    let mut r = d.read_info().ok()?;
    let (w, h) = (r.info().width, r.info().height);
    if w != h * 2 || !(64..=512).contains(&w) || !w.is_power_of_two() {
        return None;
    }
    let mut buf = vec![0; r.output_buffer_size()];
    let i = r.next_frame(&mut buf).ok()?;
    let mut out = vec![];
    let mut e = png::Encoder::new(&mut out, w, h);
    e.set_color(i.color_type);
    e.set_depth(i.bit_depth);
    e.write_header().ok()?.write_image_data(&buf[..i.buffer_size()]).ok()?;
    Some(out)
}
async fn put_cape(State(s): State<S>, u: User, b: Bytes) -> R {
    if b.is_empty() {
        s.db.lock().unwrap().execute("UPDATE users SET cape=NULL WHERE uuid=?", [&u.uuid])?;
        return Ok(Json(json!({ "ok": true })));
    }
    let Some(c) = clean_cape(&b) else { return bad("Peleryna musi być plikiem PNG 64×32, 128×64, 256×128 lub 512×256") };
    s.db.lock().unwrap().execute("UPDATE users SET cape=? WHERE uuid=?", params![c, u.uuid])?;
    Ok(Json(json!({ "ok": true })))
}
async fn get_cape(State(s): State<S>, Path(id): Path<String>) -> R<Response> {
    let c: Option<Option<Vec<u8>>> = s.db.lock().unwrap().query_row("SELECT cape FROM users WHERE uuid=?", [id], |r| r.get(0)).optional()?;
    match c.flatten() {
        Some(c) => Ok(([(header::CONTENT_TYPE, "image/png"), (header::CACHE_CONTROL, "max-age=60")], c).into_response()),
        None => Err(Fail(StatusCode::NOT_FOUND, "Brak peleryny".into())),
    }
}
async fn put_hat(State(s): State<S>, u: User, Json(v): Json<Value>) -> R {
    let h = v["hat"].as_str().unwrap_or("none");
    if !HATS.contains(&h) {
        return bad("Nieznany dodatek");
    }
    s.db.lock().unwrap().execute("UPDATE users SET hat=? WHERE uuid=?", params![h, u.uuid])?;
    Ok(Json(json!({ "ok": true })))
}
/// Kosmetyki wielu graczy naraz: używa tego mod w grze.
async fn cosmetics(State(s): State<S>, Query(q): Query<HashMap<String, String>>) -> R {
    let db = s.db.lock().unwrap();
    let mut st = db.prepare("SELECT hat, cape IS NOT NULL FROM users WHERE uuid=?")?;
    let mut out = serde_json::Map::new();
    for id in q.get("uuids").map(String::as_str).unwrap_or("").split(',').take(200) {
        if let Some((h, c)) = st.query_row([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, bool>(1)?))).optional()? {
            out.insert(id.into(), json!({"hat":h,"cape":c}));
        }
    }
    Ok(Json(Value::Object(out)))
}

async fn put_pack(State(s): State<S>, u: User, b: Bytes) -> R {
    if !b.starts_with(b"PK\x03\x04") {
        return bad("To nie jest plik modpacka");
    }
    let id = rid(10);
    let db = s.db.lock().unwrap();
    let n: i64 = db.query_row("SELECT COUNT(*) FROM packs WHERE owner=?", [&u.uuid], |r| r.get(0))?;
    if n >= 20 {
        return bad("Limit 20 modpacków na konto. Usuń któryś.");
    }
    db.execute("INSERT INTO packs VALUES(?,?,?,?)", params![id, u.uuid, b.to_vec(), now()])?;
    Ok(Json(json!({ "id": id })))
}
async fn get_pack(State(s): State<S>, Path(id): Path<String>) -> R<Response> {
    let d: Option<Vec<u8>> = s.db.lock().unwrap().query_row("SELECT data FROM packs WHERE id=?", [id], |r| r.get(0)).optional()?;
    match d {
        Some(d) => Ok(([(header::CONTENT_TYPE, "application/x-modrinth-modpack+zip")], d).into_response()),
        None => Err(Fail(StatusCode::NOT_FOUND, "Nie ma takiego modpacka".into())),
    }
}
async fn delete_pack(State(s): State<S>, u: User, Path(id): Path<String>) -> R {
    let n = s.db.lock().unwrap().execute("DELETE FROM packs WHERE id=? AND owner=?", params![id, u.uuid])?;
    if n == 0 { bad("Nie ma takiego modpacka") } else { Ok(Json(json!({ "ok": true }))) }
}

async fn ws(State(s): State<S>, u: User, w: WebSocketUpgrade) -> Response {
    w.max_message_size(8192).on_upgrade(move |sock| serve(s, u, sock))
}
async fn serve(s: S, u: User, sock: WebSocket) {
    let (tx, mut rx) = mpsc::channel::<String>(128);
    let conn = rand::random::<u64>();
    {
        let mut l = s.live.lock().unwrap();
        let p = l.entry(u.uuid.clone()).or_default();
        if p.conns.len() >= 5 {
            return;
        }
        p.conns.push(Live { conn, tx });
    }
    s.announce(&u.uuid);
    let (mut out, mut inp) = sock.split();
    let (mut budget, mut last) = (40.0f32, Instant::now());
    loop {
        tokio::select! {
            m = rx.recv() => match m {
                Some(m) => if out.send(Message::Text(m.into())).await.is_err() { break },
                None => break,
            },
            m = tokio::time::timeout(Duration::from_secs(90), inp.next()) => match m {
                Ok(Some(Ok(Message::Text(t)))) => {
                    // Limit: średnio 10 wiadomości na sekundę.
                    budget = (budget + last.elapsed().as_secs_f32() * 10.0).min(40.0);
                    last = Instant::now();
                    if budget < 1.0 { continue }
                    budget -= 1.0;
                    if let Ok(v) = serde_json::from_str::<Value>(&t) { handle(&s, &u, conn, &v) }
                }
                Ok(Some(Ok(Message::Close(_)))) | Ok(None) | Ok(Some(Err(_))) | Err(_) => break,
                _ => {}
            }
        }
    }
    {
        let mut l = s.live.lock().unwrap();
        if let Some(p) = l.get_mut(&u.uuid) {
            p.conns.retain(|c| c.conn != conn);
            if p.game == conn {
                (p.detail, p.server, p.join) = Default::default();
            }
            if p.conns.is_empty() {
                l.remove(&u.uuid);
            }
        }
    }
    s.announce(&u.uuid);
}

/// Adres trafia do argumentów gry u znajomego, więc przepuszczamy tylko host z opcjonalnym portem.
fn valid_address(a: &str) -> bool {
    (1..=255).contains(&a.len()) && !a.starts_with('-') && a.chars().all(|c| c.is_ascii_alphanumeric() || ".-_:[]".contains(c))
}

fn handle(s: &S, u: &User, conn: u64, v: &Value) {
    match v["t"].as_str().unwrap_or("") {
        "chat" => {
            let (to, text) = (v["to"].as_str().unwrap_or(""), v["text"].as_str().unwrap_or("").trim());
            if text.is_empty() || text.chars().count() > 500 || !s.friends(&u.uuid).unwrap_or_default().iter().any(|f| f == to) {
                return;
            }
            let ts = now();
            let _ = s.db.lock().unwrap().execute("INSERT INTO messages(sender,target,text,ts) VALUES(?,?,?,?)", params![u.uuid, to, text, ts]);
            let m = json!({"t":"chat","from":u.uuid,"name":u.name,"to":to,"text":text,"ts":ts});
            s.send(to, &m);
            s.send(&u.uuid, &m);
        }
        "status" => {
            let d: String = v["detail"].as_str().unwrap_or("").chars().take(80).collect();
            if let Some(p) = s.live.lock().unwrap().get_mut(&u.uuid) {
                p.detail = d;
                p.game = conn;
                p.join = v["join"]["address"].as_str().filter(|a| valid_address(a)).map(|a| {
                    let mc: String = v["join"]["mc"].as_str().unwrap_or("").chars().take(32).collect();
                    json!({"address":a,"mc":mc})
                });
            }
            s.announce(&u.uuid);
        }
        // `server` to skrót adresu, a `null` wyłącza udostępnianie.
        "pos" => {
            let srv = v["server"].as_str().filter(|x| x.len() == 64).map(String::from);
            if let Some(p) = s.live.lock().unwrap().get_mut(&u.uuid) {
                p.server = srv.clone();
                p.game = conn;
            }
            let (Some(srv), Some(x), Some(y), Some(z)) = (srv, v["x"].as_f64(), v["y"].as_f64(), v["z"].as_f64()) else { return };
            let dim: String = v["dim"].as_str().unwrap_or("").chars().take(64).collect();
            let m = json!({"t":"pos","uuid":u.uuid,"name":u.name,"dim":dim,"x":x,"y":y,"z":z});
            for f in s.friends(&u.uuid).unwrap_or_default() {
                // Pozycję dostaje tylko znajomy, który sam ją udostępnia na tym samym serwerze.
                let same = s.live.lock().unwrap().get(&f).is_some_and(|p| p.server.as_ref() == Some(&srv));
                if same {
                    s.send(&f, &m);
                }
            }
        }
        _ => {}
    }
}

fn router(s: S) -> Router {
    Router::new()
        .route("/", get(|| async { "Lisek social" }))
        .route("/auth/challenge", post(challenge))
        .route("/auth/verify", post(verify))
        .route("/friends", get(list_friends))
        .route("/friends/request", post(request_friend))
        .route("/friends/accept", post(accept_friend))
        .route("/friends/remove", post(remove_friend))
        .route("/chat/{uuid}", get(history))
        .route("/cape", put(put_cape).layer(DefaultBodyLimit::max(1 << 20)))
        .route("/cape/{uuid}", get(get_cape))
        .route("/hat", put(put_hat))
        .route("/cosmetics", get(cosmetics))
        .route("/packs", put(put_pack).layer(DefaultBodyLimit::max(100 << 20)))
        .route("/packs/{id}", get(get_pack).delete(delete_pack))
        .route("/ws", get(ws))
        .with_state(s)
}

fn app(db: &str, dev: bool) -> anyhow::Result<S> {
    Ok(Arc::new(App {
        db: Mutex::new(init(db)?),
        live: Default::default(),
        challenges: Default::default(),
        http: reqwest::Client::builder().timeout(Duration::from_secs(10)).build()?,
        dev,
    }))
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let addr = std::env::var("LISEK_ADDR").unwrap_or_else(|_| "127.0.0.1:8787".into());
    let db = std::env::var("LISEK_DB").unwrap_or_else(|_| "lisek.db".into());
    let dev = std::env::var("LISEK_DEV_AUTH").is_ok_and(|v| v == "1");
    if dev {
        // Tryb testowy nie sprawdza tożsamości, więc nie może działać publicznie.
        anyhow::ensure!(addr.starts_with("127.0.0.1:"), "LISEK_DEV_AUTH działa tylko na 127.0.0.1");
        eprintln!("UWAGA: tryb testowy bez weryfikacji kont");
    }
    let l = tokio::net::TcpListener::bind(&addr).await?;
    println!("Nasłuchuję na http://{addr}");
    axum::serve(l, router(app(&db, dev)?)).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio_tungstenite::tungstenite::{client::IntoClientRequest, Message as M};

    struct Cl {
        base: String,
        tok: String,
        id: String,
        c: reqwest::Client,
    }
    impl Cl {
        async fn new(base: &str, name: &str) -> Cl {
            let c = reqwest::Client::new();
            let ch: Value = c.post(format!("{base}/auth/challenge")).send().await.unwrap().json().await.unwrap();
            let v: Value = c.post(format!("{base}/auth/verify")).json(&json!({"name":name,"server_id":ch["server_id"]})).send().await.unwrap().json().await.unwrap();
            Cl { base: base.into(), tok: v["token"].as_str().unwrap().into(), id: v["uuid"].as_str().unwrap().into(), c }
        }
        async fn call(&self, m: &str, p: &str, b: Value) -> (u16, Value) {
            let r = self.c.request(m.parse().unwrap(), format!("{}{p}", self.base)).bearer_auth(&self.tok).json(&b).send().await.unwrap();
            (r.status().as_u16(), r.json().await.unwrap_or(Value::Null))
        }
        async fn put(&self, p: &str, b: Vec<u8>) -> (u16, Value) {
            let r = self.c.put(format!("{}{p}", self.base)).bearer_auth(&self.tok).body(b).send().await.unwrap();
            (r.status().as_u16(), r.json().await.unwrap_or(Value::Null))
        }
        async fn ws(&self) -> Ws {
            let mut r = format!("{}/ws", self.base.replace("http", "ws")).into_client_request().unwrap();
            r.headers_mut().insert("Authorization", format!("Bearer {}", self.tok).parse().unwrap());
            tokio_tungstenite::connect_async(r).await.unwrap().0
        }
    }
    type Ws = tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;
    async fn wait(w: &mut Ws, t: &str) -> Option<Value> {
        tokio::time::timeout(Duration::from_millis(700), async {
            while let Some(Ok(m)) = w.next().await {
                if let M::Text(x) = m {
                    let v: Value = serde_json::from_str(&x).unwrap();
                    if v["t"] == t {
                        return Some(v);
                    }
                }
            }
            None
        })
        .await
        .ok()
        .flatten()
    }
    async fn start() -> String {
        let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let a = format!("http://{}", l.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(l, router(app(":memory:", true).unwrap())).await });
        a
    }
    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut o = vec![];
        let mut e = png::Encoder::new(&mut o, w, h);
        e.set_color(png::ColorType::Rgba);
        e.write_header().unwrap().write_image_data(&vec![200; (w * h * 4) as usize]).unwrap();
        o
    }

    #[tokio::test]
    async fn social_flow() {
        let b = start().await;
        let (a, c, x) = (Cl::new(&b, "Ala").await, Cl::new(&b, "Bob").await, Cl::new(&b, "Obcy").await);
        assert_eq!(a.call("POST", "/friends/request", json!({"name":"nikt"})).await.0, 404);
        assert_eq!(a.call("POST", "/friends/request", json!({"name":"bob"})).await.0, 200);
        // Zapraszający nie może sam przyjąć zaproszenia, a obcy cudzego.
        assert_eq!(a.call("POST", "/friends/accept", json!({"uuid":c.id})).await.0, 400);
        assert_eq!(x.call("POST", "/friends/accept", json!({"uuid":a.id})).await.0, 400);
        let (mut wa, mut wc, mut wx) = (a.ws().await, c.ws().await, x.ws().await);
        let msg = |v: Value| M::Text(v.to_string().into());
        // Przed akceptacją czat nie działa.
        wa.send(msg(json!({"t":"chat","to":c.id,"text":"za wcześnie"}))).await.unwrap();
        assert!(wait(&mut wc, "chat").await.is_none());
        assert_eq!(c.call("POST", "/friends/accept", json!({"uuid":a.id})).await.0, 200);
        wa.send(msg(json!({"t":"chat","to":c.id,"text":"hej"}))).await.unwrap();
        assert_eq!(wait(&mut wc, "chat").await.unwrap()["text"], "hej");
        assert_eq!(c.call("GET", &format!("/chat/{}", a.id), json!({})).await.1.as_array().unwrap().len(), 1);
        assert_eq!(x.call("GET", &format!("/chat/{}", a.id), json!({})).await.1.as_array().unwrap().len(), 0);
        // Pozycja: tylko gdy obie strony udostępniają ją na tym samym serwerze.
        let pos = |s: &str| msg(json!({"t":"pos","server":s.repeat(64),"dim":"o","x":1.0,"y":2.0,"z":3.0}));
        wa.send(pos("a")).await.unwrap();
        assert!(wait(&mut wc, "pos").await.is_none());
        wc.send(pos("b")).await.unwrap();
        wa.send(pos("a")).await.unwrap();
        assert!(wait(&mut wc, "pos").await.is_none());
        wc.send(pos("a")).await.unwrap();
        wx.send(pos("a")).await.unwrap();
        tokio::time::sleep(Duration::from_millis(100)).await;
        wa.send(pos("a")).await.unwrap();
        assert_eq!(wait(&mut wc, "pos").await.unwrap()["uuid"], a.id.as_str());
        assert!(wait(&mut wx, "pos").await.is_none());
        // Status po rozłączeniu.
        drop(wa);
        let mut off = false;
        while let Some(p) = wait(&mut wc, "presence").await {
            off = p["online"] == false;
        }
        assert!(off);
    }

    #[tokio::test]
    async fn join_friend() {
        let b = start().await;
        let (a, c, x) = (Cl::new(&b, "Ala").await, Cl::new(&b, "Bob").await, Cl::new(&b, "Obcy").await);
        a.call("POST", "/friends/request", json!({"name":"Bob"})).await;
        a.call("POST", "/friends/request", json!({"name":"Obcy"})).await;
        // Ala ma otwarty launcher i grę.
        let (_launcher, mut game) = (a.ws().await, a.ws().await);
        let status = |addr: &str| M::Text(json!({"t":"status","detail":"Gra","join":{"address":addr,"mc":"26.4.1"}}).to_string().into());
        let seen = |r: (u16, Value)| r.1["friends"][0].clone();
        let pause = || tokio::time::sleep(Duration::from_millis(100));
        game.send(status("mc.example.org:25570")).await.unwrap();
        pause().await;
        // Samo zaproszenie nie ujawnia serwera.
        assert!(seen(c.call("GET", "/friends", json!({})).await)["join"].is_null());
        c.call("POST", "/friends/accept", json!({"uuid":a.id})).await;
        assert_eq!(seen(c.call("GET", "/friends", json!({})).await)["join"], json!({"address":"mc.example.org:25570","mc":"26.4.1"}));
        assert!(seen(x.call("GET", "/friends", json!({})).await)["join"].is_null());
        for zly in ["--demo", "a b", "x/../y", ""] {
            game.send(status(zly)).await.unwrap();
            pause().await;
            assert!(seen(c.call("GET", "/friends", json!({})).await)["join"].is_null(), "{zly}");
        }
        // Po zamknięciu gry znika serwer i opis, choć launcher nadal jest online.
        game.send(status("mc.example.org")).await.unwrap();
        drop(game);
        pause().await;
        let f = seen(c.call("GET", "/friends", json!({})).await);
        assert_eq!((&f["online"], &f["detail"], &f["join"]), (&json!(true), &json!(""), &Value::Null));
    }

    #[tokio::test]
    async fn cosmetics_and_packs() {
        let b = start().await;
        let (a, c) = (Cl::new(&b, "Ala").await, Cl::new(&b, "Bob").await);
        assert_eq!(a.put("/cape", png(64, 64)).await.0, 400);
        assert_eq!(a.put("/cape", b"x".to_vec()).await.0, 400);
        assert_eq!(a.put("/cape", png(64, 32)).await.0, 200);
        assert_eq!(a.call("PUT", "/hat", json!({"hat":"crown"})).await.0, 200);
        assert_eq!(a.call("PUT", "/hat", json!({"hat":"../x"})).await.0, 400);
        let v = c.call("GET", &format!("/cosmetics?uuids={},{}", a.id, c.id), json!({})).await.1;
        assert_eq!(v[&a.id], json!({"hat":"crown","cape":true}));
        assert_eq!(v[&c.id]["cape"], false);
        assert_eq!(a.put("/packs", b"zle".to_vec()).await.0, 400);
        let id = a.put("/packs", b"PK\x03\x04reszta".to_vec()).await.1["id"].as_str().unwrap().to_string();
        assert_eq!(c.call("DELETE", &format!("/packs/{id}"), json!({})).await.0, 400);
        assert_eq!(a.call("DELETE", &format!("/packs/{id}"), json!({})).await.0, 200);
        let bad = Cl { tok: "zly".into(), ..a };
        assert_eq!(bad.call("GET", "/friends", json!({})).await.0, 401);
    }
}

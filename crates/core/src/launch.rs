use crate::{auth::Account, loader::Loader, version::VersionInfo, *};
use serde_json::Value;
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};

/// Rozbija argumenty JVM z uwzględnieniem cudzysłowów.
pub fn split_args(s: &str) -> Vec<String> {
    let (mut out, mut cur, mut q, mut any) = (vec![], String::new(), None, false);
    for c in s.chars() {
        match (q, c) {
            (Some(x), c) if c == x => q = None,
            (None, '"' | '\'') => {
                q = Some(c);
                any = true
            }
            (None, c) if c.is_whitespace() => {
                if any || !cur.is_empty() {
                    out.push(std::mem::take(&mut cur));
                    any = false
                }
            }
            (_, c) => cur.push(c),
        }
    }
    if any || !cur.is_empty() {
        out.push(cur);
    }
    out
}

fn collect(args: &[Value], features: &HashMap<String, bool>) -> Vec<String> {
    let mut out = vec![];
    for a in args {
        match a {
            Value::String(s) => out.push(s.clone()),
            Value::Object(o) => {
                let rules: Vec<version::Rule> = o.get("rules").and_then(|r| serde_json::from_value(r.clone()).ok()).unwrap_or_default();
                if version::allowed(&rules, features) {
                    match o.get("value") {
                        Some(Value::String(s)) => out.push(s.clone()),
                        Some(Value::Array(v)) => out.extend(v.iter().filter_map(|x| x.as_str().map(String::from))),
                        _ => {}
                    }
                }
            }
            _ => {}
        }
    }
    out
}

pub fn fill(s: &str, vars: &HashMap<&str, String>) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find("${") {
        out.push_str(&rest[..i]);
        let Some(e) = rest[i..].find('}') else { break };
        let k = &rest[i + 2..i + e];
        match vars.get(k) {
            Some(v) => out.push_str(v),
            None => out.push_str(&rest[i..i + e + 1]),
        }
        rest = &rest[i + e + 1..];
    }
    out + rest
}

/// Host z opcjonalnym portem, bez niczego, co gra wzięłaby za kolejny argument.
fn valid_address(a: &str) -> bool {
    (1..=255).contains(&a.len()) && !a.starts_with('-') && a.chars().all(|c| c.is_ascii_alphanumeric() || ".-_:[]".contains(c))
}
fn split_address(a: &str) -> (&str, u16) {
    let ipv6 = a.matches(':').count() > 1 && !a.contains("]:");
    match a.rsplit_once(':') {
        Some((h, p)) if !ipv6 => (h, p.parse().unwrap_or(25565)),
        _ => (a, 25565),
    }
}

impl Core {
    /// Pobiera wszystko, co potrzebne do gry, bez uruchamiania.
    pub async fn prepare(&self, id: &str) -> Result<(VersionInfo, PathBuf)> {
        let _g = self.install_lock.lock().await;
        let i = self.instance(id)?;
        self.progress(id, "Sprawdzanie plików", 0, 1);
        let v = self.resolve_version(id, &i.mc, i.loader, &i.loader_version).await?;
        let java = match i.java_path.clone().filter(|p| !p.is_empty()) {
            Some(p) => PathBuf::from(p),
            None => self.ensure_java(id, &v).await?,
        };
        self.ensure_client(&v, &i.mc).await?;
        self.ensure_libs(id, &v.libraries).await?;
        self.ensure_assets(id, &v, &self.game_dir(id)?).await?;
        self.progress(id, "Gotowe", 1, 1);
        Ok((v, java))
    }

    pub async fn command(&self, id: &str, acc: Option<&Account>, quick_world: Option<&str>, quick_server: Option<&str>) -> Result<(PathBuf, Vec<String>)> {
        let i = self.instance(id)?;
        let set = self.settings();
        let (v, java) = self.prepare(id).await?;
        let game = self.game_dir(id)?;
        let assets = self.ensure_assets(id, &v, &game).await?;
        let libs = self.ensure_libs(id, &v.libraries).await?;

        let natives = self.instance_dir(id)?.join("natives");
        let _ = std::fs::remove_dir_all(&natives);
        std::fs::create_dir_all(&natives)?;
        let mut cp: Vec<String> = vec![];
        for l in &libs {
            if l.native {
                extract_natives(&l.download.path, &natives)?;
            } else {
                let p = l.download.path.to_string_lossy().into_owned();
                if !cp.contains(&p) {
                    cp.push(p);
                }
            }
        }
        cp.push(self.client_jar(&i.mc)?.to_string_lossy().into_owned());
        let sep = if cfg!(windows) { ";" } else { ":" };
        let s = |p: &std::path::Path| p.to_string_lossy().into_owned();
        let token = acc.map(|a| a.access_token.clone()).unwrap_or_else(|| "0".into());
        let uuid = acc.map(|a| a.uuid.replace('-', "")).unwrap_or_else(|| "0".repeat(32));
        let vars: HashMap<&str, String> = HashMap::from([
            ("auth_player_name", acc.map(|a| a.name.clone()).unwrap_or_else(|| "Player".into())),
            ("auth_uuid", uuid.clone()),
            ("auth_access_token", token.clone()),
            ("auth_session", format!("token:{token}:{uuid}")),
            ("auth_xuid", String::new()),
            ("clientid", String::new()),
            ("user_type", "msa".into()),
            ("user_properties", "{}".into()),
            ("version_name", i.mc.clone()),
            ("version_type", v.kind.clone().unwrap_or_default()),
            ("game_directory", s(&game)),
            ("assets_root", s(&self.dir("assets"))),
            ("game_assets", s(&assets)),
            ("assets_index_name", v.asset_index.as_ref().map(|a| a.id.clone()).unwrap_or_default()),
            ("natives_directory", s(&natives)),
            ("launcher_name", "LisekLauncher".into()),
            ("launcher_version", env!("CARGO_PKG_VERSION").into()),
            ("classpath", cp.join(sep)),
            ("classpath_separator", sep.into()),
            ("library_directory", s(&self.dir("libraries"))),
            ("quickPlaySingleplayer", quick_world.unwrap_or("").into()),
            ("quickPlayMultiplayer", quick_server.unwrap_or("").into()),
        ]);
        let features = HashMap::from([
            ("is_demo_user".to_string(), acc.is_none()),
            ("is_quick_play_singleplayer".to_string(), quick_world.is_some()),
            ("is_quick_play_multiplayer".to_string(), quick_server.is_some()),
        ]);

        let mem = i.memory_mb.unwrap_or(set.memory_mb).max(512);
        let mut args = vec![format!("-Xmx{mem}M"), format!("-Xms{}M", mem.min(1024))];
        args.extend(split_args(i.jvm_args.as_deref().unwrap_or(&set.jvm_args)));
        let modern = v.arguments.as_ref().filter(|a| !a.jvm.is_empty());
        match modern {
            Some(a) => args.extend(collect(&a.jvm, &features).iter().map(|x| fill(x, &vars))),
            None => {
                if cfg!(target_os = "macos") {
                    args.push("-XstartOnFirstThread".into());
                }
                args.push(format!("-Djava.library.path={}", s(&natives)));
                args.push("-cp".into());
                args.push(cp.join(sep));
            }
        }
        // Oficjalna konfiguracja log4j łata też Log4Shell w wersjach 1.7–1.18.
        if let Some(c) = v.logging.as_ref().and_then(|l| l.get("client")) {
            let f = &c["file"];
            if let (Some(name), Some(url), Some(arg)) = (f["id"].as_str(), f["url"].as_str(), c["argument"].as_str()) {
                let p = util::safe_join(&self.dir("assets"), &format!("log_configs/{name}"))?;
                self.http.download(&net::Download::new(url, p.clone(), f["sha1"].as_str().map(Into::into), f["size"].as_u64())).await?;
                args.push(arg.replace("${path}", &s(&p)));
            }
        }
        if i.loader == Loader::Forge || i.loader == Loader::Neoforge {
            // Stare wersje Forge odrzucają pliki z nowszymi podpisami.
            args.push("-Dfml.ignoreInvalidMinecraftCertificates=true".into());
            args.push("-Dfml.ignorePatchDiscrepancies=true".into());
        }
        args.push(v.main_class.clone().ok_or_else(|| anyhow!("Brak klasy głównej"))?);
        if let Some(old) = &v.minecraft_arguments {
            args.extend(old.split_whitespace().map(|x| fill(x, &vars)));
            if acc.is_none() {
                args.push("--demo".into());
            }
        } else if let Some(a) = &v.arguments {
            args.extend(collect(&a.game, &features).iter().map(|x| fill(x, &vars)));
        }
        if let Some(q) = quick_server.filter(|_| !args.iter().any(|a| a == "--quickPlayMultiplayer")) {
            // Wersje sprzed 1.20 mają osobne argumenty adresu i portu.
            let (host, port) = split_address(q);
            args.extend(["--server".into(), host.into(), "--port".into(), port.to_string()]);
        }
        Ok((java, args))
    }

    /// Uruchamia grę. Bez konta działa wyłącznie oficjalne demo, i to tylko w wersji deweloperskiej.
    pub async fn launch(&self, id: &str, quick_world: Option<String>, quick_server: Option<String>) -> Result<()> {
        if !auth::DEMO && self.active_account().await?.is_none() {
            bail!("Zaloguj się przez Microsoft, aby grać");
        }
        if let Some(q) = &quick_server {
            // Adres może pochodzić od znajomego.
            if !valid_address(q) {
                bail!("Nieprawidłowy adres serwera");
            }
            if self.active_account().await?.is_none() {
                bail!("Zaloguj się, aby grać na serwerach. Demo działa tylko w pojedynkę.");
            }
        }
        let (kill, mut killed) = tokio::sync::mpsc::channel(1);
        {
            let mut r = self.running.lock().await;
            if r.contains_key(id) {
                bail!("Ten profil jest już uruchomiony");
            }
            r.insert(id.into(), kill);
        }
        let started = async {
            let acc = self.active_account().await?;
            let mut inst = self.instance(id)?;
            if inst.backup_on_launch {
                self.progress(id, "Kopia zapasowa światów", 0, 1);
                self.backup_all(id).await?;
            }
            // Kopia do szukania zepsutego moda ma mieć dokładnie wybrane mody.
            let test = bisect::is_test(id);
            if self.settings().install_hud && !test {
                self.ensure_hud(&inst).await?;
            }
            let (java, args) = self.command(id, acc.as_ref(), quick_world.as_deref(), quick_server.as_deref()).await?;
            let game = self.game_dir(id)?;
            let mut cmd = tokio::process::Command::new(&java);
            cmd.args(&args).current_dir(&game).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
            if let Some(s) = self.social.lock().await.as_ref().filter(|_| !test) {
                cmd.env("LISEK_SOCIAL_URL", &s.url).env("LISEK_SOCIAL_TOKEN", &s.token);
                let set = self.settings();
                cmd.env("LISEK_SHARE_POSITION", if set.share_position { "1" } else { "0" });
                cmd.env("LISEK_SHARE_SERVER", if set.share_server { "1" } else { "0" });
            }
            #[cfg(windows)]
            cmd.creation_flags(0x0800_0000);
            let child = cmd.spawn().with_context(|| format!("Nie udało się uruchomić Javy: {}", java.display()))?;
            inst.last_played = Some(chrono::Utc::now().timestamp());
            self.save_instance(&inst)?;
            Ok::<_, anyhow::Error>(child)
        }
        .await;
        let mut child = match started {
            Ok(c) => c,
            Err(e) => {
                self.running.lock().await.remove(id);
                return Err(e);
            }
        };
        (self.sink)(Event::Started { instance: id.into() });
        let (core, id) = (self.clone(), id.to_string());
        let t0 = std::time::Instant::now();
        let start = std::time::SystemTime::now();
        let secret = core.active_account().await.ok().flatten().map(|a| a.access_token);
        let out = tokio::spawn(pump(core.clone(), id.clone(), child.stdout.take().unwrap(), secret.clone()));
        let err = tokio::spawn(pump(core.clone(), id.clone(), child.stderr.take().unwrap(), secret));
        tokio::spawn(async move {
            let mut stopped = false;
            let status = tokio::select! {
                s = child.wait() => s.ok(),
                _ = killed.recv() => { stopped = true; let _ = child.kill().await; child.wait().await.ok() }
            };
            let tail = [out.await.unwrap_or_default(), err.await.unwrap_or_default()].concat().join("\n");
            core.running.lock().await.remove(&id);
            if let Ok(mut i) = core.instance(&id) {
                i.play_seconds += t0.elapsed().as_secs();
                let _ = core.save_instance(&i);
            }
            let code = status.and_then(|s| s.code());
            let crash = (!stopped && code != Some(0)).then(|| core.diagnose(&id, start, &tail));
            (core.sink)(Event::Exited { instance: id, code, crash });
        });
        Ok(())
    }

    pub async fn stop(&self, id: &str) -> Result<()> {
        if let Some(k) = self.running.lock().await.get(id) {
            let _ = k.try_send(());
        }
        Ok(())
    }

    /// Wgrywa wbudowany mod HUD do zgodnego profilu Fabric. Plik leży w katalogu `hud` launchera.
    pub(crate) async fn ensure_hud(&self, i: &instance::Instance) -> Result<()> {
        if i.loader != Loader::Fabric {
            return Ok(());
        }
        let src = self.dir("hud").join(format!("lisek-hud-{}.jar", i.mc));
        if !src.exists() {
            return Ok(());
        }
        let dst = self.game_dir(&i.id)?.join("mods").join("lisek-hud.jar");
        if dst.with_extension("jar.disabled").exists() {
            return Ok(());
        }
        std::fs::create_dir_all(dst.parent().unwrap())?;
        if !dst.exists() || util::sha1_file(&dst)? != util::sha1_file(&src)? {
            std::fs::copy(&src, &dst)?;
        }
        if !self.has_mod(&i.id, "P7dR8mSH", "fabric-api")? {
            self.progress(&i.id, "Fabric API dla HUD", 0, 1);
            self.install_content(&i.id, content::Provider::Modrinth, content::Kind::Mod, "P7dR8mSH", None, None).await?;
        }
        Ok(())
    }
}

fn extract_natives(jar: &std::path::Path, dst: &std::path::Path) -> Result<()> {
    let mut z = zip::ZipArchive::new(std::fs::File::open(jar)?)?;
    for i in 0..z.len() {
        let mut f = z.by_index(i)?;
        let n = f.name().to_string();
        if f.is_dir() || n.starts_with("META-INF") || ![".dll", ".so", ".dylib", ".jnilib"].iter().any(|e| n.ends_with(e)) {
            continue;
        }
        let to = util::safe_name(dst, n.rsplit('/').next().unwrap_or(&n))?;
        std::io::copy(&mut f, &mut std::fs::File::create(to)?)?;
    }
    Ok(())
}

/// Czyta wyjście gry, zamienia zdarzenia XML log4j na zwykłe linie i zwraca końcówkę do analizy.
async fn pump(core: Core, id: String, r: impl AsyncRead + Unpin, secret: Option<String>) -> Vec<String> {
    let mut r = BufReader::new(r);
    let mut p = logs::StreamParser::default();
    let mut tail = std::collections::VecDeque::new();
    let mut buf = vec![];
    loop {
        buf.clear();
        match r.read_until(b'\n', &mut buf).await {
            Ok(0) | Err(_) => break,
            _ => {}
        }
        let mut line = String::from_utf8_lossy(&buf).trim_end().to_string();
        if let Some(s) = secret.as_deref().filter(|s| s.len() > 8) {
            line = line.replace(s, "<token>");
        }
        for (level, line) in p.push(&line) {
            tail.push_back(line.clone());
            if tail.len() > 1500 {
                tail.pop_front();
            }
            (core.sink)(Event::Log { instance: id.clone(), level, line });
        }
    }
    tail.into()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn server_address() {
        assert!(valid_address("mc.example.org:25570") && valid_address("[::1]:25565"));
        assert!(!valid_address("--demo") && !valid_address("a b") && !valid_address(""));
        assert_eq!(split_address("mc.example.org:25570"), ("mc.example.org", 25570));
        assert_eq!(split_address("mc.example.org"), ("mc.example.org", 25565));
        assert_eq!(split_address("[::1]:7"), ("[::1]", 7));
        assert_eq!(split_address("::1"), ("::1", 25565));
    }
    #[test]
    fn args() {
        assert_eq!(split_args(r#"-Xa  "-Db=c d" -e"#), ["-Xa", "-Db=c d", "-e"]);
        let v = HashMap::from([("a", "1".to_string())]);
        assert_eq!(fill("x${a}y${b}${a}", &v), "x1y${b}1");
    }
}

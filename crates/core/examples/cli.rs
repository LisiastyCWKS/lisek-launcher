//! Narzędzie testowe: `cargo run -p lisek-core --example cli -- <katalog> <polecenie> ...`
use lisek_core::{content::*, loader::Loader, *};
use std::sync::Arc;

#[tokio::main]
async fn main() -> Result<()> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let verbose = std::env::var("V").is_ok();
    let sink: EventSink = Arc::new(move |e| {
        match &e {
            Event::Progress { stage, done, total, .. } if verbose || done == total => println!("  {stage} {done}/{total}"),
            Event::Log { line, .. } => println!("| {line}"),
            Event::Exited { code, crash, .. } => println!("EXIT {code:?} {}", serde_json::to_string(crash).unwrap()),
            _ => {}
        }
        let _ = tx.send(e);
    });
    let core = Core::new(a[0].clone().into(), sink)?;
    let arg = |i: usize| a.get(i).map(String::as_str).unwrap_or("");
    match arg(1) {
        "create" => println!("{}", core.create_instance(arg(2), arg(3), Loader::parse(arg(4)).unwrap(), a.get(5).cloned()).await?.id),
        "prepare" => println!("java: {}", core.prepare(arg(2)).await?.1.display()),
        "preset" => println!("brak: {:?}", core.install_preset(arg(2), arg(3)).await?),
        "search" => {
            let q = Search { provider: Provider::Modrinth, kind: Kind::Mod, query: arg(2).into(), mc: Some(arg(3).into()), loader: Loader::parse(arg(4)), offset: 0, category: None, sort: Sort::Relevance };
            for h in core.search(&q).await?.0 { println!("{} {}", h.id, h.title) }
        }
        "install" => println!("{:?}", core.install_content(arg(2), Provider::Modrinth, Kind::Mod, arg(3), a.get(4).map(String::as_str), None).await?),
        "list" => for c in core.content(arg(2))? { println!("{} {:?}", c.path, c.source.map(|s| s.title)) },
        "updates" => println!("{:#?}", core.updates(arg(2)).await?),
        "update-all" => for u in core.updates(arg(2)).await? { core.apply_update(arg(2), &u.path, &u.version).await? },
        "modpack" => { let i = core.install_modpack(Provider::Modrinth, arg(2), None).await?; println!("{} {:?}", i.instance.id, i.manual) }
        "code" => println!("{}", core.share_code(arg(2))?),
        "import-code" => println!("{}", core.import_code(arg(2)).await?.instance.id),
        "export" => core.export_mrpack(arg(2), "1.0.0", std::path::Path::new(arg(3))).await?,
        "import-pack" => println!("{}", core.install_pack_file(std::path::Path::new(arg(2))).await?.instance.id),
        "detect" => for f in import::detect() { println!("{} | {} | {} {:?}", f.launcher, f.name, f.mc, f.loader) },
        "loaders" => for l in ["fabric", "quilt", "forge", "neoforge"] { println!("{l}: {:?}", core.best_loader(Loader::parse(l).unwrap(), arg(2)).await) },
        "skin" => { let s = core.player_skin(arg(2)).await?; println!("{} slim={} {}", s.name, s.slim, s.png.unwrap_or_default()) }
        "official" => core.export_official(arg(2)).await?,
        "bisect" => {
            core.bisect_start(arg(2), true).await?;
            core.bisect_run(arg(2)).await?;
            let mut last = String::new();
            while let Some(e) = rx.recv().await {
                let Event::Bisect { state, .. } = e else { continue };
                let l = serde_json::to_string(&state)?;
                if l != last { println!("{} próba {} mody {:?}", state.phase, state.step, state.testing) }
                last = l;
                if state.phase != "running" { println!("{last}"); break }
            }
            if let Some(c) = core.bisect_view(arg(2)).await?.and_then(|v| v.culprits.into_iter().next()) { core.bisect_end(arg(2), Some(&c.path)).await? }
        }
        // Uruchamia grę, zatrzymuje po N sekundach i wypisuje log.
        "launch" => {
            core.launch(arg(2), None, None).await?;
            let secs = arg(3).parse().unwrap_or(30);
            let t = tokio::time::sleep(std::time::Duration::from_secs(secs));
            tokio::pin!(t);
            loop {
                tokio::select! {
                    _ = &mut t => { core.stop(arg(2)).await?; }
                    e = rx.recv() => if matches!(e, Some(Event::Exited { .. }) | None) { break }
                }
            }
        }
        x => bail!("Nieznane polecenie: {x}"),
    }
    Ok(())
}

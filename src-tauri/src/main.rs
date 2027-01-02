#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Cienka warstwa Tauri: przekazuje polecenia UI do `lisek-core`.
use lisek_core::{content::*, instance::Instance, loader::Loader, settings::Settings, *};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

type C<'a> = State<'a, Core>;
type Res<T> = std::result::Result<T, String>;
fn e(x: impl Into<Error>) -> String {
    format!("{:#}", x.into())
}
type Error = anyhow::Error;

/// Polecenie, które tylko woła metodę rdzenia.
macro_rules! cmd {
    ($name:ident($($a:ident: $t:ty),*) -> $r:ty = |$c:ident| $body:expr) => {
        #[tauri::command]
        async fn $name(core: C<'_>, $($a: $t),*) -> Res<$r> {
            let $c = core.inner();
            $body.map_err(e)
        }
    };
}

cmd!(get_settings() -> Settings = |c| Ok::<_, Error>(c.settings()));
cmd!(save_settings(settings: Settings) -> () = |c| c.save_settings(&settings));
cmd!(demo_allowed() -> bool = |_c| Ok::<_, Error>(auth::DEMO));
cmd!(accounts() -> Vec<auth::AccountView> = |c| c.accounts());
cmd!(select_account(uuid: String) -> () = |c| c.select_account(&uuid));
cmd!(remove_account(uuid: String) -> () = |c| c.remove_account(&uuid));
cmd!(manifest() -> version::Manifest = |c| c.manifest().await);
cmd!(loader_versions(loader: Loader, mc: String) -> Vec<loader::LoaderVersion> = |c| c.loader_versions(loader, &mc).await);
cmd!(instances() -> Vec<Instance> = |c| c.instances());
cmd!(create_instance(name: String, mc: String, loader: Loader, version: Option<String>) -> Instance = |c| c.create_instance(&name, &mc, loader, version).await);
cmd!(save_instance(instance: Instance) -> () = |c| async {
    c.instance(&instance.id)?;
    c.save_instance(&instance)
}.await);
cmd!(delete_instance(id: String) -> () = |c| c.delete_instance(&id).await);
cmd!(duplicate_instance(id: String) -> Instance = |c| c.duplicate_instance(&id).await);
cmd!(launch(id: String, world: Option<String>, server: Option<String>) -> () = |c| c.launch(&id, world, server).await);
cmd!(player_skin(name: String) -> skin::Skin = |c| c.player_skin(&name).await);
cmd!(official_available() -> bool = |_c| Ok::<_, Error>(official::available()));
cmd!(launch_official(id: String) -> bool = |c| c.export_official(&id).await.map(|_| official::open()));
cmd!(stop(id: String) -> () = |c| c.stop(&id).await);
cmd!(running() -> Vec<String> = |c| Ok::<_, Error>(c.running.lock().await.keys().cloned().collect()));
cmd!(content(id: String) -> Vec<Item> = |c| c.content(&id));
cmd!(search(query: Search) -> (Vec<Hit>, u64) = |c| c.search(&query).await);
cmd!(project(provider: Provider, project: String) -> Project = |c| c.project(provider, &project).await);
cmd!(screenshots(id: String) -> Vec<shots::Shot> = |c| c.screenshots(&id));
cmd!(screenshot(id: String, name: String) -> String = |c| c.screenshot(&id, &name));
cmd!(textures() -> std::collections::BTreeMap<String, String> = |c| c.textures().await);
cmd!(delete_screenshot(id: String, name: String) -> () = |c| c.delete_screenshot(&id, &name));
cmd!(releases(provider: Provider, kind: Kind, project: String, mc: Option<String>, loader: Option<Loader>) -> Vec<Release> = |c| c.releases(provider, kind, &project, mc.as_deref(), loader).await);
cmd!(install_content(id: String, provider: Provider, kind: Kind, project: String, version: Option<String>, world: Option<String>) -> Vec<String> = |c| c.install_content(&id, provider, kind, &project, version.as_deref(), world.as_deref()).await);
cmd!(install_preset(id: String, preset: String) -> Vec<String> = |c| c.install_preset(&id, &preset).await);
cmd!(presets() -> Vec<(String, String, String, Vec<String>)> = |_c| Ok::<_, Error>(PRESETS.iter().map(|p| (p.0.into(), p.1.into(), p.2.into(), p.3.iter().map(|x| x.to_string()).collect())).collect()));
cmd!(toggle_content(id: String, path: String, enabled: bool) -> () = |c| c.toggle_content(&id, &path, enabled));
cmd!(remove_content(id: String, path: String) -> () = |c| c.remove_content(&id, &path));
cmd!(add_local(id: String, kind: Kind, file: PathBuf, world: Option<String>) -> () = |c| c.add_local_content(&id, kind, &file, world.as_deref()));
cmd!(updates(id: String) -> Vec<Update> = |c| c.updates(&id).await);
cmd!(apply_update(id: String, path: String, version: String) -> () = |c| c.apply_update(&id, &path, &version).await);
cmd!(install_modpack(provider: Provider, project: String, version: Option<String>) -> pack::Installed = |c| c.install_modpack(provider, &project, version.as_deref()).await);
cmd!(install_pack_file(file: PathBuf) -> pack::Installed = |c| c.install_pack_file(&file).await);
cmd!(export_pack(id: String, file: PathBuf) -> () = |c| c.export_mrpack(&id, "1.0.0", &file).await);
cmd!(share_code(id: String) -> String = |c| c.share_code(&id));
cmd!(import_code(code: String) -> pack::Installed = |c| async {
    if code.trim().starts_with("lisek://pack/") { c.install_hosted(&code).await } else { c.import_code(&code).await }
}.await);
cmd!(publish_pack(id: String) -> String = |c| c.publish_pack(&id).await);
cmd!(detect_imports() -> Vec<import::Found> = |_c| Ok::<_, Error>(import::detect()));
cmd!(scan_import(dir: PathBuf) -> Vec<import::Found> = |_c| Ok::<_, Error>(import::scan_dir(&dir)));
cmd!(import_instance(found: import::Found) -> Instance = |c| c.import_found(&found).await);
cmd!(sync_instances(from: String, to: Vec<String>, items: Vec<String>) -> u64 = |c| c.sync_instances(&from, &to, &items).await);
cmd!(worlds(id: String) -> Vec<backup::World> = |c| c.worlds(&id));
cmd!(backups(id: String) -> Vec<backup::Backup> = |c| c.backups(&id));
cmd!(backup_world(id: String, world: String) -> String = |c| c.backup_world(&id, &world).await);
cmd!(restore_backup(id: String, file: String) -> () = |c| c.restore_backup(&id, &file).await);
cmd!(delete_backup(id: String, file: String) -> () = |c| c.delete_backup(&id, &file));
cmd!(bisect_view(id: String) -> Option<bisect::View> = |c| c.bisect_view(&id).await);
cmd!(bisect_start(id: String, auto: bool) -> () = |c| c.bisect_start(&id, auto).await);
cmd!(bisect_run(id: String) -> () = |c| c.bisect_run(&id).await);
cmd!(bisect_answer(id: String, bad: bool) -> () = |c| c.bisect_answer(&id, bad).await);
cmd!(bisect_end(id: String, disable: Option<String>) -> () = |c| c.bisect_end(&id, disable.as_deref()).await);
cmd!(log_files(id: String) -> Vec<logs::LogFile> = |c| c.log_files(&id));
cmd!(read_log(id: String, name: String) -> (String, logs::Diagnosis) = |c| c.read_log(&id, &name).map(|t| { let d = logs::analyze(&t, false); (t, d) }));
cmd!(social_connect() -> () = |c| c.social_connect().await);
cmd!(social_disconnect() -> () = |c| async { c.social_disconnect().await; Ok::<_, Error>(()) }.await);
cmd!(social_online() -> bool = |c| Ok::<_, Error>(c.social.lock().await.is_some()));
cmd!(social_send(message: Value) -> () = |c| c.social_send(message).await);
cmd!(social_call(method: String, path: String, body: Option<Value>) -> Value = |c| c.social_call(&method, &path, body).await);
cmd!(upload_cape(file: Option<PathBuf>) -> Value = |c| async {
    let data = match file { Some(f) => std::fs::read(f)?, None => vec![] };
    c.social_upload("/cape", data).await
}.await);
cmd!(upload_skin(file: PathBuf, slim: bool) -> () = |c| async { c.upload_skin(std::fs::read(file)?, slim).await }.await);

#[tauri::command]
async fn login(app: tauri::AppHandle, core: C<'_>) -> Res<auth::AccountView> {
    core.login(|u| Ok(app.opener().open_url(u, None::<&str>)?)).await.map_err(e)
}
#[tauri::command]
fn open_folder(app: tauri::AppHandle, core: C<'_>, id: String) -> Res<()> {
    let d = core.game_dir(&id).map_err(e)?;
    app.opener().open_path(d.to_string_lossy(), None::<&str>).map_err(e)
}
/// Klucz publiczny i adres wydań wbudowuje workflow. Bez nich launcher działa, tylko się nie aktualizuje.
const UPDATE_KEY: Option<&str> = option_env!("LISEK_UPDATE_KEY");
const UPDATE_URL: Option<&str> = option_env!("LISEK_UPDATE_URL");

#[derive(serde::Serialize)]
struct AppUpdate {
    version: String,
    notes: String,
}
async fn find_update(app: &tauri::AppHandle) -> std::result::Result<Option<tauri_plugin_updater::Update>, Error> {
    use tauri_plugin_updater::UpdaterExt;
    let (Some(key), Some(url)) = (UPDATE_KEY.filter(|k| !k.is_empty()), UPDATE_URL.filter(|u| !u.is_empty())) else { return Ok(None) };
    Ok(app.updater_builder().pubkey(key).endpoints(vec![url::Url::parse(url)?])?.build()?.check().await?)
}
#[tauri::command]
async fn check_update(app: tauri::AppHandle) -> Res<Option<AppUpdate>> {
    let u = find_update(&app).await.map_err(e)?;
    Ok(u.map(|u| AppUpdate { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() }))
}
/// Pobiera wydanie, sprawdza jego podpis i uruchamia launcher ponownie.
#[tauri::command]
async fn install_update(app: tauri::AppHandle, core: C<'_>) -> Res<()> {
    if !core.running.lock().await.is_empty() {
        return Err("Najpierw zamknij grę".into());
    }
    let Some(u) = find_update(&app).await.map_err(e)? else { return Err("Masz najnowszą wersję".into()) };
    let (mut done, mut shown) = (0u64, 0u64);
    let sink = core.sink.clone();
    let send = move |done, total| sink(Event::Progress { task: "update".into(), stage: "Aktualizacja".into(), done, total });
    send(0, 1);
    let data = u
        .download(
            |n, total| {
                done += n as u64;
                if done - shown > 200_000 {
                    shown = done;
                    send(done, total.unwrap_or(done).max(1));
                }
            },
            || {},
        )
        .await
        .map_err(|x| match x {
            tauri_plugin_updater::Error::Minisign(_) => "Podpis aktualizacji się nie zgadza, więc jej nie zainstalowano. Pobierz launcher ze strony wydań.".into(),
            x => e(x),
        })?;
    if !core.running.lock().await.is_empty() {
        return Err("Najpierw zamknij grę".into());
    }
    u.install(data).map_err(e)?;
    app.restart()
}

/// Strony projektów pochodzą z cudzych API, więc dopuszczamy tylko znane adresy.
#[tauri::command]
fn open_page(app: tauri::AppHandle, url: String) -> Res<()> {
    let ok = ["https://modrinth.com/", "https://www.curseforge.com/", "https://curseforge.com/"].iter().any(|p| url.starts_with(p));
    if !ok {
        return Err("Nieznany adres".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(e)
}

/// Odnośnik z opisu moda. Okno pokazuje pełny adres i pyta, zanim tu trafi.
#[tauri::command]
fn open_link(app: tauri::AppHandle, url: String) -> Res<()> {
    let u = url::Url::parse(&url).map_err(|_| "Nieprawidłowy adres".to_string())?;
    if u.scheme() != "https" || !u.username().is_empty() || u.password().is_some() {
        return Err("Otwieramy tylko zwykłe adresy https".into());
    }
    app.opener().open_url(u.as_str(), None::<&str>).map_err(e)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let h = app.handle().clone();
            let sink: EventSink = Arc::new(move |ev| {
                if let Some(w) = h.get_webview_window("main") {
                    match &ev {
                        Event::Started { .. } if h.state::<Core>().settings().hide_on_launch => drop(w.hide()),
                        Event::Exited { .. } => drop(w.show()),
                        _ => {}
                    }
                }
                let _ = h.emit("core", ev);
            });
            let root = std::env::var_os("LISEK_HOME").map(PathBuf::from).unwrap_or_else(Core::default_root);
            let core = Core::new(root, sink)?;
            // Wbudowany HUD: kopiujemy z zasobów aplikacji, żeby działał też po aktualizacji.
            if let Ok(src) = app.path().resolve("hud", tauri::path::BaseDirectory::Resource) {
                if src.is_dir() {
                    util::copy_dir(&src, &core.dir("hud"))?;
                }
            }
            app.manage(core);
            #[cfg(any(windows, target_os = "linux"))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let _ = app.deep_link().register_all();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings, save_settings, accounts, select_account, remove_account, login, manifest, loader_versions, instances, create_instance,
            save_instance, delete_instance, duplicate_instance, launch, stop, running, content, search, releases, install_content, install_preset,
            presets, toggle_content, remove_content, add_local, updates, apply_update, install_modpack, install_pack_file, export_pack, share_code,
            import_code, publish_pack, detect_imports, scan_import, import_instance, sync_instances, worlds, backups, backup_world, restore_backup,
            delete_backup, log_files, read_log, social_connect, social_disconnect, social_online, social_send, social_call, upload_cape, upload_skin,
            open_folder, open_page, open_link, project, screenshots, screenshot, delete_screenshot, textures, check_update, install_update,
            player_skin, official_available, launch_official, demo_allowed, bisect_view, bisect_start, bisect_run, bisect_answer, bisect_end
        ])
        .run(tauri::generate_context!())
        .expect("Nie udało się uruchomić launchera");
}

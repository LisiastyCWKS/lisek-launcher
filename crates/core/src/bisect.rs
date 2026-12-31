//! Szukanie zepsutego moda. Gra startuje z kolejnymi partiami modów, aż zostanie najmniejszy zestaw,
//! który wywołuje problem. Próby działają na kopii profilu bez światów, więc oryginał się nie zmienia.
use crate::{content::Kind, *};
use regex::Regex;
use serde::Deserialize;
use std::collections::VecDeque;
use std::path::Path;
use std::time::{Duration, Instant};
use tokio::sync::mpsc;

/// Zwykłe identyfikatory nie mają dwóch łączników obok siebie, więc kopia nie zderzy się z profilem.
const SUFFIX: &str = "--test";
pub fn is_test(id: &str) -> bool {
    id.ends_with(SUFFIX)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Mod {
    path: String,
    name: String,
    /// Numery modów, bez których ten nie wystartuje.
    needs: Vec<usize>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
struct State {
    auto: bool,
    /// Zależności stoją przed modami, które ich wymagają.
    mods: Vec<Mod>,
    seen: Vec<(Vec<usize>, bool)>,
    /// Gra się zamknęła, ale nie wiadomo, czy problem wystąpił.
    ask: bool,
    error: Option<String>,
    problem: Option<logs::Problem>,
}

#[derive(Debug, PartialEq)]
enum Next {
    Test { set: Vec<usize>, left: u32 },
    Found(Vec<usize>),
    /// Problem występuje nawet bez modów.
    NotMods,
    /// Z kompletem modów problemu nie było.
    NotReproduced,
    /// Wyniki prób sobie przeczą.
    Unstable,
}

#[derive(Debug, Clone, Serialize)]
pub struct Culprit {
    pub path: String,
    pub name: String,
    /// Mody, które bez tego nie zadziałają i trzeba je wyłączyć razem z nim.
    pub also: Vec<String>,
}
#[derive(Debug, Clone, Serialize)]
pub struct View {
    pub auto: bool,
    /// `idle`, `running`, `ask` albo `done`.
    pub phase: String,
    pub step: u32,
    pub left: u32,
    pub total: usize,
    pub testing: Vec<String>,
    /// `found`, `not_mods`, `not_reproduced` albo `unstable`.
    pub result: Option<String>,
    pub culprits: Vec<Culprit>,
    pub problem: Option<logs::Problem>,
    pub error: Option<String>,
}

fn with_needs(mods: &[Mod], set: impl IntoIterator<Item = usize>) -> Vec<usize> {
    let mut on = vec![false; mods.len()];
    let mut todo: Vec<usize> = set.into_iter().collect();
    while let Some(i) = todo.pop() {
        if !std::mem::replace(&mut on[i], true) {
            todo.extend(&mods[i].needs);
        }
    }
    (0..mods.len()).filter(|&i| on[i]).collect()
}
fn dependents(mods: &[Mod], of: usize) -> Vec<usize> {
    (0..mods.len()).filter(|&i| i != of && with_needs(mods, [i]).contains(&of)).collect()
}

/// Ustala następną próbę na podstawie dotychczasowych wyników. Szuka najkrótszego początku listy,
/// który psuje grę: jego ostatni mod jest winny. Potem powtarza to dla modów przed nim, bo
/// konflikt może wymagać kilku naraz.
fn plan(mods: &[Mod], seen: &[(Vec<usize>, bool)]) -> Next {
    let mut bad: Vec<usize> = vec![];
    let mut pool = mods.len();
    let left = |a: usize| usize::BITS - a.saturating_sub(1).leading_zeros() + 1;
    macro_rules! fails {
        ($set:expr, $left:expr) => {{
            let set = with_needs(mods, $set);
            match seen.iter().find(|s| s.0 == set) {
                Some(s) => s.1,
                None => return Next::Test { set, left: $left },
            }
        }};
    }
    loop {
        if fails!(bad.clone(), left(pool)) {
            return if bad.is_empty() { Next::NotMods } else { Next::Found(bad) };
        }
        if pool == 0 {
            return if bad.is_empty() { Next::NotReproduced } else { Next::Unstable };
        }
        let (mut lo, mut hi) = (0, pool);
        while hi - lo > 1 {
            let mid = (lo + hi) / 2;
            if fails!(bad.iter().copied().chain(0..mid), left(hi - lo)) {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        if hi == pool && !fails!(bad.iter().copied().chain(0..pool), 2) {
            return if bad.is_empty() { Next::NotReproduced } else { Next::Unstable };
        }
        bad.push(hi - 1);
        pool = hi - 1;
    }
}

/// Układa mody tak, żeby zależności były wcześniej, i zamienia ich identyfikatory na numery.
fn order(items: Vec<(String, String, modmeta::Meta)>) -> Vec<Mod> {
    let find = |id: &str| items.iter().position(|m| m.2.ids.contains(id));
    let needs: Vec<Vec<usize>> = items.iter().enumerate().map(|(n, m)| m.2.needs.iter().filter_map(|d| find(d)).filter(|&d| d != n).collect()).collect();
    fn visit(i: usize, needs: &[Vec<usize>], done: &mut [bool], out: &mut Vec<usize>) {
        if !std::mem::replace(&mut done[i], true) {
            needs[i].iter().for_each(|&d| visit(d, needs, done, out));
            out.push(i);
        }
    }
    let (mut done, mut out) = (vec![false; items.len()], vec![]);
    (0..items.len()).for_each(|i| visit(i, &needs, &mut done, &mut out));
    let mut at = vec![0; items.len()];
    out.iter().enumerate().for_each(|(new, &old)| at[old] = new);
    out.iter().map(|&i| Mod { path: items[i].0.clone(), name: items[i].1.clone(), needs: needs[i].iter().map(|&d| at[d]).collect() }).collect()
}

/// Twardy link oszczędza miejsce i czas. Gdy system go nie obsługuje, zostaje zwykła kopia.
fn link(a: &Path, b: &Path) -> Result<()> {
    if std::fs::hard_link(a, b).is_err() {
        std::fs::copy(a, b).with_context(|| format!("Nie można skopiować {}", a.display()))?;
    }
    Ok(())
}
/// Tuż po zamknięciu gry system może jeszcze trzymać jej pliki.
async fn remove_dir(p: &Path) -> Result<()> {
    for n in 0.. {
        match std::fs::remove_dir_all(p) {
            Err(_) if n < 20 && p.exists() => tokio::time::sleep(Duration::from_millis(250)).await,
            Err(e) if p.exists() => return Err(e).with_context(|| format!("Nie można usunąć {}", p.display())),
            _ => break,
        }
    }
    Ok(())
}

/// Wynik jednej próby. `None` oznacza, że musi zdecydować gracz.
type Verdict = (Option<bool>, Option<logs::Problem>);

impl Core {
    fn bisect_file(&self, id: &str) -> Result<PathBuf> {
        Ok(self.instance_dir(id)?.join("bisect.json"))
    }
    fn bisect_load(&self, id: &str) -> Result<State> {
        util::read_json(&self.bisect_file(id)?).map_err(|_| anyhow!("Szukanie nie jest rozpoczęte"))
    }
    fn bisect_save(&self, id: &str, s: &State) -> Result<()> {
        util::write_atomic(&self.bisect_file(id)?, &serde_json::to_vec(s)?)
    }

    pub async fn bisect_view(&self, id: &str) -> Result<Option<View>> {
        if !self.bisect_file(id)?.exists() {
            return Ok(None);
        }
        let s = self.bisect_load(id)?;
        let running = self.trials.lock().await.contains_key(id);
        let name = |v: &[usize]| v.iter().map(|&i| s.mods[i].name.clone()).collect::<Vec<_>>();
        let mut v = View {
            auto: s.auto,
            phase: if running { "running" } else if s.ask { "ask" } else { "idle" }.into(),
            step: s.seen.len() as u32 + 1,
            left: 0,
            total: s.mods.len(),
            testing: vec![],
            result: None,
            culprits: vec![],
            problem: s.problem.clone(),
            error: s.error.clone(),
        };
        let r = match plan(&s.mods, &s.seen) {
            Next::Test { set, left } => {
                v.testing = name(&set);
                v.left = left;
                return Ok(Some(v));
            }
            Next::Found(b) => {
                v.culprits = b.iter().map(|&i| Culprit { path: s.mods[i].path.clone(), name: s.mods[i].name.clone(), also: name(&dependents(&s.mods, i)) }).collect();
                "found"
            }
            Next::NotMods => "not_mods",
            Next::NotReproduced => "not_reproduced",
            Next::Unstable => "unstable",
        };
        v.phase = "done".into();
        v.step -= 1;
        v.result = Some(r.into());
        Ok(Some(v))
    }
    async fn bisect_emit(&self, id: &str) {
        if let Ok(Some(state)) = self.bisect_view(id).await {
            (self.sink)(Event::Bisect { instance: id.into(), state });
        }
    }

    /// Przygotowuje kopię profilu. `auto` sam rozpoznaje awarie przy starcie, inaczej ocenia gracz.
    pub async fn bisect_start(&self, id: &str, auto: bool) -> Result<()> {
        let src = self.instance(id)?;
        if self.bisect_file(id)?.exists() {
            bail!("Szukanie w tym profilu już trwa");
        }
        let (game, dir) = (self.game_dir(id)?, self.instance_dir(&format!("{id}{SUFFIX}"))?);
        let items: Vec<_> = self.content(id)?.into_iter().filter(|i| i.kind == Kind::Mod && i.enabled).collect();
        if items.is_empty() {
            bail!("Ten profil nie ma włączonych modów");
        }
        remove_dir(&dir).await?;
        let test = instance::Instance { id: format!("{id}{SUFFIX}"), name: format!("{} (próba)", src.name), backup_on_launch: false, play_seconds: 0, ..src };
        let mods = util::blocking(move || {
            let to = dir.join("minecraft");
            std::fs::create_dir_all(to.join("mods"))?;
            for d in ["config", "defaultconfigs", "kubejs", "scripts", "resources"] {
                if game.join(d).is_dir() {
                    util::copy_dir(&game.join(d), &to.join(d))?;
                }
            }
            for f in ["options.txt", "optionsof.txt", "optionsshaders.txt", "servers.dat"] {
                if game.join(f).is_file() {
                    std::fs::copy(game.join(f), to.join(f))?;
                }
            }
            for d in ["resourcepacks", "shaderpacks"] {
                std::fs::create_dir_all(to.join(d))?;
                for e in std::fs::read_dir(game.join(d)).into_iter().flatten().flatten().filter(|e| e.path().is_file()) {
                    link(&e.path(), &to.join(d).join(e.file_name()))?;
                }
            }
            Ok(order(
                items
                    .into_iter()
                    .map(|i| {
                        let m = modmeta::read(&game.join(&i.path));
                        (i.path, i.source.map(|s| s.title).or(m.name.clone()).unwrap_or(i.name), m)
                    })
                    .collect(),
            ))
        })
        .await?;
        self.save_instance(&test)?;
        self.bisect_save(id, &State { auto, mods, seen: vec![], ask: false, error: None, problem: None })
    }

    /// Uruchamia próbę, a w trybie automatycznym także wszystkie następne.
    pub async fn bisect_run(&self, id: &str) -> Result<()> {
        self.bisect_load(id)?;
        let (tx, rx) = mpsc::channel(1);
        {
            let mut t = self.trials.lock().await;
            if t.contains_key(id) {
                bail!("Próba już trwa");
            }
            t.insert(id.into(), tx);
        }
        let (core, id) = (self.clone(), id.to_string());
        tokio::spawn(async move {
            let r = core.bisect_loop(&id, rx).await;
            core.trials.lock().await.remove(&id);
            if let (Err(e), Ok(mut s)) = (r, core.bisect_load(&id)) {
                s.error = Some(format!("{e:#}"));
                let _ = core.bisect_save(&id, &s);
            }
            core.bisect_emit(&id).await;
        });
        Ok(())
    }

    async fn bisect_loop(&self, id: &str, mut answers: mpsc::Receiver<Option<bool>>) -> Result<()> {
        let test = format!("{id}{SUFFIX}");
        loop {
            let mut s = self.bisect_load(id)?;
            let Next::Test { set, .. } = plan(&s.mods, &s.seen) else { return Ok(()) };
            (s.ask, s.error) = (false, None);
            self.bisect_save(id, &s)?;
            self.bisect_emit(id).await;

            let (from, to) = (self.game_dir(id)?, self.game_dir(&test)?);
            remove_dir(&to.join("mods")).await?;
            std::fs::create_dir_all(to.join("mods"))?;
            for &i in &set {
                let m = &s.mods[i];
                let a = util::safe_join(&from, &m.path)?;
                if !a.is_file() {
                    bail!("Nie ma już pliku moda {}. Zacznij szukanie od nowa.", m.name);
                }
                link(&a, &util::safe_join(&to, &m.path)?)?;
            }

            let (verdict, problem) = self.trial(&test, id, s.auto, &mut answers).await?;
            let Some(bad) = verdict else {
                // Przerwanie szukania usuwa plik stanu, więc go nie odtwarzamy.
                if self.bisect_file(id)?.exists() {
                    s.ask = true;
                    self.bisect_save(id, &s)?;
                }
                return Ok(());
            };
            s.seen.push((set, bad));
            if bad {
                s.problem = problem;
            }
            self.bisect_save(id, &s)?;
            if !s.auto {
                return Ok(());
            }
        }
    }

    /// Uruchamia kopię i czeka na wynik: awarię, spokojne menu główne albo odpowiedź gracza.
    async fn trial(&self, test: &str, id: &str, auto: bool, answers: &mut mpsc::Receiver<Option<bool>>) -> Result<Verdict> {
        let fatal = Regex::new(r"(?i)incompatible mods? found|mods? are incompatible|Minecraft Crash Report ----|LoadingFailedException|ModLoadingException|Missing or unsupported mandatory dependencies|Loading errors encountered|mod loading (?:has )?failed").unwrap();
        let ready = Regex::new(r"Sound engine started|Starting up SoundSystem|OpenAL initialized").unwrap();
        let (tx, mut rx) = mpsc::unbounded_channel();
        let mut core = self.clone();
        let (out, original) = (self.sink.clone(), id.to_string());
        core.sink = Arc::new(move |e| match e {
            // Launcher widzi postęp pobierania, ale nie traktuje próby jak zwykłej gry.
            Event::Progress { stage, done, total, .. } => out(Event::Progress { task: format!("bisect:{original}"), stage, done, total }),
            e => drop(tx.send(e)),
        });
        core.launch(test, None, None).await?;
        let mut tail = VecDeque::new();
        let (mut ready_at, mut fatal_at): (Option<Instant>, Option<Instant>) = (None, None);
        let mut last = Instant::now();
        let mut tick = tokio::time::interval(Duration::from_millis(500));
        let out: Verdict = loop {
            tokio::select! {
                a = answers.recv() => break (a.flatten(), None),
                e = rx.recv() => match e {
                    Some(Event::Log { line, .. }) => {
                        last = Instant::now();
                        if fatal.is_match(&line) { fatal_at.get_or_insert(last); }
                        if ready.is_match(&line) { ready_at.get_or_insert(last); }
                        tail.push_back(line);
                        if tail.len() > 1500 { tail.pop_front(); }
                    }
                    Some(Event::Exited { crash, .. }) => break match crash {
                        Some(d) if auto => (Some(true), d.problems.into_iter().next()),
                        _ if auto && fatal_at.is_some() => (Some(true), None),
                        _ => (None, None),
                    },
                    Some(_) => {}
                    None => break (None, None),
                },
                _ = tick.tick(), if auto => {
                    // Okno z błędem loadera czeka na kliknięcie, więc gra sama się nie zamknie.
                    if fatal_at.is_some_and(|t| t.elapsed() > Duration::from_secs(4)) {
                        let text = tail.iter().cloned().collect::<Vec<_>>().join("\n");
                        break (Some(true), logs::analyze(&text, true).problems.into_iter().next());
                    }
                    if fatal_at.is_none() && ready_at.is_some_and(|t| t.elapsed() > Duration::from_secs(25) || t.elapsed() > Duration::from_secs(10) && last.elapsed() > Duration::from_secs(4)) {
                        break (Some(false), None);
                    }
                }
            }
        };
        while self.running.lock().await.contains_key(test) {
            self.stop(test).await?;
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        Ok(out)
    }

    /// Odpowiedź gracza: `true`, gdy problem wystąpił. Działa w trakcie próby i po zamknięciu gry.
    pub async fn bisect_answer(&self, id: &str, bad: bool) -> Result<()> {
        if let Some(t) = self.trials.lock().await.get(id) {
            let _ = t.try_send(Some(bad));
            return Ok(());
        }
        let mut s = self.bisect_load(id)?;
        if !s.ask {
            bail!("Najpierw uruchom próbę");
        }
        if let Next::Test { set, .. } = plan(&s.mods, &s.seen) {
            s.seen.push((set, bad));
        }
        s.ask = false;
        self.bisect_save(id, &s)?;
        if s.auto {
            return self.bisect_run(id).await;
        }
        self.bisect_emit(id).await;
        Ok(())
    }

    /// Kończy szukanie i usuwa kopię. Gdy podano moda, wyłącza go w oryginale razem z zależnymi od niego.
    pub async fn bisect_end(&self, id: &str, disable: Option<&str>) -> Result<()> {
        if !self.bisect_file(id)?.exists() {
            return Ok(());
        }
        if let (Some(path), Ok(s)) = (disable, self.bisect_load(id)) {
            let i = s.mods.iter().position(|m| m.path == path).ok_or_else(|| anyhow!("Nie ma takiego moda"))?;
            for j in dependents(&s.mods, i).into_iter().chain([i]) {
                self.toggle_content(id, &s.mods[j].path, false)?;
            }
        }
        let f = self.bisect_file(id)?;
        std::fs::remove_file(&f)?;
        loop {
            let Some(t) = self.trials.lock().await.get(id).cloned() else { break };
            let _ = t.try_send(None);
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        // Próba, która skończyła się w tej samej chwili, mogła zapisać wynik jeszcze raz.
        let _ = std::fs::remove_file(&f);
        remove_dir(&self.instance_dir(&format!("{id}{SUFFIX}"))?).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mods(needs: &[&[usize]]) -> Vec<Mod> {
        needs.iter().enumerate().map(|(i, n)| Mod { path: format!("mods/{i}.jar"), name: i.to_string(), needs: n.to_vec() }).collect()
    }
    /// Rozgrywa całe szukanie i zwraca wynik z liczbą prób.
    fn solve(m: &[Mod], broken: impl Fn(&[usize]) -> bool) -> (Next, usize) {
        let mut seen = vec![];
        loop {
            match plan(m, &seen) {
                Next::Test { set, .. } => {
                    for &i in &set {
                        assert!(m[i].needs.iter().all(|d| set.contains(d)), "próba bez zależności: {set:?}");
                    }
                    let b = broken(&set);
                    seen.push((set, b));
                    assert!(seen.len() < 100);
                }
                r => return (r, seen.len()),
            }
        }
    }

    #[test]
    fn finds_every_single_and_pair() {
        let m = mods(&[&[][..]; 40]);
        for a in 0..40 {
            let (r, n) = solve(&m, |s| s.contains(&a));
            assert_eq!(r, Next::Found(vec![a]));
            assert!(n <= 9, "{n}");
            for b in 0..a {
                assert_eq!(solve(&m, |s| s.contains(&a) && s.contains(&b)).0, Next::Found(vec![a, b]));
            }
        }
    }
    #[test]
    fn respects_dependencies() {
        // 2 wymaga 0, 5 wymaga 2 i 3.
        let m = mods(&[&[], &[], &[0], &[], &[], &[2, 3], &[]]);
        for a in 0..7 {
            assert_eq!(solve(&m, |s| s.contains(&a)).0, Next::Found(vec![a]));
        }
        assert_eq!(dependents(&m, 0), vec![2, 5]);
    }
    #[test]
    fn other_outcomes() {
        let m = mods(&[&[][..]; 9]);
        assert_eq!(solve(&m, |_| true), (Next::NotMods, 1));
        assert_eq!(solve(&m, |_| false).0, Next::NotReproduced);
        assert_eq!(solve(&mods(&[&[]]), |s| !s.is_empty()).0, Next::Found(vec![0]));
        // Problem, który nie wraca przy samym winnym ani z niczym innym.
        assert!(matches!(solve(&m, |s| s.len() == 9).0, Next::Found(v) if v.len() == 9));
    }
    #[test]
    fn orders_dependencies_first() {
        let meta = |ids: &[&str], needs: &[&str]| modmeta::Meta { name: None, ids: ids.iter().map(|s| s.to_string()).collect(), needs: needs.iter().map(|s| s.to_string()).collect() };
        let v = order(vec![("a".into(), "A".into(), meta(&["a"], &["lib", "minecraft"])), ("b".into(), "B".into(), meta(&["b"], &["a"])), ("l".into(), "L".into(), meta(&["lib"], &["b"]))]);
        // Cykl a → l → b → a nie zawiesza układania.
        assert_eq!(v.len(), 3);
        let v = order(vec![("a".into(), "A".into(), meta(&["a"], &["lib", "minecraft"])), ("l".into(), "L".into(), meta(&["lib"], &[]))]);
        assert_eq!((v[0].name.as_str(), v[1].needs.clone()), ("L", vec![0]));
    }
}

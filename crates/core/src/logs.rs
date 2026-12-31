use crate::*;
use regex::Regex;

#[derive(Default)]
pub struct StreamParser {
    level: Option<String>,
    head: String,
    body: Option<String>,
}
impl StreamParser {
    /// Konfiguracja Mojang wypisuje zdarzenia w XML. Reszta linii przechodzi bez zmian.
    pub fn push(&mut self, line: &str) -> Vec<(String, String)> {
        let mut out = vec![];
        if let Some(b) = &mut self.body {
            match line.find("]]>") {
                Some(e) => {
                    b.push_str(&line[..e]);
                    let b = self.body.take().unwrap();
                    self.emit(&b, &mut out);
                }
                None => {
                    b.push_str(line);
                    b.push('\n');
                }
            }
            return out;
        }
        let t = line.trim_start();
        if t.starts_with("<log4j:Event") {
            let attr = |n: &str| t.split(&format!("{n}=\"")).nth(1).and_then(|s| s.split('"').next()).unwrap_or("");
            let ts = attr("timestamp").parse::<i64>().ok().and_then(chrono::DateTime::from_timestamp_millis);
            let time = ts.map(|t| t.with_timezone(&chrono::Local).format("%H:%M:%S").to_string()).unwrap_or_default();
            self.head = format!("[{time}] [{}/{}]", attr("thread"), attr("level"));
            self.level = Some(attr("level").to_lowercase());
        } else if t.starts_with("</log4j:Event") {
            self.level = None;
        } else if let (true, Some(i)) = (t.starts_with("<log4j:"), t.find("<![CDATA[")) {
            let rest = &t[i + 9..];
            match rest.find("]]>") {
                Some(e) => self.emit(&rest[..e].to_string(), &mut out),
                None => self.body = Some(format!("{rest}\n")),
            }
        } else if !t.is_empty() {
            out.push((guess(line), line.to_string()));
        }
        out
    }
    fn emit(&mut self, body: &str, out: &mut Vec<(String, String)>) {
        let lvl = self.level.clone().unwrap_or_else(|| "info".into());
        for (n, l) in body.trim_end().lines().enumerate() {
            out.push((lvl.clone(), if n == 0 && !l.starts_with('\t') { format!("{}: {l}", self.head) } else { l.to_string() }));
        }
    }
}
fn guess(l: &str) -> String {
    let u = l;
    (if u.contains("/ERROR]") || u.contains("/FATAL]") || u.contains("Exception") || u.starts_with("\tat ") {
        "error"
    } else if u.contains("/WARN]") {
        "warn"
    } else if u.contains("/DEBUG]") {
        "debug"
    } else {
        "info"
    })
    .into()
}

#[derive(Debug, Clone, Serialize, serde::Deserialize, Default, PartialEq)]
pub struct Problem {
    pub title: String,
    pub detail: String,
    pub fix: String,
}
#[derive(Debug, Clone, Serialize, Default)]
pub struct Diagnosis {
    pub problems: Vec<Problem>,
    pub mods: Vec<String>,
    pub file: Option<String>,
    pub excerpt: String,
}

/// Rozpoznaje najczęstsze przyczyny awarii. Zdrowe logi też zawierają obsłużone wyjątki, więc z nich
/// zgadujemy tylko wtedy, gdy gra naprawdę padła (`crashed` albo raport awarii w tekście).
pub fn analyze(text: &str, crashed: bool) -> Diagnosis {
    let crashed = crashed || text.contains("Minecraft Crash Report ----") || text.contains("A fatal error has been detected by the Java");
    let mut d = Diagnosis::default();
    let mut add = |title: &str, detail: String, fix: &str| {
        let p = Problem { title: title.into(), detail, fix: fix.into() };
        if d.problems.len() < 12 && !d.problems.contains(&p) {
            d.problems.push(p);
        }
    };
    let re = |s: &str| Regex::new(s).unwrap();
    for c in re(r"(?m)Mod '([^']+)' \(([^)]+)\) [^\n]*?requires ([^\n]+)").captures_iter(text) {
        let need = c[3].trim_end_matches('!').to_string();
        let missing = need.contains("missing");
        add(if missing { "Brakuje wymaganego moda" } else { "Zła wersja zależności" }, format!("{} wymaga: {need}", &c[1]),
            if missing { "Zainstaluj brakujący mod w zakładce Zawartość." } else { "Zaktualizuj oba mody do wersji zgodnych z tym profilem." });
    }
    for c in re(r"(?m)Mod '([^']+)' \(([^)]+)\) [^\n]*?(?:is incompatible with|breaks) ([^\n]+)").captures_iter(text) {
        add("Konflikt modów", format!("{} nie działa z: {}", &c[1], &c[3]), "Wyłącz jeden z tych modów albo zmień jego wersję.");
    }
    for c in re(r"Mod ID: '([^']+)', Requested by: '([^']+)', Expected range: '([^']+)', Actual version: '([^']+)'").captures_iter(text) {
        let miss = c[4].contains("MISSING");
        add(if miss { "Brakuje wymaganego moda" } else { "Zła wersja zależności" }, format!("{} wymaga {} {} (jest: {})", &c[2], &c[1], &c[3], &c[4]),
            "Zainstaluj lub zaktualizuj wskazany mod.");
    }
    for c in re(r"(?i)Found (?:a )?duplicate mods?[^\n]*|DuplicateModsFoundException[^\n]*").captures_iter(text) {
        add("Zduplikowany mod", c[0].into(), "Usuń starszą kopię tego samego moda.");
    }
    for c in re(r"(?:Mixin apply for mod ([\w-]+) failed|Mixin apply failed ([\w.-]+?)\.mixins?\.json|from mod ([\w-]+)[^\n]*?(?:InjectionError|InvalidInjection|failed))").captures_iter(text) {
        let m = c.iter().skip(1).flatten().next().map(|m| m.as_str().to_string()).unwrap_or_default();
        add("Mod nie pasuje do gry lub innego moda", format!("Nie udało się zastosować zmian moda „{m}”."), "Zaktualizuj ten mod. Jeśli to nie pomoże, wyłączaj po jednym mody zmieniające to samo.");
    }
    if text.contains("java.lang.OutOfMemoryError") {
        add("Za mało pamięci RAM", "Gra zużyła cały przydzielony limit.".into(), "Zwiększ RAM w ustawieniach profilu, najlepiej o 1–2 GB.");
    }
    if re(r"Could not reserve enough space|insufficient memory for the Java Runtime|Invalid maximum heap size").is_match(text) {
        add("Nie można przydzielić pamięci", "System nie ma tyle wolnej pamięci RAM.".into(), "Zmniejsz RAM w ustawieniach profilu lub zamknij inne programy.");
    }
    if let Some(c) = re(r"class file version (\d+)").captures(text).filter(|_| text.contains("UnsupportedClassVersionError")) {
        let j = c[1].parse::<u32>().unwrap_or(44).saturating_sub(44);
        add("Zła wersja Javy", format!("Potrzebna jest Java {j} lub nowsza."), "Usuń własną ścieżkę Javy z profilu, a launcher dobierze właściwą.");
    }
    if re(r"Unrecognized (?:VM )?option|Could not create the Java Virtual Machine").is_match(text) {
        let l = text.lines().find(|l| l.contains("Unrecognized")).unwrap_or("").to_string();
        add("Błędny argument JVM", l, "Popraw argumenty JVM w ustawieniach profilu.");
    }
    if re(r"GLFW error 65542|Pixel format not accelerated|No OpenGL context|WGL: The driver does not appear|(?m:^#\s+C\s+\[(?:nvoglv64|atio6axx|ig\w+icd64)\.dll)").is_match(text) {
        add("Problem ze sterownikiem grafiki", "Nie udało się użyć OpenGL albo sterownik zawiódł.".into(), "Zaktualizuj sterownik karty graficznej i wyłącz shadery.");
    }
    if text.contains("Sodium") && re(r"(?i)optifine").is_match(text) {
        add("Konflikt modów", "Sodium i OptiFine nie działają razem.".into(), "Zostaw jeden z nich. Dla shaderów z Sodium użyj Irisa.");
    }
    if let Some(c) = re(r"(?:NoClassDefFoundError|ClassNotFoundException): ([\w./$]+)").captures(text).filter(|_| crashed && d_empty(text)) {
        add("Brakuje klasy", c[1].replace('/', "."), "Zwykle to brak zależności albo mod na inną wersję gry lub loader.");
    }
    let mut mods: Vec<String> = vec![];
    for c in re(r"(?m)Suspected Mods?: ([^\n]+)").captures_iter(text) {
        if !c[1].starts_with("NONE") {
            mods.extend(c[1].split(", ").map(|s| s.trim().to_string()));
        }
    }
    mods.sort();
    mods.dedup();
    if !mods.is_empty() && d.problems.is_empty() {
        d.problems.push(Problem { title: "Awaria w modzie".into(), detail: format!("Podejrzane: {}", mods.join(", ")), fix: "Zaktualizuj lub wyłącz te mody.".into() });
    }
    if d.problems.is_empty() && crashed {
        let desc = re(r"(?m)^Description: (.+)$").captures(text).map(|c| c[1].to_string());
        let line = re(r"^(?:Caused by: )?[\w.$]+(?:Exception|Error)\b");
        let mut all = text.lines().filter(|l| line.is_match(l));
        // Bez raportu wcześniejsze wyjątki są zwykle nieszkodliwe, a grę kończy ostatni.
        let ex = if desc.is_some() { all.next() } else { all.next_back() }.map(String::from);
        if desc.is_some() || ex.is_some() {
            d.problems.push(Problem {
                title: desc.unwrap_or_else(|| "Nierozpoznany błąd".into()),
                detail: ex.unwrap_or_default(),
                fix: "Sprawdź pełny log. Jeśli niedawno dodano mody, wyłącz je po kolei.".into(),
            });
        }
    }
    d.mods = mods;
    d
}
fn d_empty(t: &str) -> bool {
    !t.contains("requires") && !t.contains("Mod ID: '")
}

#[derive(Serialize)]
pub struct LogFile {
    pub name: String,
    pub size: u64,
    pub modified: i64,
}

fn mtime(p: &std::path::Path) -> std::time::SystemTime {
    p.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH)
}

impl Core {
    pub fn log_files(&self, id: &str) -> Result<Vec<LogFile>> {
        let g = self.game_dir(id)?;
        let mut v = vec![];
        for (dir, prefix) in [("logs", "logs/"), ("crash-reports", "crash-reports/"), ("", "")] {
            for e in std::fs::read_dir(g.join(dir)).into_iter().flatten().flatten() {
                let n = e.file_name().to_string_lossy().into_owned();
                let ok = if dir.is_empty() { n.starts_with("hs_err") } else { [".log", ".txt", ".gz"].iter().any(|x| n.ends_with(x)) };
                if ok && e.path().is_file() {
                    let t = mtime(&e.path()).duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs() as i64;
                    v.push(LogFile { name: format!("{prefix}{n}"), size: e.metadata()?.len(), modified: t });
                }
            }
        }
        v.sort_by_key(|f| std::cmp::Reverse(f.modified));
        Ok(v)
    }
    pub fn read_log(&self, id: &str, name: &str) -> Result<String> {
        use std::io::{Read, Seek, SeekFrom};
        const MAX: u64 = 4 << 20;
        let p = util::safe_join(&self.game_dir(id)?, name)?;
        let mut b = vec![];
        let mut f = std::fs::File::open(&p)?;
        if name.ends_with(".gz") {
            flate2::read::GzDecoder::new(f).take(MAX).read_to_end(&mut b)?;
        } else {
            let len = f.metadata()?.len();
            f.seek(SeekFrom::Start(len.saturating_sub(MAX)))?;
            f.take(MAX).read_to_end(&mut b)?;
        }
        Ok(String::from_utf8_lossy(&b).into_owned())
    }
    /// Szuka raportu powstałego po starcie gry i łączy go z końcówką wyjścia.
    pub fn diagnose(&self, id: &str, since: std::time::SystemTime, tail: &str) -> Diagnosis {
        let limit = since.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs() as i64;
        let file = self.log_files(id).unwrap_or_default().into_iter().find(|f| (f.name.starts_with("crash") || f.name.starts_with("hs_err")) && f.modified >= limit).map(|f| f.name);
        let report = file.as_deref().and_then(|f| self.read_log(id, f).ok()).unwrap_or_default();
        let mut d = analyze(&format!("{report}\n{tail}"), true);
        d.file = file;
        let src = if report.is_empty() { tail } else { &report };
        let lines: Vec<_> = src.lines().collect();
        d.excerpt = if report.is_empty() { lines[lines.len().saturating_sub(40)..].join("\n") } else { lines.into_iter().take(60).collect::<Vec<_>>().join("\n") };
        d
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn xml_events() {
        let mut p = StreamParser::default();
        assert!(p.push(r#"<log4j:Event logger="a" timestamp="1700000000000" level="WARN" thread="main">"#).is_empty());
        let o = p.push("  <log4j:Message><![CDATA[hej]]></log4j:Message>");
        assert_eq!(o[0].0, "warn");
        assert!(o[0].1.ends_with("[main/WARN]: hej"));
        assert!(p.push("  <log4j:Throwable><![CDATA[java.lang.X").is_empty());
        assert_eq!(p.push("\tat a.b]]></log4j:Throwable>").len(), 2);
        p.push("</log4j:Event>");
        assert_eq!(p.push("zwykła linia")[0].0, "info");
    }
    #[test]
    fn diagnoses() {
        let t = |s: &str| analyze(s, true).problems.first().map(|p| p.title.clone()).unwrap_or_default();
        assert_eq!(t(" - Mod 'Iris' (iris) 1.8 requires version 0.6 or later of mod 'Sodium' (sodium), which is missing!"), "Brakuje wymaganego moda");
        assert_eq!(t(" - Mod 'Iris' (iris) 1.8 requires version 0.6 of sodium, but only the wrong version is present: 0.5!"), "Zła wersja zależności");
        assert_eq!(t("\tMod ID: 'jei', Requested by: 'foo', Expected range: '[1,)', Actual version: '[MISSING]'"), "Brakuje wymaganego moda");
        assert_eq!(t("java.lang.OutOfMemoryError: Java heap space"), "Za mało pamięci RAM");
        assert_eq!(t("Mixin apply for mod foo failed foo.mixins.json"), "Mod nie pasuje do gry lub innego moda");
        assert_eq!(analyze("java.lang.UnsupportedClassVersionError: a (class file version 65.0)", true).problems[0].detail, "Potrzebna jest Java 21 lub nowsza.");
        assert!(analyze("wszystko dobrze", true).problems.is_empty());
        let handled = "[main/WARN]: x\noshi.Win32Exception: kod 87\n[main/INFO]: gra działa\njava.lang.IllegalStateException: koniec";
        assert!(analyze(handled, false).problems.is_empty());
        assert_eq!(analyze(handled, true).problems[0].detail, "java.lang.IllegalStateException: koniec");
        assert_eq!(analyze("---- Minecraft Crash Report ----\nDescription: Rendering\njava.lang.X: a", false).problems[0].title, "Rendering");
        // Sodium wypisuje ścieżkę sterownika przy każdym starcie. Winny jest dopiero w raporcie awarii Javy.
        assert!(analyze(r"[main/INFO]: Found graphics adapter: AdapterInfo{vendor=NVIDIA, openglIcdFilePath='C:\nv_dispi\nvoglv64.dll'}", false).problems.is_empty());
        assert_eq!(t("# Problematic frame:\n# C  [nvoglv64.dll+0x1a2b3c]"), "Problem ze sterownikiem grafiki");
    }
}

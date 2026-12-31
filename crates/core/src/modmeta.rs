//! Identyfikatory i wymagane zależności modów odczytane z plików jar.
use serde_json::Value;
use std::collections::BTreeSet;
use std::io::{Cursor, Read, Seek};

#[derive(Debug, Default, Clone)]
pub struct Meta {
    /// Nazwa dla gracza, gdy mod nie pochodzi z katalogu.
    pub name: Option<String>,
    pub ids: BTreeSet<String>,
    pub needs: BTreeSet<String>,
}

pub fn read(jar: &std::path::Path) -> Meta {
    let mut m = Meta::default();
    if let Ok(f) = std::fs::File::open(jar) {
        scan(f, 0, &mut m);
    }
    // Mod wymagający własnej wbudowanej biblioteki nie potrzebuje do niej innego pliku.
    m.needs = m.needs.difference(&m.ids).cloned().collect();
    m
}

fn scan(r: impl Read + Seek, depth: u8, m: &mut Meta) {
    let Ok(mut z) = zip::ZipArchive::new(r) else { return };
    let mut get = |name: &str| -> Option<Vec<u8>> {
        let f = z.by_name(name).ok()?;
        let mut b = vec![];
        f.take(64 << 20).read_to_end(&mut b).ok()?;
        Some(b)
    };
    let mut inner: Vec<String> = vec![];
    let title = |v: &Value| v.as_str().map(str::trim).filter(|s| !s.is_empty() && !s.contains("${")).map(String::from);
    let quilt = get("quilt.mod.json").and_then(|b| json(&b));
    if let Some(q) = &quilt {
        let l = &q["quilt_loader"];
        m.name = m.name.take().or_else(|| title(&l["metadata"]["name"]));
        add(&mut m.ids, &l["id"]);
        quilt_ids(&l["provides"], &mut m.ids);
        quilt_ids(&l["depends"], &mut m.needs);
        inner.extend(l["jars"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(Into::into)));
    } else if let Some(f) = get("fabric.mod.json").and_then(|b| json(&b)) {
        m.name = m.name.take().or_else(|| title(&f["name"]));
        add(&mut m.ids, &f["id"]);
        f["provides"].as_array().into_iter().flatten().for_each(|x| add(&mut m.ids, x));
        m.needs.extend(f["depends"].as_object().into_iter().flatten().map(|(k, _)| k.to_lowercase()));
        inner.extend(f["jars"].as_array().into_iter().flatten().filter_map(|x| x["file"].as_str().map(Into::into)));
    }
    for name in ["META-INF/mods.toml", "META-INF/neoforge.mods.toml"] {
        let Some(t) = get(name).and_then(|b| String::from_utf8_lossy(&b).parse::<toml::Table>().ok()) else { continue };
        for x in t.get("mods").and_then(|v| v.as_array()).into_iter().flatten() {
            m.name = m.name.take().or_else(|| x.get("displayName").and_then(|v| v.as_str()).map(String::from));
            m.ids.extend(x.get("modId").and_then(|v| v.as_str()).map(str::to_lowercase));
        }
        for (_, list) in t.get("dependencies").and_then(|v| v.as_table()).into_iter().flatten() {
            for d in list.as_array().into_iter().flatten() {
                let required = match (d.get("type").and_then(|v| v.as_str()), d.get("mandatory").and_then(|v| v.as_bool())) {
                    (Some(t), _) => t.eq_ignore_ascii_case("required"),
                    (_, Some(b)) => b,
                    _ => true,
                };
                if required {
                    m.needs.extend(d.get("modId").and_then(|v| v.as_str()).map(str::to_lowercase));
                }
            }
        }
    }
    if let Some(v) = get("mcmod.info").and_then(|b| json(&b)) {
        for x in v.as_array().or_else(|| v["modList"].as_array()).into_iter().flatten() {
            m.name = m.name.take().or_else(|| title(&x["name"]));
            add(&mut m.ids, &x["modid"]);
            for d in x["requiredMods"].as_array().into_iter().flatten().filter_map(|d| d.as_str()) {
                m.needs.insert(d.split('@').next().unwrap_or(d).to_lowercase());
            }
        }
    }
    if let Some(v) = get("META-INF/jarjar/metadata.json").and_then(|b| json(&b)) {
        inner.extend(v["jars"].as_array().into_iter().flatten().filter_map(|x| x["path"].as_str().map(Into::into)));
    }
    if depth < 3 {
        for n in inner {
            if let Some(b) = get(&n) {
                scan(Cursor::new(b), depth + 1, m);
            }
        }
    }
}

/// Niektóre mody mają w opisach surowe znaki nowej linii, których ścisły JSON nie przyjmuje.
fn json(b: &[u8]) -> Option<Value> {
    let s: String = String::from_utf8_lossy(b).trim_start_matches('\u{feff}').chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    serde_json::from_str(&s).ok()
}
fn add(to: &mut BTreeSet<String>, v: &Value) {
    to.extend(v.as_str().map(str::to_lowercase));
}
fn quilt_ids(v: &Value, to: &mut BTreeSet<String>) {
    for x in v.as_array().into_iter().flatten() {
        if x["optional"] == true {
            continue;
        }
        let id = x.as_str().or_else(|| x["id"].as_str()).unwrap_or("");
        // Quilt dopuszcza zapis „grupa:id”.
        if let Some(id) = id.rsplit(':').next().filter(|i| !i.is_empty()) {
            to.insert(id.to_lowercase());
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::Write;
    pub(crate) fn jar(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut z = zip::ZipWriter::new(Cursor::new(vec![]));
        for (n, b) in files {
            z.start_file(*n, zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(b).unwrap();
        }
        z.finish().unwrap().into_inner()
    }
    fn meta(b: Vec<u8>) -> (Vec<String>, Vec<String>) {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.jar");
        std::fs::write(&p, b).unwrap();
        let m = read(&p);
        (m.ids.into_iter().collect(), m.needs.into_iter().collect())
    }
    #[test]
    fn loaders() {
        let lib = jar(&[("fabric.mod.json", br#"{"id":"lib","depends":{"baza":"*"}}"#)]);
        let f = jar(&[("fabric.mod.json", b"{\"id\":\"Mod\",\"description\":\"a\nb\",\"provides\":[\"alias\"],\"depends\":{\"lib\":\"*\",\"minecraft\":\"*\"},\"jars\":[{\"file\":\"META-INF/jars/lib.jar\"}]}"), ("META-INF/jars/lib.jar", &lib)]);
        assert_eq!(meta(f), (vec!["alias".into(), "lib".into(), "mod".into()], vec!["baza".into(), "minecraft".into()]));
        let g = jar(&[("META-INF/mods.toml", b"[[mods]]\nmodId=\"jei\"\n[[dependencies.jei]]\nmodId=\"forge\"\nmandatory=true\n[[dependencies.jei]]\nmodId=\"opcja\"\nmandatory=false\n")]);
        assert_eq!(meta(g), (vec!["jei".into()], vec!["forge".into()]));
        let n = jar(&[("META-INF/neoforge.mods.toml", b"[[mods]]\nmodId=\"a\"\n[[dependencies.a]]\nmodId=\"b\"\ntype=\"required\"\n[[dependencies.a]]\nmodId=\"c\"\ntype=\"incompatible\"\n")]);
        assert_eq!(meta(n), (vec!["a".into()], vec!["b".into()]));
        let q = jar(&[("quilt.mod.json", br#"{"quilt_loader":{"id":"q","depends":["x",{"id":"org:y"},{"id":"z","optional":true}]}}"#)]);
        assert_eq!(meta(q), (vec!["q".into()], vec!["x".into(), "y".into()]));
        assert_eq!(meta(b"to nie zip".to_vec()), (vec![], vec![]));
    }
}

# Lisek Launcher

Launcher Minecrafta (Java Edition) na Windows, macOS i Linux. Interfejs: Tauri 2 i React. Rdzeń: Rust. Mod w grze: Fabric.

**NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**

## Uruchomienie

Wymagane: Node 22+, Rust, Java 25 (tylko do budowania moda) i [zależności Tauri](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
cd mod && ./gradlew build && cd ..   # mod HUD, dołączany do instalatora
npm run tauri dev                     # tryb deweloperski
npm run tauri build                   # instalator w target/release/bundle
```

Logowanie, CurseForge i społeczność wymagają konfiguracji: [docs/KONFIGURACJA.md](docs/KONFIGURACJA.md). Bez niej w pełną wersję gra się przez oficjalny launcher Minecrafta: Lisek dodaje do niego swój profil z modami. Bez konta działa tylko oficjalne demo gry, i to wyłącznie w wersji bez wbudowanego identyfikatora aplikacji Microsoft.

## Strona internetowa

```sh
npm --prefix web install
npm --prefix web run dev      # http://localhost:5190
npm --prefix web run build    # gotowe pliki w web/dist
```

Przyciski pobierania same znajdują pliki z najnowszego wydania na GitHubie.

## Testy

```sh
cargo test                                      # rdzeń i serwer
cd mod && ./gradlew runClientGameTest           # HUD w prawdziwej grze, zrzuty w build/run/clientGameTest
cargo run -p lisek-core --example cli -- katalog create test 1.21.1 fabric
```

Architektura i stan funkcji: [docs/ARCHITEKTURA.md](docs/ARCHITEKTURA.md).

## Licencja

[MIT](LICENSE). Biblioteki, czcionki i mody innych autorów mają własne licencje.

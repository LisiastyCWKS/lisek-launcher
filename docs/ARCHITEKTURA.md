# Architektura

```
src/            interfejs React
src-tauri/      okno, polecenia UI, linki lisek://
crates/core/    cała logika, bez zależności od Tauri
server/         społeczność: axum + SQLite
mod/            Lisek HUD dla Fabric
web/            strona internetowa (GitHub Pages)
```

Tauri zamiast Electrona: instalator ma ok. 6 MB, a pobieranie, sumy kontrolne i procesy obsługuje Rust.

## Ekran startowy

`src/Home.tsx` to układ i przyciski, `src/world.ts` postać, sterowanie i kamera, `src/terrain.ts` świat z bloków (three.js), `src/skin.ts` postać zbudowana ze skina, a `src/snapshot.ts` zdjęcia światów na karty i tła. `src/actors.ts` rysuje z klocków liski i stawia znajomych online, `src/WorldMenu.tsx` to menu świata i emotek, `src/mood.ts` pamięta jego ustawienia w oknie programu, a `src/sound.ts` tworzy dźwięki w kodzie, bez nagrań. Tekstury bloków należą do Mojangu, więc nie ma ich w repozytorium ani w instalatorze: `crates/core/src/textures.rs` wyciąga je z pliku gry na komputerze gracza, a gdy go brak, pobiera grę z serwera Mojangu. Bez nich świat ma własne, rysowane w kodzie kolory.

## Rdzeń

| Moduł | Zadanie |
|---|---|
| `auth` | OAuth z PKCE przez przeglądarkę, szyfrowane tokeny |
| `version`, `loader`, `java`, `launch` | wersje, loadery, Java z manifestu Mojang (zapasowo Adoptium), start gry |
| `instance`, `sync`, `backup`, `import` | profile, kopiowanie ustawień, kopie światów, import |
| `content`, `pack`, `share` | Modrinth, CurseForge, modpacki, kody profili |
| `bisect`, `modmeta` | szukanie zepsutego moda na kopii profilu, z uwzględnieniem zależności |
| `official` | przekazuje profil z loaderem do oficjalnego launchera, który loguje gracza i uruchamia grę |
| `logs` | log na żywo i rozpoznawanie przyczyn awarii |
| `skin` | publiczny skin gracza po nicku, do podglądu na ekranie startowym |
| `social` | klient serwera społeczności |

Dane leżą w katalogu aplikacji: wspólne `versions`, `libraries`, `assets`, `java` oraz osobne `instances/<id>/minecraft`. Pobrane pliki i odpowiedzi API są zachowywane, więc zainstalowany profil działa bez sieci.

## Zasady bezpieczeństwa

- Ścieżki z archiwów i API przechodzą przez `util::safe_join`, a modpacki pobierają tylko z domen dozwolonych w formacie mrpack.
- Serwer społeczności potwierdza konto przez `hasJoined` Mojang i nie widzi tokenu Minecrafta.
- Pozycję dostaje wyłącznie zaakceptowany znajomy, który udostępnia własną na tym samym serwerze. Nie jest zapisywana.
- Adres serwera widzą znajomi tylko wtedy, gdy gracz włączy „Pozwól znajomym dołączać”. Znika po zamknięciu gry. Serwer i launcher odrzucają adresy, które gra mogłaby wziąć za dodatkowy argument, a przed połączeniem launcher pokazuje adres.
- Launcher instaluje tylko aktualizacje podpisane kluczem wydań.

## Ograniczenia

- HUD działa na Fabric i Minecrafcie 26.4.1. Inne wersje wymagają osobnych buildów `lisek-hud-<wersja>.jar`.
- Menu główne z postacią (`mod/.../hud/lobby/`): `Land` buduje krainę z bloków tym samym wzorem co `src/terrain.ts`, `Lobby` rusza postacią i kamerą, `LobbyRenderer` rysuje scenę 3D pod przyciskami, a `Title` układa menu. Tekstury, skiny i model lisa pochodzą z uruchomionej gry i nie ma ich w modzie. Gdy scena zgłosi błąd, wraca zwykłe tło gry.
- Panel „Mody” otwiera ekrany ustawień modów zgodnych z Mod Menu i wymaga Mod Menu. Nie generuje ekranów dla pozostałych.
- OptiFine nie pozwala na automatyczne pobieranie, więc zestaw używa Sodium i Irisa. Własny plik można dodać ręcznie.
- Sieci z wieloma światami pod jednym adresem mogą pokazać znajomego z innego świata.
- Instalatory nie mają podpisu systemowego Windows ani Apple. Aktualizacje są podpisane osobnym kluczem.
- Combo i zasięg liczą tylko ciosy, które serwer potwierdził.

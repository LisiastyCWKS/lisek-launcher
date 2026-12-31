# Architektura

```
src/            interfejs React
src-tauri/      okno, polecenia UI, linki lisek://
crates/core/    cała logika, bez zależności od Tauri
server/         społeczność: axum + SQLite
mod/            Lisek HUD dla Fabric
```

Tauri zamiast Electrona: instalator ma ok. 5 MB, a pobieranie, sumy kontrolne i procesy obsługuje Rust.

## Rdzeń

| Moduł | Zadanie |
|---|---|
| `auth` | OAuth z PKCE przez przeglądarkę, szyfrowane tokeny |
| `version`, `loader`, `java`, `launch` | wersje, loadery, Java z manifestu Mojang (zapasowo Adoptium), start gry |
| `instance`, `sync`, `backup`, `import` | profile, kopiowanie ustawień, kopie światów, import |
| `content`, `pack`, `share` | Modrinth, CurseForge, modpacki, kody profili |
| `bisect`, `modmeta` | szukanie zepsutego moda na kopii profilu, z uwzględnieniem zależności |
| `logs` | log na żywo i rozpoznawanie przyczyn awarii |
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
- Panel „Mody” otwiera ekrany ustawień modów zgodnych z Mod Menu i wymaga Mod Menu. Nie generuje ekranów dla pozostałych.
- OptiFine nie pozwala na automatyczne pobieranie, więc zestaw używa Sodium i Irisa. Własny plik można dodać ręcznie.
- Sieci z wieloma światami pod jednym adresem mogą pokazać znajomego z innego świata.
- Instalatory nie mają podpisu systemowego Windows ani Apple. Aktualizacje są podpisane osobnym kluczem.
- Combo i zasięg liczą tylko ciosy, które serwer potwierdził.

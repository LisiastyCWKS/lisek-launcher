# Konfiguracja

## Logowanie Microsoft

Każdy launcher potrzebuje własnego, publicznego identyfikatora aplikacji.

1. Osobiste konto Microsoft potrzebuje własnego katalogu Entra. Jeśli go nie masz, załóż darmowe konto na <https://azure.microsoft.com/free>. Katalog powstaje przy rejestracji.
2. W [Microsoft Entra](https://entra.microsoft.com) otwórz „Entra ID → App registrations → New registration”. Nazwa: `Lisek Launcher`. Obsługiwane konta: „Personal accounts only”.
3. W „Authentication” dodaj platformę „Mobile and desktop applications” z adresem `http://localhost`. Sekret nie jest potrzebny.
4. Z „Overview” skopiuj „Application (client) ID” i „Directory (tenant) ID”. To identyfikatory, nie hasła.
5. Wyślij [formularz AppID Review](https://aka.ms/mce-reviewappid). Gotowe odpowiedzi: [WNIOSEK-MOJANG.md](WNIOSEK-MOJANG.md). Do czasu zgody Mojang zwraca błąd 403.
6. Wklej identyfikator w Ustawieniach albo wbuduj go: `LISEK_MS_CLIENT_ID=... npm run tauri build`. Wersja z wbudowanym identyfikatorem nie uruchamia demo bez konta, bo tego wymaga Mojang.

Tokeny są szyfrowane AES-256-GCM w `accounts.bin`, a klucz leży w systemowym magazynie haseł. Trafiają tylko do Microsoft i Mojang.

## CurseForge

Klucz z <https://console.curseforge.com> wklej w Ustawieniach lub wbuduj przez `LISEK_CURSEFORGE_KEY`. Część autorów blokuje pobieranie przez inne programy. Launcher pokazuje wtedy, co pobrać ręcznie.

## Serwer społeczności

```sh
LISEK_ADDR=0.0.0.0:8787 LISEK_DB=/dane/lisek.db cargo run --release -p lisek-server
```

Postaw przed nim proxy z HTTPS (np. Caddy): launcher przyjmuje `http` tylko dla localhost. Adres wpisz w Ustawieniach lub wbuduj przez `LISEK_SOCIAL_URL`. `LISEK_DEV_AUTH=1` wyłącza weryfikację kont i działa tylko na 127.0.0.1.

## Wydania i samoaktualizacja

Workflow [release.yml](../.github/workflows/release.yml) buduje instalatory na Windows, macOS i Linux po wysłaniu tagu `v<wersja>`. Launcher sprawdza aktualizacje przy starcie i instaluje tylko pliki podpisane Twoim kluczem. Bez tej konfiguracji po prostu się nie aktualizuje.

Pliki wydań muszą być publiczne, więc przy prywatnym kodzie trafiają do osobnego repozytorium.

1. Repozytorium na wydania już istnieje: <https://github.com/LisiastyCWKS/lisek-launcher-releases>.
2. Wygeneruj klucz: `npx tauri signer generate -w lisek.key`. Trzymaj `lisek.key` i hasło poza repozytorium, z kopią zapasową. Po ich utracie zainstalowane launchery nie przyjmą już żadnej aktualizacji.
3. Utwórz token GitHub (fine-grained) z prawem „Contents: read and write” tylko do repozytorium wydań.
4. W ustawieniach repozytorium z kodem, w „Secrets and variables → Actions”, dodaj:

| Rodzaj | Nazwa | Wartość |
|---|---|---|
| Secret | `TAURI_SIGNING_PRIVATE_KEY` | zawartość `lisek.key` |
| Secret | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | hasło klucza |
| Secret | `RELEASES_TOKEN` | token z punktu 3 |
| Variable | `LISEK_UPDATE_KEY` | zawartość `lisek.key.pub` |
| Variable | `RELEASES_REPO` | nazwa repozytorium wydań |
| Variable | `LISEK_MS_CLIENT_ID`, `LISEK_SOCIAL_URL` | opcjonalnie, wbudowane w wydanie |

Wydanie powstaje jako szkic. Sprawdź je, dopisz listę zmian i opublikuj: dopiero wtedy dostaną je gracze. W prywatnym repozytorium minuty GitHub Actions są limitowane, a macOS zużywa je najszybciej.

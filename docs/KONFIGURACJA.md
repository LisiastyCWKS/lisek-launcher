# Konfiguracja

## Logowanie Microsoft

Każdy launcher potrzebuje własnego, publicznego identyfikatora aplikacji.

1. W [Microsoft Entra](https://entra.microsoft.com) zarejestruj aplikację. Obsługiwane konta: osobiste konta Microsoft.
2. W „Authentication” dodaj platformę „Mobile and desktop applications” z adresem `http://localhost`.
3. Włącz „Allow public client flows”. Sekret nie jest potrzebny.
4. Złóż wniosek o dostęp do API Minecrafta: <https://aka.ms/mce-reviewappid>. Do czasu zgody Mojang zwraca błąd 403.
5. Wklej identyfikator w Ustawieniach albo wbuduj go: `LISEK_MS_CLIENT_ID=... npm run tauri build`.

Tokeny są szyfrowane AES-256-GCM w `accounts.bin`, a klucz leży w systemowym magazynie haseł. Trafiają tylko do Microsoft i Mojang.

## CurseForge

Klucz z <https://console.curseforge.com> wklej w Ustawieniach lub wbuduj przez `LISEK_CURSEFORGE_KEY`. Część autorów blokuje pobieranie przez inne programy. Launcher pokazuje wtedy, co pobrać ręcznie.

## Serwer społeczności

```sh
LISEK_ADDR=0.0.0.0:8787 LISEK_DB=/dane/lisek.db cargo run --release -p lisek-server
```

Postaw przed nim proxy z HTTPS (np. Caddy): launcher przyjmuje `http` tylko dla localhost. Adres wpisz w Ustawieniach lub wbuduj przez `LISEK_SOCIAL_URL`. `LISEK_DEV_AUTH=1` wyłącza weryfikację kont i działa tylko na 127.0.0.1.

declare const __APP_VERSION__: string;

export const VERSION = __APP_VERSION__;
/** Kod launchera jest w prywatnym repozytorium, więc strona linkuje do publicznego repozytorium wydań. */
export const REPO = "LisiastyCWKS/lisek-launcher-releases";
export const GITHUB = `https://github.com/${REPO}`;
export const RELEASES = `${GITHUB}/releases`;
export const ISSUES = `${GITHUB}/issues`;
/** Projekt nie ma jeszcze licencji. Po dodaniu pliku wpisz tu jego adres, a link pojawi się w stopce. */
export const LICENSE: string | null = null;

export const NAV = [
  ["funkcje", "Funkcje"],
  ["mody", "Mody"],
  ["awarie", "Awarie"],
  ["wydajnosc", "Wydajność"],
  ["szafka", "Szafka"],
  ["pobieranie", "Pobieranie"],
] as const;

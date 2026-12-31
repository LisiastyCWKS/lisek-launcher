declare const __APP_VERSION__: string;

export const VERSION = __APP_VERSION__;
/** Repozytorium z kodem źródłowym. */
export const GITHUB = "https://github.com/LisiastyCWKS/lisek-launcher";
/** Osobne repozytorium na instalatory i zgłoszenia. */
export const REPO = "LisiastyCWKS/lisek-launcher-releases";
export const DOWNLOADS = `https://github.com/${REPO}`;
export const RELEASES = `${DOWNLOADS}/releases`;
export const ISSUES = `${DOWNLOADS}/issues`;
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

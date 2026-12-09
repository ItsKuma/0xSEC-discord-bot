/**
 * Czyści tekst błędu z danych, które nie mogą trafić na kanał ani do logu:
 * adresów e-mail, skrótów, tokenu bota i haseł z adresów połączeń.
 */
const PATTERNS: [RegExp, string][] = [
  // Token bota: trzy części rozdzielone kropkami.
  [/[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{25,}/g, '[token]'],
  // Hasło w adresie typu smtps://user:haslo@host.
  [/(:\/\/[^\s:/@]+):[^\s@]+@/g, '$1:[haslo]@'],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail]'],
  // Skrót HMAC-SHA256 i podobne.
  [/\b[a-f0-9]{32,}\b/gi, '[skrot]'],
];

export function redact(text: string): string {
  return PATTERNS.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
}

/** Skraca tekst do limitu Discorda, zachowując początek (tam jest przyczyna). */
export function clamp(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 3)}...`;
}

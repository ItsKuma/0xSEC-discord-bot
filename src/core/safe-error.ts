/** Do konsoli trafia tylko rodzaj błędu: pełne obiekty mogą zawierać nick lub adres e-mail. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'nieznany błąd';
  const code = 'code' in error ? ` (kod ${String(error.code)})` : '';
  return `${error.name}${code}`;
}

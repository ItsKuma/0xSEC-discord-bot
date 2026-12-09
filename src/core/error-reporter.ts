import { Mutex } from './mutex.ts';
import { clamp, redact } from './redact.ts';
import { describeError } from './safe-error.ts';

/** Podpowiedzi do najczęstszych kodów błędów Discorda i kodów rozłączenia. */
const HINTS: Record<number, string> = {
  4004: 'Nieprawidłowy DISCORD_TOKEN. Wygeneruj nowy w Developer Portal > Bot > Reset Token.',
  4013: 'Nieprawidłowe intenty w kodzie bota.',
  4014: 'Włącz Server Members Intent w Developer Portal > Bot > Privileged Gateway Intents.',
  10003: 'Nie ma takiego kanału. Sprawdź LOG_CHANNEL_ID i ERROR_CHANNEL_ID w .env.',
  10011: 'Nie ma takiej roli. Sprawdź ID ról w .env.',
  10013: 'Nie ma takiego użytkownika.',
  10062: 'Interakcja wygasła (bot odpowiedział za późno niż 3 s).',
  50001: 'Bot nie ma dostępu. Dodaj go do kanału albo nadaj uprawnienie Wyświetlanie kanału.',
  50013: 'Brak uprawnień. Sprawdź uprawnienia bota i kolejność ról (rola bota musi być wyżej).',
  50035: 'Discord odrzucił treść wiadomości (za długa albo nieprawidłowa).',
};

export interface ErrorDetails {
  name: string;
  code: number | string | undefined;
  message: string;
  stack: string[];
  hint: string | undefined;
}

/** Rozkłada dowolną wartość rzuconą w kodzie na części do raportu. */
export function errorDetails(error: unknown): ErrorDetails {
  const raw = error instanceof Error ? error : undefined;
  const code = raw && 'code' in raw ? (raw.code as number | string) : undefined;
  const numeric = typeof code === 'number' ? code : Number(code);
  return {
    name: raw?.name ?? 'nieznany błąd',
    code,
    message: raw?.message ?? String(error),
    stack: (raw?.stack ?? '').split('\n').slice(1)
      // Linie z node_modules nic nam nie mówią; interesuje nas kod projektu.
      .filter((line) => /[\\/](src|scripts)[\\/]/.test(line) && !line.includes('node_modules'))
      .slice(0, 3)
      .map((line) => line.trim()),
    hint: HINTS[numeric],
  };
}

export interface ReportOptions {
  /** Wzmianka dodawana do poważnych zgłoszeń, np. `<@&123>`. */
  mention?: string | undefined;
  /** Ile razy ten sam błąd był pominięty od ostatniego zgłoszenia. */
  repeats?: number;
  /** Bot się zatrzymuje i zostanie uruchomiony ponownie. */
  fatal?: boolean;
}

const MAX_LENGTH = 1900;

/** Treść wiadomości na kanał błędów. Bez danych osobowych (patrz redact). */
export function formatReport(context: string, error: unknown, options: ReportOptions = {}): string {
  const details = errorDetails(error);
  const head = options.fatal
    ? `🛑 **Bot się zatrzymał** - ${context}`
    : `⚠️ **Błąd bota** - ${context}`;
  const code = details.code === undefined ? '' : ` (kod ${details.code})`;
  const lines = [
    options.mention && options.fatal ? `${options.mention} ${head}` : head,
    `\`${details.name}${code}\`: ${details.message || 'bez treści'}`,
  ];
  if (details.hint) lines.push(`Co zrobić: ${details.hint}`);
  if (details.stack.length > 0) lines.push(['```', ...details.stack, '```'].join('\n'));
  if (options.repeats) lines.push(`_Pominięte powtórzenia tego błędu: ${options.repeats}._`);
  if (options.fatal) lines.push('_Proces się zamyka; powinna go podnieść usługa na serwerze._');
  return clamp(redact(lines.join('\n')), MAX_LENGTH);
}

export interface ReporterDependencies {
  /** Wysyłka na kanał; może rzucać, zgłaszanie i tak nie może przerwać pracy bota. */
  send: (content: string) => Promise<void>;
  mention?: string | undefined;
  now?: () => number;
  /** Ten sam błąd trafia na kanał najwyżej raz na ten czas. */
  repeatWindowMs?: number;
}

/**
 * Zgłasza błędy do konsoli i na kanał dla zarządu. Nigdy nie rzuca i nigdy nie
 * zalewa kanału: powtórzenia tego samego błędu są zliczane, nie wysyłane.
 */
export class ErrorReporter {
  private readonly queue = new Mutex();
  private readonly seen = new Map<string, { at: number; skipped: number }>();
  private readonly deps: ReporterDependencies & { now: () => number; repeatWindowMs: number };

  constructor(deps: ReporterDependencies) {
    this.deps = { now: Date.now, repeatWindowMs: 5 * 60 * 1000, ...deps };
  }

  /** Zgłoszenie "w tle": nie czekamy na wysyłkę. */
  report(context: string, error: unknown): void {
    void this.send(context, error, false);
  }

  /** Zgłoszenie przed zatrzymaniem bota: czekamy, żeby wiadomość zdążyła wyjść. */
  fatal(context: string, error: unknown): Promise<void> {
    return this.send(context, error, true);
  }

  private async send(context: string, error: unknown, fatal: boolean): Promise<void> {
    // Konsola dostaje krótką formę (bez danych osobowych), kanał - szczegóły.
    console.error(`${context}:`, describeError(error));
    const repeats = this.countRepeat(context, error);
    if (repeats === undefined) return;
    const content = formatReport(context, error, { mention: this.deps.mention, repeats, fatal });
    await this.queue.run(() => this.deps.send(content)).catch((failure) => {
      console.error('Nie udało się zgłosić błędu na kanał:', describeError(failure));
    });
  }

  /** `undefined`, gdy ten błąd był już zgłoszony niedawno. */
  private countRepeat(context: string, error: unknown): number | undefined {
    const details = errorDetails(error);
    const key = `${context}|${details.name}|${details.code}|${details.message.slice(0, 80)}`;
    const time = this.deps.now();
    const previous = this.seen.get(key);
    if (previous && time - previous.at < this.deps.repeatWindowMs) {
      previous.skipped += 1;
      return undefined;
    }
    this.seen.set(key, { at: time, skipped: 0 });
    // Czyszczenie pamięci, żeby mapa nie rosła bez końca.
    if (this.seen.size > 200) {
      for (const [old, entry] of this.seen) {
        if (time - entry.at > this.deps.repeatWindowMs) this.seen.delete(old);
      }
    }
    return previous?.skipped ?? 0;
  }
}

/** Reporter do testów i skryptów: tylko konsola. */
export const consoleReporter = new ErrorReporter({ send: async () => {} });

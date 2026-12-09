import type { Client, RESTPostAPIChatInputApplicationCommandsJSONBody } from 'discord.js';
import type { ErrorReporter } from './error-reporter.ts';

/** To, co rdzeń udostępnia każdemu modułowi. */
export interface DiscordContext {
  client: Client;
  /** Moduły dopisują tu komendy; rdzeń rejestruje wszystkie naraz. */
  commands: RESTPostAPIChatInputApplicationCommandsJSONBody[];
  /** Zgłasza błąd do konsoli i na kanał błędów. Nigdy nie rzuca. */
  errors: ErrorReporter;
}

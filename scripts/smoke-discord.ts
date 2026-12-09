/**
 * Test "dymny": sprawdza, że pliki używające discord.js dają się wczytać, a komendy,
 * przyciski i formularze budują się bez błędu. Nie łączy się z Discordem.
 * Uruchomienie: npx tsx scripts/smoke-discord.ts
 */
import type { Client } from 'discord.js';
import type { DiscordContext } from '../src/core/discord-context.ts';
import { loadDiscordConfig } from '../src/core/env.ts';
import { consoleReporter } from '../src/core/error-reporter.ts';
import { registerModules } from '../src/core/module.ts';
import { retentionModule } from '../src/modules/retention/discord/module.ts';
import { verificationModule } from '../src/modules/verification/discord/module.ts';
import { VerificationService } from '../src/modules/verification/domain/service.ts';
import {
  acceptRow, codeModal, codeRow, deleteConfirmRow, deleteWithdrawRow, formModal, panelBanner,
  panelEmbed, panelRow,
} from '../src/modules/verification/discord/ui.ts';
import { MemoryRepository } from '../src/modules/verification/infrastructure/memory-repository.ts';

const id = (n: number) => String(100000000000000000n + BigInt(n));
const config = loadDiscordConfig({
  DISCORD_TOKEN: 'test', GUILD_ID: id(0), ROLE_ZWERYFIKOWANY: id(1), ROLE_ELEKTRYCZNY: id(2),
  ROLE_INFORMATYKI: id(3), ROLE_MECHANICZNY: id(4), ROLE_NAWIGACYJNY: id(5), ROLE_ZARZADZANIA: id(6),
  ADMIN_ROLE_IDS: id(7), DATA_ADMIN: 'Koło', DATA_CONTACT: 'iod@example.com',
  PRIVACY_URL: 'https://example.com/rodo',
});

const service = new VerificationService({
  repository: new MemoryRepository(),
  mailer: { sendCode: async () => {} },
  secret: 'x'.repeat(32),
});

// Atrapa klienta: zbiera nazwy zdarzeń, na które moduły się zapisują.
const events: string[] = [];
const client = {
  on(name: string) { events.push(name); return this; },
  once(name: string) { events.push(`once:${name}`); return this; },
} as unknown as Client;

const context: DiscordContext = { client, commands: [], errors: consoleReporter };
await registerModules(context, [verificationModule(service, config), retentionModule(service, config)]);

for (const build of [
  panelRow, panelEmbed, panelBanner, acceptRow, codeRow, deleteConfirmRow, deleteWithdrawRow,
  formModal, codeModal,
]) {
  build().toJSON();
}

console.log('Komendy:', context.commands.map((c) => c.name).join(', '));
console.log('Zdarzenia:', events.join(', '));
console.log('Panel, przyciski i formularze zbudowane poprawnie.');
process.exit(0);

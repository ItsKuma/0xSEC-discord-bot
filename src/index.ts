import { Client, Events, GatewayIntentBits, PermissionFlagsBits, Partials } from 'discord.js';
import type { DiscordContext } from './core/discord-context.ts';
import { loadDiscordConfig, loadSmtpConfig } from './core/env.ts';
import { ErrorReporter } from './core/error-reporter.ts';
import { createChannelLogger } from './core/log-channel.ts';
import { registerModules } from './core/module.ts';
import { describeError } from './core/safe-error.ts';
import { retentionModule } from './modules/retention/discord/module.ts';
import { verificationModule } from './modules/verification/discord/module.ts';
import { checkPanelAssets } from './modules/verification/discord/ui.ts';
import { VerificationService } from './modules/verification/domain/service.ts';
import { createTransport } from './modules/verification/infrastructure/nodemailer-transport.ts';
import { SmtpMailer } from './modules/verification/infrastructure/smtp-mailer.ts';
import { checkMailAssets } from './modules/verification/infrastructure/verification-mail.ts';
import { SqliteRepository } from './modules/verification/infrastructure/sqlite-repository.ts';

/** Błąd w .env albo w bazie: krótki komunikat zamiast stosu wywołań. */
function startup<T>(load: () => T): T {
  try {
    return load();
  } catch (error) {
    console.error('Błąd konfiguracji:', error instanceof Error ? error.message : describeError(error));
    process.exit(1);
  }
}

const config = startup(() => loadDiscordConfig(process.env));
const smtp = startup(() => loadSmtpConfig(process.env));

startup(() => {
  checkMailAssets();
  checkPanelAssets();
});

const service = startup(() => new VerificationService({
  repository: new SqliteRepository(process.env.DATABASE_PATH?.trim() || 'bot.sqlite'),
  mailer: new SmtpMailer(createTransport(smtp), smtp.from, config.privacy),
  secret: process.env.HASH_SECRET?.trim() ?? '',
}));

const client = new Client({
  // GuildMembers: potrzebne do usuwania danych po opuszczeniu serwera.
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  partials: [Partials.GuildMember],
});

const alertRoleIds = config.alertRoleId ? [config.alertRoleId] : [];
const errors = new ErrorReporter({
  send: createChannelLogger(client, config.guildId, config.errorChannelId, alertRoleIds),
  mention: config.alertRoleId ? `<@&${config.alertRoleId}>` : undefined,
});

/** Zatrzymanie bota: zgłoś powód i wyjdź kodem błędu, żeby usługa na serwerze go wznowiła. */
async function stop(context: string, error: unknown): Promise<never> {
  // Wyjście nie może czekać na Discorda w nieskończoność.
  const timeout = new Promise((resolve) => setTimeout(resolve, 5000).unref());
  await Promise.race([errors.fatal(context, error), timeout]);
  process.exit(1);
}

// Żaden nieprzewidziany błąd nie może zostawić bota w stanie "działa, ale nic nie robi".
process.on('unhandledRejection', (reason) => errors.report('Nieobsłużone odrzucenie obietnicy', reason));
process.on('uncaughtException', (error) => void stop('Nieobsłużony wyjątek', error));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log(`Zatrzymywanie bota (${signal}).`);
    void client.destroy().finally(() => process.exit(0));
  });
}

// Błędy samej biblioteki i połączenia: discord.js sam się wznawia, my tylko zgłaszamy.
client.on(Events.Error, (error) => errors.report('Błąd klienta Discorda', error));
client.on(Events.ShardError, (error) => errors.report('Błąd połączenia z Discordem', error));
client.on(Events.ShardDisconnect, (event) => {
  errors.report('Rozłączenie z Discordem bez ponownej próby', Object.assign(
    new Error(event.reason || 'Discord zamknął połączenie'),
    { name: 'ShardDisconnect', code: event.code },
  ));
});
client.on(Events.ShardReconnecting, () => console.warn('Ponowne łączenie z Discordem...'));
client.on(Events.ShardResume, () => console.log('Połączenie z Discordem wznowione.'));

const context: DiscordContext = { client, commands: [], errors };
await registerModules(context, [
  verificationModule(service, config),
  retentionModule(service, config),
]);

client.once(Events.ClientReady, async (ready) => {
  try {
    const guild = await ready.guilds.fetch(config.guildId);
    const roles = await guild.roles.fetch();
    for (const id of [config.verifiedRoleId, ...Object.values(config.facultyRoleIds)]) {
      const role = roles.get(id);
      if (!role) throw new Error(`Nie ma roli o ID ${id}`);
      if (!role.editable) throw new Error(`Bot nie może nadawać roli "${role.name}" (uprawnienie lub kolejność ról)`);
    }
    await guild.commands.set(context.commands);
    // Bez tego uprawnienia wniosek o usunięcie danych usunie dane, ale nie konto z serwera.
    if (!guild.members.me?.permissions.has(PermissionFlagsBits.KickMembers)) {
      const warning = 'Bot nie ma uprawnienia "Wyrzucanie członków". Dane usunie, konta z serwera nie.';
      console.warn(`Uwaga: ${warning}`);
      errors.report('Niepełna konfiguracja serwera', new Error(warning));
    }
    console.log(`Bot działa jako ${ready.user.tag}`);
  } catch (error) {
    await stop('Błąd uruchamiania', error);
  }
});

try {
  await client.login(config.token);
} catch (error) {
  await stop('Nie udało się połączyć z Discordem', error);
}

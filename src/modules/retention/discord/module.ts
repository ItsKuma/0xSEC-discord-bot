import { DiscordAPIError, Events, RESTJSONErrorCodes, type Client, type Guild } from 'discord.js';
import type { DiscordContext } from '../../../core/discord-context.ts';
import type { DiscordConfig } from '../../../core/env.ts';
import { createChannelLogger, type ChannelLogger } from '../../../core/log-channel.ts';
import type { BotModule } from '../../../core/module.ts';
import { rolesAfterRevoke, withoutEveryone } from '../../verification/discord/logic.ts';
import type { VerificationService } from '../../verification/domain/service.ts';
import { runSweep, type RetentionTarget } from '../domain/sweep.ts';
import { deletionDoneDm, sweepSummary } from './logic.ts';

/** Porównanie bazy z listą członków serwera i wykonanie wniosków o usunięcie danych. */
const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** Czyszczenie wygasłych kodów i liczników maili. */
const PURGE_INTERVAL_MS = 5 * 60 * 1000;

const KICK_REASON = 'Wniosek o usunięcie danych (RODO)';

/**
 * Moduł pilnuje okresów przechowywania: codziennie usuwa dane osób, których nie ma
 * już na serwerze, i wykonuje złożone wnioski o usunięcie danych.
 */
export function retentionModule(service: VerificationService, config: DiscordConfig): BotModule<DiscordContext> {
  function target(guild: Guild): RetentionTarget {
    return {
      async presentUserIds() {
        return new Set((await guild.members.fetch()).keys());
      },
      async announceDeletion(userId) {
        const member = await guild.members.fetch(userId);
        await member.send(deletionDoneDm(config.privacy));
      },
      async removeFromServer(userId) {
        try {
          await guild.members.kick(userId, KICK_REASON);
        } catch (error) {
          // Osoba zdążyła wyjść sama: nie ma czego zgłaszać zarządowi.
          if (isGone(error)) return;
          // Kick się nie udał, więc przynajmniej zdejmij pseudonim i role, a potem zgłoś problem.
          await stripMember(guild, userId).catch(() => undefined);
          throw error;
        }
      },
    };
  }

  async function stripMember(guild: Guild, userId: string) {
    const member = await guild.members.fetch(userId);
    const roles = withoutEveryone([...member.roles.cache.keys()], guild.id);
    await member.edit({ nick: null, roles: rolesAfterRevoke(roles, config) });
  }

  async function sweep(client: Client, log: ChannelLogger) {
    const guild = await client.guilds.fetch(config.guildId);
    const summary = sweepSummary(await runSweep(service, target(guild), Date.now()));
    if (summary) await log(summary);
  }

  return {
    name: 'retention',
    register({ client, errors }) {
      const log = createChannelLogger(client, config.guildId, config.logChannelId);
      const report = (error: unknown) => errors.report('Błąd sprzątania danych', error);

      client.on(Events.GuildMemberRemove, (member) => {
        if (member.guild.id === config.guildId) void service.revoke(member.id).catch(report);
      });

      client.once(Events.ClientReady, () => {
        // Pierwszy przegląd nadrabia czas, gdy bot był wyłączony.
        void sweep(client, log).catch(report);
        setInterval(() => void sweep(client, log).catch(report), SWEEP_INTERVAL_MS);
      });

      void service.purge().catch(report);
      setInterval(() => void service.purge().catch(report), PURGE_INTERVAL_MS);
    },
  };
}

function isGone(error: unknown): boolean {
  return error instanceof DiscordAPIError
    && (error.code === RESTJSONErrorCodes.UnknownMember || error.code === RESTJSONErrorCodes.UnknownUser);
}

import type { Client } from 'discord.js';
import { describeError } from './safe-error.ts';

export type ChannelLogger = (content: string) => Promise<void>;

/**
 * Wpisy dla zarządu na kanale logów. Nigdy nie przerywają operacji, a wzmianki
 * nie wysyłają powiadomień. Wpisy wspominają o kontach, więc kanał musi mieć
 * ustalony okres przechowywania (patrz RODO.md).
 */
export function createChannelLogger(
  client: Client,
  guildId: string,
  channelId: string | undefined,
  /** Role, które wolno wzmiankować (reszta wzmianek nie powiadamia nikogo). */
  allowedRoleIds: string[] = [],
): ChannelLogger {
  if (!channelId) return async () => {};
  return async (content: string) => {
    try {
      const guild = await client.guilds.fetch(guildId);
      const channel = await guild.channels.fetch(channelId);
      if (channel?.isSendable()) {
        await channel.send({ content, allowedMentions: { parse: [], roles: allowedRoleIds } });
      }
    } catch (error) {
      console.error('Nie udało się zapisać logu na kanale:', describeError(error));
    }
  };
}

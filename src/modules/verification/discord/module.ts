import {
  Events, MessageFlags, PermissionFlagsBits, RESTJSONErrorCodes, DiscordAPIError,
  type ButtonInteraction, type ChatInputCommandInteraction, type Interaction,
} from 'discord.js';
import type { DiscordContext } from '../../../core/discord-context.ts';
import type { DiscordConfig } from '../../../core/env.ts';
import { createChannelLogger, type ChannelLogger } from '../../../core/log-channel.ts';
import type { BotModule } from '../../../core/module.ts';
import { FACULTIES } from '../domain/config.ts';
import { displayName } from '../domain/nickname.ts';
import type { VerificationService } from '../domain/service.ts';
import {
  confirmMessage, dataSummary, DELETION_ALREADY_DONE, DELETION_WITHDRAWN, deletionNotice,
  deletionPendingMessage, deletionRequestedMessage, isAdmin, nothingToDeleteMessage, privacyNotice,
  rolesAfterRevoke, rolesAfterVerification, rulesLink, startMessage, withoutEveryone,
} from './logic.ts';
import {
  acceptRow, codeModal, codeRow, commands, deleteConfirmRow, deleteWithdrawRow,
  formModal, IDS, panelBanner, panelEmbed, panelRow,
} from './ui.ts';

const ephemeral = { flags: MessageFlags.Ephemeral } as const;

export function verificationModule(service: VerificationService, config: DiscordConfig): BotModule<DiscordContext> {
  // Logger i zgłaszanie błędów dostajemy w register(), gdy znany jest już klient.
  let log: ChannelLogger = async () => {};
  let report: (context: string, error: unknown) => void = () => {};

  const memberRoles = (guildId: string, roleIds: Iterable<string>) => withoutEveryone([...roleIds], guildId);

  async function handleSelfService(interaction: ChatInputCommandInteraction<'cached'>) {
    await interaction.deferReply(ephemeral);
    const { id } = interaction.user;
    const data = await service.dataOf(id);

    if (interaction.commandName === 'moje-dane') {
      const member = await interaction.guild.members.fetch({ user: id, force: true });
      const roleIds = memberRoles(interaction.guild.id, member.roles.cache.keys());
      await interaction.editReply({
        content: dataSummary(id, data, member.displayName, roleIds, config),
        allowedMentions: { parse: [] },
      });
      return;
    }

    // /usun-moje-dane składa wniosek; usuwa go dopiero przegląd modułu retention.
    if (data.deletion) {
      await interaction.editReply({
        content: deletionPendingMessage(data.deletion),
        components: [deleteWithdrawRow()],
      });
      return;
    }
    if (!data.verified && !data.hasPending) {
      await interaction.editReply(nothingToDeleteMessage(config.privacy));
      return;
    }
    await interaction.editReply({ content: deletionNotice(config.privacy), components: [deleteConfirmRow()] });
  }

  async function handleDeletionButton(interaction: ButtonInteraction<'cached'>) {
    const { id } = interaction.user;
    if (interaction.customId === IDS.deleteConfirm) {
      const status = await service.requestDeletion(id);
      await interaction.update({ content: deletionRequestedMessage(status), components: [deleteWithdrawRow()] });
      await log(`Wniosek o usunięcie danych: <@${id}> (wykonanie przy najbliższym przeglądzie).`);
      return;
    }
    const withdrawn = await service.withdrawDeletion(id);
    await interaction.update({ content: withdrawn ? DELETION_WITHDRAWN : DELETION_ALREADY_DONE, components: [] });
    if (withdrawn) await log(`Wniosek o usunięcie danych wycofany: <@${id}>.`);
  }

  async function handleCommand(interaction: ChatInputCommandInteraction<'cached'>) {
    const name = interaction.commandName;
    if (name === 'moje-dane' || name === 'usun-moje-dane') return handleSelfService(interaction);
    if (!['ustaw-panel', 'zweryfikuj', 'cofnij-weryfikacje'].includes(name)) return;
    const allowed = isAdmin(
      [...interaction.member.roles.cache.keys()],
      config.adminRoleIds,
      interaction.memberPermissions.has(PermissionFlagsBits.Administrator),
    );
    if (!allowed) {
      await interaction.reply({ content: 'Nie masz uprawnień do tej komendy.', ...ephemeral });
      return;
    }
    await interaction.deferReply(ephemeral);

    if (name === 'ustaw-panel') {
      if (!interaction.channel?.isSendable()) {
        await interaction.editReply('Nie mogę pisać na tym kanale.');
        return;
      }
      await interaction.channel.send({
        embeds: [panelEmbed(rulesLink(config))],
        files: [panelBanner()],
        components: [panelRow()],
      });
      await interaction.editReply('Panel załadowany.');
      return;
    }

    const user = interaction.options.getUser('uzytkownik', true);
    let member;
    try {
      member = await interaction.guild.members.fetch(user.id);
    } catch (error) {
      if (!(error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMember)) throw error;
    }

    if (name === 'zweryfikuj') {
      if (!member) {
        await interaction.editReply('Tej osoby nie ma na serwerze.');
        return;
      }
      const fullName = interaction.options.getString('imie_nazwisko', true).trim().replace(/\s+/g, ' ');
      const choice = interaction.options.getString('wydzial');
      const faculty = FACULTIES.find((f) => f === choice);
      await member.edit({
        nick: displayName(fullName, interaction.options.getBoolean('skroc_nazwisko') ? 'short' : 'full'),
        roles: rolesAfterVerification(memberRoles(interaction.guild.id, member.roles.cache.keys()), config, faculty),
      });
      await service.verifyManually(user.id);
      await interaction.editReply('Pomyślnie zweryfikowano.');
      await log(`<@${user.id}> zweryfikowany ręcznie przez <@${interaction.user.id}>.`);
      return;
    }

    if (member) {
      await member.edit({
        nick: null,
        roles: rolesAfterRevoke(memberRoles(interaction.guild.id, member.roles.cache.keys()), config),
      });
    }
    await service.revoke(user.id);
    await interaction.editReply('Weryfikacja cofnięta.');
    await log(`<@${interaction.user.id}> cofnął weryfikację użytkownika <@${user.id}>.`);
  }

  async function handle(interaction: Interaction) {
    if (!interaction.inCachedGuild() || interaction.guildId !== config.guildId) return;

    if (interaction.isChatInputCommand()) return handleCommand(interaction);

    if (interaction.isButton()) {
      if (interaction.customId === IDS.open) {
        await interaction.reply({ content: privacyNotice(config.privacy), components: [acceptRow()], ...ephemeral });
      }
      if (interaction.customId === IDS.accept) await interaction.showModal(formModal());
      if (interaction.customId === IDS.enterCode) await interaction.showModal(codeModal());
      if (interaction.customId === IDS.deleteConfirm || interaction.customId === IDS.deleteWithdraw) {
        await handleDeletionButton(interaction);
      }
      return;
    }

    if (!interaction.isModalSubmit()) return;

    if (interaction.customId === IDS.form) {
      await interaction.deferReply(ephemeral);
      const result = await service.start(interaction.user.id, {
        albumNumber: interaction.fields.getTextInputValue('album'),
        fullName: interaction.fields.getTextInputValue('name'),
        email: interaction.fields.getTextInputValue('email'),
        faculty: interaction.fields.getStringSelectValues('faculty')[0] ?? '',
        nameStyle: interaction.fields.getStringSelectValues('name-style')[0] ?? '',
      });
      await interaction.editReply({
        content: startMessage(result),
        components: result.status === 'CODE_SENT' ? [codeRow()] : [],
      });
    }

    if (interaction.customId === IDS.code) {
      await interaction.deferReply(ephemeral);
      const result = await service.confirm(interaction.user.id, interaction.fields.getTextInputValue('code'), async (grant) => {
        try {
          const member = await interaction.guild.members.fetch(interaction.user.id);
          await member.edit({
            nick: grant.nickname,
            roles: rolesAfterVerification(memberRoles(interaction.guild.id, member.roles.cache.keys()), config, grant.faculty),
          });
        } catch (error) {
          report('Nadawanie pseudonimu i ról', error);
          throw error;
        }
      });
      await interaction.editReply(confirmMessage(result));
      if (result.status === 'VERIFIED') {
        await log(`<@${interaction.user.id}> zweryfikowany.`);
      } else if (result.status === 'APPLY_FAILED') {
        await log(`Błąd nadawania ról dla <@${interaction.user.id}>.`);
      }
    }
  }

  return {
    name: 'verification',
    register({ client, commands: registry, errors }) {
      log = createChannelLogger(client, config.guildId, config.logChannelId);
      report = (context, error) => errors.report(context, error);
      registry.push(...commands());
      client.on(Events.InteractionCreate, async (interaction) => {
        try {
          await handle(interaction);
        } catch (error) {
          report('Obsługa interakcji', error);
          if (!interaction.isRepliable()) return;
          const content = 'Coś poszło nie tak. Sprawdź uprawnienia bota lub spróbuj później.';
          const reply = interaction.deferred || interaction.replied
            ? interaction.editReply(content)
            : interaction.reply({ content, ...ephemeral });
          await reply.catch(() => undefined);
        }
      });
    },
  };
}

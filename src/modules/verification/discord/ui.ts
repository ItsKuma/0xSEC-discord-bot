import { accessSync } from 'node:fs';
import path from 'node:path';
import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, LabelBuilder,
  ModalBuilder, SlashCommandBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { FACULTIES } from '../domain/config.ts';

export const IDS = {
  open: 'verification:open',
  accept: 'verification:accept',
  enterCode: 'verification:enter-code',
  form: 'verification:form',
  code: 'verification:code',
  deleteConfirm: 'verification:delete-confirm',
  deleteWithdraw: 'verification:delete-withdraw',
} as const;

/** Baner nad embedem panelu. Podmiana na własny: NOTICE.md. */
export const PANEL_BANNER = 'verification_banner.png';
export const DEFAULT_PANEL_ASSETS_DIR = path.resolve(process.cwd(), 'assets', 'discord');

/** Czerwień koła - pasek z lewej strony embeda. */
const PANEL_COLOR = 0xff2b3d;

/** Sprawdzane przy starcie, żeby brak baneru nie wyszedł dopiero przy `/ustaw-panel`. */
export function checkPanelAssets(assetsDir: string = DEFAULT_PANEL_ASSETS_DIR): void {
  const file = path.join(assetsDir, PANEL_BANNER);
  try {
    accessSync(file);
  } catch {
    throw new Error(`Brak pliku ${file} (baner panelu weryfikacji)`);
  }
}

/** Załącznik nad embedem - Discord pokazuje obrazki przed embedami. */
export const panelBanner = (assetsDir: string = DEFAULT_PANEL_ASSETS_DIR) =>
  new AttachmentBuilder(path.join(assetsDir, PANEL_BANNER), { name: PANEL_BANNER });

// "-#" to tekst pomocniczy Discorda: mniejsza i przygaszona czcionka.
function panelDescription(rulesUrl?: string): string {
  const rules = rulesUrl ? `[regulamin serwera KN 0xSEC](${rulesUrl})` : 'regulamin serwera KN 0xSEC';
  return [
    'Kliknij w poniższy przycisk Zweryfikuj, aby rozpocząć proces potwierdzania statusu studenta.',
    '',
    `-# Przechodząc przez weryfikację, akceptujesz ${rules}. Dane podane w formularzu zostaną użyte `
      + 'do weryfikacji. Imię i nazwisko zostanie ustawione jako pseudonim na serwerze oraz zostanie '
      + 'przydzielona rola wydziału.',
  ].join('\n');
}

export const panelEmbed = (rulesUrl?: string) =>
  new EmbedBuilder()
    .setColor(PANEL_COLOR)
    .setTitle('WERYFIKACJA STATUSU STUDENTA')
    .setDescription(panelDescription(rulesUrl));

const enterCodeButton = () =>
  new ButtonBuilder().setCustomId(IDS.enterCode).setLabel('Wpisz kod').setStyle(ButtonStyle.Secondary);

export const panelRow = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(IDS.open).setLabel('Zweryfikuj').setStyle(ButtonStyle.Primary),
    enterCodeButton(),
  );

export const acceptRow = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(IDS.accept).setLabel('Akceptuję regulamin, przejdź dalej').setStyle(ButtonStyle.Primary),
  );

export const codeRow = () => new ActionRowBuilder<ButtonBuilder>().addComponents(enterCodeButton());

export const deleteConfirmRow = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(IDS.deleteConfirm).setLabel('Potwierdzam usunięcie danych').setStyle(ButtonStyle.Danger),
  );

export const deleteWithdrawRow = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(IDS.deleteWithdraw).setLabel('Wycofaj wniosek').setStyle(ButtonStyle.Secondary),
  );

function textLabel(id: string, label: string, min: number, max: number) {
  return new LabelBuilder().setLabel(label).setTextInputComponent(
    new TextInputBuilder().setCustomId(id).setStyle(TextInputStyle.Short).setMinLength(min).setMaxLength(max).setRequired(true),
  );
}

export const formModal = () =>
  new ModalBuilder().setCustomId(IDS.form).setTitle('Weryfikacja studenta').addLabelComponents(
    textLabel('album', 'Numer albumu', 5, 5),
    textLabel('name', 'Imię i nazwisko', 3, 80),
    textLabel('email', 'Uczelniany adres e-mail', 10, 100),
    new LabelBuilder().setLabel('Wydział').setStringSelectMenuComponent(
      new StringSelectMenuBuilder().setCustomId('faculty').setRequired(true)
        .addOptions(FACULTIES.map((f) => ({ label: f, value: f }))),
    ),
    new LabelBuilder().setLabel('Wyświetlanie nazwiska w pseudonimie').setStringSelectMenuComponent(
      new StringSelectMenuBuilder().setCustomId('name-style').setRequired(true).addOptions(
        { label: 'Pełne (np. Jan Kowalski)', value: 'full' },
        { label: 'Skrócone (np. Jan K.)', value: 'short' },
      ),
    ),
  );

export const codeModal = () =>
  new ModalBuilder().setCustomId(IDS.code).setTitle('Kod z e-maila')
    // Do 8 znaków, bo w mailu kod jest pokazany jako "123 456" i bywa wklejany ze spacją.
    .addLabelComponents(textLabel('code', 'Kod weryfikacyjny (6 cyfr)', 6, 8));

export const commands = () => [
  new SlashCommandBuilder().setName('ustaw-panel').setDescription('Wstawia panel weryfikacji na tym kanale'),
  new SlashCommandBuilder().setName('zweryfikuj').setDescription('Ręcznie weryfikuje osobę')
    .addUserOption((o) => o.setName('uzytkownik').setDescription('Kogo zweryfikować').setRequired(true))
    .addStringOption((o) => o.setName('imie_nazwisko').setDescription('Imię i nazwisko').setRequired(true).setMaxLength(80))
    .addStringOption((o) => o.setName('wydzial').setDescription('Wydział (opcjonalnie)')
      .addChoices(...FACULTIES.map((f) => ({ name: f, value: f }))))
    .addBooleanOption((o) => o.setName('skroc_nazwisko').setDescription('Skrócić nazwisko do inicjału?')),
  new SlashCommandBuilder().setName('moje-dane').setDescription('Pokazuje, jakie dane o Tobie przechowuje bot'),
  new SlashCommandBuilder().setName('usun-moje-dane')
    .setDescription('Wniosek o usunięcie danych (skutkuje usunięciem konta z serwera)'),
  new SlashCommandBuilder().setName('cofnij-weryfikacje').setDescription('Cofa weryfikację osoby')
    .addUserOption((o) => o.setName('uzytkownik').setDescription('Komu cofnąć').setRequired(true)),
].map((c) => c.toJSON());

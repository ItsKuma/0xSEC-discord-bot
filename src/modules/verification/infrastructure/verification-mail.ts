import { accessSync } from 'node:fs';
import path from 'node:path';
import type { PrivacyConfig } from '../../../core/env.ts';
import { RULES } from '../domain/config.ts';

export interface VerificationMailOptions {
  /** Kod jednorazowy, tylko litery i cyfry, 4-12 znaków. */
  code: string;
  /** Administrator danych, kontakt i klauzula do stopki. */
  privacy: PrivacyConfig;
  /** Ważność kodu w minutach. */
  ttlMin?: number;
  /** Limit prób wpisania kodu. */
  maxAttempts?: number;
  /** Nazwa koła w nagłówku i stopce. */
  orgName?: string;
  /** Katalog z logotypami (oxsec-logo.png, umg.png, wi.png). */
  assetsDir?: string;
}

export interface MailAttachment {
  filename: string;
  path: string;
  cid: string;
}

export interface BuiltMail {
  subject: string;
  html: string;
  text: string;
  attachments: MailAttachment[];
}

export const DEFAULT_ASSETS_DIR = path.resolve(process.cwd(), 'assets', 'mail');
export const ORG_NAME = 'Koło Naukowe Wydziału Informatyki Uniwersytetu Morskiego w Gdyni';

const C = {
  bg: '#07090c',
  card: '#080B10',
  term: '#05070a',
  line: '#1f2630',
  red: '#FF2B3D',
  text: '#e6edf3',
  pale: '#F4F7FB',
  muted: '#8b949e',
  green: '#3fb950',
  yellow: '#e3b341',
};
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Courier New',monospace";
const SANS = "'Segoe UI',Helvetica,Arial,sans-serif";

const ESCAPES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};
const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

/** Kafelki 1x1 w kolorach tła; generuje je `scripts/make-mail-backgrounds.ts`. */
export const BACKDROPS = {
  page: { color: C.bg, cid: 'bg-page', file: 'bg-page.png' },
  card: { color: C.card, cid: 'bg-card', file: 'bg-card.png' },
  term: { color: C.term, cid: 'bg-term', file: 'bg-term.png' },
} as const;

const backdrop = (key: keyof typeof BACKDROPS) => {
  const { color, cid } = BACKDROPS[key];
  return `background:${color};background-image:url(cid:${cid}),linear-gradient(${color},${color});`;
};

const solid = (color: string) => `background:${color};background-image:linear-gradient(${color},${color});`;

const statusRow = (color: string, tag: string, label: string) =>
  `<tr><td class="${color === C.green ? 't-green' : 't-yellow'}" style="padding:0;color:${color};white-space:nowrap;">${tag}</td>`
  + `<td class="t-main" style="padding:0 0 0 10px;color:${C.text};">${label}</td></tr>`;

const darkFix = (cls: string, prop: 'color' | 'background-color', value: string) => {
  const attrs = prop === 'color' ? ['data-ogsc', 'data-ogac'] : ['data-ogsb', 'data-ogab'];
  const selector = attrs.flatMap((a) => [`[${a}] .${cls}`, `.${cls}[${a}]`]).join(',');
  return `  ${selector}{${prop}:${value}!important;}`;
};

const OUTLOOK_DARK_FIX = [
  darkFix('page', 'background-color', C.bg),
  darkFix('card', 'background-color', C.card),
  darkFix('term', 'background-color', C.term),
  darkFix('bar', 'background-color', C.red),
  darkFix('t-main', 'color', C.text),
  darkFix('t-pale', 'color', C.pale),
  darkFix('t-muted', 'color', C.muted),
  darkFix('t-red', 'color', C.red),
  darkFix('t-green', 'color', C.green),
  darkFix('t-yellow', 'color', C.yellow),
  darkFix('t-dot-red', 'color', '#ff5f56'),
].join('\n');

function safeHttpsUrl(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function attachmentsFrom(assetsDir: string): MailAttachment[] {
  return [
    { filename: 'oxsec-logo.png', path: path.join(assetsDir, 'oxsec-logo.png'), cid: 'oxsec-logo' },
    { filename: 'umg.png', path: path.join(assetsDir, 'umg.png'), cid: 'umg-logo' },
    { filename: 'wi.png', path: path.join(assetsDir, 'wi.png'), cid: 'wi-logo' },
    ...Object.values(BACKDROPS).map((b) => ({ filename: b.file, path: path.join(assetsDir, b.file), cid: b.cid })),
  ];
}

export function checkMailAssets(assetsDir: string = DEFAULT_ASSETS_DIR): void {
  for (const attachment of attachmentsFrom(assetsDir)) {
    try {
      accessSync(attachment.path);
    } catch {
      throw new Error(`Brak pliku ${attachment.path} (logotyp do maila weryfikacyjnego)`);
    }
  }
}

export function buildVerificationMail(options: VerificationMailOptions): BuiltMail {
  const {
    code,
    privacy,
    ttlMin = RULES.codeTtlMs / 60_000,
    maxAttempts = RULES.maxAttempts,
    orgName = ORG_NAME,
    assetsDir = DEFAULT_ASSETS_DIR,
  } = options;

  if (!/^[A-Za-z0-9]{4,12}$/.test(code)) throw new Error('Nieprawidłowy format kodu');
  if (!Number.isInteger(ttlMin) || ttlMin < 1) throw new Error('Nieprawidłowy ttlMin');

  const niceCode = code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
  const controller = privacy.admin;
  const contact = privacy.contact;
  const privacyUrl = safeHttpsUrl(privacy.url);
  const subject = `[0xSEC] Twój kod weryfikacyjny: ${niceCode}`;

  const attemptsLine = maxAttempts ? statusRow(C.yellow, '[ !! ]', `limit prób: ${maxAttempts}`) : '';

  const privacyLink = privacyUrl
    ? ` · <a href="${esc(privacyUrl)}" style="color:${C.muted};text-decoration:underline;">Klauzula informacyjna</a>`
    : '';

  const html = `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${esc(subject)}</title>
<style>
  body{margin:0;padding:0;background:${C.bg};}
  a{color:${C.red};}
  @media (max-width:480px){
    .px{padding-left:20px!important;padding-right:20px!important;}
    .code{font-size:30px!important;letter-spacing:4px!important;}
  }
  /* Outlook w trybie ciemnym przemalowuje kolory; tędy przywracamy nasze. */
${OUTLOOK_DARK_FIX}
</style>
</head>
<body bgcolor="${C.bg}" class="page" style="margin:0;padding:0;${backdrop('page')}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg};font-size:1px;line-height:1px;">
  Twój kod: ${esc(niceCode)} · ważny ${ttlMin} min&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" background="cid:${BACKDROPS.page.cid}" class="page" style="${backdrop('page')}">
<tr><td align="center" style="padding:24px 12px;">

<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.card}" background="cid:${BACKDROPS.card.cid}" class="card" style="width:100%;max-width:600px;${backdrop('card')}border:1px solid ${C.line};">

  <!-- czerwony pasek -->
  <tr><td class="bar" height="4" bgcolor="${C.red}" style="height:4px;line-height:4px;font-size:0;${solid(C.red)}">&nbsp;</td></tr>

  <!-- logo -->
  <tr><td class="px" style="padding:28px 32px 4px 32px;">
    <img src="cid:oxsec-logo" width="170" alt="0xSEC" style="display:block;width:170px;height:auto;border:0;color:${C.pale};font-family:${SANS};font-size:28px;font-weight:bold;">
  </td></tr>
  <tr><td class="px t-muted" style="padding:6px 32px 20px 32px;font-family:${MONO};font-size:12px;letter-spacing:1px;color:${C.muted};text-transform:uppercase;">
    // ${esc(orgName)}
  </td></tr>

  <!-- terminal -->
  <tr><td class="px" style="padding:0 32px 24px 32px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.term}" background="cid:${BACKDROPS.term.cid}" class="term" style="${backdrop('term')}border:1px solid ${C.line};">
      <tr><td class="t-muted" style="padding:8px 14px;border-bottom:1px solid ${C.line};font-family:${MONO};font-size:12px;color:${C.muted};">
        <span class="t-dot-red" style="color:#ff5f56;">&#9679;</span> <span class="t-yellow" style="color:${C.yellow};">&#9679;</span> <span class="t-green" style="color:${C.green};">&#9679;</span>
        &nbsp;&nbsp;verify.sh
      </td></tr>
      <tr><td class="t-main" style="padding:14px;font-family:${MONO};font-size:13px;line-height:1.7;color:${C.text};">
        <span class="t-red" style="color:${C.red};">root@0xsec</span><span class="t-muted" style="color:${C.muted};">:~$</span> ./verify --discord<br>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="font-family:${MONO};font-size:13px;line-height:1.7;">
          ${statusRow(C.green, '[ OK ]', 'formularz odebrany')}
          ${statusRow(C.green, '[ OK ]', 'kod jednorazowy wygenerowany')}
          ${statusRow(C.yellow, '[ !! ]', `ważny ${ttlMin} min`)}
          ${attemptsLine}
        </table>
      </td></tr>
    </table>
  </td></tr>

  <!-- treść -->
  <tr><td class="px t-main" style="padding:0 32px 8px 32px;font-family:${SANS};font-size:16px;line-height:1.6;color:${C.text};">
    <p style="margin:0 0 12px 0;">Cześć!</p>
    <p style="margin:0;">Aby dokończyć weryfikację na serwerze Discord, wpisz ten kod w formularzu:</p>
  </td></tr>

  <!-- kod -->
  <tr><td class="px" style="padding:20px 32px 20px 32px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.term}" background="cid:${BACKDROPS.term.cid}" class="term" style="${backdrop('term')}border:1px solid ${C.line};border-left:4px solid ${C.red};">
      <tr><td class="code t-pale" align="center" style="padding:20px 12px;font-family:${MONO};font-size:38px;font-weight:bold;letter-spacing:8px;color:${C.pale};">
        ${esc(niceCode)}
      </td></tr>
    </table>
  </td></tr>

  <!-- ostrzeżenie -->
  <tr><td class="px" style="padding:0 32px 24px 32px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${C.line};">
      <tr><td class="t-muted" style="padding:12px 14px;font-family:${SANS};font-size:14px;line-height:1.6;color:${C.muted};">
        <strong class="t-red" style="color:${C.red};font-family:${MONO};">[SECURITY]</strong>
        Nikt z koła nie poprosi Cię o ten kod. Nie udostępniaj go nikomu.
        Jeśli to nie Ty zaczynałeś/aś weryfikację, po prostu zignoruj tę wiadomość.
      </td></tr>
    </table>
  </td></tr>

  <!-- stopka -->
  <tr><td class="px" style="padding:20px 32px;border-top:1px solid ${C.line};">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td valign="middle" style="padding-right:14px;"><img src="cid:umg-logo" width="36" alt="UMG" style="display:block;width:36px;height:auto;border:0;"></td>
        <td valign="middle" style="padding-right:14px;"><img src="cid:wi-logo" width="40" alt="WI" style="display:block;width:40px;height:auto;border:0;"></td>
        <td valign="middle" class="t-muted" style="font-family:${SANS};font-size:12px;line-height:1.5;color:${C.muted};">
          Uniwersytet Morski w Gdyni<br>Wydział Informatyki
        </td>
      </tr>
    </table>
    <p class="t-muted" style="margin:16px 0 0 0;font-family:${SANS};font-size:11px;line-height:1.6;color:${C.muted};">
      Wiadomość wygenerowana automatycznie, nie odpowiadaj na nią.
      Administrator danych: ${esc(controller)}. Kontakt w sprawie danych: ${esc(contact)}${privacyLink}
    </p>
  </td></tr>

</table>

</td></tr>
</table>
</body>
</html>`;

  const text = `[0xSEC] ${orgName}

Cześć!

Aby dokończyć weryfikację na serwerze Discord, wpisz ten kod w formularzu:

    ${niceCode}

Kod jest ważny ${ttlMin} min.${maxAttempts ? ` Limit prób: ${maxAttempts}.` : ''}

[SECURITY] Nikt z koła nie poprosi Cię o ten kod. Nie udostępniaj go nikomu.
Jeśli to nie Ty zaczynałeś/aś weryfikację, zignoruj tę wiadomość.

--
Uniwersytet Morski w Gdyni, Wydział Informatyki
Wiadomość wygenerowana automatycznie, nie odpowiadaj na nią.
Administrator danych: ${controller}. Kontakt w sprawie danych: ${contact}${privacyUrl ? `\nKlauzula informacyjna: ${privacyUrl}` : ''}
`;

  return { subject, html, text, attachments: attachmentsFrom(assetsDir) };
}
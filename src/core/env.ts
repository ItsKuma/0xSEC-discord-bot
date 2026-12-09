import type { Faculty } from '../modules/verification/domain/config.ts';

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Brak zmiennej ${name} w pliku .env`);
  return value;
}

export function loadSmtpConfig(env: Env): SmtpConfig {
  const port = Number(env.SMTP_PORT?.trim() || 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Nieprawidłowy SMTP_PORT');
  const user = required(env, 'SMTP_USER');
  return {
    host: required(env, 'SMTP_HOST'),
    port,
    user,
    // Google pokazuje hasło aplikacji w grupach po 4 znaki.
    password: required(env, 'SMTP_PASSWORD').replace(/\s/g, ''),
    from: env.SMTP_FROM?.trim() || user,
  };
}

export interface DiscordConfig {
  token: string;
  guildId: string;
  verifiedRoleId: string;
  facultyRoleIds: Record<Faculty, string>;
  adminRoleIds: string[];
  logChannelId: string | undefined;
  /** Kanał na błędy techniczne; bez niego błędy idą na kanał logów. */
  errorChannelId: string | undefined;
  /** Rola wzmiankowana w zgłoszeniach o zatrzymaniu bota. */
  alertRoleId: string | undefined;
  /** Kanał z regulaminem; bez niego panel pokaże samą nazwę regulaminu, bez odnośnika. */
  rulesChannelId: string | undefined;
  privacy: PrivacyConfig;
}

export interface PrivacyConfig {
  admin: string;
  contact: string;
  url: string;
}

function snowflake(value: string, name: string): string {
  if (!/^\d{17,20}$/.test(value)) throw new Error(`${name} nie wygląda na ID z Discorda`);
  return value;
}

export function loadDiscordConfig(env: Env): DiscordConfig {
  const id = (name: string) => snowflake(required(env, name), name);
  const optionalId = (name: string) => {
    const value = env[name]?.trim();
    return value ? snowflake(value, name) : undefined;
  };
  const log = optionalId('LOG_CHANNEL_ID');
  const alertRole = optionalId('ALERT_ROLE_ID');
  return {
    token: required(env, 'DISCORD_TOKEN'),
    guildId: id('GUILD_ID'),
    verifiedRoleId: id('ROLE_ZWERYFIKOWANY'),
    facultyRoleIds: {
      'Elektryczny': id('ROLE_ELEKTRYCZNY'),
      'Informatyki': id('ROLE_INFORMATYKI'),
      'Mechaniczny': id('ROLE_MECHANICZNY'),
      'Nawigacyjny': id('ROLE_NAWIGACYJNY'),
      'Zarządzania i Nauk o Jakości': id('ROLE_ZARZADZANIA'),
    },
    adminRoleIds: required(env, 'ADMIN_ROLE_IDS').split(',').map((v) => snowflake(v.trim(), 'ADMIN_ROLE_IDS')),
    logChannelId: log,
    errorChannelId: optionalId('ERROR_CHANNEL_ID') ?? log,
    alertRoleId: alertRole,
    rulesChannelId: optionalId('RULES_CHANNEL_ID'),
    privacy: loadPrivacy(env),
  };
}

function loadPrivacy(env: Env): PrivacyConfig {
  const admin = required(env, 'DATA_ADMIN');
  const contact = required(env, 'DATA_CONTACT');
  const url = required(env, 'PRIVACY_URL');
  if (!url.startsWith('https://')) throw new Error('PRIVACY_URL musi zaczynać się od https://');
  if (admin.length + contact.length + url.length > 600) throw new Error('DATA_ADMIN, DATA_CONTACT i PRIVACY_URL są za długie');
  return { admin, contact, url };
}

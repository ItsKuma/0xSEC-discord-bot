import { loadSmtpConfig, type PrivacyConfig } from '../src/core/env.ts';
import { createTransport } from '../src/modules/verification/infrastructure/nodemailer-transport.ts';
import { SmtpMailer } from '../src/modules/verification/infrastructure/smtp-mailer.ts';

const to = process.argv[2];
if (!to) throw new Error('Użycie: npm run mail:test -- adres@example.com');
const config = loadSmtpConfig(process.env);
const privacy: PrivacyConfig = {
  admin: process.env.DATA_ADMIN?.trim() || '[administrator danych]',
  contact: process.env.DATA_CONTACT?.trim() || '[kontakt w sprawie danych]',
  url: process.env.PRIVACY_URL?.trim() || 'https://przyklad.pl/rodo',
};
await new SmtpMailer(createTransport(config), config.from, privacy).sendCode(to, '000000');
console.log('Wysłano testową wiadomość.');

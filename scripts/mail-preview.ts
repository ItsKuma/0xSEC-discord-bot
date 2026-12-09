/**
 * Zapisuje podgląd maila weryfikacyjnego do pliku HTML (bez wysyłki).
 * Logotypy podmieniane są z `cid:` na ścieżki lokalne, żeby było je widać w przeglądarce.
 *
 * Uruchomienie: npm run mail:preview
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildVerificationMail, DEFAULT_ASSETS_DIR } from '../src/modules/verification/infrastructure/verification-mail.ts';

const mail = buildVerificationMail({
  code: '483920',
  privacy: {
    admin: process.env.DATA_ADMIN?.trim() || '[administrator danych]',
    contact: process.env.DATA_CONTACT?.trim() || '[kontakt w sprawie danych]',
    url: process.env.PRIVACY_URL?.trim() || 'https://example.com/rodo',
  },
});

let html = mail.html;
for (const attachment of mail.attachments) {
  html = html.replaceAll(`cid:${attachment.cid}`, path.relative('preview', attachment.path).replaceAll('\\', '/'));
}

mkdirSync('preview', { recursive: true });
const file = path.resolve('preview', 'mail.html');
writeFileSync(file, html, 'utf8');
console.log(`Temat: ${mail.subject}`);
console.log(`Podgląd: ${file}`);
console.log(`Logotypy: ${DEFAULT_ASSETS_DIR}`);

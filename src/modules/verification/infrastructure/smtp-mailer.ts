import type { PrivacyConfig } from '../../../core/env.ts';
import type { Mailer } from '../domain/ports.ts';
import { buildVerificationMail, DEFAULT_ASSETS_DIR, type MailAttachment } from './verification-mail.ts';

export interface MailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: MailAttachment[];
}

export interface MailTransport {
  sendMail(message: MailMessage): Promise<unknown>;
}

export class SmtpMailer implements Mailer {
  constructor(
    private readonly transport: MailTransport,
    private readonly from: string,
    private readonly privacy: PrivacyConfig,
    private readonly assetsDir: string = DEFAULT_ASSETS_DIR,
  ) {}

  async sendCode(email: string, code: string) {
    const mail = buildVerificationMail({
      code,
      privacy: this.privacy,
      assetsDir: this.assetsDir,
    });
    await this.transport.sendMail({
      from: this.from,
      to: email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      attachments: mail.attachments,
    });
  }
}

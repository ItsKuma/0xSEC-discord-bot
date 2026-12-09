import nodemailer from 'nodemailer';
import type { SmtpConfig } from '../../../core/env.ts';
import type { MailTransport } from './smtp-mailer.ts';

export function createTransport(config: SmtpConfig): MailTransport {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: true,
    auth: { user: config.user, pass: config.password },
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

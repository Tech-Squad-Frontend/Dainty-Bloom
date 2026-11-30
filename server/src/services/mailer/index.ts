import { env } from '../../config/env';
import { ConsoleMailer } from './ConsoleMailer';
import type { Mailer } from './Mailer';
import { SmtpMailer } from './SmtpMailer';

const consoleMailer = new ConsoleMailer();
const smtpMailer = new SmtpMailer();

export function getMailer(): Mailer {
  const smtpConfigured = Boolean(env.SMTP_HOST);
  return env.NODE_ENV === 'production' ||
    (env.NODE_ENV === 'development' && smtpConfigured)
    ? smtpMailer
    : consoleMailer;
}

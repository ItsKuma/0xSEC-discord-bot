import type { PrivacyConfig } from '../../../core/env.ts';
import type { SweepReport } from '../domain/sweep.ts';

/** Wiadomość na priv: potwierdzenie wykonania wniosku (art. 12 ust. 3 RODO). */
export function deletionDoneDm(privacy: PrivacyConfig): string {
  return [
    '**Twój wniosek o usunięcie danych został wykonany.**',
    'Usunęliśmy wpis w bazie bota (ID konta, skrót adresu e-mail, datę weryfikacji i wersję klauzuli) oraz pseudonim i role z weryfikacji.',
    'Zgodnie z zasadami serwera usunięcie danych oznacza usunięcie konta z serwera KN 0xSEC. Możesz wrócić w każdej chwili i zweryfikować się od nowa.',
    `Pytania w sprawie danych: ${privacy.contact}`,
  ].join('\n');
}

const mentions = (ids: string[]) => ids.map((id) => `<@${id}>`).join(', ');

/** Wpis na kanale logów. `undefined`, gdy przegląd nie miał nic do zrobienia. */
export function sweepSummary(report: SweepReport): string | undefined {
  const lines = ['**Przegląd danych**'];
  if (report.deleted.length > 0) lines.push(`• Wykonane wnioski o usunięcie danych: ${report.deleted.length}`);
  if (report.departed.length > 0) lines.push(`• Usunięte dane osób nieobecnych na serwerze: ${report.departed.length}`);
  // Dalej potrzebne są konkretne konta, bo zarząd musi coś z nimi zrobić.
  if (report.overdue.length > 0) {
    lines.push(`• Wnioski wykonane po terminie 3 dni (bot był wyłączony): ${mentions(report.overdue)}`);
  }
  if (report.removeFailed.length > 0) {
    lines.push(`• Nie udało się wyrzucić z serwera (zrób to ręcznie): ${mentions(report.removeFailed)}`);
  }
  if (report.membersUnavailable) {
    lines.push('• Nie udało się pobrać listy członków, porównanie z bazą pominięte. Sprawdź uprawnienia bota i intent Server Members.');
  }
  return lines.length > 1 ? lines.join('\n') : undefined;
}

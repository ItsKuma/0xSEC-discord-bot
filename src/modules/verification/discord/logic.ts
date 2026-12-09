import type { DiscordConfig, PrivacyConfig } from '../../../core/env.ts';
import type { Faculty } from '../domain/config.ts';
import type { ConfirmResult, DeletionStatus, StartResult, StoredData } from '../domain/service.ts';
import type { FormError } from '../domain/validation.ts';

export interface RoleIds {
  verifiedRoleId: string;
  facultyRoleIds: Record<Faculty, string>;
}

export function rolesAfterVerification(current: string[], ids: RoleIds, faculty?: Faculty): string[] {
  const next = rolesAfterRevoke(current, ids);
  next.push(ids.verifiedRoleId);
  if (faculty) next.push(ids.facultyRoleIds[faculty]);
  return next;
}

export function rolesAfterRevoke(current: string[], ids: RoleIds): string[] {
  const managed = new Set([ids.verifiedRoleId, ...Object.values(ids.facultyRoleIds)]);
  return current.filter((id) => !managed.has(id));
}

export function withoutEveryone(roleIds: string[], guildId: string): string[] {
  return roleIds.filter((id) => id !== guildId);
}

export function isAdmin(memberRoleIds: string[], adminRoleIds: string[], isAdministrator: boolean): boolean {
  return isAdministrator || memberRoleIds.some((id) => adminRoleIds.includes(id));
}

/** Odnośnik do kanału z regulaminem w panelu. Bez RULES_CHANNEL_ID zostaje sama nazwa. */
export function rulesLink(config: Pick<DiscordConfig, 'guildId' | 'rulesChannelId'>): string | undefined {
  if (!config.rulesChannelId) return undefined;
  return `https://discord.com/channels/${config.guildId}/${config.rulesChannelId}`;
}

const FORM_ERRORS: Record<FormError, string> = {
  ALBUM: 'Numer albumu musi mieć 5 cyfr.',
  NAME: 'Podaj imię i nazwisko (tylko litery, spacje, myślniki i apostrofy).',
  EMAIL: 'E-mail musi mieć postać numer_albumu@student.umg.edu.pl i zgadzać się z numerem albumu.',
  FACULTY: 'Wybierz wydział z listy.',
  NAME_STYLE: 'Wybierz sposób wyświetlania nazwiska.',
};

export function startMessage(result: StartResult): string {
  switch (result.status) {
    case 'CODE_SENT': return 'Wysłaliśmy kod na Twój adres uczelniany (sprawdź też spam). Kliknij **Wpisz kod**.';
    case 'INVALID': return ['Popraw dane i spróbuj ponownie:', ...result.errors.map((e) => `• ${FORM_ERRORS[e]}`)].join('\n');
    case 'ALREADY_VERIFIED': return 'To konto jest już zweryfikowane. Jeśli brakuje Ci ról, zwróć się do zarządu KN 0xSEC.';
    case 'EMAIL_TAKEN': return 'Ten adres e-mail jest przypisany do innego konta.';
    case 'RATE_LIMITED': return 'Wysłano zbyt wiele kodów. Spróbuj ponownie za godzinę.';
    case 'MAIL_FAILED': return 'Nie udało się wysłać maila. Spróbuj później lub skontaktuj się z zarządem KN 0xSEC.';
  }
}

export function confirmMessage(result: ConfirmResult): string {
  switch (result.status) {
    case 'VERIFIED': return 'Weryfikacja zakończona. Witamy na serwerze!';
    case 'WRONG_CODE': return `Błędny kod. Pozostałe próby: ${result.attemptsLeft}.`;
    case 'NO_PENDING': return 'Brak aktywnego kodu. Kliknij **Zweryfikuj**, aby otrzymać nowy.';
    case 'EXPIRED': return 'Kod wygasł. Kliknij **Zweryfikuj**, aby otrzymać nowy.';
    case 'TOO_MANY_ATTEMPTS': return 'Wykorzystano wszystkie próby. Kliknij **Zweryfikuj**, aby otrzymać nowy kod.';
    case 'EMAIL_TAKEN': return 'Ten adres e-mail jest przypisany do innego konta.';
    case 'APPLY_FAILED': return 'Kod jest poprawny, ale nie udało się nadać ról. Skontaktuj się z zarządem KN 0xSEC i spróbuj ponownie.';
  }
}

export function privacyNotice(p: PrivacyConfig): string {
  return [
    '**Zanim przejdziesz dalej:**',
    `Administratorem twoim danych jest ${p.admin}`,
    `Kontakt w sprawie danych: ${p.contact}`,
    'Celem przetwarzania danych jest weryfikacja statusu studenta i nadanie ról.',
    '• E-mail i numer albumu służą do weryfikacji, nie są zapisywane w jawnej formie. Zapisywane jest ID konta discord oraz hash adresu E-mail',
    '• Imię i nazwisko (pełne lub skrócone) stanie się pseudonimem, a wydział rolą na serwerze.',
    '• Mail z kodem wysyła dostawca poczty (w treści jest sam kod), a pseudonim i role przechowuje Discord.',
    '• Raz na dobę bot porównuje bazę z listą członków serwera i usuwa dane osób, których już na nim nie ma.',
    '• Komendą `/moje-dane` sprawdzisz swój wpis, a `/usun-moje-dane` złożysz wniosek o jego usunięcie: dane znikają w ciągu 3 dni, a Twoje konto zostaje wtedy usunięte z serwera (możesz wrócić i zweryfikować się od nowa).',
    `Pełna informacja, podstawa prawna i Twoje prawa: ${p.url}`,
  ].join('\n');
}

const when = (ms: number) => `<t:${Math.floor(ms / 1000)}:f>`;

export function dataSummary(
  userId: string,
  data: StoredData,
  nickname: string,
  roleIds: string[],
  ids: RoleIds,
): string {
  const managed = [ids.verifiedRoleId, ...Object.values(ids.facultyRoleIds)];
  const roles = roleIds.filter((id) => managed.includes(id)).map((id) => `<@&${id}>`).join(', ') || 'brak';
  const record = data.verified;
  return [
    `ID konta: ${userId}`,
    `Pseudonim na serwerze: ${nickname}`,
    `Role z weryfikacji: ${roles}`,
    record
      ? `Skrót e-maila w bazie: ${record.emailHash ?? 'brak (weryfikacja ręczna)'}`
      : 'Brak wpisu o zakończonej weryfikacji.',
    ...(record ? [
      `Data weryfikacji: ${new Date(record.verifiedAt).toISOString().slice(0, 10)}`,
      `Wersja klauzuli: ${record.policyVersion ?? 'nie dotyczy'}`,
    ] : []),
    `Weryfikacja w toku: ${data.hasPending ? 'tak (dane tymczasowe do wygaśnięcia kodu)' : 'nie'}`,
    data.deletion
      ? `Wniosek o usunięcie danych: złożony ${when(data.deletion.requestedAt)}, termin ${when(data.deletion.deadlineAt)}`
      : 'Wniosek o usunięcie danych: brak',
  ].join('\n');
}

/** Pokazywane przed potwierdzeniem wniosku o usunięcie danych. */
export function deletionNotice(p: PrivacyConfig): string {
  return [
    '**Wniosek o usunięcie danych**',
    'Usuniemy: wpis w bazie bota (ID konta, skrót adresu e-mail, datę weryfikacji, wersję klauzuli) oraz pseudonim i role nadane przy weryfikacji.',
    'Termin: w ciągu 3 dni od potwierdzenia.',
    '**Skutek: razem z danymi Twoje konto zostanie usunięte z serwera KN 0xSEC**. Ponowne wejście jest możliwe przechodząc ponownie weryfikację.',
    `Tego bot nie usuwa sam: Twoich wiadomości na serwerze i wpisów na kanale logów zarządu. W tej sprawie napisz na ${p.contact}.`,
    'Dopóki wniosek nie zostanie wykonany, możesz go wycofać: wpisz `/usun-moje-dane` ponownie.',
    '',
    'Potwierdź przyciskiem poniżej.',
  ].join('\n');
}

export function deletionRequestedMessage(status: DeletionStatus): string {
  return [
    '**Wniosek przyjęty.**',
    `Twoje dane usuniemy w ciągu 3 dni, najpóźniej ${when(status.deadlineAt)}.`,
    'Wtedy też Twoje konto zostanie usunięte z serwera; dostaniesz o tym wiadomość na DM.',
    'Jeśli zmienisz zdanie, wpisz `/usun-moje-dane` i kliknij **Wycofaj wniosek**.',
  ].join('\n');
}

/** Pokazywane, gdy wniosek już czeka na wykonanie. */
export function deletionPendingMessage(status: DeletionStatus): string {
  return [
    '**Twój wniosek o usunięcie danych czeka na wykonanie.**',
    `Złożony ${when(status.requestedAt)}, termin wykonania ${when(status.deadlineAt)}.`,
    'Możesz go wycofać przyciskiem poniżej, dopóki nie został wykonany.',
  ].join('\n');
}

/** Pokazywane, gdy w bazie nie ma nic do usunięcia. */
export function nothingToDeleteMessage(p: PrivacyConfig): string {
  return [
    'Bot nie przechowuje o Tobie żadnych danych: nie masz wpisu weryfikacji ani weryfikacji w toku.',
    'Nie zapisaliśmy więc wniosku i nie ruszamy Twojego konta na serwerze.',
    `Jeśli chodzi Ci o wpisy na kanale logów zarządu lub inne dane, napisz na ${p.contact}.`,
  ].join('\n');
}

export const DELETION_WITHDRAWN = 'Wniosek wycofany. Twoje dane nie zostaną usunięte.';

export const DELETION_ALREADY_DONE = [
  'Nie ma już czego wycofywać: wniosek został wykonany, a Twoje dane usunięte.',
  'Możesz zweryfikować się od nowa przyciskiem **Zweryfikuj** na kanale weryfikacji.',
].join('\n');

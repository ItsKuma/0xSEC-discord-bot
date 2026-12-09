export const FACULTIES = [
  'Elektryczny',
  'Informatyki',
  'Mechaniczny',
  'Nawigacyjny',
  'Zarządzania i Nauk o Jakości',
] as const;

export type Faculty = (typeof FACULTIES)[number];

/** Zmień przy każdej istotnej zmianie klauzuli informacyjnej. */
export const PRIVACY_VERSION = '2026-12-06';

export type NameStyle = 'full' | 'short';

export const RULES = {
  emailDomain: 'student.umg.edu.pl',
  albumPattern: /^\d{5}$/,
  codeTtlMs: 15 * 60 * 1000,
  maxAttempts: 3,
  maxMailsPerWindow: 3,
  mailWindowMs: 60 * 60 * 1000,
  maxNicknameLength: 32,
  /** Termin obiecany we wniosku o usunięcie danych; przegląd wykonuje go zwykle szybciej. */
  deletionDeadlineMs: 3 * 24 * 60 * 60 * 1000,
} as const;

import type { DeletionStatus } from '../../verification/domain/service.ts';

/** Czego przegląd potrzebuje z bazy bota (spełnia to VerificationService). */
export interface RetentionStore {
  listDeletionRequests(): Promise<DeletionStatus[]>;
  storedUserIds(): Promise<string[]>;
  revoke(userId: string): Promise<void>;
}

/** Co przegląd robi na Discordzie. */
export interface RetentionTarget {
  /** ID osób obecnych na serwerze; musi być świeża lista, nie cache. */
  presentUserIds(): Promise<Set<string>>;
  /** Informacja na priv o wykonaniu wniosku; może się nie udać (zamknięte DM). */
  announceDeletion(userId: string): Promise<void>;
  /** Wyrzucenie z serwera po usunięciu danych. */
  removeFromServer(userId: string): Promise<void>;
}

export interface SweepReport {
  /** Wnioski o usunięcie danych wykonane w tym przeglądzie. */
  deleted: string[];
  /** Wnioski wykonane po obiecanym terminie (bot był wyłączony dłużej niż 3 dni). */
  overdue: string[];
  /** Osoby, których nie ma już na serwerze, a miały wpis w bazie. */
  departed: string[];
  /** Nie udało się wyrzucić z serwera; zarząd musi zrobić to ręcznie. */
  removeFailed: string[];
  /** true, gdy nie udało się pobrać listy członków i porównanie pominięto. */
  membersUnavailable: boolean;
}

/**
 * Jeden przebieg sprzątania: wykonuje wnioski o usunięcie danych, a potem
 * porównuje bazę z listą członków serwera i usuwa dane osób, które wyszły.
 */
export async function runSweep(store: RetentionStore, target: RetentionTarget, now: number): Promise<SweepReport> {
  const report: SweepReport = {
    deleted: [], overdue: [], departed: [], removeFailed: [], membersUnavailable: false,
  };

  for (const request of await store.listDeletionRequests()) {
    const { userId } = request;
    // Informacja o wykonaniu wniosku musi wyjść, dopóki bot dzieli z osobą serwer.
    await ignoreFailure(() => target.announceDeletion(userId));
    // Najpierw baza: usunięcie danych nie może zależeć od uprawnień bota na Discordzie.
    await store.revoke(userId);
    report.deleted.push(userId);
    if (now > request.deadlineAt) report.overdue.push(userId);
    if (!(await ignoreFailure(() => target.removeFromServer(userId)))) report.removeFailed.push(userId);
  }

  // Lista z bazy przed pobraniem członków, żeby nie skasować kogoś, kto właśnie dołączył.
  const stored = await store.storedUserIds();
  const present = await target.presentUserIds().catch(() => undefined);
  // Brak lub pusta lista to błąd pobierania (bot sam jest członkiem): nie usuwamy niczego.
  if (!present || present.size === 0) return { ...report, membersUnavailable: true };
  for (const userId of departedUserIds(stored, present)) {
    await store.revoke(userId);
    report.departed.push(userId);
  }
  return report;
}

/** ID z bazy, których nie ma już na serwerze. */
export function departedUserIds(stored: string[], present: ReadonlySet<string>): string[] {
  return stored.filter((id) => !present.has(id));
}

async function ignoreFailure(action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action();
    return true;
  } catch {
    return false;
  }
}

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RULES } from '../src/modules/verification/domain/config.ts';
import { displayName, toNickname } from '../src/modules/verification/domain/nickname.ts';
import { VerificationService, type Grant } from '../src/modules/verification/domain/service.ts';
import { validateForm } from '../src/modules/verification/domain/validation.ts';
import { MemoryRepository } from '../src/modules/verification/infrastructure/memory-repository.ts';

const form = { albumNumber: '12345', fullName: 'Łukasz Żółć-Nowak', email: '12345@student.umg.edu.pl', faculty: 'Informatyki', nameStyle: 'full' };
const ok = async () => {};

function setup() {
  const state = { time: 1_000_000, failMail: false, sent: [] as string[] };
  const repository = new MemoryRepository();
  const service = new VerificationService({
    repository,
    secret: 'x'.repeat(32),
    now: () => state.time,
    generateCode: () => '123456',
    mailer: { sendCode: async (email) => { if (state.failMail) throw new Error('smtp'); state.sent.push(email); } },
  });
  return { service, repository, state };
}

describe('formularz i nick', () => {
  it('przyjmuje polskie znaki', () => assert.equal(validateForm(form).ok, true));
  it('wymaga zgodności e-maila z numerem albumu', () => {
    assert.deepEqual(validateForm({ ...form, email: '99999@student.umg.edu.pl' }), { ok: false, errors: ['EMAIL'] });
  });
  it('odrzuca obcą domenę, samo imię i nieznany wydział', () => {
    const r = validateForm({ ...form, email: '12345@gmail.com', fullName: 'Jan', faculty: 'Magii' });
    assert.deepEqual(r, { ok: false, errors: ['NAME', 'EMAIL', 'FACULTY'] });
  });
  it('pozwala skrócić nazwisko', () => {
    assert.equal(displayName('Jan Kowalski', 'short'), 'Jan K.');
    assert.equal(displayName('Anna Maria Nowak-Kowalska', 'short'), 'Anna Maria N.');
    assert.equal(displayName('Jan Kowalski', 'full'), 'Jan Kowalski');
  });
  it('skraca długi nick', () => {
    assert.equal(toNickname('Maksymilian Brzęczyszczykiewicz-Kowalski').length <= 32, true);
    assert.equal(toNickname('Aleksandra Wiśniewska-Kowalczyk'), 'Aleksandra Wiśniewska-Kowalczyk');
    assert.equal(toNickname('Aleksandra Wiśniewska-Kowalczykowa'), 'A. Wiśniewska-Kowalczykowa');
  });
});

describe('weryfikacja', () => {
  it('pełna ścieżka nadaje nick i wydział, nie przechowuje jawnie e-maila ani numeru', async () => {
    const { service, repository } = setup();
    assert.equal((await service.start('u1', form)).status, 'CODE_SENT');
    assert.equal(JSON.stringify([...repository.pending.values()]).includes('12345'), false);
    let grant: Grant | undefined;
    assert.equal((await service.confirm('u1', '123456', async (g) => { grant = g; })).status, 'VERIFIED');
    assert.deepEqual(grant, { nickname: 'Łukasz Żółć-Nowak', faculty: 'Informatyki' });
    assert.equal(repository.pending.size, 0);
  });
  it('blokuje po 3 błędnych próbach, także równoległych', async () => {
    const { service } = setup();
    await service.start('u1', form);
    const results = await Promise.all([1, 2, 3].map(() => service.confirm('u1', '000000', ok)));
    assert.deepEqual(results.map((r) => r.status), ['WRONG_CODE', 'WRONG_CODE', 'TOO_MANY_ATTEMPTS']);
    assert.equal((await service.confirm('u1', '123456', ok)).status, 'NO_PENDING');
  });
  it('przyjmuje kod wklejony ze spacją, tak jak wygląda w mailu', async () => {
    const { service } = setup();
    await service.start('u1', form);
    assert.equal((await service.confirm('u1', ' 123 456 ', ok)).status, 'VERIFIED');
  });
  it('kod wygasa po 15 minutach', async () => {
    const { service, state } = setup();
    await service.start('u1', form);
    state.time += RULES.codeTtlMs;
    assert.equal((await service.confirm('u1', '123456', ok)).status, 'EXPIRED');
  });
  it('jeden album na jedno konto, cofnięcie go zwalnia', async () => {
    const { service } = setup();
    await service.start('u1', form);
    await service.start('u2', form);
    await service.confirm('u1', '123456', ok);
    assert.equal((await service.confirm('u2', '123456', ok)).status, 'EMAIL_TAKEN');
    assert.equal((await service.start('u2', form)).status, 'EMAIL_TAKEN');
    await service.revoke('u1');
    assert.equal((await service.start('u2', form)).status, 'CODE_SENT');
  });
  it('przy skróconym nazwisku pełne nie trafia do bazy', async () => {
    const { service, repository } = setup();
    await service.start('u1', { ...form, nameStyle: 'short' });
    assert.equal(JSON.stringify([...repository.pending.values()]).includes('Żółć'), false);
  });
  it('zapisuje tylko ID, skrót e-maila, wersję klauzuli i datę; usunięcie czyści wpis', async () => {
    const { service, repository } = setup();
    await service.start('u1', form);
    await service.confirm('u1', '123456', ok);
    assert.deepEqual(Object.keys(repository.verified.get('u1') ?? {}).sort(), ['emailHash', 'policyVersion', 'userId', 'verifiedAt']);
    assert.deepEqual(await service.storedUserIds(), ['u1']);
    await service.revoke('u1');
    assert.deepEqual(await service.storedUserIds(), []);
  });
  it('limituje maile i odnawia limit po godzinie', async () => {
    const { service, state } = setup();
    for (let i = 0; i < 3; i++) await service.start('u1', form);
    assert.equal((await service.start('u1', form)).status, 'RATE_LIMITED');
    assert.equal((await service.start('u2', form)).status, 'RATE_LIMITED');
    assert.equal(state.sent.length, 3);
    state.time += RULES.mailWindowMs;
    assert.equal((await service.start('u1', form)).status, 'CODE_SENT');
  });
  it('błąd poczty nie zostawia oczekującej weryfikacji', async () => {
    const { service, repository, state } = setup();
    state.failMail = true;
    assert.equal((await service.start('u1', form)).status, 'MAIL_FAILED');
    assert.equal(repository.pending.size, 0);
  });
  it('błąd nadawania ról pozwala ponowić próbę', async () => {
    const { service } = setup();
    await service.start('u1', form);
    const fail = async () => { throw new Error('Missing Permissions'); };
    assert.equal((await service.confirm('u1', '123456', fail)).status, 'APPLY_FAILED');
    assert.equal((await service.confirm('u1', '123456', ok)).status, 'VERIFIED');
  });
});

describe('wniosek o usunięcie danych', () => {
  async function verified() {
    const env = setup();
    await env.service.start('u1', form);
    await env.service.confirm('u1', '123456', ok);
    return env;
  }

  it('zapisuje wniosek z terminem 3 dni i nie przesuwa go przy powtórzeniu', async () => {
    const { service, state } = await verified();
    const first = await service.requestDeletion('u1');
    assert.equal(first.requestedAt, state.time);
    assert.equal(first.deadlineAt, state.time + RULES.deletionDeadlineMs);
    state.time += 60_000;
    assert.deepEqual(await service.requestDeletion('u1'), first);
  });

  it('pokazuje wniosek w moich danych i pozwala go wycofać', async () => {
    const { service } = await verified();
    await service.requestDeletion('u1');
    assert.equal((await service.dataOf('u1')).deletion?.userId, 'u1');
    assert.equal(await service.withdrawDeletion('u1'), true);
    assert.equal((await service.dataOf('u1')).deletion, undefined);
    assert.equal(await service.withdrawDeletion('u1'), false);
  });

  it('wymienia wnioski do wykonania i usuwa je razem z danymi', async () => {
    const { service, repository } = await verified();
    await service.requestDeletion('u1');
    const due = await service.listDeletionRequests();
    assert.deepEqual(due.map((r) => r.userId), ['u1']);
    await service.revoke('u1');
    assert.deepEqual(await service.listDeletionRequests(), []);
    assert.equal(repository.verified.size, 0);
  });

  it('sam wniosek wystarcza, żeby przegląd znalazł osobę po wyjściu z serwera', async () => {
    const { service } = setup();
    await service.requestDeletion('u9');
    assert.deepEqual(await service.storedUserIds(), ['u9']);
    await service.revoke('u9');
    assert.deepEqual(await service.storedUserIds(), []);
  });
});

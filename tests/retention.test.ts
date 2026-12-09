import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deletionDoneDm, sweepSummary } from '../src/modules/retention/discord/logic.ts';
import { departedUserIds, runSweep, type RetentionTarget } from '../src/modules/retention/domain/sweep.ts';
import { RULES } from '../src/modules/verification/domain/config.ts';
import { VerificationService } from '../src/modules/verification/domain/service.ts';
import { MemoryRepository } from '../src/modules/verification/infrastructure/memory-repository.ts';

const BOT = 'bot';

interface Options {
  removeFails?: string[];
  dmFails?: string[];
  membersFail?: boolean;
}

function setup(present: string[], options: Options = {}) {
  const repository = new MemoryRepository();
  const state = { time: 1_000_000 };
  const service = new VerificationService({
    repository,
    secret: 'x'.repeat(32),
    now: () => state.time,
    mailer: { sendCode: async () => {} },
  });
  const calls = { announced: [] as string[], removed: [] as string[] };
  const target: RetentionTarget = {
    presentUserIds: async () => {
      if (options.membersFail) throw new Error('Missing Access');
      return new Set([BOT, ...present]);
    },
    announceDeletion: async (id) => {
      if (options.dmFails?.includes(id)) throw new Error('Cannot send messages to this user');
      calls.announced.push(id);
    },
    removeFromServer: async (id) => {
      if (options.removeFails?.includes(id)) throw new Error('Missing Permissions');
      calls.removed.push(id);
    },
  };
  const verify = (userId: string) =>
    repository.saveVerified({ userId, emailHash: `h-${userId}`, policyVersion: 'v', verifiedAt: state.time });
  return { service, repository, target, calls, state, verify, sweep: () => runSweep(service, target, state.time) };
}

describe('przegląd danych', () => {
  it('usuwa dane osób, które wyszły z serwera, i zostawia obecne', async () => {
    const env = setup(['u1']);
    env.verify('u1');
    env.verify('u2');
    const report = await env.sweep();
    assert.deepEqual(report.departed, ['u2']);
    assert.deepEqual([...env.repository.verified.keys()], ['u1']);
  });

  it('wykonuje wniosek: informuje, usuwa dane i wyrzuca z serwera', async () => {
    const env = setup(['u1']);
    env.verify('u1');
    await env.service.requestDeletion('u1');
    const report = await env.sweep();
    assert.deepEqual(report.deleted, ['u1']);
    assert.deepEqual(env.calls.announced, ['u1']);
    assert.deepEqual(env.calls.removed, ['u1']);
    assert.equal(env.repository.verified.size, 0);
    assert.deepEqual(await env.service.listDeletionRequests(), []);
    // Osoba zniknęła z bazy, więc porównanie z serwerem jej już nie dotyczy.
    assert.deepEqual(report.departed, []);
  });

  it('usuwa dane także wtedy, gdy nie da się napisać na priv', async () => {
    const env = setup(['u1'], { dmFails: ['u1'] });
    env.verify('u1');
    await env.service.requestDeletion('u1');
    const report = await env.sweep();
    assert.deepEqual(report.deleted, ['u1']);
    assert.deepEqual(env.calls.removed, ['u1']);
    assert.equal(env.repository.verified.size, 0);
  });

  it('zgłasza konto, którego nie udało się wyrzucić, ale dane usuwa', async () => {
    const env = setup(['u1'], { removeFails: ['u1'] });
    env.verify('u1');
    await env.service.requestDeletion('u1');
    const report = await env.sweep();
    assert.deepEqual(report.removeFailed, ['u1']);
    assert.deepEqual(report.deleted, ['u1']);
    assert.equal(env.repository.verified.size, 0);
  });

  it('zgłasza wniosek wykonany po obiecanym terminie', async () => {
    const env = setup(['u1']);
    env.verify('u1');
    await env.service.requestDeletion('u1');
    env.state.time += RULES.deletionDeadlineMs + 1;
    const report = await env.sweep();
    assert.deepEqual(report.overdue, ['u1']);
  });

  it('nie usuwa niczego, gdy nie da się pobrać listy członków', async () => {
    const env = setup([], { membersFail: true });
    env.verify('u1');
    const report = await env.sweep();
    assert.equal(report.membersUnavailable, true);
    assert.deepEqual(report.departed, []);
    assert.deepEqual([...env.repository.verified.keys()], ['u1']);
  });

  it('porównuje listy ID', () => {
    assert.deepEqual(departedUserIds(['a', 'b', 'c'], new Set(['b'])), ['a', 'c']);
    assert.deepEqual(departedUserIds([], new Set(['b'])), []);
  });
});

describe('wiadomość na priv po wykonaniu wniosku', () => {
  it('mówi, co usunięto, że to oznacza usunięcie konta z serwera i gdzie pytać', () => {
    const dm = deletionDoneDm({ admin: 'Koło', contact: 'iod@example.com', url: 'https://example.com/rodo' });
    assert.equal(dm.length < 2000, true);
    assert.match(dm, /usunięcie konta z serwera/i);
    assert.match(dm, /zweryfikować się od nowa/);
    assert.match(dm, /iod@example\.com/);
  });
});

describe('wpis na kanale logów', () => {
  const empty = { deleted: [], overdue: [], departed: [], removeFailed: [], membersUnavailable: false };

  it('milczy, gdy nie było nic do zrobienia', () => {
    assert.equal(sweepSummary(empty), undefined);
  });

  it('podaje liczby, a przy problemach konkretne konta', () => {
    const summary = sweepSummary({ ...empty, deleted: ['u1'], departed: ['u2', 'u3'], removeFailed: ['u1'] });
    assert.match(summary ?? '', /wnioski o usunięcie danych: 1/i);
    assert.match(summary ?? '', /nieobecnych na serwerze: 2/i);
    assert.match(summary ?? '', /<@u1>/);
    // Liczby wystarczą, konkretnych kont przy rutynowym sprzątaniu nie wpisujemy.
    assert.equal((summary ?? '').includes('<@u2>'), false);
  });
});

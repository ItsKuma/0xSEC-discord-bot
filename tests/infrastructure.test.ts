import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { loadSmtpConfig } from '../src/core/env.ts';
import { VerificationService } from '../src/modules/verification/domain/service.ts';
import { SmtpMailer, type MailMessage } from '../src/modules/verification/infrastructure/smtp-mailer.ts';
import { SqliteRepository } from '../src/modules/verification/infrastructure/sqlite-repository.ts';

const form = { albumNumber: '12345', fullName: 'Jan Kowalski', email: '12345@student.umg.edu.pl', faculty: 'Elektryczny', nameStyle: 'full' };
const privacy = { admin: 'Koło', contact: 'iod@example.com', url: 'https://example.com/rodo' };

describe('SQLite', () => {
  it('weryfikacja przetrwa restart bota', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bot-'));
    const path = join(dir, 'db.sqlite');
    const sent: MailMessage[] = [];
    const make = (repository: SqliteRepository) => new VerificationService({
      repository, secret: 'x'.repeat(32), generateCode: () => '123456',
      mailer: new SmtpMailer({ sendMail: async (m) => { sent.push(m); } }, 'bot@example.com', privacy),
    });
    let repo = new SqliteRepository(path);
    assert.equal((await make(repo).start('u1', form)).status, 'CODE_SENT');
    repo.close();
    repo = new SqliteRepository(path);
    assert.equal((await make(repo).confirm('u1', '123456', async () => {})).status, 'VERIFIED');
    assert.equal((await make(repo).start('u2', form)).status, 'EMAIL_TAKEN');
    assert.equal(sent[0]?.to, form.email);
    // W mailu kod jest pokazany w dwóch częściach, a wpisać można go ze spacją lub bez.
    assert.match(sent[0]?.text ?? '', /123 456/);
    assert.match(sent[0]?.html ?? '', /123 456/);
    // Mail musi mówić, gdzie szukać informacji o przetwarzaniu danych.
    assert.match(sent[0]?.text ?? '', /https:\/\/example\.com\/rodo/);
    assert.deepEqual(sent[0]?.attachments?.map((a) => a.cid), ['oxsec-logo', 'umg-logo', 'wi-logo', 'bg-page', 'bg-card', 'bg-term']);
    repo.close();
    rmSync(dir, { recursive: true, force: true });
  });
  it('baza sama pilnuje unikalności e-maila i pozwala na wiele weryfikacji ręcznych', async () => {
    const repo = new SqliteRepository(':memory:');
    await repo.saveVerified({ userId: 'a', emailHash: 'h', policyVersion: null, verifiedAt: 1 });
    await assert.rejects(repo.saveVerified({ userId: 'b', emailHash: 'h', policyVersion: null, verifiedAt: 1 }));
    await repo.saveVerified({ userId: 'c', emailHash: null, policyVersion: null, verifiedAt: 1 });
    await repo.saveVerified({ userId: 'd', emailHash: null, policyVersion: null, verifiedAt: 1 });
    assert.equal((await repo.findVerifiedByEmail('h'))?.userId, 'a');
  });
  it('odmawia pracy na starej bazie', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bot-'));
    const path = join(dir, 'old.sqlite');
    const db = new DatabaseSync(path);
    db.exec('CREATE TABLE verified (user_id TEXT PRIMARY KEY, album_hash TEXT)');
    db.close();
    assert.throws(() => new SqliteRepository(path), /stary format/);
    rmSync(dir, { recursive: true, force: true });
  });
  it('wniosek o usunięcie danych przetrwa restart bota', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bot-'));
    const path = join(dir, 'db.sqlite');
    let repo = new SqliteRepository(path);
    await repo.saveDeletionRequest({ userId: 'u1', requestedAt: 1000 });
    repo.close();
    repo = new SqliteRepository(path);
    assert.deepEqual(await repo.getDeletionRequest('u1'), { userId: 'u1', requestedAt: 1000 });
    assert.deepEqual(await repo.listUserIds(), ['u1']);
    await repo.deleteDeletionRequest('u1');
    assert.deepEqual(await repo.listDeletionRequests(), []);
    repo.close();
    rmSync(dir, { recursive: true, force: true });
  });
  it('usuwa wygasłe dane', async () => {
    const repo = new SqliteRepository(':memory:');
    await repo.savePending({ userId: 'a', emailHash: 'h', codeHash: 'c', nickname: 'Jan K.', faculty: 'Elektryczny', policyVersion: 'v', expiresAt: 10, attemptsLeft: 3 });
    await repo.recordMail('k', 5);
    await repo.purgeExpired(10, 5);
    assert.equal(await repo.getPending('a'), undefined);
    assert.equal(await repo.countMails('k', 0), 0);
  });
});

describe('konfiguracja SMTP', () => {
  it('usuwa spacje z hasła aplikacji i zgłasza braki', () => {
    const env = { SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'a@gmail.com', SMTP_PASSWORD: 'abcd efgh ijkl mnop' };
    assert.equal(loadSmtpConfig(env).password, 'abcdefghijklmnop');
    assert.throws(() => loadSmtpConfig({}), /SMTP_USER/);
  });
});

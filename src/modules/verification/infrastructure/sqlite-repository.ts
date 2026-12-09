import { chmodSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Faculty } from '../domain/config.ts';
import type { DeletionRequest, PendingVerification, VerificationRepository, VerifiedRecord } from '../domain/ports.ts';

export class SqliteRepository implements VerificationRepository {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    if (path !== ':memory:') chmodSync(path, 0o600);
    const old = this.db.prepare("SELECT 1 FROM pragma_table_info('verified') WHERE name = 'album_hash'").get();
    if (old) {
      this.db.close();
      throw new Error(`Baza ${path} ma stary format (skróty numerów albumów). Usuń ten plik i uruchom bota ponownie.`);
    }
    this.db.exec(`
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS pending (
        user_id TEXT PRIMARY KEY, email_hash TEXT NOT NULL, code_hash TEXT NOT NULL,
        nickname TEXT NOT NULL, faculty TEXT NOT NULL, policy_version TEXT NOT NULL,
        expires_at INTEGER NOT NULL, attempts_left INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS verified (
        user_id TEXT PRIMARY KEY, email_hash TEXT UNIQUE, policy_version TEXT, verified_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mails (key TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS mails_key ON mails (key, at);
      CREATE TABLE IF NOT EXISTS deletion_requests (
        user_id TEXT PRIMARY KEY, requested_at INTEGER NOT NULL
      );
    `);
  }

  async getPending(userId: string): Promise<PendingVerification | undefined> {
    const row = this.db.prepare('SELECT * FROM pending WHERE user_id = ?').get(userId);
    if (!row) return undefined;
    return {
      userId: String(row.user_id),
      emailHash: String(row.email_hash),
      codeHash: String(row.code_hash),
      nickname: String(row.nickname),
      faculty: String(row.faculty) as Faculty,
      policyVersion: String(row.policy_version),
      expiresAt: Number(row.expires_at),
      attemptsLeft: Number(row.attempts_left),
    };
  }

  async savePending(p: PendingVerification) {
    this.db
      .prepare('INSERT OR REPLACE INTO pending VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(p.userId, p.emailHash, p.codeHash, p.nickname, p.faculty, p.policyVersion, p.expiresAt, p.attemptsLeft);
  }

  async deletePending(userId: string) {
    this.db.prepare('DELETE FROM pending WHERE user_id = ?').run(userId);
  }

  async getVerified(userId: string) {
    return this.toVerified(this.db.prepare('SELECT * FROM verified WHERE user_id = ?').get(userId));
  }

  async findVerifiedByEmail(emailHash: string) {
    return this.toVerified(this.db.prepare('SELECT * FROM verified WHERE email_hash = ?').get(emailHash));
  }

  async listUserIds() {
    return this.db
      .prepare(`SELECT user_id FROM verified
        UNION SELECT user_id FROM pending
        UNION SELECT user_id FROM deletion_requests`)
      .all()
      .map((row) => String(row.user_id));
  }

  async getDeletionRequest(userId: string): Promise<DeletionRequest | undefined> {
    const row = this.db.prepare('SELECT * FROM deletion_requests WHERE user_id = ?').get(userId);
    if (!row) return undefined;
    return { userId: String(row.user_id), requestedAt: Number(row.requested_at) };
  }

  async saveDeletionRequest(r: DeletionRequest) {
    this.db.prepare('INSERT OR REPLACE INTO deletion_requests VALUES (?, ?)').run(r.userId, r.requestedAt);
  }

  async deleteDeletionRequest(userId: string) {
    this.db.prepare('DELETE FROM deletion_requests WHERE user_id = ?').run(userId);
  }

  async listDeletionRequests(): Promise<DeletionRequest[]> {
    return this.db.prepare('SELECT * FROM deletion_requests ORDER BY requested_at').all()
      .map((row) => ({ userId: String(row.user_id), requestedAt: Number(row.requested_at) }));
  }

  async saveVerified(r: VerifiedRecord) {
    this.db
      .prepare(`INSERT INTO verified VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET
        email_hash = excluded.email_hash, policy_version = excluded.policy_version, verified_at = excluded.verified_at`)
      .run(r.userId, r.emailHash, r.policyVersion, r.verifiedAt);
  }

  async deleteVerified(userId: string) {
    this.db.prepare('DELETE FROM verified WHERE user_id = ?').run(userId);
  }

  async countMails(key: string, since: number) {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM mails WHERE key = ? AND at > ?').get(key, since);
    return Number(row?.n ?? 0);
  }

  async recordMail(key: string, at: number) {
    this.db.prepare('INSERT INTO mails VALUES (?, ?)').run(key, at);
  }

  async purgeExpired(now: number, mailsBefore: number) {
    this.db.prepare('DELETE FROM pending WHERE expires_at <= ?').run(now);
    this.db.prepare('DELETE FROM mails WHERE at <= ?').run(mailsBefore);
  }

  close() {
    this.db.close();
  }

  private toVerified(row: Record<string, unknown> | undefined): VerifiedRecord | undefined {
    if (!row) return undefined;
    const text = (value: unknown) => (value === null ? null : String(value));
    return {
      userId: String(row.user_id),
      emailHash: text(row.email_hash),
      policyVersion: text(row.policy_version),
      verifiedAt: Number(row.verified_at),
    };
  }
}

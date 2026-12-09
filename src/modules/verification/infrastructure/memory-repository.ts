import type { DeletionRequest, PendingVerification, VerificationRepository, VerifiedRecord } from '../domain/ports.ts';

export class MemoryRepository implements VerificationRepository {
  readonly pending = new Map<string, PendingVerification>();
  readonly verified = new Map<string, VerifiedRecord>();
  readonly deletions = new Map<string, DeletionRequest>();
  private mails: { key: string; at: number }[] = [];

  async getPending(userId: string) { return this.pending.get(userId); }
  async savePending(p: PendingVerification) { this.pending.set(p.userId, p); }
  async deletePending(userId: string) { this.pending.delete(userId); }
  async getVerified(userId: string) { return this.verified.get(userId); }
  async findVerifiedByEmail(emailHash: string) {
    return [...this.verified.values()].find((r) => r.emailHash === emailHash);
  }
  async listUserIds() {
    return [...new Set([...this.pending.keys(), ...this.verified.keys(), ...this.deletions.keys()])];
  }
  async saveVerified(r: VerifiedRecord) { this.verified.set(r.userId, r); }
  async deleteVerified(userId: string) { this.verified.delete(userId); }
  async getDeletionRequest(userId: string) { return this.deletions.get(userId); }
  async saveDeletionRequest(r: DeletionRequest) { this.deletions.set(r.userId, r); }
  async deleteDeletionRequest(userId: string) { this.deletions.delete(userId); }
  async listDeletionRequests() { return [...this.deletions.values()]; }
  async countMails(key: string, since: number) {
    return this.mails.filter((m) => m.key === key && m.at > since).length;
  }
  async recordMail(key: string, at: number) { this.mails.push({ key, at }); }
  async purgeExpired(now: number, mailsBefore: number) {
    for (const [id, p] of this.pending) if (p.expiresAt <= now) this.pending.delete(id);
    this.mails = this.mails.filter((m) => m.at > mailsBefore);
  }
}

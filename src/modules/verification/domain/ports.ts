import type { Faculty } from './config.ts';

export interface PendingVerification {
  userId: string;
  emailHash: string;
  codeHash: string;
  nickname: string;
  faculty: Faculty;
  policyVersion: string;
  expiresAt: number;
  attemptsLeft: number;
}

export interface VerifiedRecord {
  userId: string;
  emailHash: string | null;
  policyVersion: string | null;
  verifiedAt: number;
}

export interface DeletionRequest {
  userId: string;
  requestedAt: number;
}

export interface VerificationRepository {
  getPending(userId: string): Promise<PendingVerification | undefined>;
  savePending(pending: PendingVerification): Promise<void>;
  deletePending(userId: string): Promise<void>;
  getVerified(userId: string): Promise<VerifiedRecord | undefined>;
  findVerifiedByEmail(emailHash: string): Promise<VerifiedRecord | undefined>;
  saveVerified(record: VerifiedRecord): Promise<void>;
  deleteVerified(userId: string): Promise<void>;
  getDeletionRequest(userId: string): Promise<DeletionRequest | undefined>;
  saveDeletionRequest(request: DeletionRequest): Promise<void>;
  deleteDeletionRequest(userId: string): Promise<void>;
  listDeletionRequests(): Promise<DeletionRequest[]>;
  listUserIds(): Promise<string[]>;
  countMails(key: string, since: number): Promise<number>;
  recordMail(key: string, at: number): Promise<void>;
  purgeExpired(now: number, mailsBefore: number): Promise<void>;
}

export interface Mailer {
  sendCode(email: string, code: string): Promise<void>;
}

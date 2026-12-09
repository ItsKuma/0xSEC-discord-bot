import { Mutex } from '../../../core/mutex.ts';
import { PRIVACY_VERSION, RULES, type Faculty } from './config.ts';
import { generateCode, hmac, sameHash } from './crypto.ts';
import { displayName } from './nickname.ts';
import type { DeletionRequest, Mailer, VerificationRepository, VerifiedRecord } from './ports.ts';
import { validateForm, type FormError, type FormInput } from './validation.ts';

export type StartResult =
  | { status: 'CODE_SENT' }
  | { status: 'INVALID'; errors: FormError[] }
  | { status: 'ALREADY_VERIFIED' | 'EMAIL_TAKEN' | 'RATE_LIMITED' | 'MAIL_FAILED' };

export type ConfirmResult =
  | { status: 'VERIFIED' }
  | { status: 'WRONG_CODE'; attemptsLeft: number }
  | { status: 'NO_PENDING' | 'EXPIRED' | 'TOO_MANY_ATTEMPTS' | 'EMAIL_TAKEN' | 'APPLY_FAILED' };

export interface Grant {
  nickname: string;
  faculty: Faculty;
}

export interface DeletionStatus extends DeletionRequest {
  deadlineAt: number;
}

export interface StoredData {
  verified: VerifiedRecord | undefined;
  hasPending: boolean;
  deletion: DeletionStatus | undefined;
}

export interface Dependencies {
  repository: VerificationRepository;
  mailer: Mailer;
  secret: string;
  now?: () => number;
  generateCode?: () => string;
}

export class VerificationService {
  private readonly mutex = new Mutex();
  private readonly deps: Required<Dependencies>;

  constructor(deps: Dependencies) {
    if (deps.secret.length < 32) throw new Error('HASH_SECRET musi mieć co najmniej 32 znaki');
    this.deps = { now: Date.now, generateCode, ...deps };
  }

  async start(userId: string, input: FormInput): Promise<StartResult> {
    const form = validateForm(input);
    if (!form.ok) return { status: 'INVALID', errors: form.errors };
    const { fullName, email, faculty, nameStyle } = form.value;
    const nickname = displayName(fullName, nameStyle);
    const { repository, mailer, secret, now } = this.deps;
    const emailHash = hmac(secret, 'email', email);
    const code = this.deps.generateCode();
    const codeHash = hmac(secret, 'code', `${userId}:${code}`);

    const refusal = await this.mutex.run(async (): Promise<StartResult | null> => {
      const time = now();
      const since = time - RULES.mailWindowMs;
      await repository.purgeExpired(time, since);
      if (await repository.getVerified(userId)) return { status: 'ALREADY_VERIFIED' };
      if (await repository.findVerifiedByEmail(emailHash)) return { status: 'EMAIL_TAKEN' };
      const keys = [`user:${userId}`, `email:${emailHash}`];
      for (const key of keys) {
        if ((await repository.countMails(key, since)) >= RULES.maxMailsPerWindow) return { status: 'RATE_LIMITED' };
      }
      for (const key of keys) await repository.recordMail(key, time);
      await repository.savePending({
        userId, emailHash, codeHash, nickname, faculty,
        policyVersion: PRIVACY_VERSION,
        expiresAt: time + RULES.codeTtlMs,
        attemptsLeft: RULES.maxAttempts,
      });
      return null;
    });
    if (refusal) return refusal;

    try {
      await mailer.sendCode(email, code);
    } catch {
      await this.mutex.run(async () => {
        if ((await repository.getPending(userId))?.codeHash === codeHash) await repository.deletePending(userId);
      });
      return { status: 'MAIL_FAILED' };
    }
    return { status: 'CODE_SENT' };
  }

  confirm(userId: string, code: string, apply: (grant: Grant) => Promise<void>): Promise<ConfirmResult> {
    const { repository, secret, now } = this.deps;
    return this.mutex.run(async (): Promise<ConfirmResult> => {
      const pending = await repository.getPending(userId);
      if (!pending) return { status: 'NO_PENDING' };
      if (now() >= pending.expiresAt) {
        await repository.deletePending(userId);
        return { status: 'EXPIRED' };
      }
      if (!sameHash(pending.codeHash, hmac(secret, 'code', `${userId}:${code.replace(/\s/g, '')}`))) {
        const attemptsLeft = pending.attemptsLeft - 1;
        if (attemptsLeft <= 0) {
          await repository.deletePending(userId);
          return { status: 'TOO_MANY_ATTEMPTS' };
        }
        await repository.savePending({ ...pending, attemptsLeft });
        return { status: 'WRONG_CODE', attemptsLeft };
      }
      if (await repository.findVerifiedByEmail(pending.emailHash)) {
        await repository.deletePending(userId);
        return { status: 'EMAIL_TAKEN' };
      }
      try {
        await apply({ nickname: pending.nickname, faculty: pending.faculty });
      } catch {
        return { status: 'APPLY_FAILED' };
      }
      await repository.saveVerified({
        userId, emailHash: pending.emailHash, policyVersion: pending.policyVersion, verifiedAt: now(),
      });
      await repository.deletePending(userId);
      return { status: 'VERIFIED' };
    });
  }

  purge(): Promise<void> {
    return this.mutex.run(async () => {
      const time = this.deps.now();
      await this.deps.repository.purgeExpired(time, time - RULES.mailWindowMs);
    });
  }

  verifyManually(userId: string): Promise<void> {
    return this.mutex.run(async () => {
      const existing = await this.deps.repository.getVerified(userId);
      await this.deps.repository.saveVerified(
        existing ?? { userId, emailHash: null, policyVersion: null, verifiedAt: this.deps.now() },
      );
      await this.deps.repository.deletePending(userId);
    });
  }

  async dataOf(userId: string): Promise<StoredData> {
    await this.purge();
    const { repository } = this.deps;
    return {
      verified: await repository.getVerified(userId),
      hasPending: !!(await repository.getPending(userId)),
      deletion: withDeadline(await repository.getDeletionRequest(userId)),
    };
  }

  requestDeletion(userId: string): Promise<DeletionStatus> {
    const { repository, now } = this.deps;
    return this.mutex.run(async () => {
      const existing = await repository.getDeletionRequest(userId);
      if (existing) return withDeadline(existing);
      const request: DeletionRequest = { userId, requestedAt: now() };
      await repository.saveDeletionRequest(request);
      return withDeadline(request);
    });
  }

  withdrawDeletion(userId: string): Promise<boolean> {
    const { repository } = this.deps;
    return this.mutex.run(async () => {
      if (!(await repository.getDeletionRequest(userId))) return false;
      await repository.deleteDeletionRequest(userId);
      return true;
    });
  }

  async listDeletionRequests(): Promise<DeletionStatus[]> {
    return (await this.deps.repository.listDeletionRequests()).map((request) => withDeadline(request));
  }

  storedUserIds(): Promise<string[]> {
    return this.deps.repository.listUserIds();
  }

  revoke(userId: string): Promise<void> {
    return this.mutex.run(async () => {
      await this.deps.repository.deleteVerified(userId);
      await this.deps.repository.deletePending(userId);
      await this.deps.repository.deleteDeletionRequest(userId);
    });
  }
}

function withDeadline(request: DeletionRequest): DeletionStatus;
function withDeadline(request: DeletionRequest | undefined): DeletionStatus | undefined;
function withDeadline(request: DeletionRequest | undefined): DeletionStatus | undefined {
  if (!request) return undefined;
  return { ...request, deadlineAt: request.requestedAt + RULES.deletionDeadlineMs };
}

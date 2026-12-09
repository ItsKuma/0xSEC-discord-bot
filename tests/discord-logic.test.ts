import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadDiscordConfig } from '../src/core/env.ts';
import {
  dataSummary, deletionNotice, deletionRequestedMessage, isAdmin, privacyNotice,
  rolesAfterRevoke, rolesAfterVerification, withoutEveryone,
} from '../src/modules/verification/discord/logic.ts';

const id = (n: number) => String(100000000000000000n + BigInt(n));
const env = {
  DISCORD_TOKEN: 't', GUILD_ID: id(0), ROLE_ZWERYFIKOWANY: id(1), ROLE_ELEKTRYCZNY: id(2), ROLE_INFORMATYKI: id(3),
  ROLE_MECHANICZNY: id(4), ROLE_NAWIGACYJNY: id(5), ROLE_ZARZADZANIA: id(6), ADMIN_ROLE_IDS: `${id(7)}, ${id(8)}`,
  DATA_ADMIN: 'Uczelnia', DATA_CONTACT: 'iod@example.com', PRIVACY_URL: 'https://example.com/rodo',
};

describe('role i konfiguracja Discorda', () => {
  const config = loadDiscordConfig(env);
  it('zmienia wydział i zachowuje obce role', () => {
    assert.deepEqual(rolesAfterVerification(['inna', id(2)], config, 'Informatyki'), ['inna', id(1), id(3)]);
    assert.deepEqual(rolesAfterRevoke(['inna', id(1), id(3)], config), ['inna']);
  });
  it('dopuszcza tylko uprawnione role lub administratora', () => {
    assert.equal(isAdmin([id(8)], config.adminRoleIds, false), true);
    assert.equal(isAdmin([id(1)], config.adminRoleIds, false), false);
    assert.equal(isAdmin([], config.adminRoleIds, true), true);
  });
  it('wymaga danych do klauzuli i mieści ją w wiadomości', () => {
    assert.throws(() => loadDiscordConfig({ ...env, PRIVACY_URL: '' }), /PRIVACY_URL/);
    assert.equal(privacyNotice(config.privacy).length < 2000, true);
  });
  it('zgłasza złe ID', () => assert.throws(() => loadDiscordConfig({ ...env, GUILD_ID: 'abc' }), /GUILD_ID/));
  it('pomija @everyone na liście ról', () => {
    assert.deepEqual(withoutEveryone([id(0), id(1)], id(0)), [id(1)]);
  });
  it('bez osobnego kanału błędów używa kanału logów', () => {
    const withLog = loadDiscordConfig({ ...env, LOG_CHANNEL_ID: id(9) });
    assert.equal(withLog.errorChannelId, id(9));
    const withBoth = loadDiscordConfig({ ...env, LOG_CHANNEL_ID: id(9), ERROR_CHANNEL_ID: id(10) });
    assert.equal(withBoth.errorChannelId, id(10));
    assert.equal(loadDiscordConfig(env).errorChannelId, undefined);
  });
  it('wczytuje rolę do wzmianki i zgłasza złe ID', () => {
    assert.equal(loadDiscordConfig({ ...env, ALERT_ROLE_ID: id(11) }).alertRoleId, id(11));
    assert.equal(loadDiscordConfig(env).alertRoleId, undefined);
    assert.throws(() => loadDiscordConfig({ ...env, ERROR_CHANNEL_ID: '123' }), /ERROR_CHANNEL_ID/);
  });
});

describe('teksty wniosku o usunięcie danych', () => {
  const config = loadDiscordConfig(env);
  const status = { userId: 'u1', requestedAt: 1_765_000_000_000, deadlineAt: 1_765_259_200_000 };

  it('klauzula mówi o codziennym sprzątaniu i o wniosku', () => {
    const notice = privacyNotice(config.privacy);
    assert.equal(notice.length < 2000, true);
    assert.match(notice, /raz na dobę/i);
    assert.match(notice, /usun-moje-dane/);
  });

  it('informacja przed potwierdzeniem podaje termin i skutek', () => {
    const notice = deletionNotice(config.privacy);
    assert.equal(notice.length < 2000, true);
    assert.match(notice, /3 dni/);
    assert.match(notice, /usunięte z serwera/);
    assert.match(notice, /iod@example\.com/);
  });

  it('potwierdzenie podaje termin jako znacznik czasu Discorda', () => {
    const message = deletionRequestedMessage(status);
    assert.match(message, /<t:1765259200:f>/);
    assert.match(message, /Wycofaj wniosek/);
  });

  it('moje-dane pokazuje złożony wniosek', () => {
    const data = { verified: undefined, hasPending: false, deletion: status };
    assert.match(dataSummary('u1', data, 'Jan K.', [], config), /Wniosek o usunięcie danych: złożony/);
    assert.match(
      dataSummary('u1', { ...data, deletion: undefined }, 'Jan K.', [], config),
      /Wniosek o usunięcie danych: brak/,
    );
  });
});

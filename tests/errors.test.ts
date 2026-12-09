import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { errorDetails, ErrorReporter, formatReport } from '../src/core/error-reporter.ts';
import { clamp, redact } from '../src/core/redact.ts';

describe('czyszczenie treści błędów', () => {
  it('usuwa e-mail, skrót i token', () => {
    assert.equal(redact('duplikat 12345@student.umg.edu.pl'), 'duplikat [e-mail]');
    assert.equal(redact(`UNIQUE failed: ${'a1b2c3d4'.repeat(8)}`), 'UNIQUE failed: [skrot]');
    assert.equal(redact('token MTIzNDU2Nzg5MDEyMzQ1Njc4.GhIjKl.mNoPqRsTuVwXyZ0123456789abc'), 'token [token]');
  });
  it('usuwa hasło z adresu połączenia', () => {
    assert.equal(redact('connect smtps://bot:tajne@smtp.gmail.com'), 'connect smtps://bot:[haslo]@smtp.gmail.com');
  });
  it('przycina długi tekst', () => {
    assert.equal(clamp('abcdefg', 5), 'ab...');
    assert.equal(clamp('abc', 5), 'abc');
  });
});

describe('raport o błędzie', () => {
  it('rozkłada błąd na nazwę, kod, treść i linie z kodu projektu', () => {
    const error = Object.assign(new Error('Missing Permissions'), { code: 50013 });
    error.stack = [
      'Error: Missing Permissions',
      '    at kick (/app/node_modules/discord.js/src/index.js:10:1)',
      '    at sweep (/app/src/modules/retention/discord/module.ts:40:5)',
    ].join('\n');
    const details = errorDetails(error);
    assert.equal(details.code, 50013);
    assert.deepEqual(details.stack, ['at sweep (/app/src/modules/retention/discord/module.ts:40:5)']);
    assert.match(details.hint ?? '', /kolejność ról/);
  });

  it('radzi sobie z wartością, która nie jest błędem', () => {
    const details = errorDetails('coś poszło nie tak');
    assert.equal(details.name, 'nieznany błąd');
    assert.equal(details.message, 'coś poszło nie tak');
  });

  it('mieści się w limicie Discorda i nie zawiera adresu e-mail', () => {
    const report = formatReport('Wysyłka kodu', new Error(`SMTP odrzucił 12345@student.umg.edu.pl ${'x'.repeat(3000)}`));
    assert.equal(report.length <= 1900, true);
    assert.equal(report.includes('@student.umg.edu.pl'), false);
  });

  it('przy zatrzymaniu bota wzmiankuje rolę i mówi o restarcie', () => {
    const report = formatReport('Nieobsłużony wyjątek', new Error('boom'), { mention: '<@&1>', fatal: true });
    assert.match(report, /^<@&1> 🛑/);
    assert.match(report, /powinna go podnieść usługa/);
  });

  it('zwykły błąd nie wzmiankuje nikogo', () => {
    const report = formatReport('Błąd', new Error('boom'), { mention: '<@&1>' });
    assert.equal(report.includes('<@&1>'), false);
  });
});

describe('zgłaszanie błędów na kanał', () => {
  function setup() {
    const sent: string[] = [];
    const state = { time: 1_000_000, failSend: false };
    const reporter = new ErrorReporter({
      now: () => state.time,
      send: async (content) => {
        if (state.failSend) throw new Error('kanał niedostępny');
        sent.push(content);
      },
    });
    return { reporter, sent, state };
  }

  it('nie zalewa kanału powtórzeniami, a po czasie podaje ich liczbę', async () => {
    const { reporter, sent, state } = setup();
    for (let i = 0; i < 4; i++) await reporter.fatal('Błąd zapisu', new Error('disk full'));
    assert.equal(sent.length, 1);
    state.time += 5 * 60 * 1000;
    await reporter.fatal('Błąd zapisu', new Error('disk full'));
    assert.equal(sent.length, 2);
    assert.match(sent[1] ?? '', /Pominięte powtórzenia tego błędu: 3/);
  });

  it('różne błędy zgłasza osobno', async () => {
    const { reporter, sent } = setup();
    await reporter.fatal('Błąd A', new Error('x'));
    await reporter.fatal('Błąd B', new Error('x'));
    assert.equal(sent.length, 2);
  });

  it('błąd wysyłki na kanał nie wywala zgłaszania', async () => {
    const { reporter, state } = setup();
    state.failSend = true;
    await reporter.fatal('Błąd', new Error('x'));
  });
});

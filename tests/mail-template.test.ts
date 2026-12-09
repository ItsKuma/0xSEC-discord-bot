import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BACKDROPS, buildVerificationMail, checkMailAssets, DEFAULT_ASSETS_DIR,
} from '../src/modules/verification/infrastructure/verification-mail.ts';

const privacy = { admin: 'Koło Naukowe 0xSEC', contact: 'iod@example.com', url: 'https://example.com/rodo' };
const build = (over: Partial<Parameters<typeof buildVerificationMail>[0]> = {}) =>
  buildVerificationMail({ code: '483920', privacy, ...over });

describe('mail z kodem', () => {
  it('dzieli kod na dwie części w temacie, treści HTML i tekstowej', () => {
    const mail = build();
    assert.equal(mail.subject, '[0xSEC] Twój kod weryfikacyjny: 483 920');
    assert.match(mail.html, /483 920/);
    assert.match(mail.text, /483 920/);
  });

  it('nie zawiera żadnych danych z formularza', () => {
    const mail = build();
    // Minimalizacja: poza adresem odbiorcy w kopercie mail niesie tylko kod.
    for (const text of [mail.subject, mail.html, mail.text]) {
      assert.equal(/imię|nazwisk|album|@student\.umg\.edu\.pl/i.test(text), false);
    }
    assert.match(mail.text, /^Cześć!$/m);
  });

  it('podaje czas ważności, limit prób i stopkę z klauzulą', () => {
    const mail = build();
    assert.match(mail.html, /ważny 15 min/);
    assert.match(mail.html, /limit prób: 3/);
    assert.match(mail.html, /Koło Naukowe 0xSEC/);
    assert.match(mail.html, /iod@example\.com/);
    assert.match(mail.html, /href="https:\/\/example\.com\/rodo"/);
    assert.match(mail.text, /Klauzula informacyjna: https:\/\/example\.com\/rodo/);
  });

  it('pomija link do klauzuli, gdy adres nie jest https', () => {
    const mail = build({ privacy: { ...privacy, url: 'http://example.com/rodo' } });
    assert.equal(mail.html.includes('Klauzula informacyjna'), false);
  });

  it('dołącza logotypy i kafelki tła wstawiane przez cid', () => {
    const mail = build();
    assert.deepEqual(
      mail.attachments.map((a) => a.cid),
      ['oxsec-logo', 'umg-logo', 'wi-logo', 'bg-page', 'bg-card', 'bg-term'],
    );
    for (const attachment of mail.attachments) assert.match(mail.html, new RegExp(`cid:${attachment.cid}`));
  });

  it('odrzuca kod w złym formacie', () => {
    assert.throws(() => build({ code: '12 34' }), /format kodu/);
    assert.throws(() => build({ code: '' }), /format kodu/);
  });
});

describe('odporność na tryb ciemny Outlooka', () => {
  it('każde tło podaje kolor także jako gradient', () => {
    // Outlook przepisuje background-color, ale nie rusza background-image.
    const tags = build().html.split('<').filter((tag) => tag.includes('bgcolor="'));
    assert.equal(tags.length > 0, true);
    for (const tag of tags) {
      const color = /bgcolor="(#[0-9a-f]{6})"/i.exec(tag)?.[1];
      assert.ok(color, `tag bez koloru: ${tag.slice(0, 40)}`);
      assert.equal(tag.includes(`linear-gradient(${color},${color})`), true, `brak gradientu dla ${color}`);
    }
  });

  it('ciemne tła kryje dodatkowo kafelek 1x1, bo obrazków tryb ciemny nie przemalowuje', () => {
    const html = build().html;
    for (const { color, cid } of Object.values(BACKDROPS)) {
      assert.equal(html.includes(`url(cid:${cid}),linear-gradient(${color},${color})`), true, `brak kafelka ${cid}`);
    }
    // Stary Outlook (silnik Worda) czyta atrybut, nie styl.
    assert.match(html, /background="cid:bg-card"/);
  });

  it('ma reguły dla aplikacji Outlooka', () => {
    const html = build().html;
    // Tła Outlook zapisuje w data-ogsb/data-ogab, kolory tekstu w data-ogsc/data-ogac.
    const rules = [
      '[data-ogsb] .page', '.page[data-ogab]',
      '[data-ogsb] .card', '[data-ogsb] .term', '[data-ogsb] .bar',
      '[data-ogsc] .t-main', '.t-main[data-ogac]',
      '[data-ogsc] .t-muted', '[data-ogsc] .t-green', '[data-ogsc] .t-yellow',
    ];
    for (const rule of rules) assert.equal(html.includes(rule), true, `brak reguły ${rule}`);
  });

  it('znaczniki [ OK ] i [ !! ] nie łamią się na wąskim ekranie', () => {
    const html = build().html;
    const marks = html.match(/\[ (OK|!!) \]/g) ?? [];
    assert.equal(marks.length, 4);
    assert.equal((html.match(/white-space:nowrap/g) ?? []).length, marks.length);
  });
});

describe('logotypy do maila', () => {
  it('są na swoim miejscu w projekcie', () => {
    assert.doesNotThrow(() => checkMailAssets(DEFAULT_ASSETS_DIR));
  });

  it('brak pliku zatrzymuje start z czytelnym komunikatem', () => {
    assert.throws(() => checkMailAssets('nie-ma-takiego-katalogu'), /logotyp do maila/);
  });
});

# Bot Discord Koła Naukowego 0xSEC

Bot weryfikuje, czy osoba dołączająca na serwer Discord koła jest studentem UMG.

## Konfiguracja (.env)

Wzór jest w [.env.example](.env.example)

| Zmienna | Wymagana | Do czego |
|---|---|---|
| `HASH_SECRET` | tak | klucz do skrótów adresów e-mail, min. 32 znaki. Zmiana unieważnia zapisane skróty |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | tak | skrzynka, z której lecą kody |
| `SMTP_FROM` | nie | adres nadawcy, domyślnie `SMTP_USER` |
| `DISCORD_TOKEN` | tak | token bota z Developer Portal |
| `GUILD_ID` | tak | ID serwera |
| `ROLE_ZWERYFIKOWANY` | tak | ID roli nadawanej po weryfikacji |
| `ROLE_WYDZIAŁOWE` ... | tak | ID ról wydziałów |
| `ADMIN_ROLE_IDS` | tak | ID ról z dostępem do komend zarządu, po przecinku |
| `LOG_CHANNEL_ID` | nie | kanał do logów |
| `ERROR_CHANNEL_ID` | nie | kanał na komunikaty błędów, bez niego idą na kanał logów |
| `ALERT_ROLE_ID` | nie | rola wzmiankowana, gdy bot się zatrzyma |
| `RULES_CHANNEL_ID` | nie | kanał z regulaminem, do odnośnika w panelu weryfikacji |
| `ERROR_WEBHOOK_URL` | nie | webhook kanału błędów |
| `DATA_ADMIN`, `DATA_CONTACT`, `PRIVACY_URL` | tak | administrator danych, kontakt i adres klauzuli (https) |
| `DATABASE_PATH` | nie | ścieżka pliku bazy, domyślnie `bot.sqlite` |

ID ról i kanałów kopiuje się po włączeniu trybu dewelopera (Ustawienia użytkownika > Zaawansowane),
prawym przyciskiem na rolę lub kanał > Kopiuj ID.

## Skrypty

| Polecenie | Co robi |
|---|---|
| `npm start` | uruchomienie bota |
| `npm test` | testy jednostkowe (`node:test`) |
| `npm run typecheck` | kontrola typów bez budowania |
| `npm run smoke` | sprawdza, czy pliki z discord.js się wczytują i czy komendy się budują; nie łączy się z Discordem |
| `npm run mail:preview` | zapisuje `preview/mail.html` - podgląd maila bez wysyłki |
| `npm run mail:test -- adres@example.com` | wysyła testowy mail z kodem `000000` |

## Komendy na serwerze

Dla wszystkich:

- `/moje-dane` - pokazuje wszystko, co bot przechowuje o danej osobie,
- `/usun-moje-dane` - składa wniosek o usunięcie danych.

Dla zarządu (rola z `ADMIN_ROLE_IDS` albo uprawnienie Administrator):

- `/ustaw-panel` - wstawia panel weryfikacji na bieżącym kanale,
- `/zweryfikuj` - ręczna weryfikacja (pracownicy, absolwenci, goście),
- `/cofnij-weryfikacje` - zdejmuje pseudonim, role i wpis z bazy.

## Jak przebiega weryfikacja

1. Panel na kanale weryfikacji, przycisk **Zweryfikuj**.
2. Klauzula informacyjna (widzi ją tylko ta osoba) i przycisk akceptacji.
3. Formularz: numer albumu, imię i nazwisko, adres uczelniany, wydział, forma nazwiska.
4. Bot wysyła kod na podany adres.
5. Przycisk **Wpisz kod** i drugi formularz.
6. Bot ustawia pseudonim oraz role i zapisuje wpis (ID konta + skrót adresu).

Kod wpisuje się osobnym przyciskiem, bo Discord pozwala pokazać formularz tylko jako pierwszą
odpowiedź na kliknięcie. Nie da się go otworzyć zaraz po wysłaniu maila.


## Struktura projektu

```
src/
  index.ts                     start bota, rejestracja modułów i komend
  core/                        rzeczy wspólne: konfiguracja, rejestr modułów,
                               kolejka operacji, kanał logów, zgłaszanie błędów
  modules/verification/
    domain/                    logika bez discord.js i bez nodemailera
    infrastructure/            SQLite, SMTP, szablon maila
    discord/                   panel, formularze, komendy
  modules/retention/           usuwanie danych: przegląd co 24h
assets/mail/                   logotypy i kafelki tła wstawiane do maila
assets/discord/                baner panelu weryfikacji
deploy/                        systemd i skrypt zgłaszający awarie
docs/                          dokumentacja (architektura, wdrożenie, RODO)
tests/                         testy jednostkowe
```

## Licencja

Kod i dokumentacja: **MIT**, patrz [LICENSE](LICENSE).

Licencja nie obejmuje logotypów UMG, Wydziału Informatyki i koła ani nazw własnych - to znaki,
których autorzy kodu nie mogą nikomu przekazać.
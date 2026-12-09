#!/bin/sh
# Wywoływane przez systemd po każdym zatrzymaniu usługi (ExecStopPost w bot-kolo.service).
# Wysyła na kanał błędów informację, że proces padł - także wtedy, gdy bot nie zdążył nic
# powiedzieć sam (OOM killer, kill -9, pad maszyny). Przy czystym "systemctl stop" milczy.
#
# Użycie: zglos-awarie.sh <plik .env> <nazwa usługi>

set -u

PLIK_ENV="${1:-/opt/bot-kolo/.env}"
USLUGA="${2:-bot-kolo.service}"
WYNIK="${SERVICE_RESULT:-success}"
KOD="${EXIT_STATUS:-nieznany}"

# Zatrzymanie z ręki to nie awaria.
[ "$WYNIK" = "success" ] && exit 0
[ -f "$PLIK_ENV" ] || exit 0

URL=$(sed -n 's/^ERROR_WEBHOOK_URL=//p' "$PLIK_ENV" | tr -d '\r')
[ -n "$URL" ] || exit 0

TRESC="Usługa $USLUGA przestała działać (wynik: $WYNIK, kod: $KOD). systemd spróbuje ją podnieść. Logi: journalctl -u $USLUGA -n 50"

printf '{"content":"%s","allowed_mentions":{"parse":[]}}' "$TRESC" \
  | curl -sS -m 10 -H 'Content-Type: application/json' -d @- "$URL" >/dev/null 2>&1

# Zgłoszenie nigdy nie może zepsuć zatrzymywania usługi.
exit 0

# Zeitklang

Ein Musik-Zeitstrahl-Spiel für klassische Musik, nur für den privaten Gebrauch.
Handy-Web-App (auf dem iPhone über Safari „Zum Home-Bildschirm“) plus druckbare Karten mit QR-Codes.

- `index.html`: App (Scanner, Player, Spiel ohne Karten, Regeln)
- `karten.html`: Druckseite für die Karten (beidseitig, Wenden an der langen Kante)
- `works.js`: Werkliste. Die `id` eines Werks bestimmt den QR-Code und darf nach dem Drucken nicht mehr geändert werden.

Aufnahmen werden von Wikimedia Commons gestreamt (gemeinfrei bzw. CC-lizenziert). QR-Scan über [jsQR](https://github.com/cozmo/jsQR), QR-Erzeugung über [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (beide MIT).

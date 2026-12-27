# Klassik Hitster (Repo: zeitklang)

Ein Musik-Zeitstrahl-Spiel für klassische Musik, nur für den privaten Gebrauch.
Handy-Web-App (auf dem iPhone über Safari „Zum Home-Bildschirm“) plus druckbare Karten mit QR-Codes.

- `index.html`: App (Scanner, Player, Spiel ohne Karten, Regeln)
- `karten.html`: Druckseite für die Karten (beidseitig, Wenden an der langen Kante)
- `pflege.html`: Spielleitung: pro Werk Spotify-Track suchen und Startpunkt (markantes Thema) setzen
- `works.js`: Werkliste v2 mit 569 Werken (aus `tools/werkliste_to_works.py` + `tools/hints.json`). Die `id` eines Werks bestimmt den QR-Code und darf nach dem Drucken nicht mehr geändert werden.
- `spotify.js`: Spotify-Anmeldung (PKCE) und Player direkt in der Seite (Web Playback SDK), ersatzweise Steuerung der Spotify-App über Spotify Connect
- `config.js`: Spotify Client ID

## Spotify einrichten (einmalig, Premium nötig)
1. Auf https://developer.spotify.com/dashboard eine App anlegen („Web API“ ankreuzen).
2. Redirect URI: `https://alexandra-marquardt.github.io/zeitklang/`
3. Unter „User Management“ alle Spotify-Konten eintragen, die spielen sollen (max. 5).
4. Client ID in `config.js` eintragen oder in der App unter Einstellungen.

Musik läuft über Spotify ab einem festgelegten Startpunkt. Wo noch kein Spotify-Track gesetzt ist, gibt es für einige Werke eine Ersatzaufnahme von Wikimedia Commons. QR-Scan über [jsQR](https://github.com/cozmo/jsQR), QR-Erzeugung über [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (beide MIT).

## Zuordnungs-Agent
`tools/hints.json` enthält pro Werk (Nr der Werkliste) eine Spotify-Suchanfrage, Pflichtwörter, die typische Dauer und die Sekunde der markanten Stelle.
Auf der Pflegeseite sucht „Automatisch zuordnen“ damit den Track, skaliert den Startpunkt auf die echte Track-Dauer und sortiert Werke ohne passenden Track aus.
Das Ergebnis („Kopieren“) wird mit `python3 tools/werkliste_to_works.py WERKLISTE.csv tools/hints.json ZUORDNUNG.json > works.js` fest eingebaut.

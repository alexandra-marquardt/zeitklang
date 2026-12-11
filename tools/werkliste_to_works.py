"""Erzeugt works.js aus der Werkliste v2 (CSV, Semikolon, UTF-8) und den Hinweisen der Agenten.

Aufruf: python3 tools/werkliste_to_works.py WERKLISTE.csv tools/hints.json [ZUORDNUNG.json] > works.js

- id = "w" + Nr der Werkliste (stabil; bestimmt den QR-Code)
- hint = Suchanfrage, Pflicht-Wörter, typische Dauer d, Startsekunde s der markanten Stelle, Notiz
- spotify/start: aus den Spalten "Spotify-Link" und "Startzeit (mm:ss)" oder aus ZUORDNUNG.json
  (Export der Pflegeseite). ZUORDNUNG.json kann "excluded": [ids] enthalten: diese Werke fliegen raus.
"""
import csv, json, re, sys

def secs(v):
    v = (v or "").strip()
    if not v: return None
    try: parts = [float(x) for x in v.split(":")]
    except ValueError: return None
    t = 0
    for p in parts: t = t * 60 + p
    return int(t)

rows = list(csv.DictReader(open(sys.argv[1], encoding="utf-8-sig"), delimiter=";"))
hints = json.load(open(sys.argv[2], encoding="utf-8"))
assign = json.load(open(sys.argv[3], encoding="utf-8")) if len(sys.argv) > 3 else {}
excluded = set(assign.pop("excluded", []))
out = []
for r in sorted(rows, key=lambda r: int(r["Nr"])):
    wid = "w" + r["Nr"].strip()
    if wid in excluded: continue
    satz = (r.get("Satz / Ausschnitt") or "").strip()
    w = {"id": wid, "year": int(r["Jahr"]), "composer": r["Komponist"].strip(),
         "title": f'{r["Werk"].strip()} – {satz}' if satz and satz.lower() != "gesamt" else r["Werk"].strip()}
    if (r.get("Jahr sicher?") or "").strip().lower().startswith("unsicher"): w["approx"] = True
    if r.get("Epoche"): w["epoch"] = r["Epoche"].strip()
    m = re.search(r"(?:track[/:])?([A-Za-z0-9]{22})", r.get("Spotify-Link") or "")
    if m: w["spotify"] = m.group(1)
    s = secs(r.get("Startzeit (mm:ss)"))
    if s is not None: w["start"] = s
    a = assign.get(wid)
    if a and "spotify" not in w:
        w["spotify"] = a["spotify"]; w["start"] = int(a.get("start", 0))
        if a.get("len"): w["len"] = int(a["len"])
    h = hints.get(r["Nr"].strip())
    if h: w["hint"] = h
    out.append(w)
print("// Automatisch erzeugt aus der Werkliste v2 (tools/werkliste_to_works.py). Nicht von Hand bearbeiten.")
print("// id = w + Nr der Werkliste (bestimmt den QR-Code). spotify = Track-ID, start = Startsekunde, len = Länge des Ausschnitts in s (Standard 20).")
print("// hint = Vorschlag der Agenten: q Suchanfrage, must Pflichtwörter, d typische Dauer, s markante Stelle (Sekunden).")
print("window.WORKS = [")
print(",\n".join(" " + json.dumps(w, ensure_ascii=False, separators=(",", ":")) for w in out))
print("];")
print(f"{len(out)} Werke, {sum('spotify' in w for w in out)} mit Spotify, {len(excluded)} ausgeschlossen", file=sys.stderr)

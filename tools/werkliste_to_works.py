"""Erzeugt works.js aus der Werkliste (CSV, Semikolon, UTF-8).

Aufruf: python3 tools/werkliste_to_works.py WERKLISTE.csv [ALTE_works.js] > works.js

- id: stabil aus Komponist + Werk + Satz (nach dem Drucken der Karten nicht mehr ändern!)
- Spotify: aus einer Spalte mit "Spotify" oder "Audio" im Namen (Track-Link oder ID),
  Startpunkt aus einer Spalte mit "Start" im Namen (m:ss oder Sekunden).
- Aus der alten works.js werden Spotify/Start/Audio pro id übernommen, wenn die CSV nichts hat.
"""
import csv, json, re, sys, unicodedata

def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

def secs(v):
    v = (v or "").strip()
    if not v: return None
    try:
        parts = [float(x) for x in v.split(":")]
    except ValueError:
        return None
    t = 0
    for p in parts: t = t * 60 + p
    return int(t)

def old_works(path):
    if not path: return {}
    txt = open(path, encoding="utf-8").read()
    txt = txt[txt.index("["): txt.rindex("]") + 1]
    txt = re.sub(r"^\s*//.*$", "", txt, flags=re.M)
    txt = re.sub(r"([{,]\s*)([A-Za-z_]+)\s*:", r'\1"\2":', txt)
    txt = re.sub(r",\s*([}\]])", r"\1", txt)
    return {w["id"]: w for w in json.loads(txt)}

def main():
    rows = list(csv.DictReader(open(sys.argv[1], encoding="utf-8-sig"), delimiter=";"))
    old = old_works(sys.argv[2] if len(sys.argv) > 2 else None)
    cols = rows[0].keys()
    sp_col = next((c for c in cols if "spotify" in c.lower()), None) or next((c for c in cols if "audio" in c.lower()), None)
    st_col = next((c for c in cols if "start" in c.lower()), None)
    out, seen = [], set()
    for r in rows:
        comp, werk, satz = r["Komponist"].strip(), r["Werk"].strip(), (r.get("Satz / Ausschnitt") or "").strip()
        if not comp or not r["Jahr"].strip(): continue
        surname = [x for x in comp.split() if not x.startswith('(')][-1]
        base = slug(f'{surname} {werk} {satz}')[:48].strip("-")
        wid, n = base, 2
        while wid in seen: wid, n = f"{base}-{n}", n + 1
        seen.add(wid)
        w = {"id": wid, "year": int(r["Jahr"]), "composer": comp, "title": f"{werk} – {satz}" if satz and satz.lower() != "gesamt" else werk}
        if (r.get("Jahr sicher?") or "").strip().lower().startswith("unsicher"): w["approx"] = True
        if r.get("Epoche"): w["epoch"] = r["Epoche"].strip()
        m = re.search(r"(?:track[/:])?([A-Za-z0-9]{22})", (r.get(sp_col) or "")) if sp_col else None
        if m: w["spotify"] = m.group(1)
        s = secs(r.get(st_col)) if st_col else None
        if s is None and sp_col:  # Zeit direkt in der Audio-Spalte, z.B. "…track/ID ab 1:05"
            mt = re.search(r"(\d+:\d{2})", r.get(sp_col) or "")
            s = secs(mt.group(1)) if mt else None
        if s is not None: w["start"] = s
        o = old.get(wid, {})
        for k in ("spotify", "start", "audio", "performer"):
            if k not in w and k in o: w[k] = o[k]
        if "audioStart" in o and "audioStart" not in w: w["audioStart"] = o["audioStart"]
        out.append(w)
    print("// Automatisch erzeugt aus der Werkliste (tools/werkliste_to_works.py).")
    print("// year = Jahr laut Werkliste; approx = Datierung unsicher; spotify = Track-ID; start = Startsekunde.")
    print("// Die id bestimmt den QR-Code: nach dem Drucken nicht mehr ändern.")
    print("window.WORKS = [")
    print(",\n".join(" " + json.dumps(w, ensure_ascii=False) for w in out))
    print("];")
    print(f"{len(out)} Werke, {sum('spotify' in w for w in out)} mit Spotify", file=sys.stderr)

main()

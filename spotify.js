// Spotify-Anbindung: Anmeldung (PKCE, ohne Server) und Steuerung der Spotify-App.
// Im Spiel läuft die Musik direkt in dieser Seite (Web Playback SDK, siehe initPlayer).
// Geht das nicht, steuert sie die Spotify-App auf dem Handy (Spotify Connect). Beides braucht Premium.
window.ZK = window.ZK || {};
{
const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const SCOPES = "user-read-playback-state user-modify-playback-state streaming user-read-email user-read-private";
const redirectUri = () => new URL("./", location.href).href;
const clientId = () => LS.get("zk-client-id") || (window.ZK_CONFIG && window.ZK_CONFIG.spotifyClientId) || "";

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function login(returnTo) {
  const id = clientId();
  if (!id) throw new Error("no-client-id");
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  LS.set("zk-pkce", { verifier, returnTo: returnTo || location.pathname.split("/").pop() || "index.html" });
  const p = new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: redirectUri(), code_challenge_method: "S256", code_challenge: challenge, scope: SCOPES });
  location.href = "https://accounts.spotify.com/authorize?" + p;
}
async function tokenRequest(params) {
  const r = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId(), ...params }) });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || "token"), { invalid: j.error === "invalid_grant" });
  const t = LS.get("zk-token") || {};
  LS.set("zk-token", { access: j.access_token, refresh: j.refresh_token || t.refresh, exp: Date.now() + (j.expires_in - 60) * 1000, scope: j.scope || t.scope || "" });
}
// Nach der Rückkehr von Spotify: ?code=… einlösen. Gibt die Seite zurück, zu der es weitergehen soll.
async function handleRedirect() {
  const q = new URLSearchParams(location.search);
  if (!q.has("code") && !q.has("error")) return null;
  const pk = LS.get("zk-pkce"); LS.del("zk-pkce");
  history.replaceState(null, "", location.pathname);
  if (q.has("code") && pk) await tokenRequest({ grant_type: "authorization_code", code: q.get("code"), redirect_uri: redirectUri(), code_verifier: pk.verifier });
  return pk ? pk.returnTo : null;
}
let refreshing = null; // nur eine Erneuerung gleichzeitig, sonst wird der Refresh-Token doppelt eingelöst
async function token() {
  const t = LS.get("zk-token");
  if (!t) return null;
  if (Date.now() > t.exp) {
    refreshing = refreshing || tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh }).finally(() => { refreshing = null; });
    // Nur abmelden, wenn Spotify die Anmeldung wirklich ablehnt, nicht bei einem Funkloch
    try { await refreshing; } catch (e) { if (!e.invalid) throw e; LS.del("zk-token"); return null; }
  }
  return (LS.get("zk-token") || {}).access || null;
}
async function api(path, opts = {}) {
  const tk = await token();
  if (!tk) throw Object.assign(new Error("Nicht bei Spotify angemeldet"), { code: "login" });
  const r = await fetch("https://api.spotify.com/v1" + path, { ...opts, headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json", ...(opts.headers || {}) } });
  if (r.status === 204 || r.status === 202) return null;
  const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) {}
  if (!r.ok) {
    const reason = j && j.error && (j.error.reason || j.error.message) || r.status;
    throw Object.assign(new Error(String(reason)), { code: r.status === 404 ? "nodevice" : r.status === 403 ? "premium" : r.status === 429 ? "limit" : "api", status: r.status });
  }
  return j;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const startOn = (id, trackId, startSec) => api("/me/player/play?device_id=" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify({ uris: ["spotify:track:" + trackId], position_ms: Math.round((startSec || 0) * 1000) }) });

/* Player in der Seite (Web Playback SDK). iOS legt die Spotify-App schlafen, sobald sie kurz pausiert;
   dann findet Spotify Connect kein Gerät mehr. Dieser Player hängt nicht von der Spotify-App ab. */
let sdk = null, sdkId = null, sdkBad = false, sdkUsed = false, sdkBlocked = false, sdkPatience = 5000;
const canStream = () => /\bstreaming\b/.test((LS.get("zk-token") || {}).scope || "");
function initPlayer() {
  if (sdk || sdkBad || !canStream() || document.getElementById("spsdk")) return;
  window.onSpotifyWebPlaybackSDKReady = () => {
    sdk = new Spotify.Player({ name: "Klassik Hitster", volume: 1, getOAuthToken: cb => token().then(t => t && cb(t)).catch(() => {}) });
    sdk.addListener("ready", e => { sdkId = e.device_id; });
    sdk.addListener("autoplay_failed", () => { sdkBlocked = true; });
    sdk.addListener("not_ready", () => { sdkId = null; });
    ["initialization_error", "authentication_error", "account_error"].forEach(n => sdk.addListener(n, e => { console.warn(n, e.message); sdkBad = true; }));
    sdk.connect();
  };
  const s = document.createElement("script"); s.id = "spsdk"; s.src = "https://sdk.scdn.co/spotify-player.js";
  s.onerror = () => { s.remove(); }; // später erneut versuchen
  document.head.append(s);
}
// Muss direkt in einem Fingertipp aufgerufen werden, sonst erlaubt iOS später keinen Ton
function activate() { initPlayer(); if (sdk && !sdkBad) try { Promise.resolve(sdk.activateElement()).catch(() => {}); } catch (e) {} }
async function sdkReady(ms) {
  for (let t = 0; t < ms && !sdkBad; t += 200) { if (sdkId) return true; await wait(200); }
  return !!sdkId && !sdkBad;
}
// Wartet, bis wirklich Ton läuft: nicht pausiert und die Position wandert ab dem Startpunkt weiter
async function sdkSounding(startMs) {
  let last = null;
  for (let i = 0; i < 20 && !sdkBlocked; i++) {
    const st = await sdk.getCurrentState();
    if (st && !st.paused && !st.loading && st.position >= startMs - 1500 && st.position < startMs + 15000) {
      if (last !== null && st.position > last) return true;
      last = st.position;
    } else last = null;
    await wait(250);
  }
  return false;
}
async function playHere(trackId, startSec) {
  // Kommt der Player beim ersten Mal nicht hoch, danach nicht mehr bei jeder Karte warten
  if (!await sdkReady(sdkPatience)) { sdkPatience = 0; return "noplayer"; }
  sdkPatience = 5000; sdkBlocked = false;
  for (let i = 0; ; i++) {
    try { await startOn(sdkId, trackId, startSec); break; }
    catch (e) {
      if (e.code !== "nodevice") throw e;
      if (i === 2) return "noplayer";
      // Verbindung nach langer Pause verloren: neu anmelden
      if (i === 1) { sdkId = null; sdk.disconnect(); await sdk.connect(); if (!await sdkReady(5000)) return "noplayer"; } else await wait(700);
    }
  }
  return await sdkSounding((startSec || 0) * 1000) ? "ok" : "silent";
}

/* Spotify-App über Connect */
async function devices() {
  const d = ((await api("/me/player/devices")).devices || []).filter(x => x.id && x.id !== sdkId && !x.is_restricted);
  const rank = x => x.is_active ? 0 : x.type === "Smartphone" ? 1 : 2;
  const ids = d.sort((a, b) => rank(a) - rank(b)).map(x => x.id), last = LS.get("zk-device");
  if (last && last !== sdkId && !ids.includes(last)) ids.push(last); // kurz eingeschlafene Geräte fehlen in der Liste, reagieren aber manchmal noch
  return ids;
}
async function playApp(trackId, startSec) {
  for (let i = 0; i < 2; i++) {
    if (i) await wait(1000);
    for (const id of await devices()) {
      try { await startOn(id, trackId, startSec); LS.set("zk-device", id); return; }
      catch (e) { if (e.code !== "nodevice") throw e; }
    }
  }
  throw Object.assign(new Error("Kein Spotify-Gerät"), { code: "nodevice" });
}
// tapped: true, wenn direkt auf „Abspielen“ getippt wurde
async function play(trackId, startSec, tapped) {
  if ((sdk || document.getElementById("spsdk")) && !sdkBad) {
    const r = await playHere(trackId, startSec);
    if (r === "ok") { sdkUsed = true; return; }
    if (r === "silent") {
      await sdk.pause().catch(() => {});
      if (!tapped) throw Object.assign(new Error("Ton braucht einen Fingertipp"), { code: "tap" });
      sdkBad = true; // selbst nach Fingertipp kein Ton: ab jetzt über die Spotify-App
    }
  }
  sdkUsed = false;
  await playApp(trackId, startSec);
}
const pause = () => sdkUsed ? sdk.pause().catch(() => {}) : api("/me/player/pause", { method: "PUT" }).catch(() => {});
const resume = () => sdkUsed ? sdk.resume() : api("/me/player/play", { method: "PUT" });
const seek = sec => { const ms = Math.max(0, Math.round(sec * 1000)); return sdkUsed ? sdk.seek(ms) : api("/me/player/seek?position_ms=" + ms, { method: "PUT" }); };
async function state() {
  if (!sdkUsed) return api("/me/player");
  const st = await sdk.getCurrentState();
  return st && { local: true, is_playing: !st.paused, progress_ms: st.position, item: { duration_ms: st.duration } };
}
const search = q => api("/search?type=track&limit=10&q=" + encodeURIComponent(q));
const loggedIn = () => !!LS.get("zk-token");
const logout = () => LS.del("zk-token");

// Pro Gerät gespeicherte Zuordnung Werk → Spotify-Track + Startsekunde (aus der Pflegeseite)
const overlay = () => LS.get("zk-spotify") || {};
function setOverlay(id, data) { const o = overlay(); if (data) o[id] = data; else delete o[id]; LS.set("zk-spotify", o); }
function applyOverlay(works) { const o = overlay(); works.forEach(w => { if (o[w.id]) Object.assign(w, o[w.id]); }); return works; }

// "1:05" → 65, 65 → 65
const toSec = v => typeof v === "number" ? v : String(v || "0").split(":").reduce((a, b) => a * 60 + (+b || 0), 0);
const fmt = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
// Werk-Code für QR (stabil aus der id)
const code = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36).slice(0, 6); };

Object.assign(window.ZK, { LS, login, handleRedirect, api, initPlayer, activate, canStream, play, pause, resume, seek, state, search, loggedIn, logout, clientId, redirectUri, overlay, setOverlay, applyOverlay, toSec, fmt, code });
}

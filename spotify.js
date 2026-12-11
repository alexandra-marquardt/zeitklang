// Spotify-Anbindung: Anmeldung (PKCE, ohne Server) und Steuerung der Spotify-App.
// Abspielen läuft über die Spotify-App auf dem Handy (Spotify Connect). Braucht Premium.
window.ZK = window.ZK || {};
{
const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const SCOPES = "user-read-playback-state user-modify-playback-state";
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
  if (!r.ok) throw new Error(j.error_description || j.error || "token");
  const t = LS.get("zk-token") || {};
  LS.set("zk-token", { access: j.access_token, refresh: j.refresh_token || t.refresh, exp: Date.now() + (j.expires_in - 60) * 1000 });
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
async function token() {
  const t = LS.get("zk-token");
  if (!t) return null;
  if (Date.now() > t.exp) { try { await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh }); } catch (e) { LS.del("zk-token"); return null; } }
  return LS.get("zk-token").access;
}
async function api(path, opts = {}) {
  const tk = await token();
  if (!tk) throw Object.assign(new Error("Nicht bei Spotify angemeldet"), { code: "login" });
  const r = await fetch("https://api.spotify.com/v1" + path, { ...opts, headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json", ...(opts.headers || {}) } });
  if (r.status === 204 || r.status === 202) return null;
  const txt = await r.text(); const j = txt ? JSON.parse(txt) : null;
  if (!r.ok) {
    const reason = j && j.error && (j.error.reason || j.error.message) || r.status;
    throw Object.assign(new Error(String(reason)), { code: r.status === 404 ? "nodevice" : r.status === 403 ? "premium" : "api", status: r.status });
  }
  return j;
}
async function device() {
  const d = (await api("/me/player/devices")).devices || [];
  return d.find(x => x.is_active) || d.find(x => x.type === "Smartphone") || d[0] || null;
}
async function play(trackId, startSec) {
  const dev = await device();
  if (!dev) throw Object.assign(new Error("Kein Spotify-Gerät"), { code: "nodevice" });
  await api("/me/player/play?device_id=" + encodeURIComponent(dev.id), { method: "PUT", body: JSON.stringify({ uris: ["spotify:track:" + trackId], position_ms: Math.round((startSec || 0) * 1000) }) });
  return dev;
}
const pause = () => api("/me/player/pause", { method: "PUT" }).catch(() => {});
const resume = () => api("/me/player/play", { method: "PUT" });
const seek = sec => api("/me/player/seek?position_ms=" + Math.max(0, Math.round(sec * 1000)), { method: "PUT" });
const state = () => api("/me/player");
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

Object.assign(window.ZK, { LS, login, handleRedirect, api, play, pause, resume, seek, state, search, loggedIn, logout, clientId, redirectUri, overlay, setOverlay, applyOverlay, toSec, fmt, code });
}

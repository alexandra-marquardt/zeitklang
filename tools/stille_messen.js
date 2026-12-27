// Misst für jedes Werk, wann nach dem Startpunkt der erste hörbare Ton kommt.
// In Chrome am Computer auf pflege.html in der Konsole ausführen, „Messung starten“ tippen und den eigenen Tab
// mit Ton teilen. Es werden nur Pegelwerte gespeichert (localStorage „zk-stille“), kein Ton. Bricht die Messung ab,
// macht ein neuer Start beim nächsten Werk weiter. Ergebnis: JSON.stringify(ZKM.res)
{
const KEY = "zk-stille", OK_DB = -40, MAX = 45;
const M = window.ZKM = { res: ZK.LS.get(KEY) || {}, log: "", run: false, only: null };
const wait = ms => new Promise(r => setTimeout(r, ms));
const box = document.createElement("div");
box.style = "position:fixed;inset:auto 16px 16px;z-index:9;background:#e2b04a;color:#2a0712;padding:14px;border-radius:14px;font-weight:700;display:flex;gap:12px;align-items:center";
box.innerHTML = '<button id="zkmGo">Messung starten</button><button id="zkmStop">Anhalten</button><span id="zkmTxt"></span>';
document.body.append(box);
const say = t => { M.log = t; document.getElementById("zkmTxt").textContent = t; };
let frames = []; // [Zeit ms, Pegel gesamt, Pegel über 250 Hz] alle ~93 ms; Handy-Lautsprecher geben Bässe kaum wieder
const db = a => { let s = 0; for (const v of a) s += v * v; return Math.max(-99, 10 * Math.log10(s / a.length + 1e-12)); };
async function listen() {
  const st = await navigator.mediaDevices.getDisplayMedia({ video: true, preferCurrentTab: true, selfBrowserSurface: "include",
    audio: { suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  if (!st.getAudioTracks().length) { st.getTracks().forEach(t => t.stop()); throw new Error("Tab wurde ohne Ton geteilt"); }
  st.getAudioTracks()[0].onended = () => { M.run = false; say("Freigabe beendet"); };
  const ac = new AudioContext(), src = ac.createMediaStreamSource(st), hp = ac.createBiquadFilter(), mix = ac.createChannelMerger(2), sp = ac.createScriptProcessor(4096, 2, 1);
  const mono = ac.createGain(); mono.channelCount = 1; mono.channelCountMode = "explicit";
  hp.type = "highpass"; hp.frequency.value = 250;
  src.connect(mono); mono.connect(mix, 0, 0); mono.connect(hp); hp.connect(mix, 0, 1); mix.connect(sp); sp.connect(ac.destination);
  sp.onaudioprocess = e => { frames.push([performance.now() - 4096 / ac.sampleRate * 1000, db(e.inputBuffer.getChannelData(0)), db(e.inputBuffer.getChannelData(1))]); };
  M.keep = [st, ac, sp];
}
async function measure(w) {
  const start = ZK.toSec(w.start);
  await ZK.play(w.spotify, start, true);
  const s = await ZK.state();
  if (!s || !s.local) throw Object.assign(new Error("Player im Tab läuft nicht"), { fatal: true });
  const t0 = performance.now() - (s.progress_ms - start * 1000); // Zeitpunkt, an dem der Startpunkt erklang
  const n0 = frames.length;
  let env = [];
  for (;;) {
    await wait(250);
    env = frames.filter(f => f[0] >= t0).map(f => [(f[0] - t0) / 1000, f[1], f[2]]);
    const t = (performance.now() - t0) / 1000;
    if (t > 4 && frames.length === n0) throw Object.assign(new Error("Kein Signal aus dem Tab"), { fatal: true });
    let loud = 0; for (const f of env) { loud = f[2] > OK_DB ? loud + 1 : 0; if (loud > 10) break; }
    if ((loud > 10 && t > 3) || t > MAX) break;
  }
  const end = await ZK.state();
  await ZK.pause();
  // Abweichung zwischen Uhr und Abspielposition, z. B. durch Nachladen
  const drift = end ? Math.round((performance.now() - t0) - (end.progress_ms - start * 1000)) : null;
  const bins = []; // 0,5-s-Werte
  for (const f of env) { const i = Math.floor(f[0] * 2); (bins[i] = bins[i] || []).push(f); }
  const avg = k => Array.from(bins, b => b ? Math.round(10 * Math.log10(b.reduce((a, f) => a + 10 ** (f[k] / 10), 0) / b.length)) : null);
  return { track: w.spotify, start, drift, dur: end && end.item.duration_ms / 1000, all: avg(1), hp: avg(2) };
}
M.go = async () => {
  if (M.run) return; M.run = true;
  try {
    ZK.activate();
    if (!M.keep || M.keep[0].getAudioTracks()[0].readyState !== "live") await listen();
    const todo = window.WORKS.filter(w => w.spotify && (M.only ? M.only.includes(w.id) : !M.res[w.id]));
    let bad = 0;
    for (const [i, w] of todo.entries()) {
      if (!M.run) return say("Angehalten");
      say(`${i + 1} von ${todo.length}`); frames = [];
      try { M.res[w.id] = await measure(w); bad = 0; ZK.LS.set(KEY, M.res); }
      catch (e) {
        await ZK.pause();
        if (e.fatal || e.code === "login" || e.code === "premium" || ++bad > 3) throw e;
        (M.err = M.err || {})[w.id] = e.message; await wait(e.code === "limit" ? 30000 : 3000);
      }
    }
    say("Fertig");
  } catch (e) { say("Abbruch: " + e.message); } finally { M.run = false; }
};
document.getElementById("zkmGo").onclick = M.go;
document.getElementById("zkmStop").onclick = () => { M.run = false; };
}

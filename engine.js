/* Song Bird engine
 * Loads song.json and (1) renders the page, (2) builds a Tone.js arrangement
 * that is synthesized live in the browser. No audio files are used.
 *
 * song.json is regenerated daily; this engine never changes — it just
 * interprets whatever the day's data describes.
 */

let SONG = null;
let built = false;
let playing = false;

const $ = (id) => document.getElementById(id);

async function loadSong() {
  // Cache-bust so a freshly regenerated song.json is picked up.
  const res = await fetch("song.json?t=" + Date.now());
  if (!res.ok) throw new Error("Could not load song.json");
  return res.json();
}

function applyTheme(song) {
  const p = (song.mood && song.mood.palette) || {};
  const root = document.documentElement.style;
  if (p.bg) root.setProperty("--bg", p.bg);
  if (p.bg2) root.setProperty("--bg2", p.bg2);
  if (p.accent) root.setProperty("--accent", p.accent);
  if (p.accent2) root.setProperty("--accent2", p.accent2);
  if (p.text) root.setProperty("--text", p.text);
}

function render(song) {
  $("title").textContent = song.title || "Untitled";
  const d = song.date
    ? new Date(song.date + "T00:00:00").toLocaleDateString(undefined, {
        weekday: "long", year: "numeric", month: "long", day: "numeric",
      })
    : "";
  $("date").textContent = d;
  $("genre").textContent = (song.style && song.style.genre) || "";
  $("mood-label").textContent = (song.mood && song.mood.label) || "";
  $("summary").textContent = (song.mood && song.mood.summary) || "";

  // Mood score is -1..1; map to 0..100% of the bar.
  const score = (song.mood && typeof song.mood.score === "number") ? song.mood.score : 0;
  $("mood-fill").style.width = Math.round(((score + 1) / 2) * 100) + "%";

  const src = $("source");
  if (song.source) src.href = song.source;

  $("genby").textContent = song.generatedBy ? "source: " + song.generatedBy : "";

  const wrap = $("lyrics");
  wrap.innerHTML = "";
  (song.lyrics || []).forEach((sec) => {
    const block = document.createElement("div");
    block.className = "lyric-section";
    if (sec.section) {
      const h = document.createElement("h3");
      h.textContent = sec.section;
      block.appendChild(h);
    }
    (sec.lines || []).forEach((line) => {
      const p = document.createElement("p");
      p.className = "lyric-line";
      p.textContent = line;
      block.appendChild(p);
    });
    wrap.appendChild(block);
  });
}

/* ---- Audio arrangement ---------------------------------------------- */

function buildArrangement(song) {
  const style = song.style || {};
  const fx = song.fx || {};

  Tone.Transport.bpm.value = style.bpm || 90;
  Tone.Transport.swing = style.swing || 0;
  Tone.Transport.swingSubdivision = "8n";

  // Master FX chain: gentle compression -> filter -> reverb -> out
  const reverb = new Tone.Reverb({ decay: 3.5, wet: clamp(fx.reverb, 0, 0.9, 0.3) }).toDestination();
  const filter = new Tone.Filter(clamp(fx.filter, 200, 12000, 3000), "lowpass").connect(reverb);
  const master = new Tone.Compressor(-18, 3).connect(filter);

  const parts = [];

  // Pad / chords
  if (song.chords && song.chords.steps && song.chords.steps.length) {
    const pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "fatsawtooth", count: 3, spread: 22 },
      envelope: { attack: 0.6, decay: 0.3, sustain: 0.7, release: 2.2 },
      volume: -16,
    }).connect(master);
    const seq = new Tone.Sequence(
      (time, chord) => { if (chord) pad.triggerAttackRelease(chord, "1m", time, 0.6); },
      song.chords.steps,
      song.chords.subdivision || "1m"
    );
    seq.start(0);
    parts.push(seq, pad);
  }

  // Bass
  if (song.bass && song.bass.steps && song.bass.steps.length) {
    const bass = new Tone.MonoSynth({
      oscillator: { type: "square" },
      filter: { Q: 2, type: "lowpass" },
      envelope: { attack: 0.02, decay: 0.2, sustain: 0.4, release: 0.4 },
      filterEnvelope: { attack: 0.02, decay: 0.2, baseFrequency: 120, octaves: 2.5 },
      volume: -14,
    }).connect(master);
    const seq = new Tone.Sequence(
      (time, note) => { if (note) bass.triggerAttackRelease(note, "8n", time); },
      song.bass.steps,
      song.bass.subdivision || "4n"
    );
    seq.start(0);
    parts.push(seq, bass);
  }

  // Melody / lead
  if (song.melody && song.melody.steps && song.melody.steps.length) {
    const lead = new Tone.Synth({
      oscillator: { type: "triangle" },
      envelope: { attack: 0.01, decay: 0.2, sustain: 0.3, release: 0.6 },
      volume: -10,
    }).connect(master);
    const seq = new Tone.Sequence(
      (time, note) => { if (note) lead.triggerAttackRelease(note, "8n", time, 0.8); },
      song.melody.steps,
      song.melody.subdivision || "8n"
    );
    seq.start(0);
    parts.push(seq, lead);
  }

  // Drums (optional)
  if (song.drums) {
    const sub = song.drums.subdivision || "8n";
    if (song.drums.kick) {
      const kick = new Tone.MembraneSynth({ volume: -8 }).connect(master);
      const seq = new Tone.Sequence(
        (time, hit) => { if (hit) kick.triggerAttackRelease("C1", "8n", time); },
        song.drums.kick, sub
      );
      seq.start(0);
      parts.push(seq, kick);
    }
    if (song.drums.hat) {
      const hat = new Tone.NoiseSynth({
        noise: { type: "white" },
        envelope: { attack: 0.001, decay: 0.05, sustain: 0 },
        volume: -22,
      }).connect(master);
      const seq = new Tone.Sequence(
        (time, hit) => { if (hit) hat.triggerAttackRelease("16n", time); },
        song.drums.hat, sub
      );
      seq.start(0);
      parts.push(seq, hat);
    }
  }

  return parts;
}

function clamp(v, lo, hi, fallback) {
  if (typeof v !== "number" || isNaN(v)) return fallback;
  return Math.min(hi, Math.max(lo, v));
}

/* ---- Wiring --------------------------------------------------------- */

async function togglePlay() {
  const btn = $("play");
  if (!playing) {
    await Tone.start();
    if (!built) { buildArrangement(SONG); built = true; }
    Tone.Transport.start();
    playing = true;
    btn.classList.add("playing");
    btn.querySelector(".play-icon").textContent = "❚❚";
    btn.querySelector(".play-label").textContent = "Pause";
  } else {
    Tone.Transport.pause();
    playing = false;
    btn.classList.remove("playing");
    btn.querySelector(".play-icon").textContent = "►";
    btn.querySelector(".play-label").textContent = "Resume today's song";
  }
}

(async function init() {
  try {
    SONG = await loadSong();
    applyTheme(SONG);
    render(SONG);
    $("play").addEventListener("click", togglePlay);
  } catch (e) {
    $("title").textContent = "Couldn't load today's song";
    $("summary").textContent = String(e);
  }
})();

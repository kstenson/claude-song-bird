# Song Bird 🎵🐦

A daily generative song. Each day, Claude reads the tone of
[world-mode-score](https://kstenson.github.io/world-mode-score/), picks a
musical style to match the mood, writes lyrics, and composes a short piece that
is **synthesized live in your browser** with [Tone.js](https://tonejs.github.io/) —
no audio files involved.

## How it works

| File | Role |
|------|------|
| `index.html` | The page (GitHub Pages serves this). |
| `styles.css` | Styling; themes itself from the day's mood palette. |
| `engine.js` | Reads `song.json` and plays it with Tone.js. **Never changes.** |
| `song.json` | The day's song — mood, style, music, and lyrics. **Regenerated daily.** |
| `DAILY.md` | The playbook the daily routine follows to regenerate `song.json`. |

## Publishing on GitHub Pages

1. Merge this branch into the Pages branch (e.g. `main`).
2. Repo **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   pick the branch and the **/ (root)** folder.
3. The site goes live at `https://<user>.github.io/claude-song-bird/`.

## The daily routine

Set up a recurring trigger that starts a Claude session with:

> Follow DAILY.md to generate today's Song Bird entry and push it.

**Requirement:** the environment's network allowlist must permit
`kstenson.github.io` so the routine can read the source page. Without it the
fetch is blocked and the song can't be generated from real data.

The file currently shipped is a **demo song** so the page works before the live
feed is connected.

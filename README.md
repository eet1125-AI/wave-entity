# WAVE ENTITY – Generative Music Studio

A browser-based music idea lab for hip-hop, trap, dark and cinematic music. Generate melodies, edit them in a piano roll, and export real MIDI files straight into Studio One (or any DAW).

Everything runs in your browser. No account, no subscription, nothing uploaded.

## Open it (the easy way)

**Click this link:** https://eet1125-ai.github.io/wave-entity/

That's it. Use Chrome or Edge for the best sound.

### Make it a desktop app (one-time)

1. Open the link above in **Chrome** or **Edge**.
2. Click the small **install icon** at the right end of the address bar (a monitor with a down arrow). Or open the browser menu (⋮) and choose **Install WAVE ENTITY** / **Apps → Install this site as an app**.
3. It now has its own icon on your desktop / Start menu / Dock and opens in its own window, like any other program. It also works offline.

## What's in it right now (build step 1)

- **Dashboard** with every tool one click away.
- **Global transport**: play / stop, BPM (type it, arrow keys, or tap tempo), time signature, session key and scale, metronome, master volume and level meter.
- **Melody Roulette**
  - Key, 17 scales (minor, major, harmonic / melodic minor, pentatonics, blues, phrygian, phrygian dominant, hungarian minor, double harmonic and more).
  - Bars (1, 2, 4, 8, 16), note density, note length, octave range, rhythmic complexity, swing, randomness.
  - Moods: dark, aggressive, emotional, mysterious, uplifting, eerie, futuristic.
  - **Generate**, **New variation** (unlimited), and **Surprise Me**.
  - **Instrument picker**: Grand Piano (real sampled piano, the default), Electric Piano, Dark Felt Piano, Dark Organ, Analog Synth, Supersaw, Aggro Saw Lead, Retro Square, Dark Bell, Trap Pluck, Strings, Cinematic Pad and Sub Bass. Pick one and you hear it right away.
  - **Counter-melody** and **Answer variation** layers that complement the main melody, each with its own sound, volume and mute.
  - **Piano roll**: click to add, drag to move, drag the right edge to resize, double-click or right-click to delete, Shift-drag to select many, velocity lane, quantize, octave and semitone transpose, in-key step transpose, undo / redo.
  - **History** of every idea you generated, so you can always go back.
- **MIDI export**: each layer on its own, or all layers as one multi-track file. Type 1 Standard MIDI at 480 PPQ, with tempo, time signature and key signature. Timing, velocity, length and pitch are kept exactly.

Coming next: Chord Explorer and 808 Lab (step 2), Sound Lab with WAV export and Melody Mutation (step 3), multi-track projects, full-song MIDI / WAV export and Serum settings export (step 4). Those sections are already in the menu and show what they'll do.

## Getting the MIDI into Studio One 7

1. In Melody Roulette, click one of the **Export MIDI** buttons. The `.mid` file lands in your Downloads folder.
2. Drag the file from your Downloads folder onto the Studio One arrangement (or onto an instrument track).
3. Studio One asks whether to use the file's tempo. Choose **Yes** if you want the song tempo to match.
4. Multi-track exports come in as one track per layer (Melody, Counter, Answer).

## Shortcuts

| Key | Does |
| --- | --- |
| Space | Play / stop |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Delete | Delete selected notes (piano roll) |
| ↑ / ↓ | Transpose selected notes (Shift = an octave) |
| ← / → | Nudge selected notes by the grid |
| Ctrl+D | Duplicate selected notes |
| Ctrl+A | Select all notes |
| Alt while dragging | Move / resize off the grid |

## For developers

Requires Node.js 20 or newer.

```bash
npm install
npm run dev      # local dev server at http://localhost:5173
npm test         # unit tests (generator + MIDI round-trip)
npm run build    # production build into dist/
```

Stack: React, TypeScript, Vite, Tone.js (audio), @tonejs/midi (MIDI files), Zustand (state, saved to localStorage), vite-plugin-pwa (installable app).

The app's name is set in one place: `src/config.ts`.

Every push to `main` builds and deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Credits

Grand Piano samples: [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm, licensed CC BY 3.0 (via the Tone.js audio repository).

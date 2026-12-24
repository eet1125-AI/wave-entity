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

## What's in it

- **Dashboard** with every tool one click away.
- **Global transport**: play / stop, BPM (type it, arrow keys, or tap tempo), time signature, session key and scale, metronome, master volume and level meter.
- **Melody Roulette**
  - Key, 17 scales (minor, major, harmonic / melodic minor, pentatonics, blues, phrygian, phrygian dominant, hungarian minor, double harmonic and more).
  - Bars (1, 2, 4, 8, 16), note density, note length, octave range, rhythmic complexity, swing, randomness.
  - Moods: dark, aggressive, emotional, mysterious, uplifting, eerie, futuristic.
  - **Generate**, **New variation** (unlimited), and **Surprise Me**.
  - **Instrument picker**: Grand Piano (real sampled piano, the default), Electric Piano, Dark Felt Piano, Dark Organ, Analog Synth, Supersaw, Aggro Saw Lead, Retro Square, Dark Bell, Trap Pluck, Strings, Cinematic Pad and Sub Bass. Pick one and you hear it right away.
  - **Counter-melody** and **Answer variation** layers that complement the main melody, each with its own sound, volume and mute.
  - **Piano roll**: click to add, drag to move, drag the right edge to resize, double-click or right-click to delete, a **Select** tool to move many notes at once (see below), velocity lane, quantize, octave and semitone transpose, in-key step transpose, undo / redo.
  - **History** of every idea you generated, so you can always go back.
  - **Fit melody to chords**: tick it and every melody you generate lands on the Chord Explorer's chord tones.
- **Chord Explorer**
  - Progressions by key, scale, mood (dark, emotional, suspenseful, aggressive, sad, hopeful, cinematic, mysterious), genre (trap, drill, boom bap, R&B, lo-fi, cinematic, pop, EDM), number of chords and complexity. Uses borrowed chords like bII and the harmonic-minor V for darker colour.
  - Chord cards with name, Roman numeral and notes. Per chord: inversion, voicing (close, open, drop 2, spread), extension (triad, 7th, 9th, add9, 11th, 6th, sus2, sus4, power), or swap the chord. Smooth voice leading picks inversions for you.
  - Held, stab or arpeggio playback on any instrument, with a piano-roll view and the current chord lit up while it plays.
  - **Melody → Roulette** writes a melody that fits the chords. **Bassline** in five styles. **808 → 808 Lab** builds an 808 that follows the chord roots.
  - Favorites, and MIDI export of chords, bassline, or chords + bass + melody as one multi-track file.
- **808 Laboratory**
  - Seven styles: deep clean, distorted trap, long sliding, short punchy, dark aggressive, Reese and sub-heavy. Each is a real synthesized 808 (sine body, harmonics, knock, detuned saws for Reese), not a sample.
  - Generator: 1 to 8 bars, key and scale, density, slides and glides, rests and variation, octave, follow the chord roots. **Variation** reworks the current pattern.
  - Step sequencer: click to add notes or change their pitch, drag to change length, slide toggles, velocity lane, and an inspector for the selected step.
  - Sound: attack, decay, sustain, release, distortion, saturation, glide time, punch, sub character, tone, subtle pitch variation, Reese layer and volume, all live while it plays.
  - MIDI export with slides written as overlapping notes, which triggers glide on a mono/legato sampler or Serum with portamento.
- **Sound Lab**
  - Real synthesis: two oscillators (sine, triangle, saw, square) with octave, semitone, detune, level and up to 7 unison voices, plus a sub oscillator and noise.
  - Low/band/high-pass filter with resonance and its own envelope, amp envelope, pitch envelope, LFO to filter, pitch or volume, mono mode with glide.
  - Effects: distortion, saturation, chorus, delay and reverb. A single **Sound intensity** knob for brightness and drive.
  - 25 presets across 11 categories (808, sub, Reese, aggressive bass, leads, dark pads, bells, plucks, keys, atmospheres, sci-fi FX), **Randomize** (category-aware) and **Chaos**.
  - Playable keyboard: mouse/touch or your computer keys (A W S E D F T G Y H U J K…, Z/X for octave).
  - Save your own sounds. Saved sounds appear under **My Sounds** in every instrument menu, so you can put them on the melody, chords, bass or any layer.
  - Download the sound as a WAV (note or chord, hold time, sample rate, bit depth).
- **Melody Mutation**
  - Load the melody from Melody Roulette (or one you sent with "Send to Mutation"), or import any MIDI file.
  - Reverse, invert, octave up/down, duplicate, new rhythm, rhythmic variation, longer/shorter notes, darker, more aggressive, more melodic, simplify, more complex, random variation and a Surprise mutation. Mutation intensity 0–100%.
  - The original (A) is locked and never changes. Mutations stack on version B, with undo and "Back to original", and the recipe of what you applied.
  - A/B compare buttons swap between original and mutated while it plays. B is editable in the piano roll with A shown as an outline.
  - Send B back to Melody Roulette, and export A, B or both as MIDI.
- **WAV export** (WAV button in the top bar): the full mix, each part as a separate stem, or both. 44.1/48/88.2/96 kHz, 16/24/32-bit float, 1–8 loop repeats, with or without the reverb tail. Stems are all the same length so they line up in Studio One.
- **Everything plays together.** The MEL / CHD / BASS / 808 buttons in the top bar choose which parts the transport plays.
- **MIDI export**: each layer on its own, or all layers as one multi-track file. Type 1 Standard MIDI at 480 PPQ, with tempo, time signature and key signature. Timing, velocity, length and pitch are kept exactly.

Coming next: multi-track projects, full-song MIDI / WAV export and Serum settings export (step 4). Those sections are already in the menu and show what they'll do.

### Structured melodies (Melody Roulette)
- **Structured mode** (default) writes like a producer: a one-bar hook, repeated with small changes in an A-A-A-B, call-and-response or A-A-B-A shape. Strong beats land on chord tones (following the Chord Explorer chords when you have some), the line moves mostly by step, and the phrase resolves home.
- **Rhythm style**: Trap, Drill, Dark/Cinematic, Melodic/R&B or Boom bap rhythm templates, including triplets and dotted groupings.
- **Note pool**: narrow the notes to minor pentatonic, harmonic minor, phrygian or major pentatonic (always kept in key).
- **Chaos** blends back toward the free/random generator. **Humanize** adds small timing and velocity drift.

### Drum Machine
- **Pads**: eight big pads (kick, snare, clap, rim, closed hat, open hat, perc, crash). Tap them or use the keyboard: A S D F for the bottom row, Q W E R for the top. Hold Shift for a loud hit.
- **Record**: press Record and play the pads while the beat loops. Your hits land in the grid, snapped to 16th notes.
- **Note repeat**: turn it on, pick a speed (1/8, 1/16, 1/32, 1/32T, 1/64) and hold a pad or its key: it keeps hitting in time with the beat, like the note repeat button on an MPC. With Record on, the roll is written into the grid.
- **Step grid**: click a box to add a hit, click again to remove it, drag to paint. Accent and Ghost (quiet) tools. Each drum has Mute, Solo, its own volume and a Fill menu (every beat, every 8th…).
- **Rolls you can see** (the fast trap hi-hat rolls): pick **Roll ↕**, press a box and drag up for faster (2, 3, 4 or 6 hits in one step) or down for slower; each hit appears inside the box as a little bar. **Fade in ↗** / **Fade out ↘** make a roll get louder or quieter. The **Rolls lane** under the grid shows the roll on every step for one drum: drag a bar up or down, and tap the arrow under it to change the fade. Right-click still cycles a roll.
- **Styles and kits**: Trap, Trap bounce, Drill, Boom bap, Lo-fi, Dark half-time and Four on the floor grooves; Trap, Boom bap, Drill and Dark/Lo-fi drum kits. **Generate beat** makes a new beat in the chosen style. Swing, 1/2/4 bars.
- Works like the other tools: Play/Mute/Solo/Clear, Undo, Versions, the DRM button in the top bar, the song arranger, the mixer, WAV export, and **Download drum MIDI** (General MIDI drums on channel 10, ready for Impact XT).

### MIDI keyboard (play live)
- **Plug in a USB-C, USB or Bluetooth MIDI keyboard or pad controller** and play the app's sounds live. Works in Chrome or Edge (Android tablets, Windows, Mac); Safari on iPhone/iPad can't use MIDI keyboards.
- Press the **keyboard button** in the top bar (or Settings → MIDI keyboard), then **Connect keyboard** and say Allow. The button turns green when a keyboard is connected and flashes on every note. Plugging and unplugging works any time, no reload. The app reconnects by itself next time. Each MIDI port gets a dot that turns green when notes come in on it, and red if it's **busy** (on Windows only one program can use a port at a time: close Studio One or Arturia's software, then press Try again).
- **Your keys play the page you're on**: Melody Roulette plays the selected layer's instrument (Grand Piano, synths, your own sounds), Chord Explorer the chord instrument, 808 Lab the 808 (play legato to glide), Sound Lab the sound you're designing, Mutation its instrument. Everywhere else the main melody instrument. The panel shows what your keys play right now.
- **Drum pads**: on the Drum Machine every key plays a pad (lights it, records it with Record on, rolls with Note repeat). Pad controllers on MIDI channel 10 play drums on every page. Choose **Standard (GM)** notes (C1 kick, D1 snare, D#1 clap, F#1 hat, A#1 open hat, C#2 crash, same as the drum MIDI export) or **Pads in a row** (C1 up, in pad order).
- **Low latency**: live notes start the instant the key arrives, skipping the 0.1 s scheduling delay the playback uses.
- **Velocity** (how hard you play) is used, with a **Touch** setting: As played, Light touch, Heavy touch or Fixed. **Octave** shift, and the **sustain pedal** works.
- **Rec keys** (Melody Roulette and 808 Lab): press it and play while the loop runs; your notes are added to the layer or 808 pattern, snapped to 1/16 (change **Record snap** in the MIDI menu). Undo takes it back.

### Count-in (1, 2, 3, 4)
- Press **Record** (Drum Machine) or **Rec keys** (Melody Roulette, 808 Lab) and the app goes back to the start, clicks one bar with a big 1, 2, 3, 4 on screen, then starts recording on beat 1. In other time signatures it counts one full bar (3/4 counts 1, 2, 3).
- Hitting the first note slightly early still lands on beat 1. Anything you play along with the count is heard but not recorded. Pressing Record or Stop during the count cancels it.
- The **1·2·3·4 count-in** button next to Record turns it on or off. Off: recording starts right away, and you can drop in while the loop plays.
- **Stop** ends the take. Press Record again for a new count-in.

### Select tool (move many notes at once)
- In the piano roll, the 808 grid and the Drum Machine's step grid, press **⬚ Select**, drag a box around the notes, then drag any one of them to move them all. Works with a finger or a mouse. The group keeps its shape when it reaches the edge.
- Tap a note to add it to the selection or take it out. **All** selects everything, **Duplicate** copies the selection further along (a long phrase goes to the same spot in the next bar), **Delete** removes it.
- In the drum grid, hits keep their rolls, fades and loudness when they move, and you can drag them up or down to another drum. A moved hit or 808 note replaces what was on that step.
- Press **✎ Draw** (or any other drum tool) to go back to adding notes.

### Undo and versions
- **Undo / Redo** buttons sit next to Play in the top bar (or Ctrl+Z / Ctrl+Shift+Z). They work across every tool: melody, chords, bass, 808, mutation, key changes and the song arrangement. Hover to see what will be undone. Quick bursts of edits (dragging a note) count as one step, and up to 100 steps are kept.
- **Versions** strip under Melody Roulette, Chord Explorer, 808 Lab and Drum Machine: every Generate, Variation or Surprise is kept (the last 10), each with a tiny picture of its notes. Click one to jump back to it while the beat keeps playing, so you can flip between ideas. Press ★ to keep a version for good, ✎ to rename it, or **+ Save version** to keep your own edits. Versions survive closing the browser.

### My Projects
- Save the whole session as a project in your browser (IndexedDB). Open, rename, duplicate and delete projects. The open project saves itself automatically (Ctrl+S saves right away).
- **Mixer**: volume, mute, solo and instrument for Melody, Counter, Answer, Chords, Bass and 808.
- **Song arrangement**: sections (Intro, Hook, Verse…) that repeat your loop with the parts you switch on. Play the whole song, export it as one multi-track MIDI file, or as WAV (mix and/or stems).

### Skins
- The **palette button** in the top bar (or **Settings → Skin**) changes the look of the whole app. Your music isn't touched, and the choice is remembered.
- **Neon** (default): deep indigo with cyan and magenta glow. **Frost**: light silver glass with a slate sidebar and pastel pads. **Hardware**: a navy metal box with glowing amber pads, an amber LCD display and rubber step buttons. **Ember**: dark with copper and orange glow and cyan touches. **Phosphor**: an old green-screen monitor with scanlines. **Street**: Eric's own skin, with rusted white metal and frosted glass over his graffiti-alley photo (and a sparkle on the grill). In Street, the eye button next to the palette fades the tools away so you can see the whole picture; click anywhere to bring them back.

### Serum 2
- **Sound Lab → Serum 2 → Download Serum 2 preset** writes a `.SerumPreset` with the oscillator levels, octave, unison, sub, noise, envelopes, filter, mono and distortion of your sound. Pick the wavetable shape in Serum. The file format is unofficial (community reverse-engineered), so if Serum ever refuses a file, use live control.
- **Live control over MIDI** (Chrome/Edge): send the sound's settings as MIDI CCs to Serum through a loopMIDI port. Use the Learn buttons with Serum's MIDI Learn once, then "Send this sound to Serum" or tick "Follow knob changes live".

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
| Delete | Delete selected notes |
| ↑ / ↓ | Transpose selected notes (Shift = an octave); in the drum grid, move to the drum above / below |
| ← / → | Nudge selected notes by the grid |
| Ctrl+D | Duplicate selected notes |
| Ctrl+A | Select all notes |
| Shift-drag | Select a box of notes without leaving Draw (piano roll) |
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
- Serum 2 file format research: [serum-preset-packager](https://github.com/KennethWussmann/serum-preset-packager) and [node-serum2-preset-packager](https://github.com/CharlesBT/node-serum2-preset-packager) (MIT; its Init preset is the template in `src/export/serum2-init.json`). Serum is a trademark of Xfer Records; this app is not affiliated with Xfer.

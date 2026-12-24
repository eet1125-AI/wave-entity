# WAVE ENTITY – Generative Music Studio (repo: wave-entity)

Eric Taylor's browser-based music idea lab for hip-hop, trap, dark and cinematic music. It generates melodies, chords, basslines and 808s, lets you edit them in a piano roll or step sequencer, designs synth sounds, and exports MIDI and WAV (mix or stems) into **Studio One 7**, Eric's DAW. Live at https://eet1125-ai.github.io/wave-entity/ and installable as a desktop app (PWA). `README.md` lists every feature. Update it in the same plain style when you add or change one.

## About Eric
- He produces music as a hobby. He isn't a programmer and often works from his phone through Claude. Explain changes in plain words: what he'll see and click.
- He wants answers first, no fluff, and to be told when an idea is wrong.
- MIDI has to land cleanly in Studio One: correct tempo, time signature, key, one track per layer, and 808 slides written as overlapping notes. WAV stems must all be the same length so they line up.

## Stack
- React 19 + TypeScript + Vite, Tone.js (audio), @tonejs/midi (MIDI read/write), Zustand (state, saved to localStorage), vite-plugin-pwa.
- `src/music/`: theory, melody generator, chords, 808 patterns, mutations, MIDI import (no audio; pure and unit-tested).
- `src/audio/`: engine, voices/instruments, 808 synth, patches, offline render, WAV writer.
- `src/export/midi.ts`: Type 1 Standard MIDI at 480 PPQ.
- `src/pages/`: one page per tool (MelodyRoulette, ChordExplorer, Lab808, DrumMachine, SoundLab, Mutation, Projects, Settings). `src/sections.ts` lists the tools and the build step each arrives in.
- The app name lives only in `src/config.ts` (the PWA manifest reads it too).
- Saved data lives in the browser (localStorage keys use `APP_SLUG`). Don't change storage keys or saved-data shapes without migrating old data, or his saved sounds and history disappear.

## Commands
```bash
npm ci
npm run dev     # http://localhost:5173
npm test        # vitest: generators, MIDI round-trip, mixing, step 2/3 features
npm run build   # tsc -b && vite build
npm run lint    # oxlint
```

## Build and release
- Every push to `main` runs `npm test` and `npm run build` with `BASE_PATH=/wave-entity/`, then force-pushes `dist/` to `gh-pages`. **A push to main goes live right away.** Run the tests and the build locally first.
- After pushing, check the "Deploy to GitHub Pages" run.

## Roadmap
- All four steps are done. Step 4 added: Structured melody mode (`src/music/structured.ts`), My Projects (IndexedDB in `src/state/projects.ts`, autosave in `src/state/autosave.ts`), mixer, song arrangement (`src/music/song.ts`, song mode in `src/state/session.ts`), Serum 2 export (`src/export/serum.ts`) with a Web MIDI CC fallback, and the neon theme (end of `src/index.css`).
- Undo is automatic: a store subscriber at the bottom of `src/state/store.ts` snapshots the music before each change (bursts merged). Don't push to `undoStack` by hand. Versions (`takes`) come from `addTake` calls after Generate/Variation and show in `components/VersionStrip.tsx`.
- Drum Machine: patterns in `src/music/drums.ts` (pure), synthesized kit in `src/audio/drums.ts` (all nodes built in the constructor so it works offline). The drum track is a PlaybackTrack with `drums` set; MIDI drum tracks use channel 10. Rolls: `roll` = hits per 16th (1,2,3,4,6), optional `ramp` (fade) per step; note repeat schedules on the Transport via `engine.drumAt`.
- MIDI keyboard input (Web MIDI): `src/audio/midiInput.ts` (access, devices, hot-plug), `src/music/midiIn.ts` (pure: message parsing, GM/pads drum map, velocity curves, record placement), `src/audio/liveRouter.ts` (sends notes to the current page's sound, sustain pedal, Rec keys recording into Melody/808), UI in `components/MidiPanel.tsx` (top-bar button + Settings). Settings in `settings.midiIn`. Pages can take the keys over: DrumMachine registers a pad handler, SoundLab a synth handler. Live notes use `nowLive()` (`Tone.immediate()`), never `Tone.now()` (that adds the 0.1 s look-ahead). Recording uses `engine.audibleBeats()` (subtracts look-ahead + output latency). MIDI notes can't unlock audio; any tap does (listener in `startLiveInput`).
- Recording: every Record button goes through `engine.record(countIn)` and reads positions with `engine.recordBeats()` (null = don't write; slightly early counts as beat 1). `engine.counting` is true during the count-in while `playing` is still false. Play/Stop buttons use `engine.toggle()` and `useRunning()`. Stop disarms recording. UI in `components/CountIn.tsx`, setting `settings.countIn`.
- Select tool: pure group edits in `src/music/noteGroup.ts` (notes) and `src/music/drumGroup.ts` (drum hits); state and keys in `components/useNoteSelection.ts` (piano roll + 808) and `components/useDrumSelection.ts`; buttons in `components/SelectionTools.tsx`.
- Skins: `src/themes.ts` lists them; `settings.theme` sets `data-theme` on `<html>` (an inline script in `index.html` applies it before load). Colors in `index.css` are tokens (`--a-rgb`, `--deep-rgb`, `--surf-rgb`, `--field`, `--well`…) set in the Neon `:root` block; each skin at the end of the file overrides them, plus a few `:where(html[data-theme='x'])` rules (`:where` keeps specificity low so `.cell.on` etc. still win). Street skin: `StreetBackdrop` (in `ThemePicker.tsx`) draws a blurred copy of Eric's mockup photo plus a sharp, feathered crop of his face (`street-face.webp`, mock-UI text blurred out) and a CSS glint on the grill at 75.3%/43.9%; if Eric sends the clean photo, swap the `street-*.webp` files. New CSS: use the tokens, not hardcoded colors, or it will look wrong in Frost (light).
- Gotchas: Tone's `.mute` is undone by a later `volume.rampTo`, so the engine skips scheduling muted tracks. PatchSynth nodes must use their own context (offline render). The `.SerumPreset` format is unofficial: header + CBOR + zstd raw blocks, built from an MIT Init template.

## Keep the code organized
- **Where things go:** `src/pages/` one file per tool, `src/components/` pieces used on more than one page, `src/music/` music logic with no sound and no screen code, `src/audio/` anything that makes sound, `src/state/` saved data, `src/export/` MIDI and Serum files.
- **Check before you write.** Search the code for an existing function, dialog, button or style before adding a new one, and reuse it. If the same thing exists twice, change both or merge them.
- **One job per file.** Aim for about 300 lines in new files. That's a guide, not a law: don't split a file just to hit a number.
- **Already-big files are listed below.** Put new features in a new file next to them instead of making them longer. Don't reorganize them unless Eric asks, or the change can't be made safely otherwise.
- **Cleanup is its own job.** Never mix it with a feature or a fix. Start from a commit that works, do one file or folder at a time on a branch, keep what the app does exactly the same, and check it before the next one.
- **Keep this file true.** If you move, add or rename a main file or folder, update this file in the same change.
- Changes to this file only: put `[skip ci]` in the commit or PR title so no new build goes out.
- Big files (lines, Dec 2026): `src/index.css` 1,029, `src/state/store.ts` 705, `src/pages/DrumMachine.tsx` 571, `src/music/chords.ts` 535, `src/music/melodyGenerator.ts` 526, `src/audio/patch.ts` 518. They are organized by topic and there is almost no duplicate code, so no cleanup is needed now.

## Credits and licensing
- Grand Piano samples: Salamander Grand Piano (CC BY 3.0). Keep the credit in the README.
- `src/export/serum2-init.json` comes from node-serum2-preset-packager (MIT). Keep that credit too.

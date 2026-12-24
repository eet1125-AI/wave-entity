import { useEffect } from 'react';
import { sessionLoopBeats, sessionParts } from './state/session';
import { type AppState, useStore } from './state/store';
import { engine } from './audio/engine';
import { Sidebar } from './components/Sidebar';
import { TransportBar } from './components/TransportBar';
import { Home } from './pages/Home';
import { MelodyRoulette } from './pages/MelodyRoulette';
import { ComingSoon } from './pages/ComingSoon';
import { Projects } from './pages/Projects';
import { DrumMachine } from './pages/DrumMachine';
import { saveNow, startAutosave } from './state/autosave';
import { Settings } from './pages/Settings';
import { ChordExplorer } from './pages/ChordExplorer';
import { Lab808 } from './pages/Lab808';
import { SoundLab } from './pages/SoundLab';
import { Mutation } from './pages/Mutation';
import { APP_NAME } from './config';
import { applyTheme } from './themes';
import { StreetBackdrop } from './components/ThemePicker';
import { CountInOverlay } from './components/CountIn';
import { startLiveInput } from './audio/liveRouter';

/** Keeps the shared audio engine in step with global state. */
function useEngineSync() {
  const bpm = useStore((s) => s.bpm);
  const masterDb = useStore((s) => s.masterDb);
  const metronome = useStore((s) => s.metronome);
  const timeSig = useStore((s) => s.timeSig);
  const lab808Sound = useStore((s) => s.lab808.sound);

  useEffect(() => engine.setBpm(bpm), [bpm]);
  useEffect(() => engine.setMasterVolume(masterDb), [masterDb]);
  useEffect(() => engine.setMetronome(metronome), [metronome]);
  useEffect(() => engine.setTimeSignature(timeSig), [timeSig]);

  // Every part of the session plays together on the shared transport; the mix toggles mute parts.
  // Rebuild playback only when the notes / instruments / mix change (not on 808 knob tweaks).
  useEffect(() => {
    const keyOf = (s: AppState) => [s.roulette.layers, s.roulette.lengthBeats, s.chords.progression, s.chords.rhythm, s.chords.bass, s.chords.voice, s.chords.bassVoice, s.chords.volumeDb, s.chords.bassVolumeDb, s.lab808.notes, s.lab808.lengthBeats, s.drums.pattern, s.drums.kit, s.drums.swing, s.drums.volumeDb, s.drums.rowDb, s.drums.rowMute, s.drums.rowSolo, s.mix, s.solo, s.song, s.songMode, s.mutation.listen, s.mutation.withSession, s.mutation.original, s.mutation.mutated, s.mutation.voice, s.soundLab.userPatches];
    const apply = (s: AppState) => {
      const parts = sessionParts(s);
      engine.setTracks(parts.map((p) => p.track), sessionLoopBeats(parts, s.roulette.lengthBeats));
    };
    apply(useStore.getState());
    let prev = keyOf(useStore.getState());
    return useStore.subscribe((s) => {
      const next = keyOf(s);
      if (next.some((v, i) => v !== prev[i])) {
        prev = next;
        apply(s);
      }
    });
  }, []);

  useEffect(() => engine.update808Sound('808', lab808Sound), [lab808Sound]);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing0 = el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      if (typing0 && !(mod && e.key.toLowerCase() === 's')) return;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const st = useStore.getState();
        if (st.project) saveNow();
        else st.setSection('projects');
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        void engine.toggle();
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) useStore.getState().redo();
        else useStore.getState().undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useStore.getState().redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export default function App() {
  const section = useStore((s) => s.section);
  useEngineSync();
  useShortcuts();
  useEffect(() => startLiveInput(), []);
  useEffect(() => {
    document.title = APP_NAME;
  }, []);
  useEffect(() => startAutosave(), []);
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => applyTheme(theme), [theme]);

  let page;
  switch (section) {
    case 'home':
      page = <Home />;
      break;
    case 'roulette':
      page = <MelodyRoulette />;
      break;
    case 'settings':
      page = <Settings />;
      break;
    case 'chords':
      page = <ChordExplorer />;
      break;
    case 'lab808':
      page = <Lab808 />;
      break;
    case 'soundlab':
      page = <SoundLab />;
      break;
    case 'mutation':
      page = <Mutation />;
      break;
    case 'projects':
      page = <Projects />;
      break;
    case 'drums':
      page = <DrumMachine />;
      break;
    default:
      page = <ComingSoon id={section} />;
  }

  return (
    <div className="app">
      <StreetBackdrop />
      <Sidebar />
      <div className="main">
        <TransportBar />
        <main className="content">{page}</main>
      </div>
      <CountInOverlay />
    </div>
  );
}

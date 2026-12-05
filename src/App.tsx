import { useEffect } from 'react';
import { useStore } from './state/store';
import { engine, type PlaybackTrack } from './audio/engine';
import { Sidebar } from './components/Sidebar';
import { TransportBar } from './components/TransportBar';
import { Home } from './pages/Home';
import { MelodyRoulette } from './pages/MelodyRoulette';
import { ComingSoon } from './pages/ComingSoon';
import { Settings } from './pages/Settings';
import { APP_NAME } from './config';

/** Keeps the shared audio engine in step with global state. */
function useEngineSync() {
  const bpm = useStore((s) => s.bpm);
  const masterDb = useStore((s) => s.masterDb);
  const metronome = useStore((s) => s.metronome);
  const timeSig = useStore((s) => s.timeSig);
  const layers = useStore((s) => s.roulette.layers);
  const lengthBeats = useStore((s) => s.roulette.lengthBeats);

  useEffect(() => engine.setBpm(bpm), [bpm]);
  useEffect(() => engine.setMasterVolume(masterDb), [masterDb]);
  useEffect(() => engine.setMetronome(metronome), [metronome]);
  useEffect(() => engine.setTimeSignature(timeSig), [timeSig]);

  // For step 1 the transport plays the Melody Roulette layers.
  // Later steps add chords, 808 and project tracks to this list.
  useEffect(() => {
    const tracks: PlaybackTrack[] = (Object.keys(layers) as (keyof typeof layers)[]).map((id) => ({
      id: `roulette-${id}`,
      notes: layers[id].notes,
      voice: layers[id].voice,
      volumeDb: layers[id].volumeDb,
      muted: layers[id].muted,
    }));
    engine.setTracks(tracks, lengthBeats);
  }, [layers, lengthBeats]);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (typing) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.code === 'Space') {
        e.preventDefault();
        if (engine.playing) engine.stop();
        else engine.play();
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
  useEffect(() => {
    document.title = APP_NAME;
  }, []);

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
    default:
      page = <ComingSoon id={section} />;
  }

  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <TransportBar />
        <main className="content">{page}</main>
      </div>
    </div>
  );
}

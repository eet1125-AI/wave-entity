import { useEffect, useMemo } from 'react';
import { chordsToNotes, progressionLength } from './music/chords';
import { useStore } from './state/store';
import { engine, type PlaybackTrack } from './audio/engine';
import { Sidebar } from './components/Sidebar';
import { TransportBar } from './components/TransportBar';
import { Home } from './pages/Home';
import { MelodyRoulette } from './pages/MelodyRoulette';
import { ComingSoon } from './pages/ComingSoon';
import { Settings } from './pages/Settings';
import { ChordExplorer } from './pages/ChordExplorer';
import { Lab808 } from './pages/Lab808';
import { APP_NAME } from './config';

/** Keeps the shared audio engine in step with global state. */
function useEngineSync() {
  const bpm = useStore((s) => s.bpm);
  const masterDb = useStore((s) => s.masterDb);
  const metronome = useStore((s) => s.metronome);
  const timeSig = useStore((s) => s.timeSig);
  const layers = useStore((s) => s.roulette.layers);
  const lengthBeats = useStore((s) => s.roulette.lengthBeats);
  const chords = useStore((s) => s.chords);
  const lab = useStore((s) => s.lab808);
  const mix = useStore((s) => s.mix);

  useEffect(() => engine.setBpm(bpm), [bpm]);
  useEffect(() => engine.setMasterVolume(masterDb), [masterDb]);
  useEffect(() => engine.setMetronome(metronome), [metronome]);
  useEffect(() => engine.setTimeSignature(timeSig), [timeSig]);

  // Every part of the session plays together on the shared transport; the mix toggles mute parts.
  const chordNotes = useMemo(() => chordsToNotes(chords.progression, chords.rhythm), [chords.progression, chords.rhythm]);
  const chordLen = progressionLength(chords.progression);

  useEffect(() => {
    const tracks: PlaybackTrack[] = (Object.keys(layers) as (keyof typeof layers)[]).map((id) => ({
      id: `roulette-${id}`,
      notes: layers[id].notes,
      voice: layers[id].voice,
      volumeDb: layers[id].volumeDb,
      muted: layers[id].muted || !mix.melody,
      lengthBeats,
    }));
    tracks.push({ id: 'chords', notes: chordNotes, voice: chords.voice, volumeDb: chords.volumeDb, muted: !mix.chords, lengthBeats: chordLen || 16 });
    tracks.push({ id: 'bass', notes: chords.bass, voice: chords.bassVoice, volumeDb: chords.bassVolumeDb, muted: !mix.bass, lengthBeats: chordLen || 16 });
    tracks.push({ id: '808', notes: lab.notes, voice: 'subBass', volumeDb: 0, muted: !mix.b808, lengthBeats: lab.lengthBeats, sound808: lab.sound });
    const lens = tracks.filter((t) => t.notes.length && !t.muted).map((t) => t.lengthBeats ?? 16);
    engine.setTracks(tracks, lens.length ? Math.max(...lens) : lengthBeats);
    // Sound tweaks are applied live below, so they are not dependencies here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, lengthBeats, chordNotes, chordLen, chords.bass, chords.voice, chords.bassVoice, chords.volumeDb, chords.bassVolumeDb, lab.notes, lab.lengthBeats, mix]);

  useEffect(() => engine.update808Sound('808', lab.sound), [lab.sound]);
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
    case 'chords':
      page = <ChordExplorer />;
      break;
    case 'lab808':
      page = <Lab808 />;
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

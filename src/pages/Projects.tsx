import { useCallback, useEffect, useState } from 'react';
import { projectData, useStore, type AppState, type SoloKey } from '../state/store';
import { deleteProject, getProject, listProjects, putProject, type ProjectMeta } from '../state/projects';
import { getSaveStatus, onSaveStatus, projectSummary, saveNow } from '../state/autosave';
import { sessionParts } from '../state/session';
import { SONG_PARTS, defaultSong, newSection, songLength, type SongSection, type SongPartKey } from '../music/song';
import { uid } from '../music/types';
import { getVoice, type VoiceId } from '../audio/voices';
import { downloadMidi, safeFileName, type MidiTrackSpec } from '../export/midi';
import { engine } from '../audio/engine';
import { Panel } from '../components/controls';
import { Icon } from '../components/Icons';
import { InstrumentSelect } from '../components/InstrumentPicker';
import { ConfirmButton } from '../components/ModuleBar';
import { ExportAudio } from '../components/ExportAudio';
import { usePlaying } from '../components/TransportBar';

const fmtTime = (beats: number, bpm: number) => {
  const sec = Math.round((beats * 60) / bpm);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

interface Row {
  key: SongPartKey;
  label: string;
  has: boolean;
  volume: number;
  muted: boolean;
  voice?: VoiceId;
  setVolume: (db: number) => void;
  toggleMute: () => void;
  setVoice?: (v: VoiceId) => void;
}

function useRows(): Row[] {
  const s = useStore();
  const L = s.roulette.layers;
  const layer = (l: 'main' | 'counter' | 'variation', key: SongPartKey, label: string): Row => ({
    key,
    label,
    has: L[l].notes.length > 0,
    volume: L[l].volumeDb,
    muted: L[l].muted || !s.mix.melody,
    voice: L[l].voice,
    setVolume: (volumeDb) => s.updateLayer(l, { volumeDb }),
    toggleMute: () => {
      // Melody's group switch also silences counter/answer, so un-muting turns the group back on.
      if (!s.mix.melody) {
        s.setMix({ melody: true });
        s.updateLayer(l, { muted: false });
      } else s.updateLayer(l, { muted: !L[l].muted });
    },
    setVoice: (voice) => s.updateLayer(l, { voice }),
  });
  return [
    layer('main', 'melody', 'Melody'),
    layer('counter', 'counter', 'Counter'),
    layer('variation', 'answer', 'Answer'),
    {
      key: 'chords',
      label: 'Chords',
      has: s.chords.progression.length > 0,
      volume: s.chords.volumeDb,
      muted: !s.mix.chords,
      voice: s.chords.voice,
      setVolume: (volumeDb) => s.setChords({ volumeDb }),
      toggleMute: () => s.setMix({ chords: !s.mix.chords }),
      setVoice: (voice) => s.setChords({ voice }),
    },
    {
      key: 'bass',
      label: 'Bass',
      has: s.chords.bass.length > 0,
      volume: s.chords.bassVolumeDb,
      muted: !s.mix.bass,
      voice: s.chords.bassVoice,
      setVolume: (bassVolumeDb) => s.setChords({ bassVolumeDb }),
      toggleMute: () => s.setMix({ bass: !s.mix.bass }),
      setVoice: (bassVoice) => s.setChords({ bassVoice }),
    },
    {
      key: 'b808',
      label: '808',
      has: s.lab808.notes.length > 0,
      volume: s.lab808.sound.volume,
      muted: !s.mix.b808,
      setVolume: (volume) => s.set808Sound({ volume }),
      toggleMute: () => s.setMix({ b808: !s.mix.b808 }),
    },
    {
      key: 'drums',
      label: 'Drums',
      has: Object.values(s.drums.pattern.vel).some((r) => r.some((v) => v > 0)),
      volume: s.drums.volumeDb,
      muted: !s.mix.drums,
      setVolume: (volumeDb) => s.setDrums({ volumeDb }),
      toggleMute: () => s.setMix({ drums: !s.mix.drums }),
    },
  ];
}

function songMidiTracks(st: AppState): MidiTrackSpec[] {
  const parts = sessionParts({ ...st, songMode: true, solo: [], mutation: { ...st.mutation, listen: 'off' } });
  const voiceOf: Record<string, VoiceId | undefined> = {
    melody: st.roulette.layers.main.voice,
    counter: st.roulette.layers.counter.voice,
    answer: st.roulette.layers.variation.voice,
    chords: st.chords.voice,
    bass: st.chords.bassVoice,
  };
  return parts
    .filter((p) => p.track.notes.length)
    .map((p) => ({
      name: p.label,
      notes: p.track.notes,
      program: p.key === 'drums' ? 0 : p.key === 'b808' || p.key === 'bass' ? 38 : getVoice(voiceOf[p.key] ?? 'grandPiano').gmProgram,
      legatoSlides: p.key === 'b808',
      drums: p.key === 'drums',
    }));
}

export function Projects() {
  const s = useStore();
  const playing = usePlaying();
  const rows = useRows();
  const [list, setList] = useState<ProjectMeta[]>([]);
  const [status, setStatusState] = useState(getSaveStatus());
  const [nameDraft, setNameDraft] = useState(s.project?.name ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const refresh = useCallback(() => listProjects().then(setList).catch(() => setMsg('Your browser blocked local storage for projects.')), []);
  useEffect(() => {
    refresh();
    return onSaveStatus(() => {
      setStatusState(getSaveStatus());
      refresh();
    });
  }, [refresh]);
  useEffect(() => setNameDraft(s.project?.name ?? ''), [s.project?.name]);
  const flash = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(null), 2600);
  };

  const parts = sessionParts({ ...s, songMode: false, solo: [] });
  const loop = Math.max(1, ...parts.filter((p) => p.track.notes.length).map((p) => p.track.lengthBeats ?? 16));
  const bpb = s.timeSig[0] * (4 / s.timeSig[1]);
  const total = songLength(s.song, loop);

  const saveAsNew = async (name?: string) => {
    const id = uid('proj');
    const nm = name ?? `Project ${list.length + 1}`;
    const st = useStore.getState();
    await putProject({ id, name: nm, createdAt: Date.now(), updatedAt: Date.now(), summary: projectSummary(st), data: projectData(st) });
    s.setProject({ id, name: nm });
    await refresh();
    flash(`Saved as “${nm}”. Changes now save automatically.`);
  };
  const open = async (id: string) => {
    const rec = await getProject(id);
    if (!rec) return;
    engine.stop();
    s.loadProjectData(rec.data as never);
    s.setProject({ id: rec.id, name: rec.name });
    flash(`Opened “${rec.name}”.`);
  };
  const duplicate = async (id: string) => {
    const rec = await getProject(id);
    if (!rec) return;
    const copy = { ...rec, id: uid('proj'), name: `${rec.name} copy`, createdAt: Date.now(), updatedAt: Date.now() };
    await putProject(copy);
    await refresh();
    flash(`Made “${copy.name}”.`);
  };
  const rename = async (id: string, name: string) => {
    const nm = name.trim();
    if (!nm) return;
    const rec = await getProject(id);
    if (!rec) return;
    await putProject({ ...rec, name: nm, updatedAt: Date.now() });
    if (s.project?.id === id) s.setProject({ id, name: nm });
    await refresh();
  };
  const remove = async (id: string) => {
    await deleteProject(id);
    if (s.project?.id === id) s.setProject(null);
    await refresh();
  };

  const setSec = (i: number, patch: Partial<SongSection>) => s.setSong(s.song.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= s.song.length) return;
    const next = [...s.song];
    [next[i], next[j]] = [next[j], next[i]];
    s.setSong(next);
  };
  const playSong = async () => {
    if (s.songMode && playing) return engine.stop();
    engine.stop();
    s.setSongMode(true);
    await engine.play();
  };

  return (
    <div className="page projects">
      <div className="page-head">
        <div>
          <h1>My Projects</h1>
          <p className="sub">
            {s.project ? (
              <>
                Open: <b>{s.project.name}</b> · {status === 'saving' ? 'saving…' : status === 'error' ? 'could not save' : 'all changes saved'}
              </>
            ) : (
              'This session is not saved yet'
            )}
          </p>
        </div>
        <div className="head-actions">
          {s.project ? (
            <button className="btn lg" onClick={() => saveNow().then(() => flash('Saved.'))}>
              Save now
            </button>
          ) : (
            <button className="btn primary lg" onClick={() => saveAsNew()}>
              <Icon.folder /> Save as project
            </button>
          )}
          {s.project && (
            <button className="btn lg" onClick={() => saveAsNew(`${s.project!.name} copy`)}>
              Save a copy
            </button>
          )}
          <ConfirmButton
            className="btn lg ghost"
            label="New blank project"
            confirmLabel="Click again to start over"
            title={s.project ? 'Your open project is already saved' : 'This session is not saved: click twice to start over'}
            onConfirm={() => {
              engine.stop();
              s.newSession();
              flash('Started a blank session. Press “Save as project” to keep it.');
            }}
          />
        </div>
      </div>

      <div className="projects-grid">
        <div className="proj-main">
          {s.project && (
            <Panel title="Project name">
              <div className="inline-row">
                <input className="text-in" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} onBlur={() => rename(s.project!.id, nameDraft)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="Project name" />
              </div>
            </Panel>
          )}

          <Panel title="Mixer" className="mixer-panel">
            <div className="mixer">
              {rows.map((r) => {
                const soloed = s.solo.includes(r.key as SoloKey);
                return (
                  <div key={r.key} className={`mix-row ${r.has ? '' : 'empty'} ${r.muted || (s.solo.length && !soloed) ? 'silent' : ''}`}>
                    <span className={`chip-dot k-${r.key}`} />
                    <span className="mix-name">{r.label}</span>
                    {r.voice && r.setVoice ? <InstrumentSelect value={r.voice} onChange={r.setVoice} /> : <span className="fine mix-voice">{r.key === 'drums' ? 'Drum Machine kit' : '808 Lab sound'}</span>}
                    <input
                      type="range"
                      className="mix-vol"
                      min={-30}
                      max={6}
                      step={0.5}
                      value={r.volume}
                      style={{ ['--pct' as string]: `${((r.volume + 30) / 36) * 100}%` }}
                      onChange={(e) => r.setVolume(Number(e.target.value))}
                      aria-label={`${r.label} volume`}
                    />
                    <span className="mix-db">{r.volume > 0 ? '+' : ''}{r.volume.toFixed(1)} dB</span>
                    <button className={`mb-btn mute ${r.muted ? 'on' : ''}`} onClick={r.toggleMute} aria-pressed={r.muted}>
                      {r.muted ? 'Muted' : 'Mute'}
                    </button>
                    <button className={`mb-btn solo ${soloed ? 'on' : ''}`} onClick={() => s.toggleSolo(r.key as SoloKey)} aria-pressed={soloed}>
                      Solo
                    </button>
                    {!r.has && <span className="fine">empty</span>}
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel title="Song arrangement" className="song-panel">
            <p className="fine">
              Each section plays your loop ({loop / bpb} bar{loop / bpb === 1 ? '' : 's'}) a number of times with the parts you switch on. Song: {total / bpb} bars · {fmtTime(total, s.bpm)}.
            </p>
            <div className="song-sections">
              {s.song.map((sec, i) => (
                <div key={sec.id} className="song-sec">
                  <div className="song-sec-head">
                    <input className="text-in sm" value={sec.name} onChange={(e) => setSec(i, { name: e.target.value })} aria-label="Section name" />
                    <select value={sec.repeats} onChange={(e) => setSec(i, { repeats: Number(e.target.value) })} aria-label="Repeats">
                      {[1, 2, 3, 4, 6, 8].map((n) => (
                        <option key={n} value={n}>
                          ×{n} ({(n * loop) / bpb} bars)
                        </option>
                      ))}
                    </select>
                    <span className="mb-spacer" />
                    <button className="mini" onClick={() => move(i, -1)} disabled={i === 0} title="Move earlier">
                      ↑
                    </button>
                    <button className="mini" onClick={() => move(i, 1)} disabled={i === s.song.length - 1} title="Move later">
                      ↓
                    </button>
                    <button className="mini" onClick={() => s.setSong([...s.song.slice(0, i + 1), { ...sec, id: uid('sec') }, ...s.song.slice(i + 1)])} title="Duplicate section">
                      ⧉
                    </button>
                    <button className="mini" onClick={() => s.setSong(s.song.filter((_, j) => j !== i))} disabled={s.song.length === 1} title="Delete section">
                      ✕
                    </button>
                  </div>
                  <div className="song-chips">
                    {SONG_PARTS.map((p) => (
                      <button key={p.key} className={`part-chip k-${p.key} ${sec.parts[p.key] ? 'on' : ''}`} onClick={() => setSec(i, { parts: { ...sec.parts, [p.key]: !sec.parts[p.key] } })} aria-pressed={sec.parts[p.key]}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="inline-row wrap">
              <button className="btn" onClick={() => s.setSong([...s.song, newSection(`Section ${s.song.length + 1}`)])}>
                + Add section
              </button>
              <ConfirmButton className="btn ghost" label="Reset to default" confirmLabel="Click again to reset" onConfirm={() => s.setSong(defaultSong())} />
            </div>
            <div className="song-actions">
              <button className={`btn primary ${s.songMode && playing ? 'on' : ''}`} onClick={playSong}>
                {s.songMode && playing ? <Icon.stop /> : <Icon.play />} {s.songMode && playing ? 'Stop song' : 'Play whole song'}
              </button>
              <label className="check">
                <input type="checkbox" checked={s.songMode} onChange={(e) => s.setSongMode(e.target.checked)} /> Song mode (transport plays the arrangement)
              </label>
              <button
                className="btn"
                onClick={() => {
                  const st = useStore.getState();
                  const tracks = songMidiTracks(st);
                  if (!tracks.length) return flash('Nothing to export yet.');
                  downloadMidi(tracks, { bpm: st.bpm, timeSignature: st.timeSig, root: st.root, scaleId: st.scaleId }, `${safeFileName(st.project?.name ?? st.settings.midiFilePrefix)}_song`);
                }}
              >
                <Icon.download /> Song MIDI (all tracks)
              </button>
              <ExportAudio song label="Song WAV (mix / stems)" className="btn" />
            </div>
          </Panel>
        </div>

        <Panel title={`Saved projects (${list.length})`} className="proj-list-panel">
          {list.length === 0 && <p className="fine">No projects yet. Press “Save as project” to keep what you are working on.</p>}
          <div className="proj-list">
            {list.map((p) => (
              <div key={p.id} className={`proj-card ${s.project?.id === p.id ? 'current' : ''}`}>
                <div className="proj-info">
                  <strong>{p.name}</strong>
                  <span className="fine">{p.summary}</span>
                  <span className="fine">Edited {new Date(p.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                </div>
                <div className="proj-actions">
                  {s.project?.id === p.id ? (
                    <span className="badge-open">Open</span>
                  ) : (
                    <button className="btn sm primary" onClick={() => open(p.id)}>
                      Open
                    </button>
                  )}
                  <button
                    className="btn sm ghost"
                    onClick={() => {
                      const nm = window.prompt('Rename project', p.name);
                      if (nm) rename(p.id, nm);
                    }}
                  >
                    Rename
                  </button>
                  <button className="btn sm ghost" onClick={() => duplicate(p.id)}>
                    Duplicate
                  </button>
                  <ConfirmButton className="btn sm ghost danger" label="Delete" confirmLabel="Click again to delete" onConfirm={() => remove(p.id)} />
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}

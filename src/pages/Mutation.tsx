import { ConfirmButton } from '../components/ModuleBar';
import { useMemo, useRef, useState } from 'react';
import { type LayerId, useStore } from '../state/store';
import { MUTATIONS, type MutationId, mutate } from '../music/mutate';
import { parseMidiFile, type ImportedTrack } from '../music/midiImport';
import { NOTE_NAMES, getScale, keyLabel } from '../music/theory';
import { cloneNotes, type Note } from '../music/types';
import { PianoRoll } from '../components/PianoRoll';
import { Panel, Slider } from '../components/controls';
import { Icon } from '../components/Icons';
import { InstrumentSelect } from '../components/InstrumentPicker';
import { engine } from '../audio/engine';
import { getVoice } from '../audio/voices';
import { downloadMidi } from '../export/midi';
import { Rng } from '../lib/random';

const GROUPS = ['Transform', 'Rhythm', 'Character'] as const;

export function Mutation() {
  const s = useStore();
  const { mutation: m, root, scaleId, bpm, timeSig, roulette, shared, settings } = s;
  const bpb = timeSig[0] * (4 / timeSig[1]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [imported, setImported] = useState<{ name: string; tracks: ImportedTrack[] } | null>(null);
  const [showGhost, setShowGhost] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };
  const hasSource = m.original.length > 0;

  const loadSource = (notes: Note[], lengthBeats: number, source: string) => {
    if (!notes.length) return flash('That one is empty.');
    const orig = cloneNotes(notes);
    s.setMutation({
      original: orig,
      originalLength: lengthBeats,
      mutated: cloneNotes(orig),
      mutatedLength: lengthBeats,
      source,
      steps: [],
      history: [],
    });
    flash(`Loaded ${notes.length} notes from ${source}. The original is locked; mutations go to version B.`);
  };

  const apply = (id: MutationId) => {
    if (!hasSource) return flash('Load a melody first.');
    const def = MUTATIONS.find((x) => x.id === id)!;
    const res = mutate(m.mutated, id, { root, scaleId, lengthBeats: m.mutatedLength, intensity: m.intensity });
    if (!res.notes.length) return flash('That left no notes. Try a lower intensity.');
    s.setMutation({
      history: [...m.history, { notes: m.mutated, lengthBeats: m.mutatedLength, steps: m.steps }].slice(-50),
      mutated: res.notes,
      mutatedLength: Math.min(64, res.lengthBeats),
      steps: [...m.steps, `${def.label}${['reverse', 'octaveUp', 'octaveDown', 'duplicate'].includes(id) ? '' : ` ${Math.round(m.intensity * 100)}%`}`],
      listen: m.listen === 'off' ? 'off' : 'B',
    });
  };

  const surprise = () => {
    if (!hasSource) return flash('Load a melody first.');
    const rng = new Rng();
    const pool: MutationId[] = ['reverse', 'invert', 'rhythm', 'rhythmicVariation', 'darker', 'aggressive', 'melodic', 'complex', 'random', 'simplify'];
    let notes = m.mutated;
    let len = m.mutatedLength;
    const used: string[] = [];
    for (let i = 0; i < rng.int(2, 3); i++) {
      const id = rng.pick(pool);
      const res = mutate(notes, id, { root, scaleId, lengthBeats: len, intensity: m.intensity, seed: rng.int(1, 1e9) });
      if (res.notes.length) {
        notes = res.notes;
        len = res.lengthBeats;
        used.push(MUTATIONS.find((x) => x.id === id)!.label);
      }
    }
    s.setMutation({ history: [...m.history, { notes: m.mutated, lengthBeats: m.mutatedLength, steps: m.steps }].slice(-50), mutated: notes, mutatedLength: len, steps: [...m.steps, `Surprise (${used.join(' + ')})`] });
  };

  const undo = () => {
    const prev = m.history[m.history.length - 1];
    if (!prev) return;
    s.setMutation({ mutated: prev.notes, mutatedLength: prev.lengthBeats, steps: prev.steps, history: m.history.slice(0, -1) });
  };

  const reset = () => s.setMutation({ history: [...m.history, { notes: m.mutated, lengthBeats: m.mutatedLength, steps: m.steps }], mutated: cloneNotes(m.original), mutatedLength: m.originalLength, steps: [] });

  const listen = async (which: 'A' | 'B') => {
    if (!hasSource) return;
    s.setMutation({ listen: which });
    if (!engine.playing) await engine.play();
  };
  const stopListening = () => {
    s.setMutation({ listen: 'off' });
    engine.stop();
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const parsed = parseMidiFile(await f.arrayBuffer(), bpb);
      if (!parsed.tracks.length) return flash('No melodic notes found in that file.');
      if (parsed.tracks.length === 1) {
        const t = parsed.tracks[0];
        loadSource(t.notes, Math.min(64, t.lengthBeats), `${f.name}`);
        setImported(null);
      } else setImported({ name: f.name, tracks: parsed.tracks });
    } catch (err) {
      console.error(err);
      flash("Couldn't read that file. Is it a .mid file?");
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const sendToRoulette = (layer: LayerId) => {
    if (!m.mutated.length) return;
    s.commitNotes(layer, cloneNotes(m.mutated), m.mutatedLength);
    s.setParams({ bars: Math.max(1, Math.round(m.mutatedLength / bpb)) });
    flash(`Sent to Melody Roulette (${layer === 'main' ? 'Melody' : layer === 'counter' ? 'Counter' : 'Answer'} layer).`);
  };

  const keep = () => {
    s.setMutation({ original: cloneNotes(m.mutated), originalLength: m.mutatedLength, source: `${m.source} (mutated)`, steps: [], history: [] });
    flash('Version B is now the new original.');
  };

  const exportOpts = { bpm, timeSignature: timeSig, root, scaleId };
  const baseName = `${settings.midiFilePrefix}_mutation_${NOTE_NAMES[root]}${getScale(scaleId).minor ? 'm' : ''}_${bpm}bpm`;
  const program = getVoice(m.voice).gmProgram;

  const ghostA = useMemo(() => (showGhost && hasSource ? [{ notes: m.original, color: 'rgba(255, 255, 255, 0.35)' }] : []), [showGhost, hasSource, m.original]);

  const rouletteSources: { id: LayerId; label: string }[] = [
    { id: 'main', label: 'Melody' },
    { id: 'counter', label: 'Counter' },
    { id: 'variation', label: 'Answer' },
  ];

  return (
    <div className="page mutation">
      <div className="page-head">
        <div>
          <h1>Melody Mutation</h1>
          <p className="sub">
            {hasSource ? `${m.source} · ${m.original.length} notes · ${keyLabel(root, scaleId)}` : 'Load a melody to start mutating it'}
          </p>
        </div>
        <div className="head-actions ab">
          <button className={`btn lg ab-btn ${m.listen === 'A' ? 'on-a' : ''}`} onClick={() => listen('A')} disabled={!hasSource}>
            <Icon.play /> A · Original
          </button>
          <button className={`btn lg ab-btn ${m.listen === 'B' ? 'on-b' : ''}`} onClick={() => listen('B')} disabled={!hasSource}>
            <Icon.play /> B · Mutated
          </button>
          <button className="btn lg ghost" onClick={stopListening} disabled={m.listen === 'off'}>
            <Icon.stop /> Stop
          </button>
          <ConfirmButton
            className="btn lg ghost danger"
            label="Clear all"
            disabled={!hasSource}
            title="Remove the original and the mutation"
            onConfirm={() => {
              if (m.listen !== 'off') engine.stop();
              s.setMutation({ listen: 'off', original: [], mutated: [], steps: [], history: [], source: '' });
            }}
          />
        </div>
      </div>

      <div className="roulette-grid">
        <div className="side-col">
          <Panel title="Source">
            <p className="fine">Load from Melody Roulette:</p>
            <div className="btn-row">
              {rouletteSources.map((r) => (
                <button key={r.id} className="btn sm" disabled={!roulette.layers[r.id].notes.length} onClick={() => loadSource(roulette.layers[r.id].notes, roulette.lengthBeats, `Roulette ${r.label}`)}>
                  {r.label}
                </button>
              ))}
            </div>
            {shared.melody && (
              <div className="btn-row">
                <button className="btn sm primary" onClick={() => loadSource(shared.melody!, shared.lengthBeats, `Sent from ${shared.from}`)}>
                  <Icon.send /> Load the melody you sent ({shared.melody.length} notes)
                </button>
              </div>
            )}
            <p className="fine">Or import a MIDI file:</p>
            <input ref={fileRef} type="file" accept=".mid,.midi,audio/midi" style={{ display: 'none' }} onChange={(e) => onFile(e.target.files?.[0])} />
            <button className="btn" onClick={() => fileRef.current?.click()}>
              Import MIDI…
            </button>
            {imported && (
              <div className="import-pick">
                <p className="fine">{imported.name} has {imported.tracks.length} tracks. Pick one:</p>
                {imported.tracks.map((t, i) => (
                  <button key={i} className="btn sm ghost" onClick={() => { loadSource(t.notes, Math.min(64, t.lengthBeats), `${imported.name} · ${t.name}`); setImported(null); }}>
                    {t.name} · {t.notes.length} notes
                  </button>
                ))}
              </div>
            )}
            <div className="ctl" style={{ marginTop: 14 }}>
              <span className="ctl-label">Preview instrument</span>
              <InstrumentSelect value={m.voice} onChange={(voice) => s.setMutation({ voice })} />
            </div>
            <label className="check">
              <input type="checkbox" checked={m.withSession} onChange={(e) => s.setMutation({ withSession: e.target.checked })} />
              Compare with the rest of the session playing
            </label>
          </Panel>

          <Panel title="Mutate">
            <Slider label="Mutation intensity" value={m.intensity} min={0} max={1} onChange={(intensity) => s.setMutation({ intensity })} format={(v) => `${Math.round(v * 100)}%`} />
            {GROUPS.map((g) => (
              <div key={g} className="mut-group">
                <small>{g}</small>
                <div className="mut-btns">
                  {MUTATIONS.filter((x) => x.group === g).map((x) => (
                    <button key={x.id} className="btn sm" onClick={() => apply(x.id)} disabled={!hasSource} title={x.hint}>
                      {x.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="btn-row">
              <button className="btn surprise" onClick={surprise} disabled={!hasSource}>
                <Icon.spark /> Surprise mutation
              </button>
            </div>
            <div className="btn-row">
              <button className="btn ghost sm" onClick={undo} disabled={!m.history.length}>
                <Icon.undo /> Undo
              </button>
              <button className="btn ghost sm" onClick={reset} disabled={!hasSource}>
                Back to original
              </button>
            </div>
          </Panel>
        </div>

        <div className="editor-col">
          <Panel
            title="B · Mutated (editable)"
            className="layers-panel"
            actions={
              <label className="check inline-check">
                <input type="checkbox" checked={showGhost} onChange={(e) => setShowGhost(e.target.checked)} />
                Show original as outline
              </label>
            }
          >
            {m.steps.length > 0 && (
              <p className="recipe">
                Recipe: {m.steps.map((st, i) => (
                  <span key={i}>{st}</span>
                ))}
              </p>
            )}
            <PianoRoll
              notes={m.mutated}
              ghosts={ghostA}
              lengthBeats={m.mutatedLength}
              beatsPerBar={bpb}
              grid={0.25}
              root={root}
              scaleId={scaleId}
              color="var(--accent-3)"
              showNoteNames={settings.showNoteNames}
              defaultVelocity={settings.defaultVelocity}
              onCommit={(notes) => s.setMutation({ history: [...m.history, { notes: m.mutated, lengthBeats: m.mutatedLength, steps: m.steps }].slice(-50), mutated: notes })}
              onPreview={(p) => engine.previewNote('preview-mutation', m.voice, p, 0.3)}
              maxHeight={380}
            />
            {!hasSource && <div className="empty-hint">Load a melody from the left, or import a MIDI file.</div>}
          </Panel>

          <Panel title="A · Original (locked)">
            <PianoRoll
              notes={m.original}
              lengthBeats={Math.max(m.originalLength, bpb)}
              beatsPerBar={bpb}
              grid={0.25}
              root={root}
              scaleId={scaleId}
              color="rgba(230, 233, 238, 0.85)"
              showNoteNames={settings.showNoteNames}
              onCommit={() => {}}
              onPreview={(p) => engine.previewNote('preview-mutation', m.voice, p, 0.3)}
              readOnly
              maxHeight={200}
            />
          </Panel>

          <div className="bottom-row">
            <Panel title="Use the result">
              <div className="btn-row">
                <button className="btn primary" onClick={() => sendToRoulette('main')} disabled={!m.mutated.length}>
                  <Icon.send /> B → Roulette Melody
                </button>
                <button className="btn" onClick={() => sendToRoulette('variation')} disabled={!m.mutated.length}>
                  B → Roulette Answer
                </button>
                <button className="btn ghost" onClick={keep} disabled={!m.mutated.length}>
                  Make B the new original
                </button>
              </div>
            </Panel>
            <Panel title="Export MIDI">
              <div className="btn-row">
                <button className="btn" disabled={!hasSource} onClick={() => downloadMidi([{ name: 'Original', notes: m.original, program }], exportOpts, `${baseName}_A_original`)}>
                  <Icon.download /> A
                </button>
                <button className="btn" disabled={!m.mutated.length} onClick={() => downloadMidi([{ name: 'Mutated', notes: m.mutated, program }], exportOpts, `${baseName}_B_mutated`)}>
                  <Icon.download /> B
                </button>
                <button
                  className="btn primary"
                  disabled={!hasSource}
                  onClick={() =>
                    downloadMidi(
                      [
                        { name: 'A Original', notes: m.original, program },
                        { name: 'B Mutated', notes: m.mutated, program },
                      ],
                      exportOpts,
                      `${baseName}_A_and_B`,
                    )
                  }
                >
                  <Icon.download /> A + B (two tracks)
                </button>
              </div>
            </Panel>
          </div>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

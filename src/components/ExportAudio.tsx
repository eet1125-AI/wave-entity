import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../state/store';
import { sessionLoopBeats, sessionParts } from '../state/session';
import { renderTracks, wavBytes } from '../audio/render';
import { downloadBytes } from '../export/midi';
import { NOTE_NAMES, getScale } from '../music/theory';
import { Icon } from './Icons';
import { BIT_DEPTHS, SAMPLE_RATES } from '../pages/SoundLab';

type What = 'mix' | 'parts' | 'both';

/** Top-bar "WAV" button: bounce the full mix and/or each part as separate WAV files. */
export function ExportAudio({ song = false, label = 'WAV', className = 'btn ghost sm wav-btn' }: { song?: boolean; label?: string; className?: string } = {}) {
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState<What>('mix');
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const opts = useStore((s) => s.audioExport);
  const setOpts = useStore((s) => s.setAudioExport);

  const run = async () => {
    const st = useStore.getState();
    const songMode = song || st.songMode;
    const parts = sessionParts({ ...st, songMode, mutation: { ...st.mutation, listen: 'off' } });
    const loop = sessionLoopBeats(parts, st.roulette.lengthBeats);
    const base = `${st.project ? st.project.name.replace(/[^a-z0-9#\-_ ]/gi, '').trim().replace(/\s+/g, '_') : st.settings.midiFilePrefix}${songMode ? '_song' : ''}_${NOTE_NAMES[st.root]}${getScale(st.scaleId).minor ? 'm' : ''}_${st.bpm}bpm`;
    const ro = { bpm: st.bpm, sampleRate: opts.sampleRate, repeats: songMode ? 1 : opts.repeats, tail: opts.tail ? 4 : 0, normalize: opts.normalize, trim: what === 'mix' };
    const suffix = `${opts.sampleRate / 1000}k_${opts.bitDepth}bit`;
    const audible = parts.filter((p) => p.track.notes.length && !p.track.muted);
    if (!audible.length) {
      setDone('Nothing to export: every part is empty or muted.');
      return;
    }
    setDone(null);
    let files = 0;
    try {
      if (what !== 'parts') {
        setBusy('Rendering full mix…');
        const ch = await renderTracks(parts.map((p) => p.track), loop, ro);
        downloadBytes(wavBytes(ch, opts.sampleRate, opts.bitDepth), `${base}_mix_${suffix}.wav`, 'audio/wav');
        files++;
      }
      if (what !== 'mix') {
        for (const p of audible) {
          setBusy(`Rendering ${p.label}…`);
          // Each part on its own, same length as the mix so they line up in the DAW.
          const ch = await renderTracks([{ ...p.track, muted: false }], loop, { ...ro, normalize: false });
          downloadBytes(wavBytes(ch, opts.sampleRate, opts.bitDepth), `${base}_${p.label.replace(/\s+/g, '')}_${suffix}.wav`, 'audio/wav');
          files++;
          await new Promise((r) => setTimeout(r, 400));
        }
      }
      setDone(`Saved ${files} WAV file${files > 1 ? 's' : ''} to your Downloads.`);
    } catch (err) {
      console.error(err);
      setDone('Rendering failed. Try fewer loops or a lower sample rate.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <button className={className} onClick={() => setOpen(true)} title={song ? 'Export the whole song as WAV' : 'Export audio (WAV)'}>
        <Icon.download /> {label}
      </button>
      {open &&
        createPortal(
        <div className="modal-back" onClick={() => !busy && setOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{song || useStore.getState().songMode ? 'Export song audio' : 'Export audio'}</h2>
            {(song || useStore.getState().songMode) && <p className="fine">Renders the whole song arrangement from My Projects, once from start to end.</p>}
            <p className="fine">Renders the parts that are switched on in the top bar (MEL / CHD / BASS / 808), faster than real time.</p>
            <div className="seg wide">
              {(
                [
                  ['mix', 'Full mix'],
                  ['parts', 'Each part (stems)'],
                  ['both', 'Mix + stems'],
                ] as const
              ).map(([v, l]) => (
                <button key={v} className={what === v ? 'on' : ''} onClick={() => setWhat(v)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="modal-grid">
              <label className="ctl select">
                <span className="ctl-label">Sample rate</span>
                <select value={opts.sampleRate} onChange={(e) => setOpts({ sampleRate: Number(e.target.value) })}>
                  {SAMPLE_RATES.map((r) => (
                    <option key={r} value={r}>
                      {(r / 1000).toFixed(1)} kHz
                    </option>
                  ))}
                </select>
              </label>
              <label className="ctl select">
                <span className="ctl-label">Bit depth</span>
                <select value={opts.bitDepth} onChange={(e) => setOpts({ bitDepth: Number(e.target.value) as 16 | 24 | 32 })}>
                  {BIT_DEPTHS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ctl select">
                <span className="ctl-label">Loop repeats</span>
                <select value={opts.repeats} onChange={(e) => setOpts({ repeats: Number(e.target.value) })}>
                  {[1, 2, 4, 8].map((r) => (
                    <option key={r} value={r}>
                      {r}×
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="check">
              <input type="checkbox" checked={opts.tail} onChange={(e) => setOpts({ tail: e.target.checked })} />
              Let reverb and release ring out (untick for an exact-length, seamless loop)
            </label>
            <label className="check">
              <input type="checkbox" checked={opts.normalize} onChange={(e) => setOpts({ normalize: e.target.checked })} />
              Normalize the mix to −0.3 dB (stems keep their relative levels)
            </label>
            {done && <p className="fine done">{done}</p>}
            <div className="btn-row end">
              <button className="btn ghost" onClick={() => setOpen(false)} disabled={!!busy}>
                Close
              </button>
              <button className="btn primary" onClick={run} disabled={!!busy}>
                <Icon.download /> {busy ?? 'Export WAV'}
              </button>
            </div>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}

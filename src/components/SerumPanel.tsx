import { useEffect, useRef, useState } from 'react';
import type { SynthPatch } from '../audio/patch';
import { buildSerumPreset, ccValue, SERUM_CC_MAP } from '../export/serum';
import { downloadBytes, safeFileName } from '../export/midi';
import { Panel } from './controls';
import { Icon } from './Icons';

type Out = { id: string; name: string; send: (data: number[]) => void };

/** Serum 2: download a .SerumPreset, or drive Serum live over MIDI CC (loopMIDI on Windows). */
export function SerumPanel({ patch }: { patch: SynthPatch }) {
  const [outs, setOuts] = useState<Out[]>([]);
  const [outId, setOutId] = useState('');
  const [channel, setChannel] = useState(1);
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState('');
  const [showMap, setShowMap] = useState(false);
  const last = useRef<Record<number, number>>({});
  const midiOk = typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;

  const connect = async () => {
    try {
      const access = await navigator.requestMIDIAccess();
      const list = () =>
        setOuts(
          [...access.outputs.values()].map((o) => ({ id: o.id, name: o.name ?? 'MIDI out', send: (d: number[]) => o.send(d) })),
        );
      list();
      access.onstatechange = list;
      setStatus(access.outputs.size ? '' : 'No MIDI outputs found. Start loopMIDI and create a port, then press Connect again.');
    } catch {
      setStatus('The browser blocked MIDI access. Use Chrome or Edge and allow MIDI when asked.');
    }
  };
  useEffect(() => {
    if (!outId && outs.length) setOutId(outs.find((o) => /loop|serum|virtual/i.test(o.name))?.id ?? outs[0].id);
  }, [outs, outId]);
  const out = outs.find((o) => o.id === outId);

  const sendCc = (cc: number, v: number) => out?.send([0xb0 + (channel - 1), cc, v]);
  const sendAll = (force = false) => {
    if (!out) return;
    let n = 0;
    for (const d of SERUM_CC_MAP) {
      const v = ccValue(d, patch);
      if (force || last.current[d.cc] !== v) {
        sendCc(d.cc, v);
        last.current[d.cc] = v;
        n++;
      }
    }
    return n;
  };
  useEffect(() => {
    if (live) sendAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patch, live, outId]);

  // For Serum's MIDI Learn: wiggle one CC so Serum picks it up.
  const learn = (cc: number) => {
    if (!out) return;
    [0, 64, 127, 64].forEach((v, i) => setTimeout(() => sendCc(cc, v), i * 60));
  };

  return (
    <Panel title="Serum 2" className="serum-panel">
      <button className="btn primary" onClick={() => downloadBytes(buildSerumPreset(patch), `${safeFileName(patch.name)}.SerumPreset`, 'application/octet-stream')}>
        <Icon.download /> Download Serum 2 preset
      </button>
      <p className="fine">
        Sets oscillator levels, octave, unison, sub, noise, envelopes, filter, mono and distortion. Pick the wavetable shape in Serum. This uses an
        unofficial file format, so if Serum won&apos;t open a file, use the live control below instead.
      </p>
      <div className="serum-live">
        <strong>Live control over MIDI</strong>
        {!midiOk ? (
          <p className="fine">Your browser has no Web MIDI. Use Chrome or Edge.</p>
        ) : outs.length === 0 ? (
          <button className="btn" onClick={connect}>
            Connect MIDI
          </button>
        ) : (
          <>
            <div className="inline-row">
              <select value={outId} onChange={(e) => setOutId(e.target.value)} aria-label="MIDI output">
                {outs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <select value={channel} onChange={(e) => setChannel(Number(e.target.value))} aria-label="MIDI channel">
                {Array.from({ length: 16 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Ch {i + 1}
                  </option>
                ))}
              </select>
            </div>
            <label className="check">
              <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Follow knob changes live
            </label>
            <button className="btn" onClick={() => setStatus(`Sent ${sendAll(true)} controls.`)}>
              Send this sound to Serum
            </button>
            <button className="btn ghost sm" onClick={() => setShowMap(!showMap)}>
              {showMap ? 'Hide' : 'Show'} CC map / MIDI Learn
            </button>
            {showMap && (
              <table className="cc-map">
                <tbody>
                  {SERUM_CC_MAP.map((d) => (
                    <tr key={d.cc}>
                      <td>CC {d.cc}</td>
                      <td>{d.label}</td>
                      <td>{ccValue(d, patch)}</td>
                      <td>
                        <button className="mini wide" onClick={() => learn(d.cc)} title="In Serum, right-click a knob → MIDI Learn, then press this">
                          Learn
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
        {status && <p className="fine">{status}</p>}
        <details className="fine">
          <summary>How to set it up (one time)</summary>
          <ol>
            <li>Install loopMIDI (free) and add a port.</li>
            <li>In Studio One, enable that port as a MIDI input and route it to the Serum 2 track.</li>
            <li>In Serum, right-click a knob, choose MIDI Learn, then press the matching Learn button here.</li>
            <li>Save Serum&apos;s MIDI map so you only do this once.</li>
          </ol>
        </details>
      </div>
    </Panel>
  );
}

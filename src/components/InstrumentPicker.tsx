import { useSyncExternalStore } from 'react';
import { type VoiceId, sampleState, subscribeSamples, voicesByCategory } from '../audio/voices';

let stamp = 0;
subscribeSamples(() => stamp++);
/** Re-render when a sampled instrument starts or finishes downloading. */
function useSampleStamp() {
  return useSyncExternalStore(subscribeSamples, () => stamp);
}

/** Small badge: real recorded instrument, and whether its files are still downloading. */
function SampleBadge({ id }: { id: VoiceId }) {
  const st = sampleState(id);
  if (st === 'loading') return <em className="ip-badge loading">loading…</em>;
  if (st === 'error') return <em className="ip-badge error">offline</em>;
  return null;
}

interface Props {
  value: VoiceId;
  onChange: (v: VoiceId) => void;
  label: string;
  color: string;
}

/** Instrument chips grouped by category. Picking one also plays a short preview chord. */
export function InstrumentPicker({ value, onChange, label, color }: Props) {
  useSampleStamp();
  return (
    <div className="instrument-picker" style={{ ['--lc' as string]: color }}>
      <span className="ip-label">
        Instrument <b>{label}</b>
      </span>
      <div className="ip-groups">
        {voicesByCategory().map((g) => (
          <div className="ip-group" key={g.category}>
            <small>{g.category}</small>
            <div className="ip-chips">
              {g.voices.map((v) => (
                <button key={v.id} type="button" className={`ip-chip ${v.id === value ? 'on' : ''}`} onClick={() => onChange(v.id)}>
                  {v.name}
                  <SampleBadge id={v.id} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Compact grouped dropdown, used in the layer rows. */
export function InstrumentSelect({ value, onChange }: { value: VoiceId; onChange: (v: VoiceId) => void }) {
  useSampleStamp();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as VoiceId)} title="Instrument">
      {voicesByCategory().map((g) => (
        <optgroup key={g.category} label={g.category}>
          {g.voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
              {sampleState(v.id) === 'loading' ? ' (loading…)' : ''}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

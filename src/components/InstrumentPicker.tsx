import { type VoiceId, voicesByCategory } from '../audio/voices';

interface Props {
  value: VoiceId;
  onChange: (v: VoiceId) => void;
  label: string;
  color: string;
}

/** Instrument chips grouped by category. Picking one also plays a short preview chord. */
export function InstrumentPicker({ value, onChange, label, color }: Props) {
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
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as VoiceId)} title="Instrument">
      {voicesByCategory().map((g) => (
        <optgroup key={g.category} label={g.category}>
          {g.voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

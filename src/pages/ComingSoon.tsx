import { useStore } from '../state/store';
import { getSection } from '../sections';
import type { SectionId } from '../state/store';

const PLANNED: Partial<Record<SectionId, string[]>> = {
  soundlab: ['Bass, lead, pad, bell, pluck, keys and FX categories', 'Oscillators, filter, ADSR, LFO, distortion, reverb, delay, chorus', 'Random sound generator and presets', 'Playable keyboard', 'WAV export with sample rate and bit depth'],
  mutation: ['Reverse, invert, re-rhythm, octave shift', 'Darker, more aggressive, more melodic, simpler, more complex', 'Mutation intensity 0 to 100%', 'Original always kept, A/B compare', 'MIDI import'],
  projects: ['Multi-track projects with volume and mute', 'Saved in your browser (no account)', 'Duplicate, rename and delete projects', 'Full-song MIDI and WAV export', 'Serum settings export'],
};

export function ComingSoon({ id }: { id: SectionId }) {
  const sec = getSection(id);
  const shared = useStore((s) => s.shared);
  const setSection = useStore((s) => s.setSection);
  return (
    <div className="page coming">
      <div className="coming-card">
        <span className="tool-icon big">
          <sec.icon />
        </span>
        <h1>{sec.name}</h1>
        <p>{sec.blurb}</p>
        <span className="tool-status">Arrives in build step {sec.step}</span>
        {PLANNED[id] && (
          <ul className="planned">
            {PLANNED[id]!.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {id === 'mutation' && shared.melody && (
          <p className="fine">
            A melody from {shared.from} ({shared.melody.length} notes) is waiting here for when this tool is built.
          </p>
        )}
        <button className="btn primary" onClick={() => setSection('roulette')}>
          Go to Melody Roulette
        </button>
      </div>
    </div>
  );
}

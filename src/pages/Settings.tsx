import { useState } from 'react';
import { useStore } from '../state/store';
import { Panel, Slider } from '../components/controls';
import { APP_NAME } from '../config';
import { ThemeGrid } from '../components/ThemePicker';
import { MidiPanel } from '../components/MidiPanel';

export function Settings() {
  const { settings, setSettings, resetAll } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="page settings">
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="sub">Saved automatically in this browser.</p>
        </div>
      </div>
      <Panel title="Skin">
        <p className="fine">Change the look of the whole app. Your music and sounds stay the same. You can also switch from the palette button in the top bar.</p>
        <ThemeGrid />
      </Panel>
      <div className="settings-grid">
        <Panel title="Editing">
          <label className="check">
            <input type="checkbox" checked={settings.previewOnEdit} onChange={(e) => setSettings({ previewOnEdit: e.target.checked })} />
            Play notes while editing in the piano roll
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.showNoteNames} onChange={(e) => setSettings({ showNoteNames: e.target.checked })} />
            Show note names on notes
          </label>
          <Slider
            label="Velocity for drawn notes"
            value={settings.defaultVelocity}
            min={0.1}
            max={1}
            onChange={(defaultVelocity) => setSettings({ defaultVelocity })}
            format={(v) => String(Math.round(v * 127))}
          />
        </Panel>
        <Panel title="MIDI keyboard">
          <p className="fine">Play the instruments and drum pads from a USB or Bluetooth MIDI keyboard. The keys play whatever the page you’re on uses. Also in the keyboard button in the top bar.</p>
          <MidiPanel />
        </Panel>
        <Panel title="Export">
          <label className="ctl select">
            <span className="ctl-label">File name prefix</span>
            <input
              type="text"
              value={settings.midiFilePrefix}
              onChange={(e) => setSettings({ midiFilePrefix: e.target.value.slice(0, 40) })}
            />
          </label>
          <p className="fine">MIDI files are Type 1 at 480 PPQ, with tempo, time signature and key signature, one track per layer.</p>
        </Panel>
        <Panel title="Install">
          <p className="fine">
            To open {APP_NAME} like a normal app: in Chrome or Edge, click the install icon at the right of the address bar (or the
            menu, then "Install"). It gets its own window and a desktop / Start menu shortcut, and works offline.
          </p>
        </Panel>
        <Panel title="Reset">
          <p className="fine">Clears your current melody, history and preferences in this browser.</p>
          {confirm ? (
            <div className="btn-row">
              <button
                className="btn danger"
                onClick={() => {
                  resetAll();
                  setConfirm(false);
                }}
              >
                Yes, reset everything
              </button>
              <button className="btn ghost" onClick={() => setConfirm(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="btn ghost danger" onClick={() => setConfirm(true)}>
              Reset app
            </button>
          )}
        </Panel>
      </div>
    </div>
  );
}

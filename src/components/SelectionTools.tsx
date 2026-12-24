export type EditTool = 'draw' | 'select';

/** Draw / Select switch for the note editors. */
export function EditToolSwitch({ tool, onChange }: { tool: EditTool; onChange: (t: EditTool) => void }) {
  return (
    <div className="sel-switch" role="group" aria-label="Editing tool">
      <button className={`tool-btn ${tool === 'draw' ? 'on' : ''}`} onClick={() => onChange('draw')} aria-pressed={tool === 'draw'} title="Draw: click empty space to add a note">
        ✎ Draw
      </button>
      <button className={`tool-btn ${tool === 'select' ? 'on' : ''}`} onClick={() => onChange('select')} aria-pressed={tool === 'select'} title="Select: drag a box around notes, then drag any of them to move them all">
        ⬚ Select
      </button>
    </div>
  );
}

interface ActionsProps {
  count: number;
  /** What is selected: "note" or "hit". */
  noun: string;
  onAll: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/** What you can do with the selection, as buttons (so it works by touch, without a keyboard). */
export function SelectionActions({ count, noun, onAll, onDuplicate, onDelete }: ActionsProps) {
  return (
    <div className="sel-actions">
      <button className="btn ghost sm" onClick={onAll} title={`Select every ${noun} (Ctrl+A)`}>
        All
      </button>
      <button className="btn ghost sm" onClick={onDuplicate} disabled={!count} title="Copy the selection further along the loop (Ctrl+D)">
        Duplicate
      </button>
      <button className="btn ghost sm danger" onClick={onDelete} disabled={!count} title="Delete the selection (Delete)">
        Delete
      </button>
      <span className="sel-count">{count ? `${count} ${noun}${count > 1 ? 's' : ''}` : ''}</span>
    </div>
  );
}

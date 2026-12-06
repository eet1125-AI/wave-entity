import { describe, expect, it, vi } from 'vitest';

describe('undo and versions', async () => {
  vi.useFakeTimers();
  const { useStore } = await import('../state/store');
  const note = (pitch: number) => ({ id: String(pitch), pitch, start: 0, duration: 1, velocity: 0.8 });
  const tick = () => vi.advanceTimersByTime(1000);

  it('undoes and redoes changes across tools', () => {
    const s = () => useStore.getState();
    s().commitNotes('main', [note(60)]);
    tick();
    s().set808({ notes: [note(36)] });
    tick();
    s().setChords({ bass: [note(40)] });
    expect(s().undoStack.map((u) => u.label).slice(-3)).toEqual(['Melody', '808', 'Bass']);
    s().undo();
    expect(s().chords.bass).toEqual([]);
    s().undo();
    expect(s().lab808.notes).toEqual([]);
    expect(s().roulette.layers.main.notes[0].pitch).toBe(60);
    s().redo();
    expect(s().lab808.notes[0].pitch).toBe(36);
  });

  it('counts a quick burst of edits as one step', () => {
    const s = () => useStore.getState();
    tick();
    const before = s().undoStack.length;
    for (let i = 0; i < 5; i++) s().commitNotes('main', [note(62 + i)]);
    expect(s().undoStack.length).toBe(before + 1);
  });

  it('keeps the last 10 versions plus starred ones', () => {
    const s = () => useStore.getState();
    s().commitNotes('main', [note(70)]);
    s().addTake('melody', 'first');
    const first = s().takes[0].id;
    s().togglePinTake(first);
    for (let i = 0; i < 15; i++) {
      s().commitNotes('main', [note(71 + i)]);
      s().addTake('melody', `t${i}`);
    }
    const mel = s().takes.filter((t) => t.module === 'melody');
    expect(mel.filter((t) => !t.pinned).length).toBe(10);
    expect(mel.some((t) => t.id === first)).toBe(true);
    s().restoreTake(first);
    expect(s().roulette.layers.main.notes[0].pitch).toBe(70);
  });
});

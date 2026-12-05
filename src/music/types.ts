/** A single note. Times are in quarter-note beats from the start of the clip. */
export interface Note {
  id: string;
  pitch: number; // MIDI note number 0-127
  start: number; // beats
  duration: number; // beats
  velocity: number; // 0..1
  /** 808: glide into this note from the previous one. */
  slide?: boolean;
}

export interface Clip {
  id: string;
  name: string;
  notes: Note[];
  lengthBeats: number;
}

let counter = 0;
export function uid(prefix = 'n'): string {
  counter = (counter + 1) % 1e9;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function cloneNotes(notes: Note[]): Note[] {
  return notes.map((n) => ({ ...n, id: uid() }));
}

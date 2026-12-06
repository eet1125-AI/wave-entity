import { Midi } from '@tonejs/midi';
import type { Note } from '../music/types';
import { getScale } from '../music/theory';
import { APP_SLUG } from '../config';

export const PPQ = 480;

export interface MidiTrackSpec {
  name: string;
  notes: Note[];
  /** General MIDI program number (0-127), so a plain GM player picks a sensible sound. */
  program?: number;
  /**
   * 808 slides: a note that slides is written overlapping the previous note,
   * which is how mono/legato synths and samplers (e.g. Studio One's Sample One) trigger glide.
   */
  legatoSlides?: boolean;
  /** Drum track: written on MIDI channel 10 with GM drum notes. */
  drums?: boolean;
}

/** Overlap used to signal a slide in MIDI (1/16 of a beat). */
export const SLIDE_OVERLAP_TICKS = 30;

export interface MidiExportOptions {
  bpm: number;
  timeSignature: [number, number];
  root?: number;
  scaleId?: string;
}

// Sharps (+) / flats (-) for each major key root, C..B. Minor keys use their relative major.
const MAJOR_SF = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

/** Build a Standard MIDI File (format 1, one MTrk per track). */
export function buildMidi(tracks: MidiTrackSpec[], opts: MidiExportOptions): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(opts.bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [opts.timeSignature[0], opts.timeSignature[1]] });
  // @tonejs/midi writes the key-signature sharps/flats byte incorrectly, so we
  // add a placeholder and patch the meta event bytes after encoding.
  let keySig: { sf: number; minor: boolean } | null = null;
  if (opts.root !== undefined && opts.scaleId) {
    const minor = getScale(opts.scaleId).minor;
    const majorRoot = minor ? (opts.root + 3) % 12 : opts.root;
    keySig = { sf: MAJOR_SF[majorRoot], minor };
    midi.header.keySignatures.push({ ticks: 0, key: 'C', scale: minor ? 'minor' : 'major' });
  }
  midi.header.name = tracks.length === 1 ? tracks[0].name : `${APP_SLUG} export`;

  let channel = 0;
  for (const t of tracks) {
    const track = midi.addTrack();
    track.name = t.name;
    if (t.drums) track.channel = 9;
    else {
      track.channel = channel;
      channel = channel === 8 ? 10 : (channel + 1) % 16; // skip channel 10 (drums)
    }
    if (t.program !== undefined) track.instrument.number = t.program;
    const sorted = [...t.notes].sort((a, b) => a.start - b.start);
    sorted.forEach((n, i) => {
      const ticks = Math.max(0, Math.round(n.start * PPQ));
      let durationTicks = Math.max(1, Math.round(n.duration * PPQ));
      const next = sorted[i + 1];
      if (t.legatoSlides && next?.slide) {
        const nextTicks = Math.round(next.start * PPQ);
        durationTicks = Math.max(durationTicks, nextTicks - ticks + SLIDE_OVERLAP_TICKS);
      }
      track.addNote({
        midi: Math.max(0, Math.min(127, Math.round(n.pitch))),
        ticks,
        durationTicks,
        velocity: Math.max(1 / 127, Math.min(1, n.velocity)),
      });
    });
  }
  const bytes = midi.toArray();
  if (keySig) {
    for (let i = 0; i < bytes.length - 4; i++) {
      // Meta event FF 59 02 <sf> <mi>
      if (bytes[i] === 0xff && bytes[i + 1] === 0x59 && bytes[i + 2] === 0x02) {
        bytes[i + 3] = keySig.sf & 0xff;
        bytes[i + 4] = keySig.minor ? 1 : 0;
        break;
      }
    }
  }
  return bytes;
}

export function downloadBytes(bytes: Uint8Array | ArrayBuffer, filename: string, mime: string) {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function safeFileName(s: string): string {
  return s.replace(/[^a-z0-9#\-_ ]/gi, '').trim().replace(/\s+/g, '_') || APP_SLUG;
}

export function downloadMidi(tracks: MidiTrackSpec[], opts: MidiExportOptions, baseName: string) {
  const bytes = buildMidi(tracks, opts);
  downloadBytes(bytes, `${safeFileName(baseName)}.mid`, 'audio/midi');
}

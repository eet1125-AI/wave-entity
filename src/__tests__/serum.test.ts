import { describe, expect, it } from 'vitest';
import { buildSerumPreset, encodeCbor, zstdStore, cutoffToSerum } from '../export/serum';
import { FACTORY_PATCHES } from '../audio/patch';

describe('Serum 2 preset', () => {
  it('encodes CBOR basics', () => {
    expect([...encodeCbor({ a: 1 })]).toEqual([0xa1, 0x61, 0x61, 0x01]);
    expect(encodeCbor({ kParamX: 1 }).length).toBe(1 + 8 + 9); // kParam values are float64
  });
  it('wraps data in a raw zstd frame', () => {
    const z = zstdStore(new Uint8Array([1, 2, 3]));
    expect([...z.slice(0, 4)]).toEqual([0x28, 0xb5, 0x2f, 0xfd]);
    expect(z.length).toBe(4 + 1 + 4 + 3 + 3);
  });
  it('filter mapping hits Serum reference point', () => {
    expect(cutoffToSerum(420)).toBeCloseTo(0.5, 2);
  });
  it('builds a preset file with the Xfer header', () => {
    const bytes = buildSerumPreset(FACTORY_PATCHES[0]);
    expect(new TextDecoder().decode(bytes.slice(0, 8))).toBe('XferJson');
  });
});

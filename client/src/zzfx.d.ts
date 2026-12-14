declare module 'zzfx' {
  export const ZZFX: {
    sampleRate: number;
    audioContext: AudioContext;
    buildSamples: (...params: Array<number | undefined>) => number[];
  };
  export function zzfx(...params: Array<number | undefined>): unknown;
}

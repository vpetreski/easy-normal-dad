// AudioBuffer → 16-bit PCM WAV (interleaved), resampled linearly when another rate is asked (default 48 kHz).

export interface PcmSource {
  numberOfChannels: number;
  sampleRate: number;
  length: number;
  getChannelData(channel: number): Float32Array;
}

export function audioBufferToWav(buf: PcmSource, opts: { sampleRate?: number } = {}): ArrayBuffer {
  const rate = opts.sampleRate ?? 48000;
  const ch = Math.max(1, buf.numberOfChannels);
  const ratio = buf.sampleRate / rate;
  const frames = Math.max(0, Math.round(buf.length / ratio));
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)));
  const bytes = frames * ch * 2;
  const out = new ArrayBuffer(44 + bytes);
  const v = new DataView(out);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + bytes, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, ch, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, bytes, true);
  let o = 44;
  for (let i = 0; i < frames; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    for (let c = 0; c < ch; c++) {
      const d = data[c]!;
      const a = d[Math.min(i0, buf.length - 1)] ?? 0;
      const b = d[Math.min(i0 + 1, buf.length - 1)] ?? a;
      const s = Math.max(-1, Math.min(1, a + (b - a) * frac));
      v.setInt16(o, Math.round(s < 0 ? s * 32768 : s * 32767), true);
      o += 2;
    }
  }
  return out;
}

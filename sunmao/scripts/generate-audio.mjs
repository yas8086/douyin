// 生成游戏音效：抽出、被挡、通关。
// 使用确定性的简单合成，输出 16 位单声道 WAV，避免依赖外部素材。
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(root, 'assets', 'audio');
const RATE = 44100;

/** mulberry32 伪随机数生成器，保证每次生成的噪声相同 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 把样本峰值归一到 0.85，避免削波 */
function normalize(samples) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  if (peak === 0) return samples;
  const k = 0.85 / peak;
  for (let i = 0; i < samples.length; i++) samples[i] *= k;
  return samples;
}

/** 打包成 16 位单声道 WAV */
function toWav(samples) {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples.length * 2, 4);
  data.write('WAVE', 8);
  data.write('fmt ', 12);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    data.writeInt16LE(Math.round(samples[i] * 32767), 44 + i * 2);
  }
  return data;
}

/** 抽出：短促的气流声加一点木质轻响 */
function makePull() {
  const n = Math.floor(RATE * 0.18);
  const out = new Float32Array(n);
  const rand = mulberry32(11);
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const noise = rand() * 2 - 1;
    low = low * 0.72 + noise * 0.28;
    const env = Math.min(1, t / 0.004) * Math.exp(-t / 0.05);
    const click = Math.sin(2 * Math.PI * 1400 * t) * Math.exp(-t / 0.008) * 0.3;
    out[i] = (low * 0.6 + click) * env;
  }
  return normalize(out);
}

/** 被挡：下滑的低频撞击声 */
function makeBump() {
  const n = Math.floor(RATE * 0.22);
  const out = new Float32Array(n);
  const rand = mulberry32(23);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const freq = 150 * Math.exp(-t / 0.06) + 70;
    phase += (2 * Math.PI * freq) / RATE;
    const env = Math.min(1, t / 0.003) * Math.exp(-t / 0.07);
    const thump = Math.sin(phase) * 0.8;
    const knock = (rand() * 2 - 1) * Math.exp(-t / 0.012) * 0.35;
    out[i] = (thump + knock) * env;
  }
  return normalize(out);
}

/** 通关：四音上行的小琶音 */
function makeClear() {
  const n = Math.floor(RATE * 0.9);
  const out = new Float32Array(n);
  const notes = [
    { at: 0, freq: 523.25 },
    { at: 0.08, freq: 659.25 },
    { at: 0.16, freq: 783.99 },
    { at: 0.26, freq: 1046.5 },
  ];
  for (const note of notes) {
    const start = Math.floor(note.at * RATE);
    for (let i = start; i < n; i++) {
      const t = (i - start) / RATE;
      const env = Math.min(1, t / 0.005) * Math.exp(-t / 0.22);
      out[i] +=
        (Math.sin(2 * Math.PI * note.freq * t) + 0.3 * Math.sin(4 * Math.PI * note.freq * t)) * env * 0.28;
    }
  }
  return normalize(out);
}

function write(name, samples) {
  const file = path.join(OUT_DIR, name);
  writeFileSync(file, toWav(samples));
  console.log(`生成 ${path.relative(root, file)}（${((samples.length * 2) / 1024).toFixed(1)} KB）`);
}

mkdirSync(OUT_DIR, { recursive: true });
write('pull.wav', makePull());
write('bump.wav', makeBump());
write('clear.wav', makeClear());

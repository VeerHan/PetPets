'use strict';

const { mkdirSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const rate = 48000;
const output = resolve(__dirname, '../entry/src/main/resources/rawfile/cat/sounds');
const masterGain = .68;

const profiles = {
  cat: { length: .76, bands: [124, 254], grain: .14, tone: 26, shape: [1, .78, .98] },
  'animal-dog': { length: .63, bands: [242, 572], grain: .53, tone: 106, shape: [.42, 1, .53] },
  'animal-rabbit': { length: .46, bands: [692, 1490], grain: .78, tone: 0, shape: [.36, .87, 1] },
  'animal-lion': { length: .98, bands: [86, 202], grain: .21, tone: 47, shape: [.64, 1, .76] },
  'animal-tiger': { length: .74, bands: [194, 440], grain: .66, tone: 66, shape: [.45, .83, 1] },
  'animal-panda': { length: .79, bands: [180, 390], grain: .54, tone: 85, shape: [.55, 1, .62] },
  'animal-otter': { length: .52, bands: [500, 1150], grain: .37, tone: 222, shape: [.39, .82, .52] },
  'animal-red-panda': { length: .68, bands: [340, 790], grain: .49, tone: 130, shape: [.42, 1, .55] },
  'animal-raccoon': { length: .61, bands: [263, 690], grain: .56, tone: 91, shape: [.54, .76, 1] }
};

function animalWave(kind) {
  const p = profiles[kind];
  const wave = new Float32Array(Math.round(p.length * rate)), resonators = p.bands.map((hz) => {
    const ring = Math.exp(-Math.PI * hz / (rate * 2.5));
    return { a: 2 * ring * Math.cos(2 * Math.PI * hz / rate), b: ring * ring, push: 1 - ring, y1: 0, y2: 0 };
  });
  let slow = 0, phase = 0, peak = 0, rng = 61943;
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate, u = t / p.length;
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const white = rng / 2147483648 - 1;
    slow += .053 * (white - slow);
    let formant = 0;
    for (const resonator of resonators) {
      const y = resonator.push * (white - slow) + resonator.a * resonator.y1 - resonator.b * resonator.y2;
      resonator.y2 = resonator.y1;
      resonator.y1 = y;
      formant += y;
    }
    let breath = Math.sin(Math.PI * u) ** 1.35, voice = 0;
    phase += 2 * Math.PI * p.tone * (1.17 - .36 * u + .05 * Math.sin(t * 31)) / rate;
    if (kind === 'cat') {
      voice = (.53 * Math.sin(phase * 2) + .24 * Math.sin(phase * 3)) * (.68 + .32 * Math.cos(phase));
      breath *= .82 + .18 * Math.sin(t * 12);
    } else if (kind === 'animal-dog') {
      breath *= Math.exp(-((u - .28) ** 2) / .031) + .62 * Math.exp(-((u - .70) ** 2) / .026);
      voice = Math.sin(phase) * .46 + Math.sin(phase * 2) * .16;
    } else if (kind === 'animal-rabbit') {
      breath *= [.16, .43, .75].reduce((value, at, index) => value + (index === 1 ? .85 : 1) * Math.exp(-((u - at) ** 2) / .008), 0);
    } else if (kind === 'animal-lion') {
      voice = .42 * Math.sin(phase * 2) + .29 * Math.sin(phase * 3) + .12 * Math.sin(phase * 4);
      breath *= .76 + .24 * Math.sin(t * 44) ** 2;
    } else if (kind === 'animal-panda') {
      breath *= .78 + .22 * Math.sin(t * 17) ** 2;
      voice = .36 * Math.sin(phase) + .15 * Math.sin(phase * 2);
    } else if (kind === 'animal-otter') {
      breath *= Math.exp(-((u - .26) ** 2) / .018) + .67 * Math.exp(-((u - .62) ** 2) / .015);
      voice = .43 * Math.sin(phase * 2 + .22 * Math.sin(t * 64)) + .12 * Math.sin(phase * 3);
    } else if (kind === 'animal-red-panda') {
      breath *= .54 + .46 * Math.sin(t * 21) ** 2;
      voice = .32 * Math.sin(phase) + .18 * Math.sin(phase * 2.12);
    } else if (kind === 'animal-raccoon') {
      breath *= .74 * Math.exp(-((u - .24) ** 2) / .021) + .84 * Math.exp(-((u - .64) ** 2) / .026);
      voice = .33 * Math.sin(phase * 1.5) + .16 * Math.sin(phase * 3.06);
    } else {
      breath *= 1.07 * Math.exp(-((u - .27) ** 2) / .024) + .72 * Math.exp(-((u - .69) ** 2) / .022);
      voice = .29 * Math.sin(phase * 2.01) + .11 * Math.sin(phase * 3);
    }
    const shape = u < .5 ? p.shape[0] + (p.shape[1] - p.shape[0]) * u * 2 : p.shape[1] + (p.shape[2] - p.shape[1]) * (u * 2 - 1);
    wave[i] = breath * shape * (voice * (1 - p.grain) + p.grain * Math.tanh(formant * 1.1) + .05 * slow);
    peak = Math.max(Math.abs(wave[i]), peak);
  }
  const level = { 'animal-rabbit': .18, 'animal-panda': .24, 'animal-otter': .20,
    'animal-red-panda': .22, 'animal-raccoon': .23 }[kind] ?? .29;
  for (let i = 0; i < wave.length; i++) wave[i] *= level / Math.max(.03, peak);
  return wave;
}

function cueWave(notes, peak) {
  const length = .24 + (notes.length - 1) * .065;
  const wave = new Float32Array(Math.round(length * rate));
  notes.forEach((frequency, index) => {
    const start = Math.round(index * .065 * rate);
    for (let i = 0; i < Math.round(.24 * rate); i++) {
      const time = i / rate;
      const phase = time * frequency;
      const triangle = 1 - 4 * Math.abs(Math.round(phase - .25) - (phase - .25));
      const gain = time < .014 ? .001 * (peak / .001) ** (time / .014)
        : peak * (.001 / peak) ** (Math.min(time - .014, .206) / .206);
      const fade = Math.min(1, (.24 - time) / .004);
      wave[start + i] += triangle * gain * fade;
    }
  });
  return wave;
}

function writeWav(name, wave) {
  const dataBytes = wave.length * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataBytes, 40);
  wave.forEach((sample, index) => wav.writeInt16LE(Math.round(sample * masterGain * 32767), 44 + index * 2));
  writeFileSync(resolve(output, name + '.wav'), wav);
}

mkdirSync(output, { recursive: true });
for (const kind of Object.keys(profiles)) writeWav(kind, animalWave(kind));
writeWav('medal', cueWave([587, 740, 880, 1175], .077));
writeWav('turn', cueWave([349, 523], .035));
writeWav('button', cueWave([640], .035));

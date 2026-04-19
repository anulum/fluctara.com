# `runtime/audio-visual-link`

Pure-TypeScript audio → visual cross-modal coupling. Closes the
feedback loop in the opposite direction to `breath-audio-link` /
`hrv-audio-link`: instead of a biometric sensor driving the audio,
the audio output drives the visual surfaces. Cymatics, chakra
viewer, VIBRANA geometry, XR ambience, and any other analyser-fed
visual layer can read the same `VisualModulation` snapshot on
every animation frame.

## Public surface

| Export | Signature | Purpose |
| --- | --- | --- |
| `frameToModulation` | `(frame, options?) => VisualModulation` | Stateless mapping from a normalised FFT frame (`AnalyserNode.getByteFrequencyData / 255`) to the visual modulation snapshot. |
| `AudioVisualSmoother` | `new AudioVisualSmoother(options?)` → `.update(frame)` / `.reset()` | EMA-smoothed variant for live consumers. Smooths overall energy + brightness; leaves hue, scale, dominant chakra, and band split raw so transients still register visually. |

## Input / output shapes

```
AudioFrame {
    magnitudes: number[];  // [0, 1] linear, typically getByteFrequencyData() / 255
    sampleRate: number;    // AudioContext.sampleRate
    fftSize:    number;    // AnalyserNode.fftSize
}

VisualModulation {
    overallEnergy: number;   // [0, 1]
    bandEnergy: {
        bass:       number;  // 20 – 250 Hz
        lowMid:     number;  // 250 – 500 Hz
        mid:        number;  // 500 Hz – 2 kHz
        highMid:    number;  // 2 k – 4 k
        treble:     number;  // 4 k – 6 k
        brilliance: number;  // 6 k – 20 k
    };
    hueDeg:      number;     // 0 – 360
    brightness:  number;     // [0, 1]
    scale:       number;     // [minScale, maxScale]
    dominantChakra: 'root'|'sacral'|'solar'|'heart'|'throat'|'thirdEye'|'crown';
    chakraActivation: Record<ChakraId, number>;
}
```

## Algorithms

### Band energy

```
binStep  = sampleRate / 2 / magnitudes.length
lo, hi   = (edgeHz / binStep) → floor / ceil
bandE    = mean(magnitudes[lo .. hi])   ignoring non-finite / negative
```

### Spectral centroid

```
centroid = Σ (hz_i · m_i) / Σ m_i   for every bin with m_i > 0
```

### Hue

If the dominant chakra's band has any energy, hue = that chakra's
canonical hue (red → root through violet → crown). Otherwise, hue
falls back to a logarithmic mapping of the spectral centroid over
`[20 Hz, 8 kHz]` → `[0°, 320°]` so low-end content does not cram
into a sliver of the hue wheel.

### Dominant chakra

```
for each chakra:
    activation = bandEnergy(frequency - 40, frequency + 40)
dominant = argmax(activation)
```

Uses the widely-cited cymatic chakra table (root 194 Hz, sacral
210 Hz, solar 310 Hz, heart 341 Hz, throat 384 Hz, third-eye 448
Hz, crown 480 Hz) with a ±40 Hz tolerance window.

### Scale

```
scale = minScale + (maxScale − minScale) · overallEnergy
```

Defaults: `min = 0.8`, `max = 1.4`. `max < min` clamps up to
`min` so the output stays monotonic.

## Invariants

- `bandEnergy` per-band stays in `[0, 1]`.
- `overallEnergy` is the mean of the six bands, in `[0, 1]`.
- `brightness` sits in `[0.3, 1]` (0.3 floor keeps visuals alive
  during silent scenes).
- `hueDeg` stays in `[0, 360)`.
- `dominantChakra` is always one of the seven canonical chakras
  even when the frame is silent (defaults to `root`).
- Non-finite / negative magnitudes are ignored silently so a
  single glitched bin cannot NaN-poison the output.

## Tests

`__tests__/link.test.ts` — 27 tests. Coverage target 100 % lines;
actual reported on commit. Every band / chakra / hue / robustness
branch has an explicit fixture.

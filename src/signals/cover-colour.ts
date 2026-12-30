/**
 * The hue of an album cover and how strong its colour is, or none. The method comes from docs/research/cover-colour.md on branch
 * `research/cover-colour`: the pixels with a clear colour vote for a hue, weighted by how strong it
 * is. The picture is decoded in memory and thrown away. Only the Durable Object does this, because
 * it costs more time than a request has.
 */
import decode, { init } from '@jsquash/jpeg/decode';
import wasm from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm';

/** Chroma in OKLab below which a pixel is grey. */
const coloured = 0.045;
/**
 * Cream paper and sepia photos are a weak yellow to brown. Such a hue counts only from this chroma,
 * which orange, gold and a rich brown pass.
 */
const warm = { from: 45, to: 110, coloured: 0.1 };

/**
 * What a cover looks like. `hue` is in degrees of OKLCH, or null when it has no clear colour.
 * `strength` says how much of that colour the cover has, from 0.25 to 1.
 */
export type CoverColour = { hue: number; strength: number } | { hue: null; strength?: undefined };

/**
 * The average chroma over a whole cover from which the page is tinted at full strength. A cover that
 * is nearly black with one red light is far below it, and tints the page only a little.
 */
const fullStrength = 0.08;

/** The colour of the cover at `address`. Undefined when it can't be loaded or read. */
export async function coverColour(address: string): Promise<CoverColour | undefined> {
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`The cover answered ${response.status}`);
    return colourOf(await decodeJpeg(await response.arrayBuffer()));
  } catch {
    // Not logged with the error, which may quote the address.
    console.warn('A cover could not be read.');
    return undefined;
  }
}

/** The decoder, once it has been started. Starting it takes CPU time, so it is kept for the next cover. */
let decoder: Promise<void> | undefined;

async function decodeJpeg(bytes: ArrayBuffer) {
  // Workers lack ImageData, which the decoder gives its answer as.
  globalThis.ImageData ??= class {
    constructor(
      readonly data: Uint8ClampedArray,
      readonly width: number,
      readonly height: number,
    ) {}
  } as unknown as typeof ImageData;
  // A Worker can't compile WASM itself, so the module is handed over. The types don't say it can be.
  decoder ??= (init as unknown as (module: WebAssembly.Module) => Promise<void>)(wasm);
  try {
    await decoder;
    return (await decode(bytes)).data;
  } catch (error) {
    // A picture it can't read may leave the decoder in a bad state.
    decoder = undefined;
    throw error;
  }
}

const linear = Float64Array.from({ length: 256 }, (_, value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** RGBA bytes to a colour, with no hue when under 1% of the pixels have a clear one. */
function colourOf(pixels: Uint8ClampedArray): CoverColour {
  // Per 5 degrees: the chroma found there, and the sum of where it points.
  const weight = new Float64Array(72);
  const towardsA = new Float64Array(72);
  const towardsB = new Float64Array(72);
  let kept = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    const r = linear[pixels[i]!]!;
    const g = linear[pixels[i + 1]!]!;
    const b = linear[pixels[i + 2]!]!;
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const chroma = Math.hypot(A, B);
    if (chroma < coloured || L < 0.25 || L > 0.97) continue;
    const hue = degrees(A, B);
    if (chroma < warm.coloured && hue >= warm.from && hue < warm.to) continue;
    const bin = Math.floor(hue / 5) % 72;
    weight[bin]! += chroma;
    towardsA[bin]! += A;
    towardsB[bin]! += B;
    kept++;
  }
  if (kept < 0.01 * (pixels.length / 4)) return { hue: null };

  // The strongest of 36 bins of 10 degrees, with its neighbours counting along.
  const at = (bin: number) => {
    const first = ((bin + 36) % 36) * 2;
    return weight[first]! + weight[first + 1]!;
  };
  let peak = 0;
  let best = 0;
  for (let bin = 0; bin < 36; bin++) {
    const score = 3 * at(bin) + 2 * (at(bin + 1) + at(bin - 1)) + at(bin + 2) + at(bin - 2);
    if (score > best) [peak, best] = [bin, score];
  }

  // The average of the hues within 30 degrees of the middle of that bin.
  let a = 0;
  let b = 0;
  for (let offset = -5; offset <= 6; offset++) {
    const bin = (peak * 2 + offset + 72) % 72;
    a += towardsA[bin]!;
    b += towardsB[bin]!;
  }
  // How much of the cover is coloured, and how deeply, in one number. The root keeps a small but
  // vivid part from counting for almost nothing.
  const chroma = weight.reduce((sum, part) => sum + part, 0) / (pixels.length / 4);
  const strength = Math.min(1, Math.max(0.25, Math.sqrt(chroma / fullStrength)));
  return { hue: Math.round(degrees(a, b)) % 360, strength: Math.round(strength * 100) / 100 };
}

const degrees = (a: number, b: number) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

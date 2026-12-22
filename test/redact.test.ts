import { describe, expect, it } from "vitest";
import { REDACT_JS } from "../src/redact";

type Box = { x: number; y: number; w: number; h: number };
// the two pure functions in front of the editor itself
const { still, whole } = new Function(`${REDACT_JS.split("const redact=")[0]};return{still,whole}`)() as {
  still: (b: Uint8Array) => boolean;
  whole: (x0: number, y0: number, x1: number, y1: number, w: number, h: number) => Box;
};
const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));
const sig = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10];
const chunk = (type: string, n: number) => bytes([0, 0, 0, n], type, new Array<number>(n + 4).fill(0));

describe("blacking out parts of a picture", () => {
  it("turns down animated pictures, which would lose all but their first frame", () => {
    const vp8x = (flags: number) => bytes("RIFF", [0, 0, 0, 0], "WEBPVP8X", [10, 0, 0, 0, flags], new Array<number>(9).fill(0));
    expect(still(bytes("GIF89a"))).toBe(false);
    expect(still(vp8x(0x02))).toBe(false);
    expect(still(vp8x(0x10))).toBe(true);
    expect(still(bytes(sig, [...chunk("IHDR", 13)], [...chunk("acTL", 8)], [...chunk("IDAT", 4)]))).toBe(false);
    expect(still(bytes(sig, [...chunk("IHDR", 13)], [...chunk("IDAT", 4)]))).toBe(true);
    expect(still(bytes([0, 0, 0, 24], "ftypavis", [0, 0, 0, 0], "avismif1"))).toBe(false);
    expect(still(bytes([0, 0, 0, 24], "ftypavif", [0, 0, 0, 0], "avifmif1"))).toBe(true);
  });
  it("covers every pixel a box touches and stays inside the picture", () => {
    expect(whole(10.9, 20.1, 5.2, 8.7, 100, 100)).toEqual({ x: 5, y: 8, w: 6, h: 13 });
    expect(whole(-4, 90.5, 300, 300, 100, 100)).toEqual({ x: 0, y: 90, w: 100, h: 10 });
  });
});

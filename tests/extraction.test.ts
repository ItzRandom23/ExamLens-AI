import { afterEach, describe, expect, it, vi } from "vitest";
import { detectFile, extract } from "../src/server/extraction";
import { createCanvas } from "@napi-rs/canvas";
import { scannedImage, scannedPdf, textPdf } from "./fixtures/pdf";

const signal = () => new AbortController().signal;
const lines = [
  "Operating Systems Examination",
  "Q1. Explain CPU Scheduling and waiting time.",
  "Q2. Define deadlock in an operating system.",
];

afterEach(() => vi.unstubAllEnvs());

describe("document format and extraction", () => {
  it("matches allowed extensions to signatures and rejects invalid UTF-8 or oversized images", () => {
    expect(detectFile(Buffer.from("Question one."), "paper.txt")).toBe("text/plain");
    expect(detectFile(textPdf([lines]), "paper.PDF")).toBe("application/pdf");
    expect(detectFile(scannedImage(lines), "scan.PNG")).toBe("image/png");
    expect(() => detectFile(Buffer.from("Question one."), "paper.pdf")).toThrow("signature");
    expect(() => detectFile(Buffer.from([0xc3, 0x28]), "paper.txt")).toThrow("UTF-8");
    expect(() => detectFile(Buffer.from([0x51, 0x00, 0x31]), "paper.txt")).toThrow("signature");
    const image = scannedImage(lines);
    image.writeUInt32BE(5000, 16);
    image.writeUInt32BE(5000, 20);
    expect(() => detectFile(image, "large.png")).toThrow("dimensions");
    expect(detectFile(createCanvas(100, 80).toBuffer("image/jpeg"), "sample.jpg")).toBe("image/jpeg");
    const oversizedJpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0x13, 0x88, 0x13, 0x88, 1]);
    expect(() => detectFile(oversizedJpegHeader, "large.jpg")).toThrow("dimensions");
  });

  it("preserves page breaks for UTF-8 sources and applies configured byte and page limits", async () => {
    const plain = Buffer.from("Q1. Write a definition.\fQ2. Explain café paging.");
    const onOcr = vi.fn(async () => {});
    expect(await extract(plain, "text/plain", signal(), onOcr)).toEqual([
      { page: 1, text: "Q1. Write a definition.", ocr: false },
      { page: 2, text: "Q2. Explain café paging.", ocr: false },
    ]);
    expect(onOcr).not.toHaveBeenCalled();
    vi.stubEnv("MAX_DOCUMENT_PAGES", "1");
    await expect(extract(plain, "text/plain", signal(), onOcr)).rejects.toThrow("page processing limit");
    vi.stubEnv("MAX_UPLOAD_MB", "1");
    expect(() => detectFile(Buffer.alloc(1024 * 1024 + 1, 0x41), "large.txt")).toThrow("up to 1 MB");
  });

  it("extracts real embedded PDF text and attributes it to the correct page without OCR", async () => {
    const content = textPdf([lines, ["Section B: applied questions", "Q3. Compare FIFO and LRU replacement."]]);
    const onOcr = vi.fn(async () => {});
    const pages = await extract(content, "application/pdf", signal(), onOcr);
    expect(pages).toEqual([
      { page: 1, text: expect.stringContaining(lines[1]), ocr: false },
      { page: 2, text: expect.stringContaining("Compare FIFO and LRU replacement."), ocr: false },
    ]);
    expect(onOcr).not.toHaveBeenCalled();
  });

  it("rejects a corrupted PDF and does not return invented pages", async () => {
    const data = Buffer.from("%PDF-1.4\nEmpty invalid fixture.\n%%EOF");
    expect(detectFile(data, "paper.pdf")).toBe("application/pdf");
    await expect(extract(data, "application/pdf", signal(), async () => {})).rejects.toThrow("Could not read the document");
  });

  it("runs OCR on a scanned PDF lacking an embedded text layer", async () => {
    const data = scannedPdf(lines);
    const onOcr = vi.fn(async () => {});
    const pages = await extract(data, "application/pdf", signal(), onOcr);
    expect(onOcr).toHaveBeenCalledOnce();
    expect(pages).toEqual([{ page: 1, text: expect.stringMatching(/CPU\s+Scheduling/i), ocr: true }]);
    expect(pages[0].text).toMatch(/deadlock/i);
  }, 30_000);

  it("runs OCR on a directly uploaded PNG with the same academic text", async () => {
    const data = scannedImage(lines);
    const onOcr = vi.fn(async () => {});
    const pages = await extract(data, detectFile(data, "scan.png"), signal(), onOcr);
    expect(onOcr).toHaveBeenCalledOnce();
    expect(pages).toEqual([{ page: 1, text: expect.stringMatching(/CPU\s+Scheduling/i), ocr: true }]);
  }, 30_000);
});

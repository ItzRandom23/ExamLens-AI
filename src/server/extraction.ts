import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";
import { AppError, config } from "./config";

const localRequire = createRequire(join(process.cwd(), "package.json"));
const PDF = Buffer.from("%PDF-");
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG = Buffer.from([255, 216, 255]);
const maxPixels = 24_000_000;

function jpegDimensions(bytes: Buffer) {
  let offset = 2;
  while (offset + 8 <= bytes.length && bytes[offset] === 0xff) {
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) break;
    const size = bytes.readUInt16BE(offset);
    if (size < 2 || offset + size > bytes.length) break;
    const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (frame && size >= 8) return { height: bytes.readUInt16BE(offset + 3), width: bytes.readUInt16BE(offset + 5) };
    offset += size;
  }
  return null;
}

const imageSizeAllowed = (width: number, height: number) => width > 0 && height > 0 && width * height <= maxPixels;

export function detectFile(bytes: Buffer, filename: string) {
  if (!bytes.length || bytes.length > config().MAX_UPLOAD_MB * 1024 * 1024) {
    throw new AppError(`Upload a nonempty file up to ${config().MAX_UPLOAD_MB} MB.`, 413);
  }
  if (/\.pdf$/i.test(filename) && bytes.subarray(0, PDF.length).equals(PDF)) return "application/pdf";
  if (/\.png$/i.test(filename) && bytes.subarray(0, PNG.length).equals(PNG)) {
    if (bytes.length >= 24 && imageSizeAllowed(bytes.readUInt32BE(16), bytes.readUInt32BE(20))) return "image/png";
    throw new AppError("The PNG exceeds the supported image dimensions.", 413);
  }
  if (/\.jpe?g$/i.test(filename) && bytes.subarray(0, JPEG.length).equals(JPEG)) {
    const dimensions = jpegDimensions(bytes);
    if (dimensions && imageSizeAllowed(dimensions.width, dimensions.height)) return "image/jpeg";
    throw new AppError("The JPEG has unsupported image dimensions.", 413);
  }
  if (/\.txt$/i.test(filename)) {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (text.trim() && !text.includes("\0")) return "text/plain";
    } catch { /* Upload format error below. */ }
  }
  throw new AppError("The file signature does not match a supported PDF, PNG, JPEG, or UTF-8 text file.", 415);
}

export type ExtractedPage = { page: number; text: string; ocr: boolean };
const validPage = (text: string) => /[\p{L}\p{N}]/u.test(text);

export async function extract(bytes: Buffer, mime: string, signal: AbortSignal, onOcr: () => Promise<void>): Promise<ExtractedPage[]> {
  const maxPages = config().MAX_DOCUMENT_PAGES;
  if (mime === "text/plain") {
    const parts = new TextDecoder().decode(bytes).split("\f").flatMap(section => {
      const chunks: string[] = [];
      let rest = section;
      while (rest.length > 12000) {
        const nextLine = rest.lastIndexOf("\n", 12000);
        const boundary = nextLine > 0 ? nextLine + 1 : 12000;
        chunks.push(rest.slice(0, boundary));
        rest = rest.slice(boundary);
      }
      return [...chunks, rest];
    });
    if (parts.length > maxPages) throw new AppError(`This text file exceeds the ${maxPages}-page processing limit.`, 422);
    return parts.map((text, i) => ({ page: i + 1, text, ocr: false }));
  }

  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  async function recognize(image: Buffer) {
    signal.throwIfAborted();
    await onOcr();
    const langPath = join(dirname(localRequire.resolve("@tesseract.js-data/eng")), "4.0.0_best_int");
    worker ??= await createWorker("eng", 1, { langPath, cachePath: tmpdir() });
    const local = worker;
    let rejectAbort: (() => void) | undefined;
    try {
      const cancelled = new Promise<never>((_, reject) => {
        rejectAbort = () => reject(signal.reason);
        signal.addEventListener("abort", rejectAbort, { once: true });
      });
      signal.throwIfAborted();
      const result = await Promise.race([local.recognize(image), cancelled]);
      return result.data.confidence >= 35 ? result.data.text : "";
    } finally {
      if (rejectAbort) signal.removeEventListener("abort", rejectAbort);
    }
  }

  try {
    if (mime.startsWith("image/")) {
      const image = await loadImage(bytes);
      if (!imageSizeAllowed(image.width, image.height)) throw new AppError("The image exceeds the supported dimensions.", 413);
      const scale = Math.min(1, 2300 / Math.max(image.width, image.height));
      const canvas = createCanvas(Math.ceil(image.width * scale), Math.ceil(image.height * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      const text = await recognize(canvas.toBuffer("image/png"));
      if (!validPage(text)) throw new AppError("OCR could not read this image. Try a sharper, upright scan.", 422);
      return [{ page: 1, text, ocr: true }];
    }

    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const pdfRoot = dirname(localRequire.resolve("pdfjs-dist/package.json"));
    const task = pdfjs.getDocument({
      data: new Uint8Array(bytes), enableXfa: false, useSystemFonts: true,
      maxImageSize: maxPixels, standardFontDataUrl: join(pdfRoot, "standard_fonts") + "/",
      cMapUrl: join(pdfRoot, "cmaps") + "/", cMapPacked: true, wasmUrl: join(pdfRoot, "wasm") + "/",
    });
    try {
      const pdf = await task.promise;
      if (pdf.numPages > maxPages) throw new AppError(`PDF exceeds the ${maxPages}-page processing limit.`, 422);
      const pages: ExtractedPage[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        signal.throwIfAborted();
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const text = content.items.flatMap(item => "str" in item ? [item.str, item.hasEOL ? "\n" : " "] : []).join("").trim();
        if ((text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 28) {
          if (text.length > 38000) throw new AppError(`Page ${i} exceeds the text density limit. Split the source or upload a shorter text version.`, 422);
          pages.push({ page: i, text, ocr: false });
        } else {
          const unscaled = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(2.5, 2300 / Math.max(unscaled.width, unscaled.height)) });
          const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
          await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
          const ocrText = await recognize(canvas.toBuffer("image/png"));
          pages.push({ page: i, text: validPage(ocrText) ? ocrText.slice(0, 38000) : text, ocr: true });
        }
        page.cleanup();
      }
      if (!pages.some(page => validPage(page.text))) throw new AppError("No usable text was found. Try a clearer scan or an unlocked PDF.", 422);
      return pages;
    } finally { await task.destroy(); }
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof AppError) throw error;
    throw new AppError("Could not read the document. Check for corruption, password protection, or an unreadable scan.", 422);
  } finally { await worker?.terminate(); }
}

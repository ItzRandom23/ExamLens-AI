import { createCanvas } from "@napi-rs/canvas";

const ascii = (text: string) => Buffer.from(text, "ascii");

function stream(content: Buffer, dictionary = "") {
  return Buffer.concat([ascii(`<< /Length ${content.length} ${dictionary} >>\nstream\n`), content, ascii("\nendstream")]);
}

function pdf(objects: (string | Buffer)[]) {
  const chunks = [ascii("%PDF-1.4\n")];
  const offsets = [0];
  let offset = chunks[0].length;
  for (const [index, object] of objects.entries()) {
    offsets.push(offset);
    const chunk = Buffer.concat([
      ascii(`${index + 1} 0 obj\n`), typeof object === "string" ? ascii(object) : object, ascii("\nendobj\n"),
    ]);
    chunks.push(chunk);
    offset += chunk.length;
  }
  const entries = offsets.slice(1).map(value => `${String(value).padStart(10, "0")} 00000 n \n`).join("");
  chunks.push(ascii(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`));
  return Buffer.concat(chunks);
}

const literal = (line: string) => line.replace(/[^\x20-\x7e]/g, "?").replace(/[\\()]/g, character => `\\${character}`);

export function textPdf(pages: string[][]) {
  const kids = pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ");
  const objects: (string | Buffer)[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (const [index, lines] of pages.entries()) {
    const contentId = 5 + index * 2;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    const content = lines.map(line => `(${literal(line)}) Tj T*\n`).join("");
    objects.push(stream(ascii(`BT /F1 12 Tf 18 TL 46 780 Td\n${content}ET`)));
  }
  return pdf(objects);
}

function examImage(lines: string[]) {
  const canvas = createCanvas(1200, 720);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#0b0b0b";
  for (const [index, line] of lines.entries()) {
    context.font = index ? "35px sans-serif" : "bold 43px sans-serif";
    context.fillText(line, 56, 112 + index * 70);
  }
  return canvas;
}

export function scannedImage(lines: string[]) {
  return examImage(lines).toBuffer("image/png");
}

export function scannedPdf(lines: string[]) {
  const page = examImage(lines);
  return pdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 360] /Resources << /XObject << /Scan 4 0 R >> >> /Contents 5 0 R >>",
    stream(page.toBuffer("image/jpeg"), `/Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`),
    stream(ascii("q 600 0 0 360 0 0 cm /Scan Do Q")),
  ]);
}

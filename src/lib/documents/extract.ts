import path from "node:path";

export interface ExtractionResult {
  text: string;
  kind: "document" | "spreadsheet" | "image" | "code";
  meta: Record<string, unknown>;
  warning?: string;
}

const TEXT_EXTENSIONS = [".txt", ".md", ".csv", ".tsv", ".json", ".html", ".htm", ".js", ".jsx", ".ts", ".tsx", ".py", ".sql", ".php", ".css", ".xml", ".yml", ".yaml", ".log"];
const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif"];

/**
 * Extracts readable text from an uploaded file.
 *
 * Everything returned here is UNTRUSTED content: the caller must wrap it before
 * it reaches a model (see `wrapUntrusted` / `buildSystemPrompt`).
 */
export async function extractText(filename: string, bytes: Buffer): Promise<ExtractionResult> {
  const ext = path.extname(filename).toLowerCase();

  if (IMAGE_EXTENSIONS.includes(ext)) {
    return {
      text: "",
      kind: "image",
      meta: { extension: ext },
      warning: "Images are analysed with a vision model rather than text extraction.",
    };
  }

  if (ext === ".pdf") {
    try {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: new Uint8Array(bytes) });
      const parsed = await parser.getText();
      await parser.destroy().catch(() => undefined);
      return {
        text: normalise(parsed.text),
        kind: "document",
        meta: { extension: ext, pages: parsed.total ?? parsed.pages?.length ?? 0 },
        warning: parsed.text.trim().length === 0 ? "No selectable text found — this PDF may be scanned images. Use Image Studio / vision analysis instead." : undefined,
      };
    } catch (error) {
      return { text: "", kind: "document", meta: { extension: ext }, warning: `PDF text extraction failed: ${(error as Error).message}` };
    }
  }

  if (ext === ".docx") {
    try {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer: bytes });
      return { text: normalise(result.value), kind: "document", meta: { extension: ext }, warning: result.messages?.length ? "Some content could not be converted." : undefined };
    } catch (error) {
      return { text: "", kind: "document", meta: { extension: ext }, warning: `DOCX extraction failed: ${(error as Error).message}` };
    }
  }

  if (ext === ".xlsx" || ext === ".xls") {
    return extractSpreadsheet(bytes, ext);
  }

  if (ext === ".pptx") {
    return extractPptx(bytes);
  }

  if (TEXT_EXTENSIONS.includes(ext)) {
    const text = decodeText(bytes);
    return { text: normalise(text), kind: ext === ".csv" || ext === ".tsv" ? "spreadsheet" : "code", meta: { extension: ext, lines: text.split("\n").length } };
  }

  return { text: "", kind: "document", meta: { extension: ext }, warning: `No text extractor available for "${ext}".` };
}

function decodeText(bytes: Buffer): string {
  // Strip a UTF-8 BOM and fall back to latin1 when UTF-8 decoding produces replacement chars.
  const utf8 = bytes.toString("utf8").replace(/^\uFEFF/, "");
  if (utf8.includes("\uFFFD") && bytes.length > 0) {
    try {
      return new TextDecoder("windows-1252", { fatal: false }).decode(bytes);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

async function extractSpreadsheet(bytes: Buffer, ext: string): Promise<ExtractionResult> {
  if (ext === ".xls") {
    return { text: "", kind: "spreadsheet", meta: { extension: ext }, warning: "Legacy .xls files must be re-saved as .xlsx or .csv for analysis." };
  }
  try {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(bytes);
    const sharedRaw = zip.file("xl/sharedStrings.xml") ? await zip.file("xl/sharedStrings.xml")!.async("string") : "";
    const shared = [...sharedRaw.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1]));
    const sheetPaths = Object.keys(zip.files)
      .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
      .sort();
    const sheets: string[] = [];
    for (const sheetPath of sheetPaths.slice(0, 8)) {
      const xml = await zip.file(sheetPath)!.async("string");
      const rows: string[] = [];
      for (const rowMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells: string[] = [];
        for (const cellMatch of rowMatch[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>|<c([^>]*)\/>/g)) {
          const attrs = cellMatch[1] ?? cellMatch[3] ?? "";
          const inner = cellMatch[2] ?? "";
          const valueMatch = inner.match(/<v>([\s\S]*?)<\/v>/) ?? inner.match(/<t[^>]*>([\s\S]*?)<\/t>/);
          if (!valueMatch) {
            cells.push("");
            continue;
          }
          const isShared = /t="s"/.test(attrs);
          const isInline = /t="inlineStr"/.test(attrs);
          cells.push(isShared ? (shared[Number(valueMatch[1])] ?? "") : isInline ? decodeXml(valueMatch[1]) : decodeXml(valueMatch[1]));
        }
        rows.push(cells.join("\t"));
      }
      sheets.push(`### ${sheetPath.split("/").pop()}\n${rows.join("\n")}`);
    }
    const text = sheets.join("\n\n");
    return {
      text: normalise(text),
      kind: "spreadsheet",
      meta: { extension: ext, sheets: sheetPaths.length, sharedStrings: shared.length },
      warning: text.trim().length === 0 ? "No cell values could be read from this workbook." : undefined,
    };
  } catch (error) {
    return { text: "", kind: "spreadsheet", meta: { extension: ext }, warning: `Spreadsheet extraction failed: ${(error as Error).message}` };
  }
}

async function extractPptx(bytes: Buffer): Promise<ExtractionResult> {
  try {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(bytes);
    const slidePaths = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => Number(a.match(/\d+/)?.[0] ?? 0) - Number(b.match(/\d+/)?.[0] ?? 0));
    const slides: string[] = [];
    for (const slidePath of slidePaths.slice(0, 40)) {
      const xml = await zip.file(slidePath)!.async("string");
      const texts = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((match) => decodeXml(match[1]));
      slides.push(`### Slide ${slides.length + 1}\n${texts.join("\n")}`);
    }
    const text = slides.join("\n\n");
    return { text: normalise(text), kind: "document", meta: { extension: ".pptx", slides: slidePaths.length }, warning: text.trim() ? undefined : "No text found in this presentation." };
  } catch (error) {
    return { text: "", kind: "document", meta: { extension: ".pptx" }, warning: `PPTX extraction failed: ${(error as Error).message}` };
  }
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&");
}

function normalise(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .replace(/\u0000/g, "")
    .trim();
}

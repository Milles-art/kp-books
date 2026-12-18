import type { PDFDocumentProxy } from "pdfjs-dist";
import type { BookChapter } from "@/lib/models";

// pdf.js touches browser globals on import, so it is loaded only when the admin picks a file.
const RENDER_WIDTH = 1400;
const MAX_RENDER_DIMENSION = 4096;
const MAX_RENDER_PIXELS = 8_000_000;
const MAX_PDF_PAGES = 2000;
const MAX_PDF_IMAGE_PIXELS = 20_000_000;
const MAX_OUTLINE_ITEMS = 4000;
export const MAX_PDF_BYTES = 100 * 1024 * 1024;
const MAX_CHAPTERS = 150;
const MAX_CHAPTER_TITLE = 160;

export type PdfProgress = { done: number; total: number };

type OutlineItem = {
  title: string;
  dest: string | unknown[] | null;
  url: string | null;
  unsafeUrl?: string;
  items: OutlineItem[];
};

async function openPdf(file: File) {
  if (file.size > MAX_PDF_BYTES || file.size === 0) throw new Error("Choose a PDF between 1 byte and 100 MB.");
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, maxImageSize: MAX_PDF_IMAGE_PIXELS,
    canvasMaxAreaInBytes: MAX_PDF_IMAGE_PIXELS * 4, stopAtErrors: true });
  try {
    const pdf = await until(task.promise, 30_000, "Opening the PDF timed out.");
    return { pdf, close: () => task.destroy() };
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

function until<T>(promise: Promise<T>, milliseconds: number, message: string, cancel?: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      try { cancel?.(); } catch { /* Timeout remains the reported failure. */ }
      reject(new Error(message));
    }, milliseconds);
    promise.then(resolve, reject).finally(() => clearTimeout(timeout));
  });
}

async function chapterPage(pdf: PDFDocumentProxy, destination: string | unknown[]): Promise<number | null> {
  const explicit = typeof destination === "string" ? await pdf.getDestination(destination) : destination;
  const target: unknown = explicit?.[0];
  if (typeof target === "number") return target + 1;
  if (target && typeof target === "object" && "num" in target && "gen" in target &&
      typeof target.num === "number" && typeof target.gen === "number") {
    return (await pdf.getPageIndex({ num: target.num, gen: target.gen })) + 1;
  }
  return null;
}

async function pdfContents(pdf: PDFDocumentProxy): Promise<BookChapter[]> {
  const outline: OutlineItem[] = (await until(pdf.getOutline(), 15_000, "Reading the PDF outline timed out.")) ?? [];
  const remaining = outline.slice(0, MAX_OUTLINE_ITEMS).reverse();
  const chapters: BookChapter[] = [];
  const deadline = Date.now() + 15_000;
  let visited = 0;
  while (remaining.length > 0 && chapters.length < MAX_CHAPTERS && visited++ < MAX_OUTLINE_ITEMS && Date.now() < deadline) {
    const item = remaining.pop()!;
    for (let i = Math.min(item.items.length, MAX_OUTLINE_ITEMS - remaining.length) - 1; i >= 0; i--) remaining.push(item.items[i]);
    if (!item.dest || item.url || item.unsafeUrl) continue;
    const title = item.title.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim()
      .slice(0, MAX_CHAPTER_TITLE).replace(/[\ud800-\udbff]$/u, "").trimEnd();
    if (!title) continue;

    // A single broken link should not hide the other chapters.
    const page = await until(chapterPage(pdf, item.dest), Math.min(3000, Math.max(1, deadline - Date.now())), "The PDF outline link timed out.").catch(() => null);
    if (page !== null && Number.isSafeInteger(page) && page >= 1 && page <= pdf.numPages) {
      chapters.push({ title, page });
    }
  }
  return chapters.sort((a, b) => a.page - b.page);
}

/** Renders every page of the PDF to a WebP image and hands it to `onPage` in order. */
export async function renderPdfPages(
  file: File,
  onPage: (pageNumber: number, image: Blob) => Promise<void>,
  onProgress: (p: PdfProgress) => void,
): Promise<{ total: number; contents: BookChapter[] }> {
  const { pdf, close } = await openPdf(file);
  const total = pdf.numPages;
  try {
    if (!Number.isSafeInteger(total) || total < 1 || total > MAX_PDF_PAGES) throw new Error("PDFs must contain 1 to 2,000 pages.");
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not supported in this browser");
    for (let n = 1; n <= total; n++) {
      const page = await until(pdf.getPage(n), 20_000, `Opening page ${n} timed out.`);
      try {
        const base = page.getViewport({ scale: 1 });
        if (!Number.isFinite(base.width) || !Number.isFinite(base.height) || base.width <= 0 || base.height <= 0) {
          throw new Error(`Page ${n} has invalid dimensions.`);
        }
        const scale = Math.min(RENDER_WIDTH / base.width, MAX_RENDER_DIMENSION / base.height,
          Math.sqrt(MAX_RENDER_PIXELS / (base.width * base.height)));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        if (canvas.width * canvas.height > MAX_RENDER_PIXELS || canvas.width > MAX_RENDER_DIMENSION || canvas.height > MAX_RENDER_DIMENSION) {
          throw new Error(`Page ${n} exceeds the safe rendering size.`);
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        const render = page.render({ canvas, canvasContext: context, viewport });
        await until(render.promise, 30_000, `Rendering page ${n} timed out.`, () => render.cancel());
        const blob = await until(new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not render page"))), "image/webp", 0.82),
        ), 15_000, `Encoding page ${n} timed out.`);
        if (blob.size > 12 * 1024 * 1024) throw new Error(`Page ${n} exceeds the upload size limit.`);
        await onPage(n, blob);
        onProgress({ done: n, total });
      } finally { page.cleanup(); }
    }
    const contents = await pdfContents(pdf).catch(() => []);
    return { total, contents };
  } finally {
    await close();
  }
}

import { jsPDF } from "jspdf";
import JSZip from "jszip";
import { BookPageSize, PhotoItem, PrintDpi } from "../types/studio";

// Standard CRC32 table for PNG chunk checksum
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Injects a valid PNG pHYs chunk right after IHDR so print tools read the exact DPI (>= 300).
 */
export function setPngDpi(pngBytes: Uint8Array, dpi: number): Uint8Array {
  const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) return pngBytes;
  }

  const pxPerMeter = Math.round(dpi / 0.0254);

  // Build 21-byte pHYs chunk: length(4) + "pHYs"(4) + data(9) + crc(4)
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9, false); // data length = 9
  chunk[4] = 112; // 'p'
  chunk[5] = 72;  // 'H'
  chunk[6] = 89;  // 'Y'
  chunk[7] = 115; // 's'
  view.setUint32(8, pxPerMeter, false);
  view.setUint32(12, pxPerMeter, false);
  chunk[16] = 1; // unit = meter

  const crc = crc32(chunk.subarray(4, 17));
  view.setUint32(17, crc, false);

  // Find end of IHDR (always 8-byte sig + 25-byte IHDR = byte 33)
  const insertPos = 33;
  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.subarray(0, insertPos), 0);
  out.set(chunk, insertPos);
  out.set(pngBytes.subarray(insertPos), insertPos + chunk.length);
  return out;
}

export async function dataUrlToBytes(dataUrl: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const buf = await blob.arrayBuffer();
  return { bytes: new Uint8Array(buf), mime: blob.type || "image/png" };
}

export function bytesToDataUrl(bytes: Uint8Array, mime = "image/png"): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

export async function applyDpiToPngDataUrl(dataUrl: string, dpi: PrintDpi): Promise<string> {
  const { bytes, mime } = await dataUrlToBytes(dataUrl);
  if (!mime.includes("png")) return dataUrl;
  const stamped = setPngDpi(bytes, dpi);
  return bytesToDataUrl(stamped, "image/png");
}

function getPdfPageConfig(pageSize: BookPageSize) {
  if (pageSize === "a4") {
    return {
      format: "a4" as const,
      unit: "mm" as const,
      width: 210,
      height: 297,
    };
  }
  return {
    format: "letter" as const,
    unit: "in" as const,
    width: 8.5,
    height: 11,
  };
}

/**
 * Ensures any photo source (including .jpg curated assets) is converted to lossless Data URL
 * WITHOUT reducing its native pixel dimensions.
 */
async function resolveFullResolutionImage(photo: PhotoItem): Promise<{
  dataUrl: string;
  format: "PNG" | "JPEG";
  width: number;
  height: number;
}> {
  if (photo.dataUrl.startsWith("data:image/png")) {
    return {
      dataUrl: photo.dataUrl,
      format: "PNG",
      width: photo.width,
      height: photo.height,
    };
  }
  if (photo.dataUrl.startsWith("data:image/jpeg")) {
    return {
      dataUrl: photo.dataUrl,
      format: "JPEG",
      width: photo.width,
      height: photo.height,
    };
  }

  // Relative asset path (e.g. /src/assets/images/...): draw at full naturalWidth x naturalHeight
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const w = img.naturalWidth || photo.width;
      const h = img.naturalHeight || photo.height;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas unavailable"));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve({
        dataUrl: canvas.toDataURL("image/png"),
        format: "PNG",
        width: w,
        height: h,
      });
    };
    img.onerror = () => reject(new Error(`Unable to load ${photo.title}`));
    img.src = photo.dataUrl;
  });
}

export async function exportSinglePhotoAsPdf(
  photo: PhotoItem,
  pageSize: BookPageSize = photo.pageSize || "us-letter"
): Promise<Blob> {
  const cfg = getPdfPageConfig(pageSize);
  const doc = new jsPDF({
    orientation: "portrait",
    unit: cfg.unit,
    format: cfg.format,
    compress: false,
  });

  const resolved = await resolveFullResolutionImage(photo);
  const imgRatio = resolved.width / Math.max(1, resolved.height);
  const pageRatio = cfg.width / cfg.height;

  let drawW = cfg.width;
  let drawH = cfg.height;
  let offsetX = 0;
  let offsetY = 0;

  if (Math.abs(imgRatio - pageRatio) > 0.02) {
    if (imgRatio > pageRatio) {
      drawW = cfg.width;
      drawH = cfg.width / imgRatio;
      offsetY = (cfg.height - drawH) / 2;
    } else {
      drawH = cfg.height;
      drawW = cfg.height * imgRatio;
      offsetX = (cfg.width - drawW) / 2;
    }
  }

  // Embed at 100% native resolution with lossless compression ('NONE')
  doc.addImage(resolved.dataUrl, resolved.format, offsetX, offsetY, drawW, drawH, undefined, "NONE");
  return doc.output("blob");
}

export async function exportBookAsPdf(options: {
  pages: PhotoItem[];
  pageSize: BookPageSize;
  bookTitle: string;
  bookSubtitle: string;
  includeCover: boolean;
  onProgress?: (pct: number) => void;
}): Promise<Blob> {
  const { pages, pageSize, bookTitle, bookSubtitle, includeCover, onProgress } = options;
  const cfg = getPdfPageConfig(pageSize);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: cfg.unit,
    format: cfg.format,
    compress: false,
  });

  let isFirstPdfPage = true;

  if (includeCover) {
    isFirstPdfPage = false;
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, cfg.width, cfg.height, "F");

    const margin = cfg.unit === "in" ? 0.75 : 19;
    doc.setDrawColor(17, 17, 19);
    doc.setLineWidth(cfg.unit === "in" ? 0.03 : 0.8);
    doc.rect(margin, margin, cfg.width - margin * 2, cfg.height - margin * 2);

    doc.setTextColor(17, 17, 19);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(28);
    doc.text(bookTitle || "Coloring Book", cfg.width / 2, cfg.height * 0.42, {
      align: "center",
      maxWidth: cfg.width - margin * 3,
    });

    if (bookSubtitle.trim()) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(13);
      doc.setTextColor(80, 80, 86);
      doc.text(bookSubtitle.trim(), cfg.width / 2, cfg.height * 0.5, {
        align: "center",
        maxWidth: cfg.width - margin * 3,
      });
    }

    doc.setFontSize(10);
    doc.setTextColor(120, 120, 126);
    doc.text(
      `${pages.length} Print-Ready Pages · ${pageSize === "a4" ? "A4" : "US Letter (8.5 × 11 in)"}`,
      cfg.width / 2,
      cfg.height - margin * 1.6,
      { align: "center" }
    );
  }

  for (let i = 0; i < pages.length; i++) {
    if (!isFirstPdfPage) {
      doc.addPage(cfg.format, "portrait");
    }
    isFirstPdfPage = false;

    const photo = pages[i];
    const resolved = await resolveFullResolutionImage(photo);

    const imgRatio = resolved.width / Math.max(1, resolved.height);
    const pageRatio = cfg.width / cfg.height;

    let drawW = cfg.width;
    let drawH = cfg.height;
    let offsetX = 0;
    let offsetY = 0;

    if (Math.abs(imgRatio - pageRatio) > 0.02) {
      if (imgRatio > pageRatio) {
        drawW = cfg.width;
        drawH = cfg.width / imgRatio;
        offsetY = (cfg.height - drawH) / 2;
      } else {
        drawH = cfg.height;
        drawW = cfg.height * imgRatio;
        offsetX = (cfg.width - drawW) / 2;
      }
    }

    // Lossless 'NONE' preserves 100% pixel resolution of every page
    doc.addImage(resolved.dataUrl, resolved.format, offsetX, offsetY, drawW, drawH, undefined, "NONE");
    onProgress?.(Math.round(((i + 1) / pages.length) * 100));
  }

  return doc.output("blob");
}

export async function exportBookAsZip(options: {
  pages: PhotoItem[];
  bookTitle: string;
  onProgress?: (pct: number) => void;
}): Promise<Blob> {
  const { pages, bookTitle, onProgress } = options;
  const zip = new JSZip();
  const safeFolder = (bookTitle || "coloring-book")
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-|-$/g, "") || "coloring-book";

  const folder = zip.folder(safeFolder) ?? zip;
  const manifestLines: string[] = [
    `Book Title: ${bookTitle || "Coloring Book"}`,
    `Total Pages: ${pages.length}`,
    `Resolution Policy: 100% Original Full Resolution (No Downscaling)`,
    "",
  ];

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const num = String(i + 1).padStart(2, "0");
    const slug = (page.title || `page-${num}`)
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || `page-${num}`;

    const { bytes, mime } = await dataUrlToBytes(page.dataUrl);
    const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : "png";
    const finalBytes = ext === "png" && page.dpi ? setPngDpi(bytes, page.dpi) : bytes;
    const filename = `${num}_${slug}.${ext}`;

    // STORE / lossless binary write — zero pixel/resolution reduction
    folder.file(filename, finalBytes, { compression: "STORE" });
    manifestLines.push(
      `${filename} | ${page.width}x${page.height} px | ${page.dpi ? `${page.dpi} DPI` : "Original DPI"} | ${
        page.colorMode === "bw"
          ? "Black & White Line Art"
          : page.colorMode === "grayscale"
          ? "Grayscale"
          : "Full Image"
      }`
    );

    onProgress?.(Math.round(((i + 1) / pages.length) * 100));
  }

  folder.file("manifest.txt", manifestLines.join("\n"));

  return zip.generateAsync({ type: "blob" });
}

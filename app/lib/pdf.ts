"use client";

import type { TextContent, TextItem } from "pdfjs-dist/types/src/display/api";

let workerConfigured = false;

export type PdfPage = {
  image: string;
  embeddedText: string;
  hasEmbeddedText: boolean;
};

export async function extractPdf(
  file: File,
  scale = 2,
): Promise<PdfPage[]> {
  const pdfjsLib = await import("pdfjs-dist");

  if (!workerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
    workerConfigured = true;
  }

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pages: PdfPage[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);

    const textContent = await page.getTextContent();
    const embeddedText = formatTextContent(textContent);
    const hasEmbeddedText = embeddedText.replace(/\s+/g, "").length >= 20;

    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d")!;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const image = canvas.toDataURL("image/png");

    pages.push({ image, embeddedText, hasEmbeddedText });
  }

  return pages;
}

function formatTextContent(textContent: TextContent): string {
  const items = textContent.items.filter(
    (i): i is TextItem => "str" in i && i.str.length > 0,
  );
  if (items.length === 0) return "";

  const styles =
    (textContent as { styles?: Record<string, { fontFamily?: string }> })
      .styles ?? {};
  const isBold = (fontName?: string): boolean => {
    if (!fontName) return false;
    const family = styles[fontName]?.fontFamily ?? "";
    return (
      /bold|black|heavy|semibold/i.test(family) ||
      /bold|black|heavy/i.test(fontName)
    );
  };

  const allHeights = items
    .map((i) => Math.abs(i.transform[3]))
    .filter((h) => h > 0)
    .sort((a, b) => a - b);
  const roughMedian = allHeights[Math.floor(allHeights.length / 2)] || 10;
  const yTol = Math.max(2, roughMedian * 0.5);

  type RawPart = { str: string; height: number; bold: boolean; x: number };
  type RawLine = { y: number; parts: RawPart[] };
  const rawLines: RawLine[] = [];
  let cur: RawLine | null = null;

  const flush = () => {
    if (cur && cur.parts.some((p) => p.str.trim())) rawLines.push(cur);
    cur = null;
  };

  for (const item of items) {
    const y = item.transform[5];
    const h = Math.abs(item.transform[3]);
    const raw: RawPart = {
      str: item.str,
      height: h,
      bold: isBold(item.fontName),
      x: item.transform[4],
    };

    if (!cur || Math.abs(cur.y - y) > yTol) {
      flush();
      cur = { y, parts: [raw] };
    } else {
      cur.parts.push(raw);
    }

    if (item.hasEOL) flush();
  }
  flush();

  type Line = {
    y: number;
    x: number;
    text: string;
    avgH: number;
    boldRatio: number;
    startsBold: boolean;
  };
  const lines: Line[] = rawLines
    .map((l) => {
      const text = l.parts
        .map((p) => p.str)
        .join("")
        .replace(/\s+/g, " ")
        .trim();
      let totalH = 0;
      let totalN = 0;
      let boldN = 0;
      for (const p of l.parts) {
        const n = p.str.length;
        totalH += p.height * n;
        totalN += n;
        if (p.bold) boldN += n;
      }
      const firstContent = l.parts.find((p) => p.str.trim().length > 0);
      return {
        y: l.y,
        x: Math.min(...l.parts.map((p) => p.x)),
        text,
        avgH: totalN ? totalH / totalN : 0,
        boldRatio: totalN ? boldN / totalN : 0,
        startsBold: firstContent?.bold ?? false,
      };
    })
    .filter((l) => l.text.length > 0);

  if (lines.length === 0) return "";

  const longLines = lines.filter((l) => l.text.length >= 40);
  const bodySample = longLines.length ? longLines : lines;
  const heightSample = bodySample.map((l) => l.avgH).sort((a, b) => a - b);
  const bodyH = heightSample[Math.floor(heightSample.length / 2)] || roughMedian;
  const xSample = bodySample.map((l) => l.x).sort((a, b) => a - b);
  const baseX = xSample[Math.floor(xSample.length / 2)] || 0;
  const indentTol = bodyH * 1.5;

  const isIndented = (l: Line) => l.x > baseX + indentTol;

  const out: string[] = [];
  const pushBlank = () => {
    if (out.length > 0 && out[out.length - 1] !== "") out.push("");
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const ratio = line.avgH / bodyH;
    const prev = lines[i - 1];
    const gap = prev ? prev.y - line.y : 0;
    const bigGap = gap > bodyH * 1.8;

    let prefix = "";
    if (ratio >= 1.5) prefix = "# ";
    else if (ratio >= 1.2) prefix = "## ";
    else if (line.boldRatio > 0.6 && line.text.length < 120) prefix = "### ";

    const isHeading = prefix !== "";
    let bulletPrefix = "";

    if (!isHeading && isIndented(line)) {
      const prevIndented = prev ? isIndented(prev) : false;
      const prevEndsColon = prev ? /:\s*$/.test(prev.text) : false;
      const prevEndsSentence = prev ? /[.!?)]\s*$/.test(prev.text) : false;

      const isNewBullet =
        !prevIndented ||
        prevEndsColon ||
        (line.startsBold && prevEndsSentence);

      bulletPrefix = isNewBullet ? "- " : "  ";
      if (isNewBullet && !prevIndented) pushBlank();
    }

    if (isHeading || bigGap) pushBlank();
    out.push(prefix + bulletPrefix + line.text);
    if (isHeading) pushBlank();
  }

  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

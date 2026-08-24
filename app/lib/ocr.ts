"use client";

import { extractPdf } from "./pdf";

export type OCRMode = "tesseract" | "gemini";

export type OCROptions = {
  mode: OCRMode;
  language: string;
};

export type OCRMethod = "embedded" | "tesseract" | "gemini";

export type OCRProgress = {
  stage: "preparing" | "extracting" | "recognizing" | "done";
  page: number;
  totalPages: number;
  overall: number;
  method?: OCRMethod;
};

export type OCRResult = {
  text: string;
  previews: string[];
  method: OCRMethod;
};

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function joinPages(texts: string[]): string {
  return texts
    .map((t, i) =>
      texts.length > 1 ? `--- Page ${i + 1} ---\n\n${t.trim()}\n` : t.trim(),
    )
    .join("\n");
}

async function ocrWithGemini(dataUrl: string): Promise<string> {
  const res = await fetch("/api/ocr-gemini", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: dataUrl }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    text?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Gemini OCR failed (${res.status})`);
  }
  return data.text ?? "";
}

export async function runOCR(
  file: File,
  onProgress: (p: OCRProgress) => void,
  options: OCROptions = { mode: "tesseract", language: "eng" },
): Promise<OCRResult> {
  const { mode, language } = options;
  const isPdf =
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf");

  onProgress({
    stage: "preparing",
    page: 0,
    totalPages: 1,
    overall: 0,
  });

  let previews: string[];
  let images: string[];
  let embeddedTexts: (string | null)[];

  if (isPdf) {
    const pages = await extractPdf(file);
    previews = pages.map((p) => p.image);
    images = pages.map((p) => p.image);
    embeddedTexts = pages.map((p) => (p.hasEmbeddedText ? p.embeddedText : null));
  } else {
    const dataUrl = await fileToDataUrl(file);
    previews = [dataUrl];
    images = [dataUrl];
    embeddedTexts = [null];
  }

  const totalPages = images.length;

  if (
    mode === "tesseract" &&
    embeddedTexts.every((t) => t !== null && t.length > 0)
  ) {
    onProgress({
      stage: "done",
      page: totalPages,
      totalPages,
      overall: 100,
      method: "embedded",
    });
    return {
      text: joinPages(embeddedTexts as string[]),
      previews,
      method: "embedded",
    };
  }

  const texts: string[] = [];
  let usedTesseractOrEmbedded = false;

  if (mode === "gemini") {
    for (let i = 0; i < images.length; i++) {
      const page = i + 1;
      onProgress({
        stage: "recognizing",
        page,
        totalPages,
        overall: (i / totalPages) * 100,
        method: "gemini",
      });
      const text = await ocrWithGemini(images[i]);
      texts.push(text);
    }

    onProgress({
      stage: "done",
      page: totalPages,
      totalPages,
      overall: 100,
      method: "gemini",
    });

    return { text: joinPages(texts), previews, method: "gemini" };
  }

  const Tesseract = (await import("tesseract.js")).default;
  const worker = await Tesseract.createWorker(language);

  try {
    for (let i = 0; i < images.length; i++) {
      const page = i + 1;
      const embedded = embeddedTexts[i];

      onProgress({
        stage: embedded ? "extracting" : "recognizing",
        page,
        totalPages,
        overall: (i / totalPages) * 100,
        method: embedded ? "embedded" : "tesseract",
      });

      if (embedded) {
        texts.push(embedded);
      } else {
        const { data } = await worker.recognize(images[i]);
        texts.push(data.text);
        usedTesseractOrEmbedded = true;
      }
    }
  } finally {
    await worker.terminate();
  }

  onProgress({
    stage: "done",
    page: totalPages,
    totalPages,
    overall: 100,
  });

  return {
    text: joinPages(texts),
    previews,
    method: usedTesseractOrEmbedded ? "tesseract" : "embedded",
  };
}

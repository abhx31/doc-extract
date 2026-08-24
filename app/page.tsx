"use client";

import { useCallback, useMemo, useState } from "react";
import { useDropzone } from "react-dropzone";
import { runOCR, type OCRMethod, type OCRProgress } from "./lib/ocr";

const ACCEPTED = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "application/pdf": [".pdf"],
};

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [text, setText] = useState<string>("");
  const [progress, setProgress] = useState<OCRProgress | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState<OCRMethod | null>(null);
  const [useGemini, setUseGemini] = useState(false);

  const onDrop = useCallback((accepted: File[]) => {
    const f = accepted[0];
    if (!f) return;
    setFile(f);
    setPreviews([]);
    setText("");
    setProgress(null);
    setError(null);
    setMethod(null);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED,
    multiple: false,
  });

  async function handleExtract() {
    if (!file) return;
    setIsProcessing(true);
    setError(null);
    setText("");
    try {
      const result = await runOCR(file, setProgress, {
        mode: useGemini ? "gemini" : "tesseract",
        language: "eng",
      });
      setPreviews(result.previews);
      setText(result.text);
      setMethod(result.method);
    } catch (e) {
      setError(e instanceof Error ? e.message : "OCR failed");
    } finally {
      setIsProcessing(false);
    }
  }

  function handleReset() {
    setFile(null);
    setPreviews([]);
    setText("");
    setProgress(null);
    setError(null);
    setMethod(null);
  }

  async function handleCopy() {
    if (!text) return;
    await navigator.clipboard.writeText(text);
  }

  function handleDownload() {
    if (!text) return;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${file?.name.replace(/\.[^.]+$/, "") ?? "extracted"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const progressLabel = useMemo(() => {
    if (!progress) return "";
    if (progress.stage === "preparing") return "Preparing document…";
    if (progress.stage === "done") return "Done";
    const verb =
      progress.stage === "extracting" ? "Extracting" : "Recognizing";
    return `${verb} page ${progress.page} of ${progress.totalPages}`;
  }, [progress]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          OCR Document Extractor
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Upload an image or PDF. Text is extracted in your browser — nothing
          is sent to a server.
        </p>
      </header>

      {!file && (
        <div
          {...getRootProps()}
          className={`flex min-h-[280px] cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
            isDragActive
              ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
              : "border-neutral-300 hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500"
          }`}
        >
          <input {...getInputProps()} />
          <div className="text-4xl">📄</div>
          <div className="text-base font-medium">
            {isDragActive ? "Drop the file here" : "Drag & drop a file here"}
          </div>
          <div className="text-sm text-neutral-500">
            or click to browse — PNG, JPG, WEBP, PDF
          </div>
        </div>
      )}

      {file && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex min-w-0 items-center gap-3">
            <span className="text-xl">📎</span>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{file.name}</div>
              <div className="text-xs text-neutral-500">
                {(file.size / 1024).toFixed(1)} KB · {file.type || "unknown"}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={useGemini}
                onChange={(e) => setUseGemini(e.target.checked)}
                disabled={isProcessing}
                className="h-4 w-4 accent-sky-600"
              />
              <span className="font-medium">High accuracy</span>
              <span className="text-neutral-500">(Google Gemini)</span>
            </label>
            <button
              onClick={handleExtract}
              disabled={isProcessing}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isProcessing ? "Extracting…" : "Extract text"}
            </button>
            <button
              onClick={handleReset}
              disabled={isProcessing}
              className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-neutral-100 disabled:opacity-60 dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {progress && progress.stage !== "done" && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-neutral-600 dark:text-neutral-400">
              {progressLabel}
            </span>
            <span className="tabular-nums text-neutral-600 dark:text-neutral-400">
              {Math.round(progress.overall)}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
            <div
              className="h-full bg-blue-600 transition-[width] duration-200"
              style={{ width: `${progress.overall}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {(previews.length > 0 || text) && (
        <div className="grid flex-1 gap-4 lg:grid-cols-2">
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
              Original
            </h2>
            <div className="flex max-h-[70vh] flex-col gap-3 overflow-auto rounded-lg border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900">
              {previews.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Page ${i + 1}`}
                  className="w-full rounded border border-neutral-200 bg-white dark:border-neutral-800"
                />
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
                  Extracted text
                </h2>
                {method && <MethodBadge method={method} />}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleCopy}
                  disabled={!text}
                  className="rounded-md border border-neutral-300 px-3 py-1 text-xs font-medium transition-colors hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  Copy
                </button>
                <button
                  onClick={handleDownload}
                  disabled={!text}
                  className="rounded-md border border-neutral-300 px-3 py-1 text-xs font-medium transition-colors hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  Download .txt
                </button>
              </div>
            </div>
            <textarea
              readOnly
              value={text}
              placeholder="Extracted text will appear here…"
              className="max-h-[70vh] min-h-[300px] w-full flex-1 resize-none rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-mono text-sm dark:border-neutral-800 dark:bg-neutral-900"
            />
          </section>
        </div>
      )}
    </main>
  );
}

function MethodBadge({ method }: { method: OCRMethod }) {
  const styles: Record<OCRMethod, { label: string; className: string; title: string }> = {
    embedded: {
      label: "Native PDF",
      className:
        "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
      title: "Text was extracted directly from the PDF",
    },
    tesseract: {
      label: "Tesseract",
      className:
        "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
      title: "Text was recognized in-browser with Tesseract.js",
    },
    gemini: {
      label: "Gemini",
      className:
        "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
      title: "Text was extracted by Google Gemini (high accuracy)",
    },
  };
  const s = styles[method];
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${s.className}`}
      title={s.title}
    >
      {s.label}
    </span>
  );
}

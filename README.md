# doc-extract

A Next.js web app that extracts text from images and PDFs — right in the browser.

Drop a file, get plain text out. Uses client-side OCR for images and direct text extraction for native PDFs, with an optional Google Gemini "high accuracy" mode for tough documents.

## Features

- **Drag-and-drop upload** — PNG, JPG, WEBP, PDF (single or multi-page)
- **Native PDF text extraction** — perfect accuracy for text-based PDFs (via `pdfjs-dist`)
- **Client-side OCR** — Tesseract.js runs in the browser, no server needed, unlimited free usage
- **High-accuracy mode (optional)** — Google Gemini API for handwriting, low-quality scans, or complex layouts
- **Heading + bullet detection** — infers document structure and emits markdown (`#`, `##`, `- `)
- **Side-by-side preview** — original document next to the extracted text
- **Per-page progress** — see which page is being processed
- **Copy to clipboard + download as `.txt`**

## How it works

```
Upload  →  Detect type
          ├─ Image (PNG/JPG/WEBP)
          │    └─ Tesseract.js (browser) OR Gemini API (opt-in)
          │
          └─ PDF
               ├─ Rendered to per-page canvases (pdfjs-dist)
               ├─ Try extracting embedded text per page
               │    ├─ Success → use it (perfect, free, fast)
               │    └─ Empty  → fall back to Tesseract.js / Gemini
               └─ Combine pages into single output
```

Everything except the optional Gemini call runs client-side, so the app scales to any number of users at zero server cost.

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router, Turbopack)
- [React 19](https://react.dev)
- [Tailwind CSS 4](https://tailwindcss.com)
- [Tesseract.js](https://tesseract.projectnaptha.com) — client-side OCR (WebAssembly port of Tesseract)
- [pdfjs-dist](https://mozilla.github.io/pdf.js/) — PDF rendering and text extraction
- [react-dropzone](https://react-dropzone.js.org) — drag-and-drop upload
- [Google Gemini API](https://ai.google.dev) — optional high-accuracy OCR

## Getting started

### 1. Install
```bash
npm install
```

### 2. (Optional) Set up Google Gemini for high-accuracy mode

Skip this step if you only want to use free client-side Tesseract.

- Go to [aistudio.google.com](https://aistudio.google.com) → **Get API key** → **Create API key in new project**
- Copy `.env.example` to `.env` and paste your key:
  ```
  GEMINI_API_KEY=AIzaSy...your_key_here
  ```
- Optionally override the model:
  ```
  GEMINI_MODEL=gemini-3.6-flash
  ```

Free tier: **1,500 requests/day, no credit card required.**

### 3. Run
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Usage

1. Drop a file (or click to browse)
2. **(Optional)** Tick **High accuracy (Google Gemini)** if you need better OCR — requires the key from step 2 above
3. Click **Extract text**
4. Copy the result or download it as `.txt`

The badge next to "Extracted text" tells you which method was used:

| Badge | What it means |
|-------|---------------|
| 🟢 **Native PDF** | Text was pulled directly from the PDF's text layer — perfect accuracy |
| 🟡 **Tesseract** | Text was recognized in-browser with Tesseract.js — decent accuracy, unlimited free |
| 🔵 **Gemini** | Text was extracted via Google Gemini — highest accuracy, uses your free quota |

## Project structure

```
app/
├── api/
│   └── ocr-gemini/route.ts    # Server route — proxies to Gemini, keeps API key secret
├── lib/
│   ├── ocr.ts                 # runOCR() — orchestrates Tesseract / Gemini / embedded extraction
│   └── pdf.ts                 # extractPdf() — renders pages, extracts embedded text with heading/bullet detection
├── layout.tsx
└── page.tsx                   # Main UI — upload, progress, preview, results
```

## Deployment (Vercel)

1. Push this repo to GitHub
2. Import it at [vercel.com/new](https://vercel.com/new)
3. In the project's **Settings → Environment Variables**, add:
   - `GEMINI_API_KEY` — your Gemini key (if you want the high-accuracy mode in production)
4. Deploy. Vercel auto-detects Next.js — no build config needed.

## Free tier limits

| Provider | Limit | Cost after |
|----------|-------|-----------|
| Tesseract.js | Unlimited (runs in user's browser) | Free forever |
| Gemini API | 1,500 requests/day, 15/minute | Pay-as-you-go if enabled |

If you hit `Gemini HTTP 429`, you've been rate-limited — wait a minute.

If you hit `Gemini HTTP 404` about the model, Google may have renamed it. Fallbacks to try in `GEMINI_MODEL`:
- `gemini-3.6-flash` (current default)
- `gemini-2.0-flash`
- `gemini-1.5-flash`

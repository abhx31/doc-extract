import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

type Body = { image?: string };

const DEFAULT_MODEL = "gemini-3.6-flash";

const PROMPT = `You are an OCR engine. Extract ALL text from this image exactly as it appears.

Rules:
- Preserve the original reading order and structure.
- Use markdown: # for main headings, ## for sub-headings, ### for sub-sub-headings.
- Use "- " for bullet points; indent continuation lines with two spaces.
- Preserve paragraph breaks with blank lines.
- Do not summarize, translate, paraphrase, or add commentary.
- Do not skip any visible text (including captions, badges, labels, footnotes).
- Output ONLY the extracted text — no preamble like "Here is the text:".`;

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not set. Get a free key at aistudio.google.com and add it to .env.",
      },
      { status: 500 },
    );
  }

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const image = body.image;
  if (!image || typeof image !== "string") {
    return NextResponse.json(
      { error: "Missing 'image' field (expected data URL or base64 string)" },
      { status: 400 },
    );
  }

  let mimeType = "image/png";
  let base64 = image;
  if (image.startsWith("data:")) {
    const match = image.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      mimeType = match[1];
      base64 = match[2];
    }
  }

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;

  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: PROMPT },
              { inline_data: { mime_type: mimeType, data: base64 } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 8192,
        },
      }),
    },
  );

  if (!geminiRes.ok) {
    const errText = await geminiRes.text();
    return NextResponse.json(
      { error: `Gemini HTTP ${geminiRes.status}: ${errText.slice(0, 500)}` },
      { status: 502 },
    );
  }

  const data = (await geminiRes.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
    promptFeedback?: { blockReason?: string };
  };

  if (data.promptFeedback?.blockReason) {
    return NextResponse.json(
      { error: `Gemini blocked the request: ${data.promptFeedback.blockReason}` },
      { status: 502 },
    );
  }

  const candidate = data.candidates?.[0];
  if (!candidate) {
    return NextResponse.json(
      { error: "Gemini returned no candidates" },
      { status: 502 },
    );
  }

  const text =
    candidate.content?.parts
      ?.map((p) => p.text)
      .filter((t): t is string => Boolean(t))
      .join("") ?? "";

  return NextResponse.json({ text });
}

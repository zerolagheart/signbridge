import "server-only";

/** Optional server-side speech for languages the browser has no voice for (common for Marathi, Gujarati…). */
export function serverTtsAvailable(): boolean {
  return Boolean(process.env.GOOGLE_TTS_API_KEY);
}

export async function synthesize(text: string, bcp47: string, rate = 1): Promise<ArrayBuffer> {
  const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": process.env.GOOGLE_TTS_API_KEY ?? "" },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: bcp47 },
      audioConfig: { audioEncoding: "MP3", speakingRate: Math.min(2, Math.max(0.5, rate)) },
    }),
  });
  if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
  const { audioContent } = (await res.json()) as { audioContent: string };
  const buf = Buffer.from(audioContent, "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

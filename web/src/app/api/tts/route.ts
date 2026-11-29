import { z } from "zod";

import { jsonError, rateLimited } from "@/lib/server/rate-limit";
import { serverTtsAvailable, synthesize } from "@/lib/server/tts";

const Body = z.object({
  text: z.string().trim().min(1).max(1500),
  lang: z.string().regex(/^[a-z]{2,3}-[A-Z]{2}$/),
  rate: z.number().min(0.5).max(2).default(1),
});

export async function POST(req: Request) {
  if (!serverTtsAvailable()) return jsonError("Server-side speech is not configured.", 501);
  if (rateLimited(req, "tts", 40)) return jsonError("Too many requests — slow down a little.", 429);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid request: expected { text, lang }", 400);
  try {
    const audio = await synthesize(parsed.data.text, parsed.data.lang, parsed.data.rate);
    return new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[tts]", err);
    return jsonError("Speech synthesis failed.", 502);
  }
}

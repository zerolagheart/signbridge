import { z } from "zod";

import { LANGUAGE_CODES } from "@/lib/languages";
import { jsonError, rateLimited } from "@/lib/server/rate-limit";
import { TranslationUnavailable, translate } from "@/lib/server/translation";

const Body = z.object({
  text: z.string().trim().min(1).max(2000),
  target: z.enum(LANGUAGE_CODES),
  source: z.enum(LANGUAGE_CODES).default("en"),
});

export async function POST(req: Request) {
  if (rateLimited(req, "translate", 60)) return jsonError("Too many requests — slow down a little.", 429);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid request: expected { text, target }", 400);
  try {
    const { text, target, source } = parsed.data;
    return Response.json(await translate(text, target, source));
  } catch (err) {
    if (err instanceof TranslationUnavailable) return jsonError(err.message, 503);
    throw err;
  }
}

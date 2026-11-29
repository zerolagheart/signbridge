import { compose } from "@/lib/server/nlp";
import { ComposeRequestSchema } from "@/lib/server/nlp/types";
import { jsonError, rateLimited } from "@/lib/server/rate-limit";

export async function POST(req: Request) {
  if (rateLimited(req, "compose", 60)) return jsonError("Too many requests — slow down a little.", 429);
  const parsed = ComposeRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid request: expected { glosses: [...] }", 400);
  return Response.json(await compose(parsed.data));
}

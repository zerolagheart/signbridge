import { connection } from "next/server";

import { composeProvider } from "@/lib/server/nlp";
import { translationProvider } from "@/lib/server/translation";
import { serverTtsAvailable } from "@/lib/server/tts";

/** Which optional providers this deployment has, so the UI can be honest about capabilities. */
export async function GET() {
  await connection();
  return Response.json({
    compose: composeProvider(),
    translation: translationProvider(),
    serverTts: serverTtsAvailable(),
  });
}

export interface ConversationMessage {
  id: string;
  role: "signer" | "speaker";
  createdAt: number;
  status: "composing" | "translating" | "done" | "error";
  glossLine?: string;
  confidence?: number | null;
  /** English for signed messages; the spoken language for speech input. */
  source?: string;
  sourceLang: string;
  translation?: string;
  targetLang?: string;
  certainty?: "high" | "medium" | "low";
  composeProvider?: string;
  translationProvider?: string;
  note?: string;
  error?: string;
  inputMethod?: "voice" | "typed";
}

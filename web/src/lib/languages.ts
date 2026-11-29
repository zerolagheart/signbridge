export interface Language {
  /** ISO 639-1 code used by translation providers */
  code: string;
  /** BCP-47 tag used for speech synthesis / recognition */
  bcp47: string;
  name: string;
  native: string;
  rtl?: boolean;
}

export const LANGUAGES: Language[] = [
  { code: "en", bcp47: "en-US", name: "English", native: "English" },
  { code: "hi", bcp47: "hi-IN", name: "Hindi", native: "हिन्दी" },
  { code: "mr", bcp47: "mr-IN", name: "Marathi", native: "मराठी" },
  { code: "es", bcp47: "es-ES", name: "Spanish", native: "Español" },
  { code: "fr", bcp47: "fr-FR", name: "French", native: "Français" },
  { code: "de", bcp47: "de-DE", name: "German", native: "Deutsch" },
  { code: "pt", bcp47: "pt-BR", name: "Portuguese", native: "Português" },
  { code: "it", bcp47: "it-IT", name: "Italian", native: "Italiano" },
  { code: "bn", bcp47: "bn-IN", name: "Bengali", native: "বাংলা" },
  { code: "gu", bcp47: "gu-IN", name: "Gujarati", native: "ગુજરાતી" },
  { code: "ta", bcp47: "ta-IN", name: "Tamil", native: "தமிழ்" },
  { code: "te", bcp47: "te-IN", name: "Telugu", native: "తెలుగు" },
  { code: "ja", bcp47: "ja-JP", name: "Japanese", native: "日本語" },
  { code: "ko", bcp47: "ko-KR", name: "Korean", native: "한국어" },
  { code: "zh", bcp47: "zh-CN", name: "Chinese (Simplified)", native: "简体中文" },
  { code: "ar", bcp47: "ar-SA", name: "Arabic", native: "العربية", rtl: true },
];

export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code) as [string, ...string[]];

export function getLanguage(code: string): Language {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

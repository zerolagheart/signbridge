"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LANGUAGES, getLanguage } from "@/lib/languages";
import { cn } from "@/lib/utils";

export function LanguageSelect({
  value,
  onChange,
  label,
  id,
  className,
}: {
  value: string;
  onChange: (code: string) => void;
  label: string;
  id?: string;
  className?: string;
}) {
  const items = LANGUAGES.map((l) => ({ value: l.code, label: `${l.name} · ${l.native}` }));
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v as string)}>
      <SelectTrigger id={id} aria-label={label} className={cn("text-cocoa", className)}>
        <SelectValue>{() => getLanguage(value).name}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {LANGUAGES.map((l) => (
          <SelectItem key={l.code} value={l.code}>
            <span>{l.name}</span>
            <span className="ml-auto pl-3 text-muted-foreground" lang={l.code}>
              {l.native}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

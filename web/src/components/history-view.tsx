"use client";

import { useMemo, useState } from "react";
import { Download, Hand, Keyboard, Mic, Search, Trash2, Volume2 } from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "@/components/copy-button";
import { Headline, Watermark } from "@/components/felt";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { clearHistory, exportHistory, removeHistory, useHistory, type HistoryEntry } from "@/lib/history";
import { getLanguage } from "@/lib/languages";
import { useSettings } from "@/lib/settings";
import { speak } from "@/lib/speech/tts";
import { cn } from "@/lib/utils";

type Filter = "all" | "signed" | "spoken";

function dayLabel(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
}

export function HistoryView() {
  const entries = useHistory();
  const settings = useSettings();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter(
      (e) =>
        (filter === "all" || e.direction === filter) &&
        (!q || [e.source, e.translation, e.glosses].some((t) => t?.toLowerCase().includes(q))),
    );
  }, [entries, query, filter]);

  const groups = useMemo(() => {
    const map = new Map<string, HistoryEntry[]>();
    for (const e of filtered) {
      const k = dayLabel(e.createdAt);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()];
  }, [filtered]);

  const replay = async (e: HistoryEntry) => {
    const text = e.translation ?? e.source;
    const code = e.translation ? (e.targetLang ?? "en") : e.sourceLang;
    const lang = getLanguage(code);
    const outcome = await speak(text, { bcp47: lang.bcp47, rate: settings.speechRate, voiceURI: settings.voiceByLang[lang.code], serverTts: true, cacheKey: `${e.id}:${code}` });
    if (outcome === "unavailable") toast.message(`No ${lang.name} voice available in this browser.`);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="relative isolate mb-8 flex flex-wrap items-end justify-between gap-5">
        <Watermark className="-top-10 -left-6 hidden md:block">before,</Watermark>
        <div>
          <Headline lead="What was" accent="said." />
          <p className="mt-3 text-[15px] text-muted-foreground">Kept only in this browser. {entries.length} of up to 500 entries.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => exportHistory(entries)} disabled={!entries.length}>
            <Download data-icon="inline-start" /> Export
          </Button>
          <Dialog>
            <DialogTrigger render={<Button variant="destructive" size="sm" disabled={!entries.length} />}>
              <Trash2 data-icon="inline-start" /> Clear all
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete all history?</DialogTitle>
                <DialogDescription>
                  This permanently removes all {entries.length} entries from this browser. Export first if you want a copy.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                <DialogClose render={<Button variant="destructive" onClick={clearHistory} />}>Delete everything</DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="hist-search" className="sr-only">
            Search history
          </label>
          <Input id="hist-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search text or signs…" className="pl-8" />
        </div>
        <Segmented
          label="Filter history"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "signed", label: "Signed" },
            { value: "spoken", label: "Replies" },
          ]}
        />
      </div>

      {filtered.length === 0 && (
        <p className="felt serif-accent rounded-[1.75rem] py-16 text-center text-2xl text-cocoa/65">
          {entries.length ? "Nothing matches your search." : "Interpretations and replies will be saved here."}
        </p>
      )}

      <div className="space-y-8">
        {groups.map(([day, items]) => (
          <section key={day} aria-label={day}>
            <h2 className="serif-accent mb-3 text-3xl text-terracotta">{day}</h2>
            <ul className="space-y-2">
              {items.map((e) => {
                const text = e.translation ?? e.source;
                return (
                  <li key={e.id} className={cn("group rounded-[1.5rem] p-5 transition-transform duration-200 hover:-translate-y-0.5", e.direction === "signed" ? "felt" : "felt-peach shadow-[var(--shadow-pin)]")}>
                    <div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                      {e.direction === "signed" ? (
                        <Hand className="size-3.5" aria-hidden="true" />
                      ) : e.inputMethod === "typed" ? (
                        <Keyboard className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Mic className="size-3.5" aria-hidden="true" />
                      )}
                      <span>{e.direction === "signed" ? "Signed" : e.inputMethod === "typed" ? "Typed" : "Spoken"}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={new Date(e.createdAt).toISOString()}>
                        {new Date(e.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </time>
                      {e.translation && e.targetLang && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {getLanguage(e.sourceLang).name} → {getLanguage(e.targetLang).name}
                          </span>
                        </>
                      )}
                      {e.confidence != null && (
                        <span className="tabular ml-auto font-semibold">{Math.round(e.confidence * 100)}% sure</span>
                      )}
                    </div>
                    <p lang={e.translation ? e.targetLang : e.sourceLang} className="text-xl leading-snug font-medium">
                      {text}
                    </p>
                    {e.translation && <p className="serif-accent mt-1 text-lg text-cocoa/70">{e.source}</p>}
                    {e.glosses && <p className="mt-2 text-xs font-semibold tracking-wide text-muted-foreground">{e.glosses}</p>}
                    <div className="mt-2 -mb-1 flex gap-0.5">
                      <Button size="icon-sm" variant="ghost" aria-label="Replay audio" onClick={() => replay(e)}>
                        <Volume2 />
                      </Button>
                      <CopyButton text={text} size="icon-sm" />
                      <Button size="icon-sm" variant="ghost" aria-label="Delete entry" onClick={() => removeHistory(e.id)} className="ml-auto">
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

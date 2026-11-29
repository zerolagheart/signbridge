"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CopyButton({
  text,
  label = "Copy",
  size = "sm",
  tone = "default",
}: {
  text: string;
  label?: string;
  size?: "sm" | "xs" | "icon-sm";
  tone?: "default" | "light";
}) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast.error("Copy failed: your browser blocked clipboard access.");
    }
  };
  const icon = (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={done ? "y" : "n"}
        initial={{ scale: 0.4, rotate: -30, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        exit={{ scale: 0.4, opacity: 0 }}
        transition={{ type: "spring", stiffness: 500, damping: 24 }}
        className="inline-flex"
      >
        {done ? <Check className="size-4" /> : <Copy className="size-4" />}
      </motion.span>
    </AnimatePresence>
  );
  const light = tone === "light" ? "text-white hover:bg-white/15 hover:text-white" : undefined;
  if (size === "icon-sm") {
    return (
      <Button size="icon-sm" variant="ghost" onClick={copy} aria-label={done ? "Copied" : label} className={light}>
        {icon}
      </Button>
    );
  }
  return (
    <Button size={size} variant="ghost" onClick={copy} className={cn("gap-1.5", light)}>
      {icon}
      <span aria-live="polite">{done ? "Copied" : label}</span>
    </Button>
  );
}

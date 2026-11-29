"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";

import { scallopPath } from "@/components/felt";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Interpret" },
  { href: "/studio", label: "Studio" },
  { href: "/history", label: "History" },
  { href: "/about", label: "How it works" },
];

const MARK = scallopPath(20, 20, 18, 12, 0.13);

function Mark() {
  return (
    <svg viewBox="0 0 40 40" className="size-9 transition-transform duration-300 ease-[var(--ease-out)] group-hover:-rotate-12 group-hover:scale-110" aria-hidden="true">
      <path d={MARK} fill="#c75941" filter="url(#felt-fuzz)" />
      <ellipse cx="15" cy="18" rx="3.4" ry="4" fill="#fffbf8" />
      <ellipse cx="25" cy="18" rx="3.4" ry="4" fill="#fffbf8" />
      <circle cx="15.4" cy="18.6" r="1.9" fill="#392521" />
      <circle cx="25.4" cy="18.6" r="1.9" fill="#392521" />
      <path d="M16.5 25 q3.5 3 7 0" stroke="#392521" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-cocoa/10 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:gap-8 sm:px-6">
        <Link href="/" className="group flex items-center gap-2 rounded-full" aria-label="SignBridge home">
          <Mark />
          <span className="hidden text-lg font-semibold tracking-tight sm:inline">
            Sign<span className="serif-accent text-[1.2em] text-terracotta">bridge</span>
          </span>
        </Link>
        <nav aria-label="Primary" className="-mx-1 flex min-w-0 flex-1 items-center overflow-x-auto px-1 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex items-center gap-1 rounded-full bg-secondary/70 p-1 shadow-[inset_0_1px_2px_rgb(57_37_33/0.08)]">
            {NAV.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <li key={item.href} className="relative">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative z-10 block rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors sm:px-3.5 sm:text-sm",
                      active ? "text-[#fbf5f2]" : "text-cocoa/75 hover:text-cocoa",
                    )}
                  >
                    {item.label}
                  </Link>
                  {active && (
                    <motion.span
                      layoutId="nav-active"
                      className="felt-cocoa absolute inset-0 rounded-full shadow-[0_6px_14px_-8px_rgb(57_37_33/0.7)]"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </header>
  );
}

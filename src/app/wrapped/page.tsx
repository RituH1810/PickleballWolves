"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { BragButton } from "@/components/brag-button";
import type { Wrapped, WrappedGroup } from "@/lib/wrapped";

type Data = { year: number | null; open: boolean; playerName?: string; wrapped: Wrapped | null; group?: WrappedGroup | null };
type Slide = { id: string; eyebrow: string; big: string; line: string; sub?: string; tone: "lime" | "dark" | "coral" | "sky" };

const TONES: Record<Slide["tone"], string> = {
  lime: "bg-[var(--lime)] text-[var(--on-lime)]",
  dark: "bg-[var(--ink-dark)] text-white",
  coral: "bg-[var(--coral)] text-[var(--on-coral)]",
  sky: "bg-[#8cc9df] text-[#0f1712]",
};

const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;
const record = (entry: { wins: number; losses: number }) => `${entry.wins}-${entry.losses}`;
const shortDate = (at: Date | string) => new Date(at).toLocaleDateString(undefined, { month: "long", day: "numeric" });

/** The story, slide by slide -- slides with nothing to say are left out. */
function slidesFor(name: string, w: Wrapped, group: WrappedGroup | null): Slide[] {
  const slides: Slide[] = [
    { id: "intro", eyebrow: `${w.year} Wolves Wrapped`, big: `${name.split(" ")[0]},`, line: "what a year on court. Let's look back.", tone: "dark" },
    { id: "matches", eyebrow: "You showed up", big: w.matches.toLocaleString(), line: `matches played across ${plural(w.nights, "night")}`, sub: `${plural(w.games, "game")} · ${w.pointsFor.toLocaleString()} points scored`, tone: "lime" },
    { id: "record", eyebrow: "Your record", big: record(w), line: `${w.winPct}% of your matches won`, sub: `${w.gamesWon.toLocaleString()} games won · ${(w.pointsFor - w.pointsAgainst >= 0 ? "+" : "")}${(w.pointsFor - w.pointsAgainst).toLocaleString()} point difference`, tone: "dark" },
  ];
  if (w.longestStreak >= 2) slides.push({ id: "streak", eyebrow: "On fire", big: `${w.longestStreak} in a row`, line: "your longest winning streak of the year", sub: w.biggestWin ? `Biggest win: ${w.biggestWin.score} vs ${w.biggestWin.opponents.join(" & ")} on ${shortDate(w.biggestWin.at)}` : undefined, tone: "coral" });
  if (w.bestPartner) slides.push({ id: "partner", eyebrow: "Your best partner", big: w.bestPartner.name, line: `${record(w.bestPartner)} together`, sub: w.mostPlayedPartner ? `Most games together: ${w.mostPlayedPartner.name} (${plural(w.mostPlayedPartner.matches, "match")})` : `You teamed up with ${plural(w.partnerCount, "different partner")}`, tone: "sky" });
  if (w.nemesis) slides.push({ id: "nemesis", eyebrow: "Your nemesis", big: w.nemesis.name, line: `beat you ${plural(w.nemesis.losses, "time")} (you're ${record(w.nemesis)} against them)`, sub: w.favoriteOpponent ? `But you had ${w.favoriteOpponent.name}'s number: ${record(w.favoriteOpponent)}` : undefined, tone: "dark" });
  if (w.busiestMonth && w.favoriteDay) slides.push({ id: "rhythm", eyebrow: "Your rhythm", big: w.busiestMonth.label, line: `your busiest month, with ${plural(w.busiestMonth.matches, "match")}`, sub: `Favorite day to play: ${w.favoriteDay.label}`, tone: "lime" });
  const close = w.closeGames.wins + w.closeGames.losses;
  if (close > 0 || w.pickles > 0) slides.push({ id: "clutch", eyebrow: "When it got tight", big: close ? record(w.closeGames) : plural(w.pickles, "pickle"), line: close ? "in games decided by 2 points or fewer" : "shutout games served", sub: close && w.pickles ? `Plus ${plural(w.pickles, "pickle")} served (shutout wins)` : undefined, tone: "coral" });
  if (w.rating) {
    const change = w.rating.end - w.rating.start;
    slides.push({ id: "rating", eyebrow: "Your rating", big: `${w.rating.start.toFixed(2)} → ${w.rating.end.toFixed(2)}`, line: change >= 0 ? `up ${change.toFixed(2)} this year` : `down ${Math.abs(change).toFixed(2)} -- next year's the comeback`, sub: `Peak: ${w.rating.peak.toFixed(2)}`, tone: "dark" });
  }
  if (w.titles > 0) slides.push({ id: "titles", eyebrow: "Champion", big: `${w.titles} 🏆`, line: `round robin ${w.titles === 1 ? "title" : "titles"} won`, tone: "lime" });
  if (group) slides.push({ id: "group", eyebrow: group.name, big: group.matches.toLocaleString(), line: `matches played by the pack in ${w.year}`, sub: `${plural(group.players, "player")} · ${group.points.toLocaleString()} points · you ranked #${group.myRank} for matches played`, tone: "sky" });
  slides.push({ id: "persona", eyebrow: `Your ${w.year} persona`, big: w.persona.title, line: w.persona.blurb, tone: "lime" });
  return slides;
}

export default function WrappedPage() {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    fetch("/api/wrapped").then((response) => response.ok ? response.json() : Promise.reject()).then(setData).catch(() => setFailed(true));
  }, []);

  const slides = data?.wrapped ? slidesFor(data.playerName ?? "", data.wrapped, data.group ?? null) : [];
  const go = useCallback((step: number) => setIndex((current) => Math.min(Math.max(current + step, 0), Math.max(slides.length - 1, 0))), [slides.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === " ") go(1);
      if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const back = <Link href="/dashboard" className="flex items-center gap-2 text-xs font-bold text-[var(--lime-deep)]"><ArrowLeft size={14} />Back to dashboard</Link>;

  if (!data && !failed) return <main className="min-h-screen bg-[var(--background)] px-4 py-8 noise"><div className="mx-auto max-w-md"><div className="skeleton h-[560px] rounded-[28px]" /></div></main>;

  if (failed || !data?.wrapped) {
    const message = failed ? "Couldn't load your Wrapped. Try again in a moment."
      : !data?.year ? "Wolves Wrapped opens in December. Come back then for your year in pickleball."
      : `No matches for you in ${data.year} yet -- play a few and your Wrapped will fill in.`;
    return <main className="min-h-screen bg-[var(--background)] px-4 py-8 noise"><div className="mx-auto max-w-md">{back}<div className="panel mt-6 rounded-[24px] p-8 text-center"><p className="text-xs font-black uppercase tracking-[.14em] text-[var(--lime-deep)]">Wolves Wrapped</p><p className="mt-3 text-sm text-[var(--ink-soft)]">{message}</p></div></div></main>;
  }

  const slide = slides[Math.min(index, slides.length - 1)];
  const last = index >= slides.length - 1;
  const year = data.wrapped.year;

  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-6 noise">
      <div className="mx-auto max-w-md">
        {back}
        <div className="mt-4 flex gap-1" aria-hidden>
          {slides.map((entry, position) => <span key={entry.id} className={`h-1 flex-1 rounded-full ${position <= index ? "bg-[var(--lime)]" : "bg-[var(--surface-2)]"}`} />)}
        </div>
        <section aria-live="polite" aria-label={`Slide ${index + 1} of ${slides.length}`} className={`relative mt-3 flex min-h-[520px] flex-col justify-between rounded-[28px] p-7 shadow-[0_18px_40px_rgba(0,0,0,.35)] transition-colors duration-300 ${TONES[slide.tone]}`}>
          {/* Tap the left third to go back, anywhere else to go on -- like stories. */}
          {!last && <button type="button" onClick={() => go(1)} className="absolute inset-y-0 right-0 w-2/3" aria-label="Next" />}
          {index > 0 && <button type="button" onClick={() => go(-1)} className="absolute inset-y-0 left-0 w-1/3" aria-label="Previous" />}
          <p className="text-xs font-black uppercase tracking-[.16em] opacity-80">{slide.eyebrow}</p>
          <div key={slide.id} className="fade-up">
            <p className={`font-black leading-[.95] tracking-[-.05em] ${slide.big.length > 14 ? "text-4xl" : slide.big.length > 8 ? "text-5xl" : "text-7xl"}`}>{slide.big}</p>
            <p className="mt-4 text-lg font-bold leading-snug">{slide.line}</p>
            {slide.sub && <p className="mt-3 text-sm font-semibold opacity-75">{slide.sub}</p>}
          </div>
          {last ? (
            <div className="relative z-10 flex flex-wrap items-center gap-2">
              <div className="rounded-full bg-[var(--ink-dark)] text-white"><BragButton card={{ kind: "wrapped", year }} label={`Share your ${year} Wrapped`} text="Share my Wrapped" align="left" /></div>
              <button type="button" onClick={() => setIndex(0)} className="flex items-center gap-1.5 rounded-full border border-current/30 px-4 py-2 text-xs font-bold"><RotateCcw size={13} />Replay</button>
            </div>
          ) : <p className="text-xs font-bold opacity-60">Tap to continue</p>}
        </section>
        <div className="mt-4 flex items-center justify-between">
          <button type="button" onClick={() => go(-1)} disabled={index === 0} className="flex items-center gap-1 rounded-full border border-[var(--line)] px-4 py-2 text-xs font-bold disabled:opacity-40"><ChevronLeft size={14} />Back</button>
          <span className="text-xs font-bold text-[var(--ink-soft)]">{index + 1} / {slides.length}</span>
          <button type="button" onClick={() => go(1)} disabled={last} className="flex items-center gap-1 rounded-full bg-[var(--lime)] px-4 py-2 text-xs font-bold text-[var(--on-lime)] disabled:opacity-40">Next<ChevronRight size={14} /></button>
        </div>
      </div>
    </main>
  );
}

"use client";

import { Zap } from "lucide-react";
import { Reactions } from "@/components/reactions";
import { matchOfTheNight, matchOfTheNightFeedId, type NightMatch } from "@/lib/match-of-the-night";

const names = (people: { name: string }[]) => people.map((person) => person.name).join(" & ");

/**
 * The night's closest, most dramatic match on an ended round robin. Group round robins share its
 * reactions with the activity feed item, so a reaction counts in both places.
 */
export function MatchOfTheNightCard({ roundRobinId, groupId, matches }: { roundRobinId: string; groupId: string | null; matches: NightMatch[] }) {
  const best = matchOfTheNight(matches);
  if (!best) return null;
  return (
    <section id="match-of-the-night" className="mt-6 scroll-mt-6 rounded-[20px] border-2 border-[var(--coral)] bg-[var(--panel)] p-5 sm:p-6">
      <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[.14em] text-[var(--coral)]"><Zap size={14} />Match of the night</p>
      <div className="mt-3 grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[var(--lime-deep)]">Winners</p>
          <p className="text-lg font-black tracking-[-.02em]">{names(best.winners)}</p>
        </div>
        <p className="text-center text-2xl font-black tabular-nums tracking-[-.03em]">{best.games.join(" · ")}</p>
        <div className="sm:text-right">
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[var(--ink-soft)]">Fought to the end</p>
          <p className="text-lg font-black tracking-[-.02em]">{names(best.losers)}</p>
        </div>
      </div>
      {best.reasons.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {best.reasons.map((reason) => <span key={reason} className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-xs font-bold text-[var(--ink-soft)]">{reason}</span>)}
        </div>
      )}
      {groupId && <Reactions targetType="FEED" targetId={`${groupId}:${matchOfTheNightFeedId(roundRobinId)}`} className="mt-4" />}
    </section>
  );
}

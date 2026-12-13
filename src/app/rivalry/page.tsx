"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Swords } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { useViewer } from "@/components/guest-shell";

type Player = { id: string; name: string };
type Opponent = { userId: string; name: string; photoUrl: string | null; wins: number; losses: number; played: number };

/** Pick any two players to see their head-to-head; signed-in players also get their most-faced opponents. */
export default function HeadToHeadPicker() {
  const router = useRouter();
  const { signedIn } = useViewer();
  const [players, setPlayers] = useState<Player[]>([]);
  const [opponents, setOpponents] = useState<Opponent[]>([]);
  const [a, setA] = useState(signedIn ? "me" : "");
  const [b, setB] = useState("");

  useEffect(() => {
    fetch("/api/players").then((response) => response.ok ? response.json() : null).then((data) => setPlayers(data?.players ?? []));
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    fetch("/api/opponents").then((response) => response.ok ? response.json() : null).then((data) => {
      const list: Opponent[] = data?.opponents ?? [];
      setOpponents([...list].sort((x, y) => y.played - x.played || x.name.localeCompare(y.name)).slice(0, 8));
    });
  }, [signedIn]);

  const ready = a && b && a !== b;
  const field = "h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--background)] px-3 text-sm font-semibold outline-none focus:border-[var(--lime-deep)]";
  const options = (exclude: string) => players.filter((player) => player.id !== exclude).map((player) => <option key={player.id} value={player.id}>{player.name}</option>);

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-8 noise sm:px-10">
      <div className="mx-auto max-w-3xl">
        <Link href="/players" className="flex items-center gap-2 text-xs font-bold text-[var(--lime-deep)]"><ArrowLeft size={14} />Players</Link>
        <p className="mt-8 text-xs font-bold uppercase tracking-[.14em] text-[var(--lime-deep)]">Head-to-head</p>
        <h1 className="mt-2 text-4xl font-black tracking-[-.04em]">Who has the edge?</h1>
        <p className="mt-3 text-sm text-[var(--ink-soft)]">Pick any two players for their full rivalry: record, streaks, who&apos;s hot lately, the closest games and every meeting.</p>

        <section className="panel mt-8 rounded-[20px] p-5 sm:p-6">
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <label className="text-xs font-bold text-[var(--ink-muted)]">Player 1
              <select value={a} onChange={(event) => setA(event.target.value)} className={`mt-2 ${field}`}>
                <option value="">Choose a player</option>
                {signedIn && <option value="me">Me</option>}
                {options(b)}
              </select>
            </label>
            <span className="hidden pb-3 text-sm font-black text-[var(--ink-soft)] sm:block">vs</span>
            <label className="text-xs font-bold text-[var(--ink-muted)]">Player 2
              <select value={b} onChange={(event) => setB(event.target.value)} className={`mt-2 ${field}`}>
                <option value="">Choose a player</option>
                {options(a)}
              </select>
            </label>
          </div>
          <button type="button" disabled={!ready} onClick={() => router.push(`/rivalry/${a}/${b}`)} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--lime)] text-sm font-bold text-[var(--on-lime)] hover:bg-[var(--lime-hover)] disabled:cursor-not-allowed disabled:opacity-50"><Swords size={16} />See the head-to-head</button>
        </section>

        {opponents.length > 0 && (
          <section className="panel mt-6 rounded-[20px] p-5 sm:p-6">
            <h2 className="font-extrabold">Your most-played opponents</h2>
            <ul className="mt-3 divide-y divide-[var(--line)]">
              {opponents.map((opponent) => (
                <li key={opponent.userId}>
                  <Link href={`/rivalry/me/${opponent.userId}`} className="flex items-center gap-3 py-3 hover:text-[var(--lime-deep)]">
                    <Avatar name={opponent.name} photoUrl={opponent.photoUrl} className="h-9 w-9 shrink-0 rounded-full bg-[var(--avatar-bg)] text-xs font-black text-[var(--lime)]" />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold">You vs {opponent.name}</span>
                    <span className={`text-sm font-black tabular-nums ${opponent.wins > opponent.losses ? "text-[var(--lime-deep)]" : opponent.wins < opponent.losses ? "text-[var(--coral)]" : "text-[var(--ink-soft)]"}`}>{opponent.wins}-{opponent.losses}</span>
                    <ArrowRight size={15} className="shrink-0 text-[var(--ink-soft)]" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

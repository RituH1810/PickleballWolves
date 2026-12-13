import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { APP_TIME_ZONE } from "@/lib/app-time";
import { loadWrapped } from "@/lib/load-wrapped";
import { wrappedYear } from "@/lib/wrapped";

// The signed-in player's Wrapped. Defaults to the year Wrapped is open for (December and January);
// ?year= also opens any finished year.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to see your Wrapped." }, { status: 401 });
  const now = new Date();
  const open = wrappedYear(now, APP_TIME_ZONE);
  const asked = Number(new URL(request.url).searchParams.get("year"));
  const thisYear = Number(new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: APP_TIME_ZONE }).format(now));
  const year = Number.isInteger(asked) && asked >= 2020 && (asked < thisYear || asked === open) ? asked : open;
  if (!year) return NextResponse.json({ year: null, open: false, wrapped: null });
  const result = await loadWrapped(user.id, year);
  return NextResponse.json({ year, open: year === open, ...(result ?? { wrapped: null }) });
}

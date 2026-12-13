"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

// Why this exists: the sign-in token lasts about an hour and isn't refreshed while the app sits in
// the background. Coming back, the page fires a burst of requests at once, and every server
// handler then tries to refresh the session with the same refresh token. Supabase rejects all but
// the first, and a rejected refresh after the token has expired *clears the sign-in cookies* --
// so the user is suddenly signed out.
//
// Instead, refresh once in the browser (Supabase's browser client does that under a lock, so one
// refresh even across tabs) before any request to our own server goes out. Requests then carry a
// valid token and the server never needs to refresh.

const MAX_WAIT_MS = 5000;
let pending: Promise<unknown> | null = null;

/** Makes sure the session is fresh, sharing one refresh between everything that asks at once. */
function freshSession() {
  if (!pending) {
    const refresh = createClient().auth.getSession().catch(() => null);
    // Never hold a request back for long -- if the refresh is slow, let it go anyway.
    const timeout = new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS));
    pending = Promise.race([refresh, timeout]).finally(() => { pending = null; });
  }
  return pending;
}

function sameOriginPage(input: RequestInfo | URL) {
  try {
    const url = new URL(input instanceof Request ? input.url : input.toString(), window.location.href);
    return url.origin === window.location.origin && !url.pathname.startsWith("/_next/static");
  } catch {
    return false;
  }
}

/** Keeps a signed-in session alive across the app going to the background. Renders nothing. */
export function SessionKeeper() {
  useEffect(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      if (sameOriginPage(input)) await freshSession();
      return original(input, init);
    };
    const onReturn = () => { if (document.visibilityState === "visible") void freshSession(); };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      window.fetch = original;
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, []);
  return null;
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-scoped membership refresh lifecycle
"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { validateMembershipAccess, type MembershipAccess } from "@/lib/membership-access";

interface AccessState {
  /** Projection exists only after a successful caller-bound response. */
  value: MembershipAccess | null;
  /** Loading and errors never imply free membership. */
  status: "loading" | "ready" | "error" | "guest";
  /** Explicit recovery after network or provider failure. */
  refresh?: () => void;
  /**
   * Grows by one with every `refresh`, whoever asks for it. A page that shows more about the
   * same membership reads its part again when it grows.
   */
  rereads: number;
}
const AccessContext = createContext<AccessState>({ value: null, status: "loading", rereads: 0 });

/** Share one caller-bound request across menu, discovery and direct routes. */
export function MembershipAccessProvider({ children }: { children: React.ReactNode }) {
  const { user, hydrated } = useAuth();
  const pathname = usePathname();
  const userId = hydrated ? user?.id ?? null : null;
  const generation = useRef(0);
  const [rereads, setRereads] = useState(0);
  const [state, setState] = useState<{ userId: string | null; pathname: string; value: MembershipAccess | null; status: AccessState["status"] }>({
    userId: null, pathname: "", value: null, status: "loading",
  });
  const load = useCallback(() => {
    const request = ++generation.current;
    if (!userId) return;
    void api.membershipAccess().then((result) => {
      const value = validateMembershipAccess(result, userId);
      if (request === generation.current) setState({ userId, pathname, value, status: "ready" });
    }).catch(() => {
      if (request === generation.current) setState({ userId, pathname, value: null, status: "error" });
    });
  }, [userId, pathname]);
  const refresh = useCallback(() => {
    if (!userId) return;
    setRereads((count) => count + 1);
    setState({ userId, pathname, value: null, status: "loading" });
    load();
  }, [userId, pathname, load]);

  useEffect(() => {
    load();
    const offline = () => {
      generation.current += 1;
      setState({ userId, pathname, value: null, status: "error" });
    };
    window.addEventListener("offline", offline);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      generation.current += 1;
      window.removeEventListener("offline", offline);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [load, refresh, pathname, userId]);

  useEffect(() => {
    const boundaries = [state.value?.listening.valid_until, state.value?.refresh_after]
      .filter((value): value is string => Boolean(value)).map(Date.parse);
    if (!boundaries.length || state.userId !== userId) return;
    const delay = Math.min(...boundaries) - Date.now();
    const timer = window.setTimeout(refresh, Math.min(2_147_483_647, Math.max(0, delay)));
    return () => window.clearTimeout(timer);
  }, [state.value, state.userId, userId, refresh]);

  const always = { refresh, rereads };
  const current: AccessState = !hydrated ? { value: null, status: "loading", ...always }
    : !userId ? { value: null, status: "guest", ...always }
    : state.userId !== userId || state.pathname !== pathname ? { value: null, status: "loading", ...always }
    : { value: state.value, status: state.status, ...always };
  return <AccessContext value={current}>{children}</AccessContext>;
}

/** Read transient membership state without starting duplicate component requests. */
export function useMembershipAccess(): AccessState {
  return useContext(AccessContext);
}

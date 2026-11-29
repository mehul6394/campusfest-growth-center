"use client";
import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "./ui";
type Ctx = {
  date: string; setDate: (d: string) => void; meta: any; version: number; bump: () => void;
  openCopilot: (prompt?: string) => void; copilotOpen: boolean; setCopilotOpen: (b: boolean) => void; pendingPrompt: string | null; clearPrompt: () => void;
};
const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [meta, setMeta] = useState<any>(null);
  const [date, setDateS] = useState<string>("");
  const [version, setVersion] = useState(0);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [pendingPrompt, setPending] = useState<string | null>(null);
  useEffect(() => {
    api("/api/meta").then((m) => {
      setMeta(m);
      let d = m.defaultDate;
      try { const s = localStorage.getItem("gc_date"); if (s && s >= m.minDate) d = s; } catch {}
      setDateS(d);
    }).catch((e) => setMeta({ error: e.message }));
  }, [version]);
  const setDate = (d: string) => { setDateS(d); try { localStorage.setItem("gc_date", d); } catch {} };
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const openCopilot = (p?: string) => { setCopilotOpen(true); if (p) setPending(p); };
  return <C.Provider value={{ date, setDate, meta, version, bump, openCopilot, copilotOpen, setCopilotOpen, pendingPrompt, clearPrompt: () => setPending(null) }}>{children}</C.Provider>;
}

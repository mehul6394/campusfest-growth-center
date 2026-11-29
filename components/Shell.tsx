"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AppContext";
import Copilot from "./Copilot";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/campaigns", label: "Campaigns & 2026 Plan" },
  { href: "/tasks", label: "Tasks" },
  { href: "/data", label: "Data & Assumptions" },
];
const PRESETS = [
  { label: "Launch +4w", d: "2025-02-15" }, { label: "Revised targets", d: "2025-03-15" },
  { label: "Event eve", d: "2025-04-11" }, { label: "Final", d: "2025-04-20" },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { date, setDate, meta, copilotOpen, setCopilotOpen } = useApp();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[#E6E8F0] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-sm font-black text-white">CF</div>
            <div className="leading-tight">
              <div className="text-sm font-extrabold">CampusFest Growth Center</div>
              <div className="text-[11px] font-semibold text-brand">Attendee growth · Bengaluru</div>
            </div>
          </div>
          <nav className="flex flex-wrap gap-1">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${path === n.href ? "bg-ink text-white" : "text-sub hover:bg-lav"}`}>{n.label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold text-sub" title="Every metric is computed as of the END of this day (IST). Later records are excluded.">Snapshot</label>
            <input type="date" className="inp py-1" value={date} min={meta?.minDate} max={meta?.defaultDate} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <div className="hidden gap-1 xl:flex">
              {PRESETS.map((p) => (
                <button key={p.d} onClick={() => setDate(p.d)} className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${date === p.d ? "border-ink bg-ink text-white" : "border-[#D9DCE8] text-sub hover:bg-lav"}`}>{p.label}</button>
              ))}
            </div>
            <button className="btn-brand" onClick={() => setCopilotOpen(!copilotOpen)}>✦ Copilot</button>
          </div>
        </div>
      </header>
      <div className={`mx-auto max-w-[1500px] px-5 py-5 transition-[padding] ${copilotOpen ? "lg:pr-[460px]" : ""}`}>
        {meta?.error ? <div className="card p-6 text-bad">Could not connect to the database: {meta.error}</div> : children}
      </div>
      <Copilot />
    </div>
  );
}

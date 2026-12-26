export const ICE_TABS = ["controls", "deception", "evidence", "ledger"] as const;
export type ICETab = (typeof ICE_TABS)[number];

export function isICETab(value: string | null): value is ICETab {
  return value !== null && (ICE_TABS as readonly string[]).includes(value);
}

export function fmtDateTime(ts?: string): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function postureBadgeClass(levelTag: string): string {
  switch (levelTag) {
    case "ABSOLUTE_ICE":
      return "border-input border-l-2 border-l-[var(--ice-absolute)] bg-card text-[var(--ice-absolute)]";
    case "BLACK_ICE":
      return "border-input border-l-2 border-l-[var(--ice-black)] bg-card text-[var(--ice-black)]";
    case "RED_ICE":
      return "border-input border-l-2 border-l-[var(--ice-red)] bg-card text-[var(--ice-red)]";
    case "BLUE_ICE":
      return "border-input border-l-2 border-l-[var(--ice-blue)] bg-card text-[var(--ice-blue)]";
    case "WHITE_ICE":
      return "border-input border-l-2 border-l-[var(--ice-white)] bg-card text-[var(--ice-white)]";
    case "NORMAL":
      return "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]";
    default:
      return "border-input border-l-2 border-l-[var(--tone-slate)] bg-card text-[var(--tone-slate)]";
  }
}

export function errMessage(reason: unknown, fallback: string): string {
  return reason instanceof Error && reason.message ? reason.message : fallback;
}

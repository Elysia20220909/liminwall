# Liminwall Console UI — Design System (`web/DESIGN.md`)

> Design Direction: **Liminal Precision** (Architectural Monograph × Sovereign Defense Instrument)
> Aligned with `site/DESIGN.md` and adapted for high-density operational security consoles.

## 1. Visual Architecture

Liminwall Console (`web/`) is a defense-first security operations instrument (RFC 0001 / 0003 / 0009 / 0011).
Its interface prioritizes calm signal legibility during long incident-response sessions, unmistakable separation between **Defense-Only** and **Full Build** modes, and zero visual ambiguity between verified evidence and speculation.

### Surface Hierarchy (4 Distinct Neutral Tiers)

| Token | Light — Architectural Vellum | Dark — Monolith Obsidian | Role |
| --- | --- | --- | --- |
| `--background` | `#f6f7f9` | `#090b0e` | Primary workspace canvas |
| `--sidebar` | `#f1f3f7` | `#0d1015` | Navigation rail ground |
| `--card` | `#ffffff` | `#111419` | Primary panels, cards, tables |
| `--secondary` / `--muted` | `#eceff4` | `#181c23` | Recessed headers, wells, inactive pills |
| `--popover` | `#fcfcfd` | `#1f242e` | Elevated dialogs, popovers, command palette |
| `--border` | `#dce1e8` | `#252b36` | 1px continuous structural hairlines |
| `--input` | `#bfc7d4` | `#394252` | High-definition interactive borders |

### Typography & Accent Hierarchy (WCAG 2.1 AA >= 4.5:1 on all 4 surfaces)

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--foreground` | `#14171f` | `#eef1f6` | Primary operational copy & headings |
| `--muted-foreground` | `#525b6b` | `#94a0b2` | Labels, metadata, helper copy |
| `--primary` / `--accent-brand` | `#1b4fd8` | `#7aa7ff` | Single surgical action & focus accent |
| `--primary-foreground` | `#ffffff` | `#090b0e` | Text on primary fill |

### Solid Instrument Status & ICE 5-Stage Spectrum

Never use washed-out translucent color fills (`bg-*-500/15` or `bg-sky-500/5`) for critical status badges or callouts.
Every ICE posture badge and operational status badge uses a solid neutral surface (`--card` or `--secondary`), a crisp 1px outer hairline (`--input`), a `2px` left structural rail in the semantic token, an optional `6px` square pip, and WCAG AA `>= 4.5:1` text:

| Level / Tone | Light Hex | Dark Hex | Usage |
| --- | --- | --- | --- |
| `--ice-white` / `--tone-slate` | `#475569` | `#cbd5e1` | LEVEL 1 WHITE ICE / Observed / Low |
| `--ice-blue` / `--tone-blue` | `#1b4fd8` | `#7aa7ff` | LEVEL 2 BLUE ICE / Running / Active |
| `--ice-red` / `--tone-red` | `#b91c3c` | `#fb7185` | LEVEL 3 RED ICE / High / Blocked |
| `--ice-black` / `--tone-amber` | `#92400e` | `#fbbf24` | LEVEL 4 BLACK ICE / Pending / Cooldown |
| `--ice-absolute` / `--tone-rose` | `#991b1b` | `#f87171` | LEVEL 5 ABSOLUTE ICE / Critical |
| `--tone-green` | `#166534` | `#4ade80` | Verified / Resolved / Valid Chain |
| `--tone-violet` | `#5b21b6` | `#c4b5fd` | Exhausted / Risk Accepted |

## 2. Concentric Geometry & Typography

- **Radii**: Cards & benches `8px` (`rounded-[8px]`), buttons/inputs `6px` (`rounded-[6px]`), instrument badges & keycaps `4px` (`rounded-[4px]`).
- **Typography**: `Geist Sans` + `Geist Mono` + native CJK gothic fallback (`text-autospace: normal`), strict `font-variant-numeric: tabular-nums` on all tables, KPI counters, timestamps, byte counts, hashes, and `<kbd>` chips.
- **Line Wrapping**: Hashes, IP/CIDRs, paths, and identifiers enforce `overflow-wrap: anywhere` so viewports from `390px` to `2560px` never incur horizontal overflow.

## 3. Motion Ceiling & Reduced Motion

- Interactive transitions are strictly capped at **`<= 180ms`** (`120ms` fast / `160ms` base) with `cubic-bezier(0.22, 1, 0.36, 1)`.
- No decorative `animate-pulse` dots, neon glows, or gradient card washes.
- `@media (prefers-reduced-motion: reduce)` forces `0s` transitions and stops all CSS animations.

## 4. Hard Ban List

- Legacy `K` shield branding (replaced by geometric `LiminwallMark` across sidebar, auth, and favicon).
- Floating green `New` marketing badges in the operational navigation rail.
- Translucent header blur (`backdrop-blur`) or translucent pastel status washes that degrade WCAG contrast.
- Mixing operational telemetry with unverified claims or relaxing RFC 0003 / 0009 / 0011 boundaries.

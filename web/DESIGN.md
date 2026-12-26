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

- Legacy `K` shield branding (replaced by geometric `LiminwallMark` across sidebar, auth, `icon.png`, and `favicon.ico`).
- Floating green `New` marketing badges in the operational navigation rail.
- Translucent header/overlay blur (`backdrop-blur`), raw `window.confirm()`, or translucent pastel status washes (`bg-*-500/15`, `bg-sky-500/5`) that degrade WCAG contrast.
- Decorative infinite animations (`animate-pulse` / `animate-bounce` / `animate-ping`), `Sparkles` icons, or raw emoji glyphs in operational controls.
- Mixing operational telemetry with unverified claims or relaxing RFC 0003 / 0009 / 0011 boundaries.

## 5. Zero-Dependency Agent Instrument Components (`src/components/instruments/`)

Reusable operational widgets live under `src/components/instruments/` with zero external runtime dependencies beyond `lucide-react`:

- `ToolCallCard`: 2px semantic left status rail, separated Input / Verified Output panes, `tabular-nums` duration (`"—"` when unmeasured), exception-only status badges, unmounted closed panel for virtualized scroll stability.
- `DecisionInboxRow` & `DecisionInboxCard`: Master-Detail approval triage (`role="listbox"` / `role="option"`), always-visible command preview, single primary verb CTA, inline 2-step confirmation for policy/execution tools (zero modal nesting), keyboard triage (`A` / `D` / `S` / `R` / `Escape` — single-key immediate approval prohibited).
- `ExecutionStatusLine`: Quiet single-line runtime status with 1-second `tabular-nums` elapsed counter and static 6px pip (`aria-live` scoped to phase label only, never on `<time>`).
- `EvidenceBoundaryPanel`: Structural separation between **Zone A (Verified Telemetry / Evidence)** (`bg-card`, `--tone-green` or `--tone-red` on tampering) and **Zone B (Agent Inference / Recommendation)** (`bg-secondary`, `--tone-amber` or `--tone-slate`) divided by a 1px `--border` hairline and separate `<section aria-labelledby>` landmarks.
- `TraceTimelineRow`: Zero-dependency CSS `%` duration waterfall bar (`min-w-[4px]`, `rounded-[4px]`) with exception-only 2px left rail highlighting and roving keyboard focus.

## 6. Large-DOM Performance, Controls & Confirmation Standards

- **Zero Container `:has()`**: Never place `:has()` / `has-*` selectors on layout shells (`SidebarProvider`, `MainContent`), data tables, or high-volume transcript/timeline containers; drive state explicitly via React state and `data-*` attributes.
- **Scrim & Reduced Motion**: Modal overlays use solid semantic `--scrim` without blur; `@media (prefers-reduced-motion: reduce)` uses `!important` and JS-level `matchMedia` guards (ReactFlow edges, smooth scrolling) so motion drops to `0s`.
- **Controls & Destructive Safety**: Single boolean settings use `Switch`; multi-item assignments use `Checkbox`; mutually exclusive quick filters use `ToggleGroup`; all destructive deletes and restart-triggering confirmations use shadcn `AlertDialog` with `variant="destructive"`.
- **Honest State & URL Persistence**: Never disguise API fetch errors as empty states; persist primary tabs, filters, and selected resources in URL query parameters (`<Suspense>` + `useSearchParams`) where static export permits.
- **File-Size Ratchet**: Keep all `web/src/` implementation modules `<= 800` lines (enforced by `scripts/tests/test_file_size_ratchet.py`).

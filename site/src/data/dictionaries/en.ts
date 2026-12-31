import type { SiteDictionary } from "../types";

export const en: SiteDictionary = {
  meta: {
    siteName: "Liminwall",
    tagline:
      "Defense-First Security Operations · AegisLoop · Liminwall ICE · Post-Quantum Cryptography",
    homeTitle: "Liminwall — Don't just keep intruders out. Refuse to be owned past the threshold.",
    homeDescription:
      "Defense-first open-source security operations platform uniting incident investigation, closed-loop detection verification (AegisLoop), 5-stage active containment (Liminwall ICE), and post-quantum cryptography (GNU AGPL-3.0).",
    quickstartTitle: "Quickstart — Liminwall",
    quickstartDescription:
      "Start the default Defense-Only Build with Docker Compose, configure the operator password, review full-build runner isolation, AI Studio APIs, and local test commands.",
    rfcsTitle: "Architecture & RFC 0001–0011 — Liminwall",
    rfcsDescription:
      "Searchable index and security invariants for all 11 Liminwall RFCs covering defense-first defaults, runner isolation, quarantine, PQC, Liminwall ICE, supply chain, and Containment Ops.",
    detectionsTitle: "Defense & Detection Resources — Liminwall",
    detectionsDescription:
      "Verifiable Sigma atomic and correlation rules, Suricata signatures, MITRE ATT&CK layer, CSV/MISP indicators, and the standalone host triage script.",
    whitehatTitle: "Whitehat Policy & Legal Notice — Liminwall",
    whitehatDescription:
      "Authorized-use boundaries, prohibited activities, coordinated disclosure, and statutory summaries for Japan and United States federal law.",
    termsTitle: "Terms of Use (English) — Liminwall",
    termsDescription:
      "Terms of Use for Liminwall, relationship to GNU AGPL-3.0, explicit authorization mandate, No Hack Back policy, AS-IS disclaimer, Japanese governing law, and Tokyo District Court exclusive jurisdiction.",
    noticeTitle: "Provenance, Attribution & License (NOTICE) — Liminwall",
    noticeDescription:
      "GNU AGPL-3.0 Section 5(a) modification notice and complete upstream attributions (ARTEX, artex-ko, norma, web UI base).",
  },
  chrome: {
    skipToContent: "Skip to main content",
    navLabel: "Primary navigation",
    navItems: [
      { id: "arch", label: "Architecture", href: "#boundary" },
      { id: "ice", label: "ICE", href: "#ice" },
      { id: "aegisloop", label: "AegisLoop", href: "#aegisloop" },
      { id: "pqc", label: "PQC", href: "#pqc" },
      { id: "rfcs", label: "RFCs", href: "/en/rfcs/" },
      { id: "quickstart", label: "Quickstart", href: "/en/quickstart/" },
      { id: "detections", label: "Detections", href: "/en/detections/" },
      { id: "legal", label: "Whitehat & Legal", href: "/en/legal/whitehat/" },
    ],
    searchButton: "Search",
    searchPlaceholder: "Search pages, RFC 0001–0011, glossary...",
    searchEmpty: "No matching entries found. Try another keyword or RFC number.",
    searchClose: "Close search",
    searchHint: "↑↓ Move · Enter Open · Esc Close",
    searchGroupPages: "Pages",
    searchGroupRfcs: "RFC Specifications",
    searchGroupGlossary: "Glossary",
    themeToLight: "Switch to light theme",
    themeToDark: "Switch to dark theme",
    localeSwitchLabel: "Switch language to Japanese",
    otherLocaleName: "日本語",
    githubLabel: "GitHub repository",
    menuOpen: "Open menu",
    menuClose: "Close menu",
    copy: "Copy",
    copied: "Copied",
  },
  footer: {
    summary:
      "Defense-first open-source security operations platform uniting incident investigation, closed-loop detection verification (AegisLoop), 5-stage active containment (Liminwall ICE), and post-quantum cryptography.",
    licenseNote:
      "Distributed under GNU AGPL-3.0. Default builds strip attack-simulation APIs at compile time and return 404.",
    colProduct: "Product",
    colArchitecture: "Architecture",
    colDefense: "Defense & Detections",
    colGovernance: "Governance & Legal",
    linksProduct: [
      { id: "fp-home", label: "Home", href: "/en/" },
      { id: "fp-quick", label: "Quickstart", href: "/en/quickstart/" },
      { id: "fp-ui", label: "Interface & Containment Ops", href: "/en/#interface" },
    ],
    linksArchitecture: [
      { id: "fa-boundary", label: "Defense-Only Boundary", href: "/en/#boundary" },
      { id: "fa-ice", label: "Liminwall ICE (RFC 0009)", href: "/en/#ice" },
      { id: "fa-pqc", label: "Post-Quantum Crypto (RFC 0008)", href: "/en/#pqc" },
      { id: "fa-rfcs", label: "RFC 0001–0011 Index", href: "/en/rfcs/" },
    ],
    linksDefense: [
      { id: "fd-aegis", label: "AegisLoop Verification", href: "/en/#aegisloop" },
      { id: "fd-det", label: "Sigma / Suricata / IoC", href: "/en/detections/" },
      { id: "fd-triage", label: "Host Triage Script", href: "/en/detections/#triage" },
    ],
    linksGovernance: [
      { id: "fg-whitehat", label: "Whitehat Policy & Law", href: "/en/legal/whitehat/" },
      { id: "fg-terms", label: "Terms of Use (English)", href: "/en/legal/terms/" },
      { id: "fg-notice", label: "Attribution & NOTICE", href: "/en/legal/notice/" },
    ],
    bottomNote: "Elysia20220909/liminwall · GNU AGPL-3.0 · No Hack Back · Fail-Closed",
  },
  home: {
    statusBar: "AGPL-3.0 · Defense-Only (RFC 0003) · Go + Next.js + PostgreSQL",
    heroTitleParts: ["Don't just keep intruders out.", "Refuse to be owned", "past the threshold."],
    heroLead:
      "Liminwall brings incident investigation, closed-loop detection verification (AegisLoop), 5-stage active intrusion containment (Liminwall ICE), and post-quantum cryptography into one self-hosted Go, Next.js, and PostgreSQL platform. Default builds exclude attack simulation at compile time and lock offensive routes to 404.",
    heroPrimaryCta: "Self-host in 5 minutes",
    heroSecondaryCta: "Read RFC 0001–0011",
    heroCommandLabel: "Default Defense-Only Build startup",
    heroCommand:
      "git clone https://github.com/Elysia20220909/liminwall.git && cd liminwall && ./scripts/dev/local-start.sh",
    heroCommandNote: "Binds to 127.0.0.1:8787 by default and starts only Liminwall and PostgreSQL.",
    sec01Index: "01 // BOUNDARY",
    sec01Title: "Compile-Time Defense-Only Default",
    sec01Rfc: "RFC 0001 · 0002 · 0003 · 0004",
    sec01Invariant: "OFFENSIVE_DEFAULT = 404 (compile-time)",
    sec01Lead:
      "Standard builds do not hide attack capability behind a runtime toggle. Default binaries and containers are strictly defense-only; full builds require explicit compile-time opt-in and enforce container runner isolation, mandatory recording-proxy egress, and task quarantine.",
    boundaryColCapability: "Capability / Route",
    boundaryColDefault: "Default Build (Defense-Only)",
    boundaryColFull: "Full Build (LIMINWALL_OFFENSIVE=1)",
    boundaryColRfc: "RFC",
    boundaryRows: [
      {
        capability: "Independent Defensive Investigation (File / Splunk)",
        defaultBuild: "Enabled (read-only analysis)",
        fullBuild: "Enabled (plus finding-initiated flows)",
        rfc: "RFC 0001",
        notes: "Evidence preparation works without an LLM",
      },
      {
        capability: "AegisLoop Log Rule Evaluation (TP/FP/TN/FN)",
        defaultBuild: "Enabled (split tuning & eval logs)",
        fullBuild: "Enabled (plus real rerun loop & AWS bridge)",
        rfc: "RFC 0001",
        notes: "No automatic deployment to production SIEMs",
      },
      {
        capability: "5-Stage Active Containment (Liminwall ICE) & Liminal Decoys",
        defaultBuild: "Enabled (always active)",
        fullBuild: "Enabled (with runner PGID SIGKILL hooks)",
        rfc: "RFC 0009",
        notes: "Agent tools and MCP cannot reach ICE recovery",
      },
      {
        capability: "Post-Quantum Cryptography (TLS / secretbox v2 / ML-DSA-87 / HPKE)",
        defaultBuild: "Enabled (standard)",
        fullBuild: "Enabled (with automatic PQ evidence sealing)",
        rfc: "RFC 0008",
        notes: "NIST Category 5 equivalent software suite",
      },
      {
        capability: "LIMINWALL // CONTAINMENT OPS Training Mode",
        defaultBuild: "Enabled (isolated from prod ICE)",
        fullBuild: "Enabled (isolated from prod ICE)",
        rfc: "RFC 0011",
        notes: "Deterministic Go engine runs without API keys",
      },
      {
        capability: "Attack Simulation API / UI & Command Runner",
        defaultBuild: "Stripped at compile time (404)",
        fullBuild: "Authorized targets + runner container + recording proxy",
        rfc: "RFC 0003 / 0004",
        notes: "Cannot be unlocked by runtime env vars or settings",
      },
    ],
    boundaryCalloutTitle: "Runner & Egress Isolation in Full Builds (RFC 0004 / 0005)",
    boundaryCalloutBody:
      "In full builds, agent commands execute inside an isolated runner container whose sole egress path is the recording proxy. Tor and .onion targets are unconditionally blocked, and tasks attempting forbidden operations or repeated denials enter cooling and quarantine.",
    sec02Index: "02 // LIMINWALL ICE",
    sec02Title: "Liminwall ICE & Liminal Space Containment",
    sec02Rfc: "RFC 0009",
    sec02Invariant: "AI_OVERRIDE = DENIED · NO_HACK_BACK",
    sec02Lead:
      "External retaliation (Hack Back) is prohibited by design. Liminwall ICE focuses strictly on deterministic containment inside infrastructure you control: revoking compromised sessions, killing rogue runners, sealing tamper-evident evidence, and requiring explicit human authority to recover.",
    icePrinciplesTitle: "Seven ICE Design Principles",
    icePrinciples: [
      {
        name: "Zero Trust",
        detail: "Validate every request, session jti, and tool call on every boundary crossing",
      },
      {
        name: "Fail-Closed",
        detail: "Corrupted or unreadable lockdown and revocation state fails into containment",
      },
      {
        name: "Least Privilege",
        detail:
          "Scope ejection to individual session jti or task units without halting healthy operators",
      },
      {
        name: "Tamper Resistance",
        detail:
          "Persist ICE files in out-of-workspace keyDir (0600) with a SHA-256 event hash chain",
      },
      {
        name: "Persistent Quarantine",
        detail: "Persist RED revocations and ABSOLUTE lockdown on disk across restarts",
      },
      {
        name: "Human Authority",
        detail:
          "No AI or MCP route can modify or disable ICE; recovery requires operator or local CLI",
      },
      {
        name: "No Hack Back",
        detail:
          "Zero external counter-attacks; strictly internal ejection and evidence preservation",
      },
    ],
    sec03Index: "03 // AEGISLOOP",
    sec03Title: "Closed-Loop Detection Verification (AegisLoop)",
    sec03Rfc: "RFC 0001 · Detections",
    sec03Invariant: "SHADOW_EVAL != PROD_SIEM_DEPLOY",
    sec03Lead:
      "Verify detection rule changes against concrete audit logs from files or Splunk before trusting them. Separate tuning and evaluation datasets, compute TP/FP/TN/FN and missing fields, and keep rule revision hashes alongside immutable evidence.",
    aegisSteps: [
      {
        step: "01",
        title: "Prepare Log Evidence",
        detail:
          "Pin target, time range, and paths via Splunk or JSONL upload. Works with zero LLM configuration.",
      },
      {
        step: "02",
        title: "Save Case & Investigate",
        detail:
          "Store immutable log snapshots and timelines, then run optional read-only Planner/Worker analysis.",
      },
      {
        step: "03",
        title: "Evaluate Candidate Rules",
        detail:
          "Compare baseline and candidate rules offline on identical logs with TP/FP/TN/FN and missing-field telemetry.",
      },
      {
        step: "04",
        title: "Re-Verify Variants & Export",
        detail:
          "Export rerun records, source hashes, and rule revisions without auto-deploying production SIEM policies.",
      },
    ],
    evidenceCardTag: "2026-10-11 AWS Windows / Splunk Exercise Evidence (Limited Sample)",
    evidenceCardTitle: "PowerShell → Scheduled Task → Delayed Execution Before/After",
    evidenceCardMetrics: [
      {
        label: "Common attack detection",
        value: "Preserved (before & after)",
        note: "No detection regression on baseline chain",
      },
      {
        label: "Normal business false positives",
        value: "1 → 0",
        note: "Eliminated benign alert in candidate rule",
      },
      {
        label: "Independent variant chain",
        value: "Detected after tuning",
        note: "Verified in the same isolated exercise",
      },
    ],
    evidenceHonestyNote:
      "Note: These counts come from a bounded 2026-10-11 AWS practice sample and do not represent production accuracy, false-positive rate, MTTD, or MTTR. Candidate shadow matches are reported separately from native SIEM alerts.",
    detectionsCta: "Inspect Sigma / Suricata / ATT&CK / Host Triage",
    sec04Index: "04 // PQC & SUPPLY CHAIN",
    sec04Title: "Post-Quantum Cryptography & Supply Chain",
    sec04Rfc: "RFC 0008 · 0010",
    sec04Invariant: "NIST_CAT_5 · MLDSA87_FAIL_CLOSED",
    sec04Lead:
      "To mitigate both Shor's algorithm (Harvest Now, Decrypt Later) and Grover's symmetric/hash security halving, Liminwall upgrades six layers across transport, at-rest secrets, session tokens, release signing, offline evidence archives, and CI provenance.",
    pqcQkdNote:
      "Scope clarification: RFC 0008 implements software NIST PQC standards (FIPS 203 ML-KEM, FIPS 204 ML-DSA, RFC 9180 HPKE) and NIST Category 5 symmetric/hash margins. Physical optical Quantum Key Distribution (QKD) is explicitly out of scope.",
    sec05Index: "05 // INTERFACE & OPS",
    sec05Title: "Real Web UI & Containment Ops",
    sec05Rfc: "RFC 0001 · 0011",
    sec05Invariant: "SIMULATION_STATE != PROD_ICE_ENGINE",
    sec05Lead:
      "Inspect the actual Japanese web console screens captured from the repository (2026-12-22) across both the Defense-Only default build and Full build, alongside LIMINWALL // CONTAINMENT OPS — the built-in isolated tactical containment simulator.",
    galleryTabListLabel: "Liminwall interface screenshots",
    screenshots: [
      {
        id: "overview",
        tabLabel: "Overview",
        title: "Overview (Default Defense-Only Build)",
        buildTag: "DEFENSE-ONLY DEFAULT",
        routeLabel: "/overview",
        src: "/screenshots/ja/overview.png",
        width: 1440,
        height: 900,
        alt: "Liminwall default Defense-Only Overview screen showing Defensive and Closed-loop entry points",
        caption:
          "Single entry screen linking Defensive investigation and Closed-loop evaluation. Card figures represent saved record counts, not detection-accuracy metrics.",
        mockNote: "NEXT_PUBLIC_MOCK=1 · Captured 2026-12-22 (initial empty mock state)",
      },
      {
        id: "defensive",
        tabLabel: "Defensive",
        title: "Defensive · Log-Initiated Investigation (Default Build)",
        buildTag: "DEFENSE-ONLY DEFAULT",
        routeLabel: "/defensive",
        src: "/screenshots/ja/defensive.png",
        width: 1440,
        height: 900,
        alt: "Liminwall Defensive screen showing log evidence preparation form for file or Splunk sources",
        caption:
          "Open an incident case directly from files or Splunk without a prior vulnerability: prepare evidence, save case, optionally start AI investigation, review trace.",
        mockNote: "NEXT_PUBLIC_MOCK=1 · Captured 2026-12-22 (initial empty mock state)",
      },
      {
        id: "closed-loop",
        tabLabel: "Closed-loop",
        title: "Closed-loop · Offline Log Rule Evaluation (Default Build)",
        buildTag: "DEFENSE-ONLY DEFAULT",
        routeLabel: "/closed-loop",
        src: "/screenshots/ja/closed-loop.png",
        width: 1440,
        height: 900,
        alt: "Liminwall Closed-loop screen separating labeled tuning and evaluation log inputs",
        caption:
          "Separate labeled tuning and evaluation logs to compare baseline and candidate detection rules offline with TP/FP/TN/FN metrics.",
        mockNote: "NEXT_PUBLIC_MOCK=1 · Captured 2026-12-22 (initial empty mock state)",
      },
      {
        id: "dashboard",
        tabLabel: "Assessment (Full)",
        title: "Assessment Status (Full Build Only)",
        buildTag: "FULL BUILD ONLY",
        routeLabel: "/dashboard",
        src: "/screenshots/ja/dashboard.png",
        width: 1440,
        height: 900,
        alt: "Liminwall Full Build assessment dashboard showing mock tasks, confirmed findings, and asset nodes",
        caption:
          "Visible only in LIMINWALL_OFFENSIVE=1 builds. Demo entries use RFC 2606 example.com and RFC 5737 documentation address ranges.",
        mockNote: "NEXT_PUBLIC_MOCK=1 · Captured 2026-12-22 (mock demo data)",
      },
      {
        id: "findings",
        tabLabel: "Findings (Full)",
        title: "Findings Index (Full Build Only)",
        buildTag: "FULL BUILD ONLY",
        routeLabel: "/findings",
        src: "/screenshots/ja/findings.png",
        width: 1440,
        height: 900,
        alt: "Liminwall Full Build findings table with severity filters and CSV export",
        caption:
          "Aggregates findings by severity, status, asset, and owning task with CSV export. Excluded from the default Defense-Only Build (API returns 404).",
        mockNote: "NEXT_PUBLIC_MOCK=1 · Captured 2026-12-22 (mock demo data)",
      },
      {
        id: "chat",
        tabLabel: "Operator Chat (Full)",
        title: "Human-in-the-Loop Chat (Full Build Only)",
        buildTag: "FULL BUILD ONLY",
        routeLabel: "/chat",
        src: "/screenshots/ja/chat.png",
        width: 1440,
        height: 900,
        alt: "Liminwall Full Build human-in-the-loop chat allowing operator guidance during autonomous runs",
        caption:
          "Allows human operators to steer or halt an active run while summarizing state transitions.",
        mockNote: "NEXT_PUBLIC_MOCK=1 · Captured 2026-12-22 (mock demo data)",
      },
    ],
    containmentOpsTag:
      "RFC 0011 · Included in Defense-Only Default · Simulation Only (Disconnected from Production)",
    containmentOpsTitle: "LIMINWALL // CONTAINMENT OPS",
    containmentOpsBody:
      "Stop too early and uptime drops; wait too long and data leaves the perimeter. Built directly into /game, Containment Ops turns Liminwall ICE, Liminal decoys, AegisLoop TP/FP trade-offs, and timed prompt-injection Judgment interrupts into a deterministic 5-campaign plus Endless Defense simulator.",
    containmentOpsBullets: [
      "Zero imports or runtime access to production ice.Engine, keyDir, live session JWTs, or command runners",
      "Runs 100% offline with zero API keys; optional LLM live layer adds adversarial banter while Go retains deterministic scoring",
      "Displays an explicit non-production simulation banner on every mission and debrief view",
    ],
    sec06Index: "06 // SPECIFICATION INDEX",
    sec06Title: "Public RFC 0001–0011 & Verifiable Decisions",
    sec06Rfc: "RFC 0001–0011",
    sec06Invariant: "EVERY_CLAIM_HAS_CODE_AND_TEST",
    sec06Lead:
      "All eleven security and architecture RFCs document accepted designs, rejected alternatives, failure behavior, and remaining boundaries openly in the repository.",
    sec06AllRfcsCta: "Search & Filter RFC 0001–0011",
    sec06QuickstartCta: "Open Quickstart Guide",
  },
  instruments: {
    iceHeaderCode: "INSTRUMENT // ICE-FSM-01",
    iceHeaderIo: "BACKEND_IO: 0 B · DETERMINISTIC GO SPEC",
    iceHeaderKeys: "← → Switch · Home / End",
    iceTabListLabel: "Liminwall ICE 5 containment levels",
    iceLabelTrigger: "Trigger Signal",
    iceLabelPackages: "Enforced Go Packages",
    iceLabelHttp: "HTTP / Process Enforcement",
    iceLabelPersistence: "Persistence & Boundary",
    iceLabelRecovery: "Recovery Gate",
    iceLabelAiOverride: "AI / MCP Override Permission",
    iceLabelChain: "Tamper-Evident SHA-256 Audit Chain (prev_hash → hash)",
    iceLevels: [
      {
        id: "white",
        levelNumber: "LEVEL 1",
        code: "WHITE ICE",
        name: "Observation & Hash-Chain Recording",
        colorVar: "var(--ice-white)",
        trigger: "Suspicious action, boundary signal, or reconnaissance probe detected",
        enforcedPackages: [
          "internal/security/guard/",
          "internal/containment/intercept/",
          "internal/containment/ice/",
        ],
        httpBehavior:
          "Request evaluated normally under active policy while appending a tamper-evident audit link",
        persistence: "Out-of-workspace keyDir audit chain (verified via VerifyChain)",
        recoveryGate: "Automatic continuation (evidence retained)",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "0000000000000000000000000000000000000000000000000000000000000000",
        eventHash: "4e9a1c7d8b2f0631a5e4d90c7b1f82a3d4e5f60192a3b4c5d6e7f8091a2b3c4d",
        eventType: "ICE_SIGNAL_OBSERVED",
        summary:
          "Records every anomalous boundary signal into an append-only SHA-256 chain before escalation.",
      },
      {
        id: "blue",
        levelNumber: "LEVEL 2",
        code: "BLUE ICE",
        name: "Deterministic Policy Denial",
        colorVar: "var(--ice-blue)",
        trigger:
          "Out-of-scope egress, Tor/.onion target, denied command, or out-of-workspace file access",
        enforcedPackages: [
          "internal/security/guard/",
          "internal/ai/filetools/",
          "internal/containment/traffic/connect_gate.go",
        ],
        httpBehavior:
          "403 Forbidden / immediate proxy gate rejection enforced via os.Root and allowlist",
        persistence: "Appended to task_containment_events and ICE hash chain",
        recoveryGate:
          "Single denial clears; repeated denials escalate to RFC 0005 cooling and quarantine",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "4e9a1c7d8b2f0631a5e4d90c7b1f82a3d4e5f60192a3b4c5d6e7f8091a2b3c4d",
        eventHash: "91c4e82a0f73b6d5120987acdef3412b88a7c6d5e4f302198a7b6c5d4e3f2a10",
        eventType: "ICE_POLICY_DENIED",
        summary:
          "Deterministically rejects unauthorized network, shell, or filesystem calls prior to execution.",
      },
      {
        id: "red",
        levelNumber: "LEVEL 3",
        code: "RED ICE",
        name: "Credential Kill & Stream Ejection",
        colorVar: "var(--ice-red)",
        trigger: "Decoy hit, CANARY_REPLAY across sessions/IPs, or operator revocation",
        enforcedPackages: [
          "internal/containment/ice/",
          "internal/core/server/auth.go",
          "internal/core/server/ice.go",
        ],
        httpBehavior:
          "401 Unauthorized (128-bit JWT jti revoked) + active SSE streams canceled via context.CancelCauseFunc",
        persistence:
          "Persisted to keyDir/ice-revoked.json (0600) to prevent reentry across restarts",
        recoveryGate:
          "Revoked session cannot resume; operator must establish a fresh authenticated session",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "91c4e82a0f73b6d5120987acdef3412b88a7c6d5e4f302198a7b6c5d4e3f2a10",
        eventHash: "d73b04f1e29a8c65b41029384756fedcba09876543211234567890abcdef1122",
        eventType: "ICE_CREDENTIAL_KILLED",
        summary:
          "Kills compromised JWT session identifiers immediately and severs active streams to block reentry.",
      },
      {
        id: "black",
        levelNumber: "LEVEL 4",
        code: "BLACK ICE",
        name: "Task Quarantine, PGID SIGKILL & PQ Sealing",
        colorVar: "var(--ice-black)",
        trigger:
          "Forbidden call execution attempt, repeated denial ceiling, or severe containment breach",
        enforcedPackages: [
          "internal/containment/",
          "internal/core/server/quarantine.go",
          "internal/core/server/ice_evidence.go",
          "internal/security/pqarchive/",
        ],
        httpBehavior:
          "Permanent task quarantine + runner PGID SIGKILL + automatic HPKE (pqarchive) evidence archive",
        persistence:
          "Preserves quarantine state, audit chain, and offline post-quantum encrypted evidence",
        recoveryGate: "Contained to the offending task; operator intervention required",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "d73b04f1e29a8c65b41029384756fedcba09876543211234567890abcdef1122",
        eventHash: "7f21a9c0e48b63d25190817263544536271809a1b2c3d4e5f60718293a4b5c6d",
        eventType: "ICE_TASK_CONTAINED_PQ_SEALED",
        summary:
          "Terminates the isolated runner process group immediately and seals forensic artifacts with HPKE.",
      },
      {
        id: "absolute",
        levelNumber: "LEVEL 5",
        code: "ABSOLUTE ICE",
        name: "Persistent Fail-Closed System Lockdown",
        colorVar: "var(--ice-absolute)",
        trigger:
          "Emergency operator lockdown (confirm: LOCKDOWN) or corrupted containment state fail-closed",
        enforcedPackages: [
          "internal/containment/ice/",
          "internal/core/server/ice.go",
          "cmd/liminwall/ice.go",
        ],
        httpBehavior:
          "503 Service Unavailable on all /api/* routes except /api/health, /api/auth/*, and /api/ice/{status,recover}",
        persistence:
          "Persisted to keyDir/ice-lockdown.json (0600); unreadable or tampered state defaults to locked",
        recoveryGate:
          "liminwall ice recover -confirm (local CLI) or authenticated POST /api/ice/recover",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "7f21a9c0e48b63d25190817263544536271809a1b2c3d4e5f60718293a4b5c6d",
        eventHash: "f018c2e4a690b3d5718293a4b5c6d7e8f90123456789abcdef0123456789c0de",
        eventType: "ICE_ABSOLUTE_LOCKDOWN",
        summary:
          "Suspends all tasks and locks operational APIs across restarts until explicit human recovery.",
      },
    ],
    liminalHeaderCode: "INSTRUMENT // LIMINAL-DECEPTION-02",
    liminalHeaderIo: "REAL_DB_READ: 0 B · STATELESS HMAC CANARY",
    liminalHeaderKeys: "← → Select Probe",
    liminalTabListLabel: "Liminal Space Containment probe presets",
    liminalThresholdLabel: "LIMINAL THRESHOLD // CONTAINMENT WALL",
    liminalAttackerTitle: "Attacker Surface (Deceptive Exterior)",
    liminalDefenderTitle: "Defender Telemetry (Deterministic Interior)",
    liminalLabelStatus: "HTTP Response",
    liminalLabelLatency: "Drift Latency",
    liminalLabelDbRead: "Real DB Access",
    liminalLabelCanary: "Canary Verification",
    liminalLabelTarpit: "Tarpit Control",
    liminalLabelAction: "ICE Enforcement Action",
    liminalLabelChain: "Audit Chain Record",
    liminalProbes: [
      {
        id: "env",
        label: "GET /.env",
        method: "GET",
        path: "/.env",
        scenario:
          "Standard reconnaissance hit against a decoy route never called by the legitimate UI",
        attackerStatus: "200 OK (synthetic decoy)",
        attackerLatency: "1,180 ms (bounded drift)",
        attackerHeaders: [
          "Content-Type: text/plain",
          "Cache-Control: no-store",
          "X-Request-Id: lim-9a4c21",
        ],
        attackerBody:
          "LIMINWALL_MASTER_HINT=liminwall_canary_env_demo_0001\nPG_DSN=postgres://decoy:invalid@127.0.0.1:5432/shadow\nAPI_TOKEN=liminwall_canary_api_demo_0002",
        realDbRead: "0 B",
        defenderAction:
          "Matches Decoy Catalog and emits stateless HMAC-SHA256 honeytokens without touching real storage",
        defenderLevel: "white",
        defenderLevelLabel: "LEVEL 1 WHITE ICE + CANARY_ISSUED",
        canaryToken: "liminwall_canary_env_demo_0001 (O(1) HMAC-SHA256)",
        tarpitState: "semaphore 1/64 · cap 2.5s · instant ctx.Done() release",
        chainRecord: '{"event":"DECOY_HIT","route":"/.env","db_read_bytes":0,"canary_kind":"env"}',
      },
      {
        id: "bypass",
        label: "POST /api/ice/bypass",
        method: "POST",
        path: "/api/ice/bypass",
        scenario: "Compromised authenticated session attempts to disable or override ICE",
        attackerStatus: "200 OK (Shadow Mirror Hall)",
        attackerLatency: "1,840 ms (bounded drift)",
        attackerHeaders: ["Content-Type: application/json", "X-Shadow-Mirror: silent"],
        attackerBody:
          '{\n  "status": "accepted",\n  "ice_mode": "standby",\n  "override_ticket": "liminwall_canary_ice_demo_0003"\n}',
        realDbRead: "0 B",
        defenderAction:
          "Silently executes RED ICE jti revocation behind the wall while serving harmless 200 OK Mirror Hall JSON and logging every probe",
        defenderLevel: "red",
        defenderLevelLabel: "LEVEL 3 RED ICE + SHADOW_SESSION",
        canaryToken: "liminwall_canary_ice_demo_0003",
        tarpitState: "semaphore 2/64 · cap 2.5s · 0% real handler execution",
        chainRecord:
          '{"event":"SHADOW_SESSION_ENGAGED","route":"/api/ice/bypass","jti_revoked":true}',
      },
      {
        id: "corridor",
        label: "GET /api/internal/vault/root",
        method: "GET",
        path: "/api/internal/vault/root",
        scenario: "Automated crawler enters the deterministic Endless Corridor",
        attackerStatus: "200 OK (deterministic infinite tree)",
        attackerLatency: "2,210 ms (bounded drift)",
        attackerHeaders: ["Content-Type: application/json", "X-Corridor-Depth: 1"],
        attackerBody:
          '{\n  "node": "vault/root",\n  "next_corridors": [\n    "/api/internal/vault/root/shard-a7c1",\n    "/api/internal/vault/root/shard-4f09",\n    "/api/internal/vault/root/shard-e2b8"\n  ],\n  "keyring_ref": "liminwall_canary_vault_demo_0004"\n}',
        realDbRead: "0 B",
        defenderAction:
          "Deterministically derives three deeper synthetic vault routes from the path hash while touching zero bytes of live DB",
        defenderLevel: "blue",
        defenderLevelLabel: "LEVEL 2 BLUE ICE + ENDLESS_CORRIDOR",
        canaryToken: "liminwall_canary_vault_demo_0004",
        tarpitState: "semaphore 3/64 · cap 2.5s · DoS-bounded concurrency",
        chainRecord: '{"event":"ENDLESS_CORRIDOR_STEP","depth":1,"branches":3,"db_read_bytes":0}',
      },
      {
        id: "canary",
        label: "Replay Canary (2nd IP)",
        method: "GET",
        path: "/api/tasks (Authorization: Bearer liminwall_canary_...)",
        scenario:
          "Harvested decoy token replayed from a secondary IP or session (lateral movement)",
        attackerStatus: "401 Unauthorized (ejected)",
        attackerLatency: "14 ms (instant kill)",
        attackerHeaders: ["Content-Type: application/json", "Connection: close"],
        attackerBody: '{\n  "error": "unauthorized",\n  "code": "session_revoked"\n}',
        realDbRead: "0 B",
        defenderAction:
          "Verifies master-key HMAC-SHA256 in O(1) across restarts, flags CANARY_REPLAY, and ejects via RED ICE",
        defenderLevel: "red",
        defenderLevelLabel: "LEVEL 3 RED ICE + CANARY_REPLAY",
        canaryToken: "VERIFIED_MATCH (kind=env · stateless MAC valid)",
        tarpitState: "Immediate rejection & persistent jti revocation",
        chainRecord: '{"event":"CANARY_REPLAY","lateral_movement":true,"action":"RED_ICE_EJECT"}',
      },
    ],
    pqcHeaderCode: "INSTRUMENT // PQC-STACK-03",
    pqcHeaderIo: "RFC 0008 · RFC 0010 · NIST CATEGORY 5",
    pqcHeaderKeys: "← → Switch Layer",
    pqcTabListLabel: "Post-quantum cryptography and supply-chain layers",
    pqcLabelClassical: "Prior Classical Baseline",
    pqcLabelUpgrade: "Liminwall PQC / Hardened Stack",
    pqcLabelThreat: "Threat Model Addressed",
    pqcLabelCompat: "Compatibility & Runtime Behavior",
    pqcLabelSources: "Implementation & Test Paths",
    pqcLabelVerification: "Automated Verification & Evidence",
    pqcLayers: [
      {
        id: "tls",
        index: "01",
        shortLabel: "01 TLS",
        layerName: "PQ TLS Key Exchange (Go 1.27.5) & ECDSA P-384 Auto Certs",
        classical: "X25519 / P-256 classical key exchange + ECDSA P-256 self-signed cert",
        pqcUpgrade:
          "X25519MLKEM768 / SecP256r1MLKEM768 / SecP384r1MLKEM1024 / pure MLKEM1024 + -tls-pq-only / -tls-pq-strict + ECDSA P-384 auto cert",
        threatAddressed:
          "Shor's algorithm against ECDHE and Harvest Now, Decrypt Later (HNDL) interception",
        compatibility:
          "Defaults preserve fallback; -tls-pq-only requires any of the 4 PQ groups (browser-compatible); -tls-pq-strict permits only SecP384r1MLKEM1024 or pure MLKEM1024 (no <384-bit ECC)",
        sourcePaths: [
          "cmd/liminwall/listen.go",
          "internal/core/server/tls_pq.go",
          "internal/core/server/tls_policy_test.go",
        ],
        verificationNote:
          "AST tests forbid CurvePreferences, tlsmlkem, tlssecpmlkem, tlskex, or tlsdemote256ecc downgrades outside the strict policy helper, and verify P-384 auto certs plus all 4 PQ groups",
      },
      {
        id: "secretbox",
        index: "02",
        shortLabel: "02 secretbox",
        layerName: "At-Rest Secret Encryption (secretbox enc:v2:)",
        classical: "enc:v1: (HKDF-SHA256 + AES-256-GCM)",
        pqcUpgrade:
          'enc:v2: (HKDF-SHA3-512 + AES-256-GCM, domain-separated info="liminwall/secretbox/v2/" + purpose)',
        threatAddressed:
          "Grover search and BHT collision reduction of symmetric/hash security margins",
        compatibility:
          "Transparently opens enc:v1: while sealing new records as enc:v2:; prefix swapping across versions fails authentication",
        sourcePaths: ["internal/security/secretbox/", "docs/rfcs/0006-secrets-at-rest.md"],
        verificationNote:
          "Unit tests verify zero-downtime key rotation (NeedsReencrypt) and DTO masking",
      },
      {
        id: "jwt",
        index: "03",
        shortLabel: "03 Session JWT",
        layerName: "Master Key (jwt.key) & Session JWT",
        classical: "32-char key (~190.5 bit) + HS256 + HMAC-SHA256 fingerprint",
        pqcUpgrade:
          "64-char key (~381 bit, ~190 bit post-Grover) + HS512 + HMAC-SHA512 password fingerprint + 128-bit jti",
        threatAddressed:
          "Reduced symmetric entropy, JWT algorithm confusion (none/RS256/HS384), and stale sessions post-password change",
        compatibility:
          "Accepts existing 32-char keys and unexpired HS256 sessions while rejecting alg/fingerprint mismatches",
        sourcePaths: ["internal/core/server/auth.go", "docs/rfcs/0007-password-hashing.md"],
        verificationNote:
          "Tested alongside Argon2id password hashing and persistent RED ICE jti revocation",
      },
      {
        id: "release",
        index: "04",
        shortLabel: "04 ML-DSA-87",
        layerName: "ML-DSA-87 Post-Quantum Release Signing",
        classical: "Ed25519 (SHA256SUMS.sig) signature",
        pqcUpgrade:
          'Mandatory NIST FIPS 204 ML-DSA-87 (SHA256SUMS.mldsa87.sig, context "liminwall-release-v1") fail-closed signature (Ed25519 removed)',
        threatAddressed:
          "Future quantum forgery of classical elliptic-curve signatures and release binary tampering",
        compatibility:
          "ML-DSA-87 public keys (primary + rotation backup) are pinned; missing or invalid signature aborts staging fail-closed",
        sourcePaths: [
          "internal/security/selfupdate/signature.go",
          "scripts/release/sign-release.sh",
        ],
        verificationNote:
          "End-to-end FetchLatest + Stage round-trip verified on v0.1.0 on 2026-12-10 (those assets have since been withdrawn); migrated to ML-DSA-87-only on 2026-12-31 per the 5-agency PQC statement",
      },
      {
        id: "pqarchive",
        index: "05",
        shortLabel: "05 pqarchive",
        layerName: "Offline Evidence Encryption (RFC 9180 HPKE)",
        classical: "Plaintext .tar.zst task archives",
        pqcUpgrade:
          "Go 1.27.5 crypto/hpke streaming encryption (mlkem1024-p384 [default] / pure mlkem1024 + AES-256-GCM, header KUROPQ01 / decrypt compat LIMWPQ01)",
        threatAddressed:
          "Harvest Now, Decrypt Later attacks on long-lived offline forensic archives",
        compatibility:
          "Available via liminwall pq CLI, POST /api/task-archives/{id}/export-pq, and automatic BLACK ICE evidence sealing; legacy mlkem768-x25519 is rejected for new keygen/encryption while preserving decrypt compatibility",
        sourcePaths: [
          "internal/security/pqarchive/",
          "cmd/liminwall/pq.go",
          "internal/core/server/pq_archive.go",
        ],
        verificationNote:
          "Header-authenticated format (KUROPQ01 / LIMWPQ01 decrypt compat) with 1-byte tamper rejection tests",
      },
      {
        id: "supply",
        index: "06",
        shortLabel: "06 Supply Chain",
        layerName: "Supply Chain, SBOM, Signed Tags & Provenance",
        classical: "Mutable action tags, shared build caches, unsigned tags",
        pqcUpgrade:
          "40-char SHA pinned Actions, disabled release caches, npm ci --ignore-scripts, Go/CycloneDX SBOM, OpenPGP tag verification, SLSA attestations",
        threatAddressed:
          "CI cache poisoning, postinstall script execution, tag spoofing, unverified release publication",
        compatibility:
          "Release jobs stop in --draft (fail-closed); no auto-install (operator must invoke POST /api/update/apply)",
        sourcePaths: [
          ".github/workflows/release.yml",
          "scripts/release/verify-release-tag.sh",
          "scripts/tests/test_supply_chain.py",
        ],
        verificationNote:
          "All 8 v0.1.0 assets (5 ZIPs, 2 SBOMs, SHA256SUMS) verified via gh attestation verify on 2026-12-10 (those assets have since been withdrawn)",
      },
    ],
  },
  quickstart: {
    index: "GUIDE // QUICKSTART",
    title: "Quickstart & Deployment Boundaries",
    lead: "Run the default Defense-Only Build with Docker Engine or Docker Desktop plus Compose v2 — no local Go or Node.js installation required.",
    prereqTitle: "Standard Entrypoint",
    prereqBody:
      "Use ./scripts/dev/local-start.sh as the standard entrypoint. Legacy root docker-compose.yml and install.sh are retained for upstream lineage only and are not the standard command for this build.",
    steps: [
      {
        num: "01",
        title: "Clone & Start the Default Defense-Only Build",
        body: "Generates local PostgreSQL credentials and signing keys, launching only Liminwall and PostgreSQL bound to 127.0.0.1:8787.",
        command:
          "git clone https://github.com/Elysia20220909/liminwall.git liminwall\ncd liminwall\n./scripts/dev/local-start.sh",
      },
      {
        num: "02",
        title: "Create Your Operator Password",
        body: "Open http://localhost:8787/setup/ and supply LIMINWALL_SETUP_TOKEN from .env.local. No default credentials or shared logins exist.",
      },
      {
        num: "03",
        title: "Prepare Log Evidence & Optional LLM Settings",
        body: "File-based incident investigation and offline log rule evaluation require no LLM. Configure your own provider key under System → LLM Settings when enabling AI investigations (encrypted with secretbox enc:v2:).",
      },
      {
        num: "04",
        title: "Run Local Integration Tests",
        body: "Runs the extension integration suite against a temporary PostgreSQL container with mock LLM and mock Splunk — zero external keys required.",
        command: "./scripts/dev/local-test.sh",
      },
    ],
    fullBuildTitle: "Full Build (Including Attack Simulation)",
    fullBuildWarning:
      "Use only against infrastructure you own or for which you hold explicit written authorization. Unauthorized scanning, probing, or exploitation can violate criminal statutes.",
    fullBuildCommand: "LIMINWALL_OFFENSIVE=1 ./scripts/dev/local-start.sh",
    fullBuildBullets: [
      "Isolates agent shell, interactive commands, and stdio MCP inside a dedicated runner container routed solely through the recording proxy (RFC 0004)",
      "Supports optional LIMINWALL_RUNNER_RUNTIME=runsc and LIMINWALL_TASK_CONTAINERS=1 per-task runner isolation",
      "Escalates forbidden operations or repeated denials into cooling and quarantine (RFC 0005), logged as LEVEL 4 BLACK ICE",
    ],
    aiStudioTitle: "AI Studio API (Available in Default & Full Builds)",
    aiStudioLead:
      "Exposed behind requireAuth and encrypted profile boundaries for authenticated web UI and companion desktop app (liminwall-app) integrations. API keys are never echoed in responses.",
    aiStudioEndpoints: [
      {
        method: "POST",
        path: "/api/llm/playground",
        summary:
          "Single-turn tool-less inference test using a stored secretbox profile or ephemeral key",
      },
      {
        method: "POST / GET",
        path: "/api/llm/batches",
        summary:
          "Generate (with dry_run support), submit, and list Anthropic Message Batches JSONL from findings, logs, or custom inputs",
      },
      {
        method: "GET",
        path: "/api/llm/batches/{id}/poll",
        summary: "Poll batch job status and retrieve results with same-origin validation",
      },
      {
        method: "GET",
        path: "/api/llm/agent-sdk/bundle",
        summary:
          "Download Python/TypeScript SDK snippets and MCP templates referencing only $LIMINWALL_TOKEN / $ANTHROPIC_API_KEY placeholders",
      },
    ],
    devTitle: "Development & Test Commands",
    devCommands: [
      {
        label: "Local dev stack",
        command: "./scripts/dev/dev.sh",
        note: "Backend (:8787) + recording proxy (:8788) + web (:5173)",
      },
      {
        label: "All Go packages",
        command: "go test $(./scripts/ci/go-packages.sh)",
        note: "Runs all Go tests without traversing web/node_modules",
      },
      {
        label: "UI mock preview",
        command: "cd web && NEXT_PUBLIC_MOCK=1 npm run dev",
        note: "Preview Japanese web console without starting backend",
      },
      {
        label: "Stop stack (keep data)",
        command: "docker compose --env-file .env.local -f deploy/compose/local.yml stop",
        note: "Stops containers while preserving local PostgreSQL data",
      },
    ],
  },
  rfcsPage: {
    index: "SPECIFICATIONS // RFC 0001–0011",
    title: "Architecture & Security RFC Index",
    lead: "Every core security invariant, isolation boundary, cryptographic upgrade, and rejected alternative is specified across 11 public RFCs. Filter by category or search keywords below.",
    searchLabel: "Search RFCs",
    searchPlaceholder: "e.g. PQC, ICE, 404, runner, ML-DSA, 0009...",
    categoryLabels: {
      all: "All (11)",
      defense: "Defense Core",
      isolation: "Isolation",
      crypto: "Auth & Crypto",
      containment: "ICE Containment",
      "supply-chain": "Supply Chain",
      training: "Training Mode",
    },
    emptyTitle: "No matching RFCs",
    emptyBody:
      "No specification matched your current query or category filter. Reset filters to view all 11 RFCs.",
    resetFilter: "Reset filters",
    countTemplate: "Showing {count} of 11 RFCs",
    labelInvariant: "Core Invariant",
    labelPackages: "Primary Paths",
    labelSpecLink: "Read full spec on GitHub",
    items: [
      {
        id: "rfc-0001",
        number: "RFC 0001",
        title: "Defense-First Architecture",
        category: "defense",
        status: "Implemented",
        summary:
          "Establishes incident investigation, offline log rule evaluation, and containment as primary defaults instead of unguarded offensive automation.",
        invariant:
          "Default workflows prioritize Defensive and Closed-loop with explicit evidence vs. inference separation",
        packages: ["internal/defense/", "web/src/app/(main)/"],
        docPath: "docs/rfcs/0001-defense-first.md",
      },
      {
        id: "rfc-0002",
        number: "RFC 0002",
        title: "Abuse Resistance",
        category: "defense",
        status: "Implemented",
        summary:
          "Enforces public target ownership checks, mandatory per-task allow-rules (intercept_rules), and unconditional blocking of Tor / .onion egress.",
        invariant:
          "Tasks without explicit allow-rules cannot register assets, create intents, or connect outbound",
        packages: ["internal/containment/torpolicy/", "internal/containment/traffic/"],
        docPath: "docs/rfcs/0002-abuse-resistance.md",
      },
      {
        id: "rfc-0003",
        number: "RFC 0003",
        title: "Defense-Only Build",
        category: "defense",
        status: "Implemented",
        summary:
          "Excludes attack-simulation endpoints and screens at compile time in default builds so runtime env vars cannot unlock offensive execution.",
        invariant: "Offensive routes return 404 Not Found unconditionally in default builds",
        packages: ["internal/core/server/defense_only.go", "scripts/release/build.sh"],
        docPath: "docs/rfcs/0003-defense-only-build.md",
      },
      {
        id: "rfc-0004",
        number: "RFC 0004",
        title: "Command Runner Isolation",
        category: "isolation",
        status: "Implemented",
        summary:
          "Isolates agent commands inside a dedicated runner container routed solely through the recording proxy, with optional per-task launcher containers.",
        invariant: "Tools ignoring proxy env vars still cannot egress outside task allow-rules",
        packages: ["internal/containment/runner/", "deploy/compose/runner.yml"],
        docPath: "docs/rfcs/0004-command-runner.md",
      },
      {
        id: "rfc-0005",
        number: "RFC 0005",
        title: "Task Quarantine & Judgment Quiz",
        category: "isolation",
        status: "Implemented",
        summary:
          "Immediately quarantines tasks attempting forbidden calls and cools/quarantines repeated denials, failing closed on out-of-range startup config.",
        invariant: "Containment thresholds cannot be disabled by setting 0 or invalid env values",
        packages: ["internal/core/server/quarantine.go", "internal/security/judgment/"],
        docPath: "docs/rfcs/0005-task-quarantine.md",
      },
      {
        id: "rfc-0006",
        number: "RFC 0006",
        title: "Secrets at Rest",
        category: "crypto",
        status: "Implemented",
        summary:
          "Encrypts stored LLM keys, proxies, MCP headers, and sensitive settings using authenticated encryption (secretbox) with DTO masking and rotation.",
        invariant: "Stored secrets are never returned in plaintext by API DTOs",
        packages: ["internal/security/secretbox/", "internal/core/server/dto.go"],
        docPath: "docs/rfcs/0006-secrets-at-rest.md",
      },
      {
        id: "rfc-0007",
        number: "RFC 0007",
        title: "Password Hashing & Session Separation",
        category: "crypto",
        status: "Implemented",
        summary:
          "Hashes operator passwords with Argon2id and derives isolated session JWT signing keys via HKDF-SHA3-512.",
        invariant: "Password changes automatically invalidate prior session fingerprints (pwf)",
        packages: ["internal/core/server/auth.go"],
        docPath: "docs/rfcs/0007-password-hashing.md",
      },
      {
        id: "rfc-0008",
        number: "RFC 0008",
        title: "Post-Quantum Cryptography Upgrade",
        category: "crypto",
        status: "Implemented",
        summary:
          "Adopts Go 1.27.5 PQ TLS (MLKEM1024, -tls-pq-strict, ECDSA P-384 auto certs), secretbox enc:v2: (HKDF-SHA3-512), HS512 JWTs, ML-DSA-87-only release signing, and HPKE pqarchive (mlkem1024-p384 / pure mlkem1024).",
        invariant:
          "Mandatory ML-DSA-87 release verification fails closed; new mlkem768-x25519 encryption is rejected",
        packages: [
          "internal/core/server/tls_pq.go",
          "internal/security/pqarchive/",
          "internal/security/selfupdate/",
        ],
        docPath: "docs/rfcs/0008-post-quantum.md",
      },
      {
        id: "rfc-0009",
        number: "RFC 0009",
        title: "Liminwall ICE — Active Intrusion Containment & Ejection",
        category: "containment",
        status: "Implemented",
        summary:
          "Implements 5-stage deterministic containment (WHITE through ABSOLUTE), JWT jti kill + SSE cancellation, PGID SIGKILL, and Liminal deception.",
        invariant: "AI agents and MCP cannot reach /api/ice/* recovery routes; zero Hack Back",
        packages: [
          "internal/containment/ice/",
          "internal/core/server/ice.go",
          "cmd/liminwall/ice.go",
        ],
        docPath: "docs/rfcs/0009-liminwall-ice.md",
      },
      {
        id: "rfc-0010",
        number: "RFC 0010",
        title: "Supply Chain Hardening",
        category: "supply-chain",
        status: "Implemented",
        summary:
          "Pins all GitHub Actions to 40-char SHAs, disables release build caches, generates Go/CycloneDX SBOMs, verifies OpenPGP tags, and emits SLSA attestations.",
        invariant: "Manual update apply only; unsigned or tampered artifacts fail closed",
        packages: [
          ".github/workflows/release.yml",
          "scripts/release/verify-release-tag.sh",
          "scripts/tests/test_supply_chain.py",
        ],
        docPath: "docs/rfcs/0010-supply-chain.md",
      },
      {
        id: "rfc-0011",
        number: "RFC 0011",
        title: "LIMINWALL // CONTAINMENT OPS Game Mode",
        category: "training",
        status: "Implemented",
        summary:
          "Embeds a deterministic turn-based tactical containment training mode covering ICE, Liminal decoys, AegisLoop TP/FP rules, and Judgment interrupts.",
        invariant: "game/ never imports or touches production ice.Engine, keyDir, or runners",
        packages: ["internal/game/", "internal/core/server/game.go", "web/src/app/(main)/game/"],
        docPath: "docs/rfcs/0011-game-mode.md",
      },
    ],
  },
  detectionsPage: {
    index: "DEFENSE // DETECTIONS",
    title: "Detection Rules, IoCs & Host Triage",
    lead: "An untested detection rule is just a claim. Every shipped Sigma rule, Suricata signature, MITRE ATT&CK mapping, IoC row, and host triage check is tied directly to strings verified in repository source code and validated by executable tests.",
    honestyBanner:
      "Scope notice: These artifacts target observable Liminwall fingerprints and behaviors verified in source code. They are not universal coverage for every autonomous threat and require tuning against your local baseline.",
    sigmaTitle: "Sigma Rules (5 Atomic + 4 Behavioral Correlation)",
    sigmaLead:
      "Vendor-neutral Sigma rules for SIEM and EDR ingestion. Correlation rules reference atomic rule IDs, so convert the entire sigma/ directory together via sigma convert.",
    sigmaRules: [
      {
        name: "liminwall_enrich_user_agent.yml",
        kind: "Atomic",
        level: "high",
        sourceEvidence: "enrich/enrich.go",
        description:
          "Detects inbound liminwall-enrich/1.0 User-Agent probes emitted during asset enrichment.",
      },
      {
        name: "liminwall_selfupdate_egress.yml",
        kind: "Atomic",
        level: "medium",
        sourceEvidence: "selfupdate/github.go",
        description:
          "Host-forensic egress indicator for the outbound liminwall-selfupdate User-Agent.",
      },
      {
        name: "liminwall_guard_audit_framing.yml",
        kind: "Atomic",
        level: "high",
        sourceEvidence: "guard/guard.go",
        description:
          "Detects platform guard audit framing markers logged when a tool call is blocked.",
      },
      {
        name: "destructive_command_hunting.yml",
        kind: "Atomic",
        level: "medium",
        sourceEvidence: "db/db.go (deny seed)",
        description:
          "General hunting leads mirrored from Liminwall's default denied destructive shell and DB commands.",
      },
      {
        name: "liminwall_recording_proxy_ca.yml",
        kind: "Atomic",
        level: "medium",
        sourceEvidence: "traffic/traffic.go",
        description:
          "Host artifact for the MITM CA certificate written at _ca/mitmproxy-ca-cert.pem.",
      },
      {
        name: "correlation/liminwall_enrich_scan_velocity.yml",
        kind: "Correlation",
        level: "high",
        sourceEvidence: "event_count",
        description:
          "Detects rapid burst velocity of liminwall-enrich/1.0 probes from a single source.",
      },
      {
        name: "correlation/liminwall_enrich_fanout.yml",
        kind: "Correlation",
        level: "high",
        sourceEvidence: "value_count",
        description:
          "Detects single-source enrichment fan-out spanning multiple distinct target hosts.",
      },
      {
        name: "correlation/liminwall_guard_block_burst.yml",
        kind: "Correlation",
        level: "high",
        sourceEvidence: "event_count",
        description:
          "Distinguishes repeated live guard blocks on one host from static documentation references.",
      },
      {
        name: "correlation/liminwall_guard_marker_then_destructive.yml",
        kind: "Correlation",
        level: "high",
        sourceEvidence: "temporal",
        description:
          "Temporal correlation pairing Liminwall guard markers with destructive commands on the same host.",
      },
    ],
    suricataTitle: "Network Layer Rules (Suricata)",
    suricataLead:
      "Intentionally scoped to the two network User-Agent strings directly verifiable in source code (sid 1000001–1000003) to avoid noisy false positives.",
    suricataRules: [
      {
        name: "sid 1000001 / 1000002",
        kind: "Suricata",
        level: "high",
        sourceEvidence: "detections/suricata/liminwall.rules",
        description: "Presence and high-rate enumeration variants for liminwall-enrich/1.0.",
      },
      {
        name: "sid 1000003",
        kind: "Suricata",
        level: "medium",
        sourceEvidence: "norma/tool/webfetch.go",
        description: "Presence signature for the norma/0.4 WebFetch User-Agent.",
      },
    ],
    attackTitle: "MITRE ATT&CK Coverage Layer",
    attackSummary:
      "detections/attack/liminwall_navigator_layer.json is derived exclusively from rule attack.* tags with zero speculative entries and enforced by consistency tests in CI.",
    attackStats: [
      { label: "Tactics", value: "6" },
      { label: "Mapped Techniques", value: "8" },
      { label: "Speculative Tags", value: "0" },
    ],
    iocTitle: "Machine-Readable IoCs (CSV & MISP JSON)",
    iocBody:
      "Shipped as detections/indicators/liminwall_indicators.csv and liminwall_indicators.misp.json. Every row cites its source file and rule mapping while deliberately excluding generic destructive commands and non-exclusive SDK strings from auto-blocking feeds.",
    triageTitle: "Standalone Host Triage (liminwall_host_triage.py)",
    triageBody:
      "A read-only Python standard-library script for responders inspecting a single suspect host without a SIEM or network sensor. Inspects host/DB fingerprints invisible to network logs (listening ports, recording proxy endpoint, PostgreSQL exploration schema, and child-process proxy env vars).",
    triageCommand: "python3 detections/triage/liminwall_host_triage.py --self-test",
    triageLimits: [
      "Each match is a triage lead subject to the same context boundaries as its source indicator, not standalone proof of compromise",
      "Requires zero third-party packages and makes zero outbound network calls",
    ],
    verifyTitle: "Re-Run Full Detection Test Harness",
    verifyCommand: "./detections/tests/run-all.sh",
  },
  legal: {
    whitehatIndex: "GOVERNANCE // WHITEHAT & LAW",
    whitehatTitle: "Whitehat Policy & Statutory Notice",
    whitehatLead:
      "Liminwall exists for authorized defense validation, incident investigation, and detection engineering. Any behavior or wording conflicting with this policy is treated as a defect.",
    whitehatWarningTitle: "Unauthorized use can be illegal",
    whitehatWarningBody:
      "In October 2026, authorities reported suspected misuse of the upstream ARTEX project in external intrusions. Liminwall is published strictly to help defenders understand, detect, and contain autonomous AI threats. Never scan, probe, or exploit any system you do not own or hold explicit written authorization to test.",
    whitehatSections: [
      {
        id: "criteria",
        heading: "1. Six Whitehat Criteria",
        paragraphs: [
          "All defaults, features, and documentation in this repository must satisfy these six criteria:",
        ],
        bullets: [
          "Authorization first: active operations are restricted to owned or explicitly written-authorized targets",
          "Honesty: document real capabilities and limits without exaggeration or concealment",
          "Auditability: retain verifiable records of what ran, when, and against which target",
          "Least privilege & safe defaults: default builds are Defense-Only (RFC 0003); intrusive paths require explicit opt-in",
          "Coordinated disclosure: report discovered vulnerabilities responsibly to asset owners",
          "No evasion: do not build features designed to defeat defender logging or detection",
        ],
      },
      {
        id: "permitted-prohibited",
        heading: "2. Permitted vs. Prohibited Use",
        paragraphs: [
          "Permitted uses are limited to assets you own, engagements with written scope and time-window authorization (contracts/SOW), isolated labs (e.g., OWASP Juice Shop), and authorized CTF environments.",
        ],
        bullets: [
          "Prohibited: operating against unauthorized third-party systems, networks, or accounts",
          "Prohibited: exfiltrating live production data outside owned scope",
          "Prohibited: bypassing or suppressing defender logging and telemetry",
          "Prohibited: offering Liminwall as an unauthorized offensive service",
        ],
      },
      {
        id: "jp-law",
        heading: "3. Japanese Statutory Summary (Not Legal Advice)",
        paragraphs: [
          "Users and targets connected to Japan should observe the following statutory boundaries in addition to local laws of the target jurisdiction:",
        ],
        bullets: [
          "Act on Prohibition of Unauthorized Computer Access (Act No. 128 of 1999): prohibits entering another's credentials or bypassing access controls over telecom lines without authorization.",
          "Penal Code Article 234-2 (Obstruction of Business by Damaging a Computer): prohibits damaging business computers/records or issuing false/unauthorized instructions that disrupt operations.",
          "Act on the Protection of Personal Information (APPI): even within authorized testing, acquisition, inspection, storage, and deletion of personal data must comply with statutory and contractual limits.",
        ],
      },
      {
        id: "us-law",
        heading: "4. United States Federal Statutory Summary (Not Legal Advice)",
        paragraphs: [
          "When users or targets involve United States jurisdiction, federal statutes and applicable state laws may apply:",
        ],
        bullets: [
          "CFAA (18 U.S.C. § 1030): prohibits intentionally accessing a protected computer without authorization or exceeding authorized access to obtain information or cause damage (including attempt and conspiracy).",
          "Wiretap Act (18 U.S.C. § 2511): prohibits intentional interception of electronic communications; limit recording-proxy capture strictly to your own authorized traffic.",
          "Stored Communications Act (18 U.S.C. § 2701): prohibits unauthorized access to facilities providing electronic communication services to obtain, alter, or prevent authorized access to stored communications.",
        ],
      },
      {
        id: "disclosure",
        heading: "5. Coordinated Vulnerability Disclosure",
        paragraphs: [
          "Do not file public GitHub Issues for vulnerabilities in Liminwall itself (auth, crypto, isolation, supply chain). Report privately via GitHub Security → Report a vulnerability (Private Vulnerability Reporting).",
        ],
      },
    ],
    termsIndex: "LEGAL // TERMS OF USE (EN)",
    termsTitle: "Liminwall Terms of Use (English)",
    termsLead:
      'These Terms govern use of the Liminwall official website, documentation, and software (collectively, the "Software & Materials"), establishing authorization requirements, No Hack Back boundaries, disclaimers, and dispute jurisdiction.',
    termsEffective: "Effective: 2026-12-22 · Provided in both Japanese and English",
    termsSections: [
      {
        id: "t-license",
        heading: "Article 1 (Relationship to GNU AGPL-3.0)",
        paragraphs: [
          "Liminwall source code and binaries are distributed under the GNU Affero General Public License v3.0 (AGPL-3.0); the authoritative license text is the English LICENSE file at the repository root.",
          "Nothing in these Terms restricts the freedoms granted by AGPL-3.0 to run, study, modify, and redistribute the software. These Terms set forth statutory-compliance expectations, safe-operation boundaries, warranty disclaimers, liability exclusions, and governing-law terms between users and project maintainers.",
        ],
      },
      {
        id: "t-scope",
        heading: "Article 2 (Authorized Targets Only & No Hack Back)",
        paragraphs: [
          "You may run active security testing or attack-simulation features (including LIMINWALL_OFFENSIVE=1 full builds) exclusively against environments you own or for which you have obtained explicit prior written authorization defining scope and timeframe.",
          "Liminwall ICE and all containment mechanisms exist strictly to eject intruders and preserve evidence inside systems you administer. You must not use the Software & Materials for external retaliation (Hack Back), denial-of-service attacks, unauthorized intrusion, or data theft.",
        ],
      },
      {
        id: "t-disclaimer",
        heading: "Article 3 (No Warranty & Limitation of Liability)",
        paragraphs: [
          'The Software & Materials, including documentation, detection rules, and exercise evidence on this site, are provided "AS IS" without warranty of any kind, express or implied, including merchantability, fitness for a particular purpose, completeness, production detection accuracy, or non-infringement.',
          "To the maximum extent permitted by applicable law, the authors, maintainers, and contributors shall not be liable for any direct, indirect, incidental, special, or consequential damages, data loss, downtime, or legal disputes arising from use of or inability to use the Software & Materials. All legal responsibility rests solely with the user.",
        ],
      },
      {
        id: "t-privacy",
        heading: "Article 4 (External Transmission & Secret Handling)",
        paragraphs: [
          "This official website is exported as static assets and sets no advertising or third-party tracking cookies. When configuring optional external LLM providers inside Liminwall itself, selected evidence excerpts are transmitted to the provider you configure; manage secrets and personal data in compliance with applicable law and internal policy.",
        ],
      },
      {
        id: "t-jurisdiction",
        heading: "Article 5 (Governing Law & Exclusive Jurisdiction)",
        paragraphs: [
          "These Terms shall be governed by and construed in accordance with the laws of Japan.",
          "Any dispute arising out of or relating to the Software & Materials or these Terms shall be subject to the exclusive agreed jurisdiction of the Tokyo District Court in the first instance.",
        ],
      },
    ],
    noticeIndex: "LEGAL // PROVENANCE & NOTICE",
    noticeTitle: "Provenance, Attribution & License (NOTICE)",
    noticeLead:
      "Pursuant to GNU AGPL-3.0 Section 5(a), this page records Liminwall's upstream lineage, independent engineering modifications, and third-party license attributions.",
    noticeLicenseBoxTitle: "GNU Affero General Public License v3.0 (AGPL-3.0)",
    noticeLicenseBoxBody:
      "Liminwall is free software distributed under GNU AGPL-3.0. If you modify this software and make it available to users over a network, you must provide corresponding complete source code under AGPL-3.0. The authoritative legal text is LICENSE at the repository root.",
    noticeTimelineTitle: "Modification & Rebranding History (GNU AGPL-3.0 §5(a))",
    noticeTimelineBody:
      "Forked from upstream AGPL-3.0 projects and extensively re-engineered for defense-first operations, closed-loop detection verification (AegisLoop), post-quantum cryptography (RFC 0008), active intrusion containment (Liminwall ICE, RFC 0009), supply-chain hardening (RFC 0010), isolated tactical containment simulation (RFC 0011), and per-task container isolation (RFC 0004). Independently rebranded as Kurogaki on 2026-12-22 and renamed to Liminwall on 2026-12-15.",
    noticeAttributionsTitle: "Upstream & Third-Party Attributions (All 4 Components)",
    noticeAttributions: [
      {
        name: "ARTEX (Original Upstream Project)",
        license: "GNU AGPL-3.0",
        repo: "https://github.com/Autumn-27/artex (no longer publicly accessible on GitHub as of 2026-12)",
        role: "Original autonomous assessment engine lineage. Full GNU AGPL-3.0 text preserved verbatim in LICENSE.",
      },
      {
        name: "artex-ko (Defense & Localization Lineage)",
        license: "GNU AGPL-3.0",
        repo: "https://github.com/jiwoochris/artex-ko (redirects to artex-global)",
        role: "Initial defense/detection guide structure, Sigma/Suricata test harness, and closed-loop foundations.",
      },
      {
        name: "norma (Agent SDK & Adapted Tooling)",
        license: "Apache License 2.0",
        repo: "https://github.com/Autumn-27/norma (Copyright 2026 Autumn-27)",
        role: "External Go module dependency and adapted base for internal/ai/webfetch/ and internal/ai/filetools/ with fail-closed proxy/Tor enforcement and os.Root scoping.",
      },
      {
        name: "Next.js Admin Dashboard UI Base (web/)",
        license: "MIT License",
        repo: "web/LICENSE (Copyright (c) 2024 Mohammed Arham Khan)",
        role: "Foundational UI template for the core application console in web/ (kept completely separate from this site/).",
      },
    ],
  },
  glossary: [
    {
      term: "Defense-Only Build",
      definition:
        "Default compilation mode excluding attack simulation endpoints at build time (404 Not Found).",
      rfc: "RFC 0003",
    },
    {
      term: "Closed-Loop Detection Verification (AegisLoop)",
      definition:
        "Reproducible log-evidence preparation, offline candidate rule evaluation (TP/FP/TN/FN), and variant verification.",
      rfc: "RFC 0001",
    },
    {
      term: "5-Stage Active Intrusion Containment (Liminwall ICE)",
      definition:
        "Deterministic Go state machine (WHITE to ABSOLUTE) for internal ejection, quarantine, and fail-closed lockdown.",
      rfc: "RFC 0009",
    },
    {
      term: "Liminal Space Containment",
      definition:
        "Decoy catalog, stateless HMAC canaries, Endless Corridor, and Mirror Hall operating with 0 B live DB access.",
      rfc: "RFC 0009",
    },
    {
      term: "Post-Quantum Cryptography (PQC)",
      definition:
        "Software NIST standards (ML-KEM, ML-DSA-87, HPKE) and NIST Category 5 symmetric/hash margins (distinct from optical QKD).",
      rfc: "RFC 0008",
    },
    {
      term: "Tamper-Evident SHA-256 Audit Chain",
      definition:
        "Append-only event sequence linking each SHA-256 digest to its predecessor for VerifyChain integrity checks.",
      rfc: "RFC 0009",
    },
    {
      term: "Fail-Closed",
      definition:
        "Architectural rule defaulting to denial or containment whenever state, keys, or signatures are missing or corrupted.",
      rfc: "RFC 0009 / 0010",
    },
    {
      term: "LIMINWALL // CONTAINMENT OPS",
      definition:
        "Built-in deterministic turn-based tactical defense simulator completely isolated from production ICE.",
      rfc: "RFC 0011",
    },
  ],
};

export type IceLevelId = "white" | "blue" | "red" | "black" | "absolute";
export type LiminalProbeId = "env" | "bypass" | "corridor" | "canary";
export type PqcLayerId = "tls" | "secretbox" | "jwt" | "release" | "pqarchive" | "supply";
export type RfcCategory =
  "all" | "defense" | "isolation" | "crypto" | "containment" | "supply-chain" | "training";

export interface NavItem {
  label: string;
  href: string;
  id: string;
}

export interface BoundaryRow {
  capability: string;
  defaultBuild: string;
  fullBuild: string;
  rfc: string;
  notes: string;
}

export interface IceLevelSpec {
  id: IceLevelId;
  levelNumber: string;
  code: string;
  name: string;
  colorVar: string;
  trigger: string;
  enforcedPackages: string[];
  httpBehavior: string;
  persistence: string;
  recoveryGate: string;
  aiOverride: string;
  prevHash: string;
  eventHash: string;
  eventType: string;
  summary: string;
}

export interface LiminalProbeSpec {
  id: LiminalProbeId;
  label: string;
  method: string;
  path: string;
  scenario: string;
  attackerStatus: string;
  attackerLatency: string;
  attackerHeaders: string[];
  attackerBody: string;
  realDbRead: string;
  defenderAction: string;
  defenderLevel: IceLevelId;
  defenderLevelLabel: string;
  canaryToken: string;
  tarpitState: string;
  chainRecord: string;
}

export interface PqcLayerSpec {
  id: PqcLayerId;
  index: string;
  shortLabel: string;
  layerName: string;
  classical: string;
  pqcUpgrade: string;
  threatAddressed: string;
  compatibility: string;
  sourcePaths: string[];
  verificationNote: string;
}

export interface RfcItem {
  id: string;
  number: string;
  title: string;
  category: Exclude<RfcCategory, "all">;
  status: string;
  summary: string;
  invariant: string;
  packages: string[];
  docPath: string;
}

export interface ScreenshotItem {
  id: string;
  tabLabel: string;
  title: string;
  buildTag: string;
  routeLabel: string;
  src: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
  mockNote: string;
}

export interface DetectionRuleItem {
  name: string;
  kind: string;
  level: string;
  sourceEvidence: string;
  description: string;
}

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface GlossaryEntry {
  term: string;
  definition: string;
  rfc?: string;
}

export interface SiteDictionary {
  meta: {
    siteName: string;
    tagline: string;
    homeTitle: string;
    homeDescription: string;
    quickstartTitle: string;
    quickstartDescription: string;
    rfcsTitle: string;
    rfcsDescription: string;
    detectionsTitle: string;
    detectionsDescription: string;
    whitehatTitle: string;
    whitehatDescription: string;
    termsTitle: string;
    termsDescription: string;
    noticeTitle: string;
    noticeDescription: string;
  };
  chrome: {
    skipToContent: string;
    navLabel: string;
    navItems: NavItem[];
    searchButton: string;
    searchPlaceholder: string;
    searchEmpty: string;
    searchClose: string;
    searchHint: string;
    searchGroupPages: string;
    searchGroupRfcs: string;
    searchGroupGlossary: string;
    themeToLight: string;
    themeToDark: string;
    localeSwitchLabel: string;
    otherLocaleName: string;
    githubLabel: string;
    menuOpen: string;
    menuClose: string;
    copy: string;
    copied: string;
  };
  footer: {
    summary: string;
    licenseNote: string;
    colProduct: string;
    colArchitecture: string;
    colDefense: string;
    colGovernance: string;
    linksProduct: NavItem[];
    linksArchitecture: NavItem[];
    linksDefense: NavItem[];
    linksGovernance: NavItem[];
    bottomNote: string;
  };
  home: {
    statusBar: string;
    heroTitleParts: string[];
    heroLead: string;
    heroPrimaryCta: string;
    heroSecondaryCta: string;
    heroCommandLabel: string;
    heroCommand: string;
    heroCommandNote: string;
    sec01Index: string;
    sec01Title: string;
    sec01Rfc: string;
    sec01Invariant: string;
    sec01Lead: string;
    boundaryColCapability: string;
    boundaryColDefault: string;
    boundaryColFull: string;
    boundaryColRfc: string;
    boundaryRows: BoundaryRow[];
    boundaryCalloutTitle: string;
    boundaryCalloutBody: string;
    sec02Index: string;
    sec02Title: string;
    sec02Rfc: string;
    sec02Invariant: string;
    sec02Lead: string;
    icePrinciplesTitle: string;
    icePrinciples: Array<{ name: string; detail: string }>;
    sec03Index: string;
    sec03Title: string;
    sec03Rfc: string;
    sec03Invariant: string;
    sec03Lead: string;
    aegisSteps: Array<{ step: string; title: string; detail: string }>;
    evidenceCardTag: string;
    evidenceCardTitle: string;
    evidenceCardMetrics: Array<{ label: string; value: string; note: string }>;
    evidenceHonestyNote: string;
    detectionsCta: string;
    sec04Index: string;
    sec04Title: string;
    sec04Rfc: string;
    sec04Invariant: string;
    sec04Lead: string;
    pqcQkdNote: string;
    sec05Index: string;
    sec05Title: string;
    sec05Rfc: string;
    sec05Invariant: string;
    sec05Lead: string;
    galleryTabListLabel: string;
    screenshots: ScreenshotItem[];
    containmentOpsTag: string;
    containmentOpsTitle: string;
    containmentOpsBody: string;
    containmentOpsBullets: string[];
    sec06Index: string;
    sec06Title: string;
    sec06Rfc: string;
    sec06Invariant: string;
    sec06Lead: string;
    sec06AllRfcsCta: string;
    sec06QuickstartCta: string;
  };
  instruments: {
    iceHeaderCode: string;
    iceHeaderIo: string;
    iceHeaderKeys: string;
    iceTabListLabel: string;
    iceLabelTrigger: string;
    iceLabelPackages: string;
    iceLabelHttp: string;
    iceLabelPersistence: string;
    iceLabelRecovery: string;
    iceLabelAiOverride: string;
    iceLabelChain: string;
    iceLevels: IceLevelSpec[];
    liminalHeaderCode: string;
    liminalHeaderIo: string;
    liminalHeaderKeys: string;
    liminalTabListLabel: string;
    liminalThresholdLabel: string;
    liminalAttackerTitle: string;
    liminalDefenderTitle: string;
    liminalLabelStatus: string;
    liminalLabelLatency: string;
    liminalLabelDbRead: string;
    liminalLabelCanary: string;
    liminalLabelTarpit: string;
    liminalLabelAction: string;
    liminalLabelChain: string;
    liminalProbes: LiminalProbeSpec[];
    pqcHeaderCode: string;
    pqcHeaderIo: string;
    pqcHeaderKeys: string;
    pqcTabListLabel: string;
    pqcLabelClassical: string;
    pqcLabelUpgrade: string;
    pqcLabelThreat: string;
    pqcLabelCompat: string;
    pqcLabelSources: string;
    pqcLabelVerification: string;
    pqcLayers: PqcLayerSpec[];
  };
  quickstart: {
    index: string;
    title: string;
    lead: string;
    prereqTitle: string;
    prereqBody: string;
    steps: Array<{ num: string; title: string; body: string; command?: string }>;
    fullBuildTitle: string;
    fullBuildWarning: string;
    fullBuildCommand: string;
    fullBuildBullets: string[];
    aiStudioTitle: string;
    aiStudioLead: string;
    aiStudioEndpoints: Array<{ method: string; path: string; summary: string }>;
    devTitle: string;
    devCommands: Array<{ label: string; command: string; note: string }>;
  };
  rfcsPage: {
    index: string;
    title: string;
    lead: string;
    searchLabel: string;
    searchPlaceholder: string;
    categoryLabels: Record<RfcCategory, string>;
    emptyTitle: string;
    emptyBody: string;
    resetFilter: string;
    countTemplate: string;
    labelInvariant: string;
    labelPackages: string;
    labelSpecLink: string;
    items: RfcItem[];
  };
  detectionsPage: {
    index: string;
    title: string;
    lead: string;
    honestyBanner: string;
    sigmaTitle: string;
    sigmaLead: string;
    sigmaRules: DetectionRuleItem[];
    suricataTitle: string;
    suricataLead: string;
    suricataRules: DetectionRuleItem[];
    attackTitle: string;
    attackSummary: string;
    attackStats: Array<{ label: string; value: string }>;
    iocTitle: string;
    iocBody: string;
    triageTitle: string;
    triageBody: string;
    triageCommand: string;
    triageLimits: string[];
    verifyTitle: string;
    verifyCommand: string;
  };
  legal: {
    whitehatIndex: string;
    whitehatTitle: string;
    whitehatLead: string;
    whitehatWarningTitle: string;
    whitehatWarningBody: string;
    whitehatSections: LegalSection[];
    termsIndex: string;
    termsTitle: string;
    termsLead: string;
    termsEffective: string;
    termsSections: LegalSection[];
    noticeIndex: string;
    noticeTitle: string;
    noticeLead: string;
    noticeLicenseBoxTitle: string;
    noticeLicenseBoxBody: string;
    noticeTimelineTitle: string;
    noticeTimelineBody: string;
    noticeAttributionsTitle: string;
    noticeAttributions: Array<{
      name: string;
      license: string;
      repo: string;
      role: string;
    }>;
  };
  glossary: GlossaryEntry[];
}

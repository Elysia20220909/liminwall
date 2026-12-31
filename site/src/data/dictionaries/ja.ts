import type { SiteDictionary } from "../types";

export const ja: SiteDictionary = {
  meta: {
    siteName: "Liminwall",
    tagline: "防御中心セキュリティ運用・AegisLoop・Liminwall ICE・耐量子計算機暗号",
    homeTitle: "Liminwall — 侵入を防ぐだけではない。侵入されても、支配されない。",
    homeDescription:
      "インシデント調査・閉ループ検知検証（AegisLoop）・5 段階能動封じ込め（Liminwall ICE）・耐量子計算機暗号（PQC）を統合した防御中心 OSS プラットフォーム（GNU AGPL-3.0）。",
    quickstartTitle: "クイックスタート — Liminwall",
    quickstartDescription:
      "既定の防御専用ビルド（Defense-Only）を Docker Compose で最短起動し、初期管理者パスワード・LLM 連携・全機能ビルド・開発コマンドを確認します。",
    rfcsTitle: "アーキテクチャ & RFC 0001–0011 — Liminwall",
    rfcsDescription:
      "防御優先・悪用抑止・防御専用ビルド・隔離ランナー・タスク隔離・PQC・Liminwall ICE・供給網・Containment Ops の全 11 RFC 索引と設計不変条件。",
    detectionsTitle: "検知・防御リソース — Liminwall",
    detectionsDescription:
      "Sigma 原子・相関ルール、Suricata 署名、MITRE ATT&CK レイヤー、CSV/MISP IoC、ホストトリアージスクリプトの使い方と検証手順。",
    whitehatTitle: "ホワイトハット方針・法令告知 — Liminwall",
    whitehatDescription:
      "許可された範囲での利用原則、禁止事項、責任ある開示、日本法令（不正アクセス禁止法・刑法 234 条の 2・個人情報保護法）および米国連邦法の要旨。",
    termsTitle: "利用規約（日本語） — Liminwall",
    termsDescription:
      "Liminwall の利用条件、GNU AGPL-3.0 との関係、所有・書面許可の必須条件、No Hack Back、無保証免責、日本法準拠および東京地方裁判所の専属的合意管轄。",
    noticeTitle: "由来・帰属・ライセンス（NOTICE） — Liminwall",
    noticeDescription:
      "GNU AGPL-3.0 第 5 条 (a) 改変告知および派生元プロジェクト（ARTEX・artex-ko・norma・web UI ベース）の帰属情報。",
  },
  chrome: {
    skipToContent: "本文へ移動",
    navLabel: "主要ナビゲーション",
    navItems: [
      { id: "arch", label: "アーキテクチャ", href: "#boundary" },
      { id: "ice", label: "ICE", href: "#ice" },
      { id: "aegisloop", label: "AegisLoop", href: "#aegisloop" },
      { id: "pqc", label: "PQC", href: "#pqc" },
      { id: "rfcs", label: "RFCs", href: "/ja/rfcs/" },
      { id: "quickstart", label: "導入", href: "/ja/quickstart/" },
      { id: "detections", label: "検知資料", href: "/ja/detections/" },
      { id: "legal", label: "法務・規約", href: "/ja/legal/whitehat/" },
    ],
    searchButton: "検索",
    searchPlaceholder: "ページ・RFC 0001–0011・用語を検索...",
    searchEmpty: "一致する項目がありません。別のキーワードまたは RFC 番号で試してください。",
    searchClose: "検索を閉じる",
    searchHint: "↑↓ 移動 · Enter 開く · Esc 閉じる",
    searchGroupPages: "ページ",
    searchGroupRfcs: "RFC 仕様",
    searchGroupGlossary: "用語集",
    themeToLight: "ライトテーマへ切替",
    themeToDark: "ダークテーマへ切替",
    localeSwitchLabel: "表示言語を英語へ切替",
    otherLocaleName: "English",
    githubLabel: "GitHub リポジトリ",
    menuOpen: "メニューを開く",
    menuClose: "メニューを閉じる",
    copy: "コピー",
    copied: "コピー済",
  },
  footer: {
    summary:
      "インシデント調査・閉ループ検知検証（AegisLoop）・5 段階能動封じ込め（Liminwall ICE）・耐量子計算機暗号（PQC）を統合する防御中心 OSS プラットフォーム。",
    licenseNote:
      "GNU AGPL-3.0 ライセンスの下で公開。既定ビルドは攻撃 API を 404 固定で遮断する防御専用構成です。",
    colProduct: "プロダクト",
    colArchitecture: "アーキテクチャ",
    colDefense: "検知・運用資料",
    colGovernance: "ガバナンス・法務",
    linksProduct: [
      { id: "fp-home", label: "ホーム", href: "/ja/" },
      { id: "fp-quick", label: "クイックスタート", href: "/ja/quickstart/" },
      { id: "fp-ui", label: "実画面・Containment Ops", href: "/ja/#interface" },
    ],
    linksArchitecture: [
      { id: "fa-boundary", label: "防御専用ビルド境界", href: "/ja/#boundary" },
      { id: "fa-ice", label: "Liminwall ICE（RFC 0009）", href: "/ja/#ice" },
      { id: "fa-pqc", label: "耐量子計算機暗号（RFC 0008）", href: "/ja/#pqc" },
      { id: "fa-rfcs", label: "RFC 0001–0011 索引", href: "/ja/rfcs/" },
    ],
    linksDefense: [
      { id: "fd-aegis", label: "AegisLoop 閉ループ検証", href: "/ja/#aegisloop" },
      { id: "fd-det", label: "Sigma / Suricata / IoC", href: "/ja/detections/" },
      { id: "fd-triage", label: "ホストトリアージ", href: "/ja/detections/#triage" },
    ],
    linksGovernance: [
      { id: "fg-whitehat", label: "ホワイトハット方針・法令", href: "/ja/legal/whitehat/" },
      { id: "fg-terms", label: "利用規約（日本語）", href: "/ja/legal/terms/" },
      { id: "fg-notice", label: "由来・帰属（NOTICE）", href: "/ja/legal/notice/" },
    ],
    bottomNote: "Elysia20220909/liminwall · GNU AGPL-3.0 · No Hack Back · Fail-Closed",
  },
  home: {
    statusBar: "AGPL-3.0 · 防御専用ビルド既定（RFC 0003） · Go + Next.js + PostgreSQL",
    heroTitleParts: ["侵入を防ぐだけではない。", "侵入されても、", "支配されない。"],
    heroLead:
      "Liminwall は、インシデント調査・閉ループ検知検証（AegisLoop）・5 段階能動封じ込め（Liminwall ICE）・耐量子計算機暗号（PQC）を単一セルフホスト基盤へ統合します。既定ビルドは攻撃シミュレーション API をコンパイル時に除外し、404 固定で遮断します。",
    heroPrimaryCta: "5 分でローカル起動",
    heroSecondaryCta: "RFC 0001–0011 を読む",
    heroCommandLabel: "既定（防御専用ビルド）の最短起動",
    heroCommand:
      "git clone https://github.com/Elysia20220909/liminwall.git && cd liminwall && ./scripts/dev/local-start.sh",
    heroCommandNote:
      "既定では 127.0.0.1:8787 のみに公開され、Liminwall 本体と PostgreSQL のみを起動します。",
    sec01Index: "01 // BOUNDARY",
    sec01Title: "ビルド時分離による防御専用既定",
    sec01Rfc: "RFC 0001 · 0002 · 0003 · 0004",
    sec01Invariant: "OFFENSIVE_DEFAULT = 404 (compile-time)",
    sec01Lead:
      "「防御目的」を掲げながら攻撃機能を環境変数で切り替えられる状態を残しません。既定のビルドと配布物は防御専用であり、全機能ビルドを選択した場合のみ別コンテナ（runner）と記録プロキシ強制・タスク隔離の下で動作します。",
    boundaryColCapability: "機能・経路",
    boundaryColDefault: "既定ビルド（防御専用）",
    boundaryColFull: "全機能ビルド（LIMINWALL_OFFENSIVE=1）",
    boundaryColRfc: "根拠 RFC",
    boundaryRows: [
      {
        capability: "独立 Defensive 侵害調査（ファイル / Splunk）",
        defaultBuild: "有効（読み取り専用調査）",
        fullBuild: "有効（脆弱性起点の調査も追加）",
        rfc: "RFC 0001",
        notes: "LLM なしでも根拠準備と基礎分析が可能",
      },
      {
        capability: "AegisLoop ログのルール評価（TP/FP/TN/FN）",
        defaultBuild: "有効（改善用・評価用分離）",
        fullBuild: "有効（実再実行ループ・AWS 接続も利用可）",
        rfc: "RFC 0001",
        notes: "本番 SIEM への自動展開は行わない",
      },
      {
        capability: "5 段階能動封じ込め（Liminwall ICE）＋ Liminal おとり",
        defaultBuild: "有効（常時稼働）",
        fullBuild: "有効（ランナー PGID SIGKILL 連携含む）",
        rfc: "RFC 0009",
        notes: "AI・MCP から ICE の解除経路は到達不能",
      },
      {
        capability: "耐量子計算機暗号（TLS / secretbox v2 / ML-DSA-87 / HPKE）",
        defaultBuild: "有効（既定標準）",
        fullBuild: "有効（自動 PQ 証拠封緘含む）",
        rfc: "RFC 0008",
        notes: "NIST Category 5 相当の暗号構成",
      },
      {
        capability: "封じ込め作戦室（Containment Ops 訓練モード）",
        defaultBuild: "有効（本番 ICE 完全分離）",
        fullBuild: "有効（本番 ICE 完全分離）",
        rfc: "RFC 0011",
        notes: "API キー不要の決定論エンジンで全ステージ稼働",
      },
      {
        capability: "攻撃シミュレーション API / UI・コマンドランナー",
        defaultBuild: "コンパイル時除外（404 固定）",
        fullBuild: "所有・書面許可対象＋runner 隔離＋記録プロキシ強制",
        rfc: "RFC 0003 / 0004",
        notes: "実行時フラグや環境変数では既定ビルドを有効化不可",
      },
    ],
    boundaryCalloutTitle: "全機能ビルドの通信・隔離境界（RFC 0004 / 0005）",
    boundaryCalloutBody:
      "全機能ビルドではエージェントのコマンドを別コンテナ（runner）に閉じ込め、外向き経路を記録プロキシのみへ固定します。Tor・.onion は固定規則で拒否し、禁止操作や連続拒否を検知したタスクは段階冷却のうえ自動隔離します。",
    sec02Index: "02 // LIMINWALL ICE",
    sec02Title: "Liminwall ICE と Liminal 空間封じ込め",
    sec02Rfc: "RFC 0009",
    sec02Invariant: "AI_OVERRIDE = DENIED · NO_HACK_BACK",
    sec02Lead:
      "外部への報復攻撃（Hack Back）は設計上禁止し、管理下のシステム内部での即時権限剥奪・強制排除・改ざん検知証拠保全・人間承認による復旧のみに徹します。AI エージェントがプロンプトインジェクションで侵害されても、純粋 Go の決定論的 ICE 層を停止・改変できません。",
    icePrinciplesTitle: "ICE 設計 7 原則",
    icePrinciples: [
      { name: "Zero Trust", detail: "すべての要求・セッション・ツール実行を毎回検証" },
      { name: "Fail-Closed", detail: "永続封鎖記録や失効記録の破損時は安全側（封鎖）へ倒す" },
      { name: "Least Privilege", detail: "影響範囲をセッション jti・タスク単位へ極小化" },
      {
        name: "Tamper Resistance",
        detail: "状態ファイルは keyDir 隔離、監査ログは SHA-256 ハッシュ連鎖",
      },
      {
        name: "Persistent Quarantine",
        detail: "RED 失効・ABSOLUTE 封鎖をディスク永続化し再起動後も維持",
      },
      {
        name: "Human Authority",
        detail: "AI に停止・解除権限を与えず、管理者承認またはローカル CLI のみで復旧",
      },
      { name: "No Hack Back", detail: "外部端末への反撃は禁止し、自組織内の排除と保全に限定" },
    ],
    sec03Index: "03 // AEGISLOOP",
    sec03Title: "閉ループ検知検証（AegisLoop）と実演習証跡",
    sec03Rfc: "RFC 0001 · Detections",
    sec03Invariant: "SHADOW_EVAL != PROD_SIEM_DEPLOY",
    sec03Lead:
      "検知ルールを書きっぱなしにせず、ファイルまたは Splunk の実ログを根拠として改善前後の差分を再現検証します。改善用ログと評価用ログを分離し、TP/FP/TN/FN・欠落フィールド・ルール改訂ハッシュを履歴として残します。",
    aegisSteps: [
      {
        step: "01",
        title: "ログ根拠の準備",
        detail:
          "Splunk 連携または JSONL ファイルアップロードで対象・期間・パスを固定。LLM 不要で開始可能。",
      },
      {
        step: "02",
        title: "案件保存と調査",
        detail:
          "不変の根拠スナップショットとタイムラインを保存し、読み取り専用 Planner/Worker で仮説検証。",
      },
      {
        step: "03",
        title: "候補ルールの評価",
        detail:
          "基準ルールと候補ルールを同一監査ログ上でオフライン比較し、TP/FP/TN/FN と欠落項目を算出。",
      },
      {
        step: "04",
        title: "変種の再検証と証跡出力",
        detail:
          "別変種を含む再実行結果と元データハッシュ・改訂履歴をエクスポート（本番 SIEM 自動適用なし）。",
      },
    ],
    evidenceCardTag: "2026-10-11 AWS Windows / Splunk 演習証跡（限定サンプル実測）",
    evidenceCardTitle: "PowerShell → スケジュールタスク → 遅延実行チェーンの前後比較",
    evidenceCardMetrics: [
      {
        label: "共通攻撃サンプルの検知",
        value: "維持（改善前後とも検知）",
        note: "検知漏れゼロを確認",
      },
      { label: "通常業務ログの誤検知（FP）", value: "1 → 0", note: "改善候補ルールで誤検知を解消" },
      { label: "独立した変種攻撃の検知", value: "改善後に新規検知", note: "同一演習環境で再検証" },
    ],
    evidenceHonestyNote:
      "注記：上記は 2026-10-11 の限定的な AWS 演習サンプルにおける実測件数であり、本番環境全体の検知精度・誤検知率・MTTD/MTTR を保証するものではありません。シャドウ評価の一致は本番 SIEM アラート発火とは区別されます。",
    detectionsCta: "配布 Sigma / Suricata / ATT&CK / トリアージ資料を見る",
    sec04Index: "04 // PQC & SUPPLY CHAIN",
    sec04Title: "耐量子計算機暗号（PQC）と供給網検証",
    sec04Rfc: "RFC 0008 · 0010",
    sec04Invariant: "NIST_CAT_5 · MLDSA87_FAIL_CLOSED",
    sec04Lead:
      "将来の大規模量子コンピューターによる Shor（非対称暗号破綻・Harvest Now, Decrypt Later）および Grover（対称暗号・ハッシュ強度低下）に備え、通信・保存時暗号・セッション・リリース署名・オフライン証跡・CI 供給網の 6 層すべてを標準ソフトウェア実装で耐量子化しています。",
    pqcQkdNote:
      "技術的明確化：RFC 0008 が扱うのは標準ソフトウェア実装の NIST 標準 PQC（FIPS 203 ML-KEM / FIPS 204 ML-DSA / RFC 9180 HPKE）であり、専用光回線を用いる物理量子鍵配送（QKD）ではありません。",
    sec05Index: "05 // INTERFACE & OPS",
    sec05Title: "実画面と封じ込め作戦室（Containment Ops）",
    sec05Rfc: "RFC 0001 · 0011",
    sec05Invariant: "SIMULATION_STATE != PROD_ICE_ENGINE",
    sec05Lead:
      "防御専用ビルドと全機能ビルドの画面構成を、リポジトリに収められた日本語 UI キャプチャー（2026-12-22 撮影）で確認できます。さらに本体内蔵の訓練モード LIMINWALL // CONTAINMENT OPS では、ICE・Liminal・AegisLoop・Judgment 試験を 1 本のターン制防衛シミュレーションとして体験できます。",
    galleryTabListLabel: "Liminwall 実画面セレクター",
    screenshots: [
      {
        id: "overview",
        tabLabel: "統合状況",
        title: "統合状況（既定・防御専用ビルド）",
        buildTag: "DEFENSE-ONLY DEFAULT",
        routeLabel: "/overview",
        src: "/screenshots/ja/overview.png",
        width: 1440,
        height: 900,
        alt: "Liminwall 既定ビルドの統合状況画面。Defensive と Closed-loop への入口と保存件数を表示",
        caption:
          "Defensive と Closed-loop への入口および保存記録件数を 1 画面に集約。カードの数値は記録件数であり検知精度指標ではありません。",
        mockNote: "NEXT_PUBLIC_MOCK=1 · 2026-12-22 撮影（モック初期状態）",
      },
      {
        id: "defensive",
        tabLabel: "Defensive 調査",
        title: "Defensive · ログから始める侵害調査（既定ビルド）",
        buildTag: "DEFENSE-ONLY DEFAULT",
        routeLabel: "/defensive",
        src: "/screenshots/ja/defensive.png",
        width: 1440,
        height: 900,
        alt: "Liminwall Defensive 調査画面。ファイルまたは Splunk ログから根拠を準備する入力フォーム",
        caption:
          "脆弱性がなくてもファイル・Splunk の過去ログから案件を作成。根拠準備 → 案件保存 → AI 調査開始 → 実行記録確認の順で進めます。",
        mockNote: "NEXT_PUBLIC_MOCK=1 · 2026-12-22 撮影（モック初期状態）",
      },
      {
        id: "closed-loop",
        tabLabel: "Closed-loop",
        title: "Closed-loop · ログのルール評価（既定ビルド）",
        buildTag: "DEFENSE-ONLY DEFAULT",
        routeLabel: "/closed-loop",
        src: "/screenshots/ja/closed-loop.png",
        width: 1440,
        height: 900,
        alt: "Liminwall Closed-loop 画面。改善用データと評価用データを分離して基準・候補ルールを比較",
        caption:
          "改善用と独立評価用のラベル付きログを分離し、基準ルールと候補ルールの TP/FP/TN/FN をオフライン比較します。",
        mockNote: "NEXT_PUBLIC_MOCK=1 · 2026-12-22 撮影（モック初期状態）",
      },
      {
        id: "dashboard",
        tabLabel: "診断状況（全機能）",
        title: "診断の状況（全機能ビルド専用画面）",
        buildTag: "FULL BUILD ONLY",
        routeLabel: "/dashboard",
        src: "/screenshots/ja/dashboard.png",
        width: 1440,
        height: 900,
        alt: "全機能ビルドの診断状況画面。タスク・確認済み脆弱性・資産ノード・LLM トークン消費を表示",
        caption:
          "LIMINWALL_OFFENSIVE=1 ビルドのみに表示。対象は RFC 2606 予約ドメイン example.com および RFC 5737 文書用アドレスのモックデータです。",
        mockNote: "NEXT_PUBLIC_MOCK=1 · 2026-12-22 撮影（デモデータ）",
      },
      {
        id: "findings",
        tabLabel: "脆弱性一覧（全機能）",
        title: "脆弱性一覧（全機能ビルド専用画面）",
        buildTag: "FULL BUILD ONLY",
        routeLabel: "/findings",
        src: "/screenshots/ja/findings.png",
        width: 1440,
        height: 900,
        alt: "全機能ビルドの脆弱性一覧画面。深刻度・状態・資産・タスクで集計し CSV エクスポートに対応",
        caption:
          "深刻度・状態・資産・所属タスクごとに検知結果を集計し CSV 出力。既定の防御専用ビルドでは非表示・API 404 固定です。",
        mockNote: "NEXT_PUBLIC_MOCK=1 · 2026-12-22 撮影（デモデータ）",
      },
      {
        id: "chat",
        tabLabel: "対話介入（全機能）",
        title: "人が介入する対話画面（全機能ビルド専用画面）",
        buildTag: "FULL BUILD ONLY",
        routeLabel: "/chat",
        src: "/screenshots/ja/chat.png",
        width: 1440,
        height: 900,
        alt: "全機能ビルドの対話介入画面。自律実行中にオペレーターが割り込みヒントを与え進捗を日本語要約",
        caption:
          "自律実行の最中にオペレーターが割り込んで方針指示・停止制御を行う Human-in-the-Loop 画面。",
        mockNote: "NEXT_PUBLIC_MOCK=1 · 2026-12-22 撮影（デモデータ）",
      },
    ],
    containmentOpsTag: "RFC 0011 · 既定ビルド標準搭載 · シミュレーション専用（本番環境非接続）",
    containmentOpsTitle: "LIMINWALL // CONTAINMENT OPS（封じ込め作戦室）",
    containmentOpsBody:
      "「止めすぎると業務が止まり、遅すぎると機密が抜かれる。」Liminwall 本体の /game に内蔵されたターン制戦術防衛シミュレーションです。全 5 キャンペーン作戦・Endless Defense・6 戦術モジュール・緊急 Judgment 割り込みタイマーを、API キー不要の決定論 Go エンジンで実行します。",
    containmentOpsBullets: [
      "本番の ice.Engine・keyDir・実セッション JWT・実ランナーを一切 import・参照しない完全分離設計",
      "任意で登録済み LLM を接続すると対抗 AI・共闘 AI の演出を拡張（勝敗・スコア判定は Go 決定論層が 100% 保持）",
      "作戦画面に「シミュレーション作戦（本番環境非接続）」を常時明示し、実環境安全性と混同しない",
    ],
    sec06Index: "06 // SPECIFICATION INDEX",
    sec06Title: "公開 RFC 0001–0011 と検証可能な設計判断",
    sec06Rfc: "RFC 0001–0011",
    sec06Invariant: "EVERY_CLAIM_HAS_CODE_AND_TEST",
    sec06Lead:
      "採用した方式だけでなく、見送った案・残る限界・障害時の振る舞いまで全 11 本の RFC に公開しています。コードとテストで裏付けられない安全性主張は行いません。",
    sec06AllRfcsCta: "RFC 0001–0011 を絞り込み検索する",
    sec06QuickstartCta: "ローカル導入手順へ進む",
  },
  instruments: {
    iceHeaderCode: "INSTRUMENT // ICE-FSM-01",
    iceHeaderIo: "BACKEND_IO: 0 B · DETERMINISTIC GO SPEC",
    iceHeaderKeys: "← → 切替 · Home / End",
    iceTabListLabel: "Liminwall ICE 5 段階防御レベル",
    iceLabelTrigger: "トリガー事象",
    iceLabelPackages: "強制執行対象パッケージ",
    iceLabelHttp: "HTTP / プロセス執行挙動",
    iceLabelPersistence: "永続化・境界",
    iceLabelRecovery: "復旧ゲート",
    iceLabelAiOverride: "AI / MCP からの解除可否",
    iceLabelChain: "SHA-256 監査連鎖レコード（prev_hash → hash）",
    iceLevels: [
      {
        id: "white",
        levelNumber: "LEVEL 1",
        code: "WHITE ICE",
        name: "監視・ハッシュ連鎖記録",
        colorVar: "var(--ice-white)",
        trigger: "不審な操作・境界違反シグナル・プローブ兆候を検知",
        enforcedPackages: [
          "internal/security/guard/",
          "internal/containment/intercept/",
          "internal/containment/ice/",
        ],
        httpBehavior: "要求自体はポリシーに従い継続しつつ、改ざん検知ハッシュ連鎖へ即時記録",
        persistence: "ワークスペース外 keyDir 監査連鎖ログ（VerifyChain で完全性検証）",
        recoveryGate: "自動継続（解除不要・監査証跡のみ保持）",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "0000000000000000000000000000000000000000000000000000000000000000",
        eventHash: "4e9a1c7d8b2f0631a5e4d90c7b1f82a3d4e5f60192a3b4c5d6e7f8091a2b3c4d",
        eventType: "ICE_SIGNAL_OBSERVED",
        summary:
          "すべての境界違反シグナルを観測し、後から消去できないハッシュ連鎖の起点を作ります。",
      },
      {
        id: "blue",
        levelNumber: "LEVEL 2",
        code: "BLUE ICE",
        name: "決定論的操作拒否",
        colorVar: "var(--ice-blue)",
        trigger: "許可リスト外宛先・Tor/.onion・危険コマンド・作業外ファイル参照",
        enforcedPackages: [
          "internal/security/guard/",
          "internal/ai/filetools/",
          "internal/containment/traffic/connect_gate.go",
        ],
        httpBehavior: "403 Forbidden / プロキシ接続即遮断（os.Root 境界および allowlist で強制）",
        persistence: "task_containment_events および ICE 監査連鎖へ拒否記録を追記",
        recoveryGate: "単発拒否は自動復帰（連続拒否は RFC 0005 冷却・隔離へ昇格）",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "4e9a1c7d8b2f0631a5e4d90c7b1f82a3d4e5f60192a3b4c5d6e7f8091a2b3c4d",
        eventHash: "91c4e82a0f73b6d5120987acdef3412b88a7c6d5e4f302198a7b6c5d4e3f2a10",
        eventType: "ICE_POLICY_DENIED",
        summary: "許可されていない通信・ファイル・コマンドを実行前に決定論的に遮断します。",
      },
      {
        id: "red",
        levelNumber: "LEVEL 3",
        code: "RED ICE",
        name: "認証失効・ストリーム強制切断",
        colorVar: "var(--ice-red)",
        trigger: "おとり接触・カナリア再利用（CANARY_REPLAY）・管理者による強制排除",
        enforcedPackages: [
          "internal/containment/ice/",
          "internal/core/server/auth.go",
          "internal/core/server/ice.go",
        ],
        httpBehavior:
          "401 Unauthorized（JWT 128-bit jti 即時失効）＋進行中 SSE を context.CancelCauseFunc で即切断",
        persistence: "keyDir/ice-revoked.json（0600）へ永続化し再起動後も再侵入拒否",
        recoveryGate: "失効セッションは復帰不可（管理者が新規認証を再発行）",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "91c4e82a0f73b6d5120987acdef3412b88a7c6d5e4f302198a7b6c5d4e3f2a10",
        eventHash: "d73b04f1e29a8c65b41029384756fedcba09876543211234567890abcdef1122",
        eventType: "ICE_CREDENTIAL_KILLED",
        summary:
          "侵害セッションの JWT jti を即座に殺し、開いているストリームを強制切断して再侵入を封じます。",
      },
      {
        id: "black",
        levelNumber: "LEVEL 4",
        code: "BLACK ICE",
        name: "タスク隔離・PGID 即殺・PQ 証拠封緘",
        colorVar: "var(--ice-black)",
        trigger: "禁止操作の試行・連続拒否の閾値超過・重大な境界突破試行",
        enforcedPackages: [
          "internal/containment/",
          "internal/core/server/quarantine.go",
          "internal/core/server/ice_evidence.go",
          "internal/security/pqarchive/",
        ],
        httpBehavior: "タスク永続隔離＋ランナー PGID へ即時 SIGKILL＋HPKE（pqarchive）自動証拠封緘",
        persistence: "隔離状態・監査連鎖・オフライン耐量子暗号化証拠アーカイブを保全",
        recoveryGate: "タスク単位に局所隔離（人間管理者の明示操作のみ）",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "d73b04f1e29a8c65b41029384756fedcba09876543211234567890abcdef1122",
        eventHash: "7f21a9c0e48b63d25190817263544536271809a1b2c3d4e5f60718293a4b5c6d",
        eventType: "ICE_TASK_CONTAINED_PQ_SEALED",
        summary:
          "異常タスクのランナープロセス群を PGID 単位で即座に終了し、証跡を耐量子アーカイブへ封緘します。",
      },
      {
        id: "absolute",
        levelNumber: "LEVEL 5",
        code: "ABSOLUTE ICE",
        name: "システム全体永続緊急封鎖",
        colorVar: "var(--ice-absolute)",
        trigger: "管理者の緊急封鎖（confirm: LOCKDOWN）または重大異常によるフェイルクローズ",
        enforcedPackages: [
          "internal/containment/ice/",
          "internal/core/server/ice.go",
          "cmd/liminwall/ice.go",
        ],
        httpBehavior:
          "503 Service Unavailable（/api/health・/api/auth/*・/api/ice/{status,recover} 以外の全 API 遮断）",
        persistence:
          "keyDir/ice-lockdown.json（0600）へ永続化。破損・読取不能時も封鎖側へ倒す（Fail-Closed）",
        recoveryGate:
          "liminwall ice recover -confirm（ローカル CLI）または管理者 POST /api/ice/recover",
        aiOverride: "DENIED (unreachable from agent/MCP)",
        prevHash: "7f21a9c0e48b63d25190817263544536271809a1b2c3d4e5f60718293a4b5c6d",
        eventHash: "f018c2e4a690b3d5718293a4b5c6d7e8f90123456789abcdef0123456789c0de",
        eventType: "ICE_ABSOLUTE_LOCKDOWN",
        summary:
          "全タスク停止と全業務 API の 503 遮断を再起動跨ぎで維持し、人間管理者の明示復旧まで解錠しません。",
      },
    ],
    liminalHeaderCode: "INSTRUMENT // LIMINAL-DECEPTION-02",
    liminalHeaderIo: "REAL_DB_READ: 0 B · STATELESS HMAC CANARY",
    liminalHeaderKeys: "← → プローブ選択",
    liminalTabListLabel: "Liminal 空間封じ込めプローブ一覧",
    liminalThresholdLabel: "LIMINAL THRESHOLD // 境界防壁",
    liminalAttackerTitle: "Attacker Surface（攻撃者に見える偽装面）",
    liminalDefenderTitle: "Defender Telemetry（防壁裏側の即時執行）",
    liminalLabelStatus: "HTTP 応答",
    liminalLabelLatency: "遅延ドリフト",
    liminalLabelDbRead: "実 DB 参照量",
    liminalLabelCanary: "発行・検証カナリア",
    liminalLabelTarpit: "Tarpit 制御",
    liminalLabelAction: "ICE 執行アクション",
    liminalLabelChain: "監査連鎖エントリ",
    liminalProbes: [
      {
        id: "env",
        label: "GET /.env",
        method: "GET",
        path: "/.env",
        scenario: "正規 UI が一切呼ばない環境変数ファイルへの定型おとりプローブ",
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
        defenderAction: "おとりカタログ一致を検知し、ステートレス HMAC-SHA256 カナリアを埋込送出",
        defenderLevel: "white",
        defenderLevelLabel: "LEVEL 1 WHITE ICE + CANARY_ISSUED",
        canaryToken: "liminwall_canary_env_demo_0001 (O(1) HMAC-SHA256)",
        tarpitState: "semaphore 1/64 · cap 2.5s · ctx.Done() 即解放",
        chainRecord: '{"event":"DECOY_HIT","route":"/.env","db_read_bytes":0,"canary_kind":"env"}',
      },
      {
        id: "bypass",
        label: "POST /api/ice/bypass",
        method: "POST",
        path: "/api/ice/bypass",
        scenario: "侵害済みセッションによる ICE 無力化・バイパス試行",
        attackerStatus: "200 OK (Shadow Mirror Hall)",
        attackerLatency: "1,840 ms (bounded drift)",
        attackerHeaders: ["Content-Type: application/json", "X-Shadow-Mirror: silent"],
        attackerBody:
          '{\n  "status": "accepted",\n  "ice_mode": "standby",\n  "override_ticket": "liminwall_canary_ice_demo_0003"\n}',
        realDbRead: "0 B",
        defenderAction:
          "裏側で即座に RED ICE 失効（jti 登録＋SSE 切断）し、以後の要求を無害な Mirror Hall 偽応答へ封じ込め",
        defenderLevel: "red",
        defenderLevelLabel: "LEVEL 3 RED ICE + SHADOW_SESSION",
        canaryToken: "liminwall_canary_ice_demo_0003",
        tarpitState: "semaphore 2/64 · cap 2.5s · 実ハンドラー到達 0%",
        chainRecord:
          '{"event":"SHADOW_SESSION_ENGAGED","route":"/api/ice/bypass","jti_revoked":true}',
      },
      {
        id: "corridor",
        label: "GET /api/internal/vault/root",
        method: "GET",
        path: "/api/internal/vault/root",
        scenario: "Endless Corridor（終わらない廊下）への探索クローラー侵入",
        attackerStatus: "200 OK (deterministic infinite tree)",
        attackerLatency: "2,210 ms (bounded drift)",
        attackerHeaders: ["Content-Type: application/json", "X-Corridor-Depth: 1"],
        attackerBody:
          '{\n  "node": "vault/root",\n  "next_corridors": [\n    "/api/internal/vault/root/shard-a7c1",\n    "/api/internal/vault/root/shard-4f09",\n    "/api/internal/vault/root/shard-e2b8"\n  ],\n  "keyring_ref": "liminwall_canary_vault_demo_0004"\n}',
        realDbRead: "0 B",
        defenderAction:
          "パスハッシュから決定論的に 3 本の深い偽階層を無限生成（実データ・実 DB に 1 バイトも触れず減速）",
        defenderLevel: "blue",
        defenderLevelLabel: "LEVEL 2 BLUE ICE + ENDLESS_CORRIDOR",
        canaryToken: "liminwall_canary_vault_demo_0004",
        tarpitState: "semaphore 3/64 · cap 2.5s · DoS 耐性セマフォ保護",
        chainRecord: '{"event":"ENDLESS_CORRIDOR_STEP","depth":1,"branches":3,"db_read_bytes":0}',
      },
      {
        id: "canary",
        label: "Replay Canary (2nd IP)",
        method: "GET",
        path: "/api/tasks (Authorization: Bearer liminwall_canary_...)",
        scenario: "おとりで拾ったカナリアトークンを別 IP・別セッションから再利用（横展開検知）",
        attackerStatus: "401 Unauthorized (ejected)",
        attackerLatency: "14 ms (instant kill)",
        attackerHeaders: ["Content-Type: application/json", "Connection: close"],
        attackerBody: '{\n  "error": "unauthorized",\n  "code": "session_revoked"\n}',
        realDbRead: "0 B",
        defenderAction:
          "マスター鍵由来 HMAC-SHA256 で O(1) 検証（再起動後も識別可能）→ CANARY_REPLAY 確定・RED ICE 強制排除",
        defenderLevel: "red",
        defenderLevelLabel: "LEVEL 3 RED ICE + CANARY_REPLAY",
        canaryToken: "VERIFIED_MATCH (kind=env · stateless MAC valid)",
        tarpitState: "即座に認証拒否・セッション jti 永続失効",
        chainRecord: '{"event":"CANARY_REPLAY","lateral_movement":true,"action":"RED_ICE_EJECT"}',
      },
    ],
    pqcHeaderCode: "INSTRUMENT // PQC-STACK-03",
    pqcHeaderIo: "RFC 0008 · RFC 0010 · NIST CATEGORY 5",
    pqcHeaderKeys: "← → 層切替",
    pqcTabListLabel: "耐量子計算機暗号および供給網 6 層",
    pqcLabelClassical: "従来の古典構成",
    pqcLabelUpgrade: "Liminwall 耐量子・堅牢化構成",
    pqcLabelThreat: "対処する脅威モデル",
    pqcLabelCompat: "後方互換・運用挙動",
    pqcLabelSources: "実装・テスト対象パス",
    pqcLabelVerification: "機械検証・実績",
    pqcLayers: [
      {
        id: "tls",
        index: "01",
        shortLabel: "01 TLS",
        layerName: "TLS 耐量子鍵交換（Go 1.27.5）と ECDSA P-384 自動証明書",
        classical: "X25519 / P-256 単独鍵交換 ＋ ECDSA P-256 自己署名証明書",
        pqcUpgrade:
          "X25519MLKEM768 / SecP256r1MLKEM768 / SecP384r1MLKEM1024 / 純粋 MLKEM1024 ＋ -tls-pq-only / -tls-pq-strict ＋ ECDSA P-384 自動証明書",
        threatAddressed:
          "Shor アルゴリズムによる鍵交換破綻および Harvest Now, Decrypt Later（HNDL）",
        compatibility:
          "既定は古典フォールバック互換、-tls-pq-only は 4 種 PQ グループを必須化（ブラウザ互換）、-tls-pq-strict は SecP384r1MLKEM1024 / MLKEM1024 のみ許可（384-bit 未満 ECC 排除）",
        sourcePaths: [
          "cmd/liminwall/listen.go",
          "internal/core/server/tls_pq.go",
          "internal/core/server/tls_policy_test.go",
        ],
        verificationNote:
          "外向き通信や既定待ち受けで CurvePreferences・tlsmlkem・tlssecpmlkem・tlskex・tlsdemote256ecc による弱体化を AST 検査で禁止（strict 例外のみ許可）し、P-384 自動証明書と 4 種 PQ グループをテストで検証",
      },
      {
        id: "secretbox",
        index: "02",
        shortLabel: "02 secretbox",
        layerName: "保存時シークレット暗号化（secretbox enc:v2:）",
        classical: "enc:v1:（HKDF-SHA256 + AES-256-GCM）",
        pqcUpgrade:
          'enc:v2:（HKDF-SHA3-512 + AES-256-GCM、info="liminwall/secretbox/v2/" + purpose）',
        threatAddressed: "Grover 探索・BHT 衝突探索による対称鍵・KDF 安全余裕の半減",
        compatibility:
          "enc:v1: の透過復号を維持しつつ新規書き込みは enc:v2:。バージョン間のドメイン分離で接頭辞すり替えを拒否",
        sourcePaths: ["internal/security/secretbox/", "docs/rfcs/0006-secrets-at-rest.md"],
        verificationNote:
          "NeedsReencrypt による無停止ローテーションと DTO マスキングを単体テストで検証",
      },
      {
        id: "jwt",
        index: "03",
        shortLabel: "03 Session JWT",
        layerName: "マスター鍵（jwt.key）とセッション JWT",
        classical: "32 文字鍵（約 190.5 bit）＋ HS256 ＋ HMAC-SHA256 指紋",
        pqcUpgrade:
          "新規 64 文字鍵（約 381 bit、Grover 後も約 190 bit）＋ HS512 ＋ HMAC-SHA512 指紋（128-bit jti 付き）",
        threatAddressed:
          "対称鍵エントロピー低下、アルゴリズム混同（none/RS256/HS384）、パスワード変更後の旧セッション残存",
        compatibility:
          "既存 32 文字鍵・有効期限内 HS256 セッションを透過検証しつつ、アルゴリズムと指紋バージョン不一致を拒否",
        sourcePaths: ["internal/core/server/auth.go", "docs/rfcs/0007-password-hashing.md"],
        verificationNote: "Argon2id パスワードハッシュおよび RED ICE 失効リストと統合検証",
      },
      {
        id: "release",
        index: "04",
        shortLabel: "04 ML-DSA-87",
        layerName: "リリース資産の ML-DSA-87 耐量子単独署名",
        classical: "Ed25519（SHA256SUMS.sig）署名",
        pqcUpgrade:
          'NIST FIPS 204 ML-DSA-87（SHA256SUMS.mldsa87.sig、コンテキスト "liminwall-release-v1"）単独署名の必須検証（Ed25519 は廃止）',
        threatAddressed: "将来の量子計算機による古典楕円曲線署名の偽造および更新配布物の改ざん",
        compatibility:
          "ML-DSA-87 公開鍵（主鍵＋予備鍵）をピン留め済み。署名欠落・不一致時は fail-closed で更新を拒否",
        sourcePaths: [
          "internal/security/selfupdate/signature.go",
          "scripts/release/sign-release.sh",
        ],
        verificationNote:
          "2026-12-10 に v0.1.0 公開資産で往復検証完了（同資産は公開終了）。2026-12-31 に米国政府 5 機関 PQC 声明へ追従し Ed25519 を廃止して ML-DSA-87 単独必須へ移行",
      },
      {
        id: "pqarchive",
        index: "05",
        shortLabel: "05 pqarchive",
        layerName: "オフライン証跡アーカイブ暗号化（HPKE）",
        classical: "平文 .tar.zst アーカイブ保存",
        pqcUpgrade:
          "Go 1.27.5 標準 crypto/hpke ストリーミング暗号（mlkem1024-p384［既定］ / 純粋 mlkem1024 + AES-256-GCM、ヘッダー KUROPQ01 / LIMWPQ01 復号互換）",
        threatAddressed: "長期保管するインシデント証跡アーカイブに対する HNDL 脅威",
        compatibility:
          "liminwall pq CLI・POST /api/task-archives/{id}/export-pq・BLACK ICE 自動証拠保全で利用。旧 mlkem768-x25519 は新規鍵生成・暗号化を拒否し復号互換のみ維持",
        sourcePaths: [
          "internal/security/pqarchive/",
          "cmd/liminwall/pq.go",
          "internal/core/server/pq_archive.go",
        ],
        verificationNote:
          "認証済みヘッダー分離（KUROPQ01 / LIMWPQ01 両対応）と 1 バイト改ざん拒否テストを保持",
      },
      {
        id: "supply",
        index: "06",
        shortLabel: "06 Supply Chain",
        layerName: "供給網堅牢化・SBOM・署名タグ・来歴証明",
        classical: "タグ参照 Actions・ビルドキャッシュ共有・未署名配布",
        pqcUpgrade:
          "全ワークフロー 40 桁 SHA 固定・release キャッシュ無効・npm ci --ignore-scripts・Go/CycloneDX SBOM・OpenPGP タグ検証・SLSA 来歴証明",
        threatAddressed:
          "CI キャッシュ汚染・postinstall 悪性スクリプト・タグ差し替え・未検証リリース公開",
        compatibility:
          "リリースは常に --draft 停止（fail-closed）。自動インストールは行わず管理者明示適用（POST /api/update/apply）のみ",
        sourcePaths: [
          ".github/workflows/release.yml",
          "scripts/release/verify-release-tag.sh",
          "scripts/tests/test_supply_chain.py",
        ],
        verificationNote:
          "2026-12-10、公開時の v0.1.0 全 8 資産（ZIP 5 種・SBOM 2 種・SHA256SUMS）の gh attestation verify 合格を確認（同資産は公開終了）",
      },
    ],
  },
  quickstart: {
    index: "GUIDE // QUICKSTART",
    title: "クイックスタートと導入境界",
    lead: "Docker Engine / Desktop と Compose v2 があれば、ホストに Go や Node.js を入れずに既定の防御専用ビルドを起動できます。",
    prereqTitle: "標準の起動入口について",
    prereqBody:
      "Liminwall の標準入口は ./scripts/dev/local-start.sh です。リポジトリ直下の旧 docker-compose.yml や install.sh は上流の履歴保存ファイルであり、標準起動コマンドとしては使いません。",
    steps: [
      {
        num: "01",
        title: "リポジトリ取得と既定（防御専用）ビルドの起動",
        body: "スクリプトが DB パスワードとログイン署名キーをローカル生成し、Liminwall 本体と PostgreSQL のみを起動します（ポート 8787 は既定で 127.0.0.1 のみ公開）。",
        command:
          "git clone https://github.com/Elysia20220909/liminwall.git liminwall\ncd liminwall\n./scripts/dev/local-start.sh",
      },
      {
        num: "02",
        title: "初期管理者パスワードの作成",
        body: "http://localhost:8787/setup/ を開き、.env.local の LIMINWALL_SETUP_TOKEN を入力して管理者パスワードを作成します。共有ログインや既定パスワードは存在しません。",
      },
      {
        num: "03",
        title: "ログ根拠の準備・任意 LLM 設定",
        body: "ファイルアップロードによる侵害調査とログのルール評価は LLM なしで始められます。AI 調査を使う場合のみ「システム → LLM 設定」からご自身の API キーを登録します（secretbox enc:v2: で暗号化保存）。",
      },
      {
        num: "04",
        title: "ローカル統合テストの実行",
        body: "一時的な PostgreSQL と模擬モデル・模擬 Splunk を使い、実 LLM キーなしで拡張の統合テストを実行できます。",
        command: "./scripts/dev/local-test.sh",
      },
    ],
    fullBuildTitle: "全機能ビルド（攻撃シミュレーションを含む）",
    fullBuildWarning:
      "ご自身が所有している、または書面で明示的な許可を得た対象に対してのみ使用してください。無許可の対象へのスキャン・探知・エクスプロイトは法令違反となり得ます。",
    fullBuildCommand: "LIMINWALL_OFFENSIVE=1 ./scripts/dev/local-start.sh",
    fullBuildBullets: [
      "エージェントのコマンドは別コンテナ（runner）内で実行され、外向き通信は記録プロキシのみへ強制固定（RFC 0004）",
      "任意で LIMINWALL_RUNNER_RUNTIME=runsc や LIMINWALL_TASK_CONTAINERS=1（タスク別ランナー分離）を追加可能",
      "禁止操作や連続拒否を試みたタスクは段階冷却後に自動隔離（RFC 0005）し、LEVEL 4 BLACK ICE として監査連鎖へ記録",
    ],
    aiStudioTitle: "AI Studio API（既定・全機能ビルド双方で利用可能）",
    aiStudioLead:
      "認証済み管理 UI およびデスクトップ連携（liminwall-app）向けに、requireAuth と暗号化プロファイル境界の下で以下を提供します。API キーはレスポンスへ返しません。",
    aiStudioEndpoints: [
      {
        method: "POST",
        path: "/api/llm/playground",
        summary: "保存済みプロファイル（secretbox）または一時キーによる単発ツールレス推論テスト",
      },
      {
        method: "POST / GET",
        path: "/api/llm/batches",
        summary:
          "Findings・ログ・カスタム入力から Anthropic Message Batches JSONL を生成（dry_run 対応）・送信・一覧取得",
      },
      {
        method: "GET",
        path: "/api/llm/batches/{id}/poll",
        summary: "同一オリジン検証付きでバッチ実行状態と結果を取得",
      },
      {
        method: "GET",
        path: "/api/llm/agent-sdk/bundle",
        summary:
          "環境変数プレースホルダー（$LIMINWALL_TOKEN / $ANTHROPIC_API_KEY）のみを使う Python / TypeScript SDK 雛形と MCP 設定を取得",
      },
    ],
    devTitle: "開発・単体テストコマンド",
    devCommands: [
      {
        label: "フル開発環境",
        command: "./scripts/dev/dev.sh",
        note: "バックエンド(:8787) + 記録プロキシ(:8788) + web(:5173)",
      },
      {
        label: "Go テスト全体",
        command: "go test $(./scripts/ci/go-packages.sh)",
        note: "web/node_modules を走査せず全 Go パッケージを実行",
      },
      {
        label: "UI モックプレビュー",
        command: "cd web && NEXT_PUBLIC_MOCK=1 npm run dev",
        note: "バックエンドなしで日本語 UI モックを確認",
      },
      {
        label: "アプリ停止（データ保持）",
        command: "docker compose --env-file .env.local -f deploy/compose/local.yml stop",
        note: "ローカル PostgreSQL データを保持したまま停止",
      },
    ],
  },
  rfcsPage: {
    index: "SPECIFICATIONS // RFC 0001–0011",
    title: "アーキテクチャ & セキュリティ RFC 索引",
    lead: "Liminwall の安全境界・暗号設計・隔離モデル・供給網対策はすべて公開 RFC として記録しています。カテゴリやキーワードで不変条件と実装パッケージを横断検索できます。",
    searchLabel: "RFC を検索",
    searchPlaceholder: "例: PQC, ICE, 404, runner, ML-DSA, 0009...",
    categoryLabels: {
      all: "すべて (11)",
      defense: "防御基盤",
      isolation: "隔離・封じ込め",
      crypto: "認証・暗号",
      containment: "ICE 能動封じ込め",
      "supply-chain": "供給網",
      training: "訓練モード",
    },
    emptyTitle: "該当する RFC がありません",
    emptyBody:
      "検索語またはカテゴリフィルタに一致する仕様が見つかりませんでした。条件を初期化して全 11 件を表示できます。",
    resetFilter: "フィルタをリセット",
    countTemplate: "{count} / 11 件の RFC を表示中",
    labelInvariant: "設計不変条件",
    labelPackages: "主な対象パス",
    labelSpecLink: "GitHub で仕様本文を読む",
    items: [
      {
        id: "rfc-0001",
        number: "RFC 0001",
        title: "Defense-First（防御中心の構成への組み直し）",
        category: "defense",
        status: "実装済み",
        summary:
          "侵害調査・ログのルール検証・封じ込めを既定の主導線とし、無制限な攻撃自動化を既定にしない基盤設計。",
        invariant: "既定導線は Defensive / Closed-loop を優先し、根拠と推測を分離する",
        packages: ["internal/defense/", "web/src/app/(main)/"],
        docPath: "docs/rfcs/0001-defense-first.md",
      },
      {
        id: "rfc-0002",
        number: "RFC 0002",
        title: "Abuse Resistance（対象所有確認・許可リスト・Tor 遮断）",
        category: "defense",
        status: "実装済み",
        summary:
          "公開ドメイン・IP の所有確認、タスク単位の許可ルール（intercept_rules）必須化、Tor / .onion 通信の固定拒否。",
        invariant: "許可ルール未設定タスクでは資産登録・意図作成・外向き接続を拒否",
        packages: ["internal/containment/torpolicy/", "internal/containment/traffic/"],
        docPath: "docs/rfcs/0002-abuse-resistance.md",
      },
      {
        id: "rfc-0003",
        number: "RFC 0003",
        title: "Defense-Only Build（既定ビルドでの攻撃 API 404 固定）",
        category: "defense",
        status: "実装済み",
        summary:
          "既定のビルドおよび配布物から攻撃シミュレーション経路をコンパイル時に除外し、実行時設定での有効化を不可能にする。",
        invariant: "既定ビルドの攻撃系 API は常に 404 Not Found（環境変数上書き不可）",
        packages: ["internal/core/server/defense_only.go", "scripts/release/build.sh"],
        docPath: "docs/rfcs/0003-defense-only-build.md",
      },
      {
        id: "rfc-0004",
        number: "RFC 0004",
        title: "Command Runner（隔離コンテナランナーと記録プロキシ強制）",
        category: "isolation",
        status: "実装済み",
        summary:
          "エージェントのコマンド実行を別コンテナ（runner）へ分離し、出口を記録プロキシのみへ固定。任意でタスク別ランナー起動（launcher）にも対応。",
        invariant: "プロキシ設定を無視するツールでも許可リスト外へ通信できない",
        packages: ["internal/containment/runner/", "deploy/compose/runner.yml"],
        docPath: "docs/rfcs/0004-command-runner.md",
      },
      {
        id: "rfc-0005",
        number: "RFC 0005",
        title: "Task Quarantine（段階的タスク隔離とエージェント判断試験）",
        category: "isolation",
        status: "実装済み",
        summary:
          "禁止操作を試みたタスクを即時隔離し、拒否が続くタスクを段階冷却のうえ隔離。起動時の範囲外環境変数はフェイルクローズで拒否。",
        invariant: "0 等の設定値による封じ込め無効化を構造的に禁止",
        packages: ["internal/core/server/quarantine.go", "internal/security/judgment/"],
        docPath: "docs/rfcs/0005-task-quarantine.md",
      },
      {
        id: "rfc-0006",
        number: "RFC 0006",
        title: "Secrets at Rest（保存時秘密の認証付き暗号化と鍵ローテーション）",
        category: "crypto",
        status: "実装済み",
        summary:
          "LLM キー・プロキシ認証・MCP ヘッダー・設定値を認証付き暗号（secretbox）で保存し、DTO マスキングと無停止ローテーションを提供。",
        invariant: "平文シークレットを DB や API レスポンスへ返却しない",
        packages: ["internal/security/secretbox/", "internal/core/server/dto.go"],
        docPath: "docs/rfcs/0006-secrets-at-rest.md",
      },
      {
        id: "rfc-0007",
        number: "RFC 0007",
        title: "Password Hashing（Argon2id 認証とセッション鍵分離）",
        category: "crypto",
        status: "実装済み",
        summary:
          "管理者パスワードを Argon2id でハッシュ化し、セッション JWT 署名鍵を HKDF-SHA3-512 で用途分離。",
        invariant: "パスワード変更時に旧セッション指紋（pwf）を自動無効化",
        packages: ["internal/core/server/auth.go"],
        docPath: "docs/rfcs/0007-password-hashing.md",
      },
      {
        id: "rfc-0008",
        number: "RFC 0008",
        title: "Post-Quantum Cryptography（NIST 標準耐量子暗号アップグレード）",
        category: "crypto",
        status: "実装済み",
        summary:
          "Go 1.27.5 PQ TLS（MLKEM1024・-tls-pq-strict・ECDSA P-384）、secretbox enc:v2:（HKDF-SHA3-512）、HS512 JWT、ML-DSA-87 単独署名、HPKE pqarchive（mlkem1024-p384 / 純粋 mlkem1024）を導入。",
        invariant: "ML-DSA-87 単独署名を fail-closed 必須化・mlkem768-x25519 新規暗号化を拒否",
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
        title: "Liminwall ICE（5 段階能動封じ込め・Liminal 欺瞞・ハッシュ連鎖）",
        category: "containment",
        status: "実装済み",
        summary:
          "WHITE〜ABSOLUTE の 5 段階決定論ステートマシン、JWT jti 失効＋SSE 切断、ランナー PGID SIGKILL、おとり・カナリア・終わらない廊下・Mirror Hall を実装。",
        invariant: "AI・MCP から /api/ice/* の解除経路へ到達不能（No Hack Back）",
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
        title: "Supply Chain（40 桁 SHA 固定・SBOM・来歴証明・署名付きタグ）",
        category: "supply-chain",
        status: "実装済み",
        summary:
          "全 GitHub Actions 40 桁 SHA 固定、キャッシュ無効リリース、Go/CycloneDX SBOM、OpenPGP タグ検証、SLSA 来歴証明を自動化（v0.1.0 公開時に往復検証済）。",
        invariant: "自動インストールなし・未署名または改ざん資産は fail-closed で拒否",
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
        title: "Containment Ops（本体内蔵の隔離防衛訓練シミュレーション）",
        category: "training",
        status: "実装済み",
        summary:
          "全 5 作戦＋Endless Defense で ICE・Liminal・AegisLoop・Judgment 試験を体験できる、決定論ベースの戦術防衛訓練モード。",
        invariant: "game/ は本番 ice.Engine・keyDir・runner を一切 import・参照しない",
        packages: ["internal/game/", "internal/core/server/game.go", "web/src/app/(main)/game/"],
        docPath: "docs/rfcs/0011-game-mode.md",
      },
    ],
  },
  detectionsPage: {
    index: "DEFENSE // DETECTIONS",
    title: "配布検知ルール・IoC・ホストトリアージ",
    lead: "「動かせない検知ルールは主張にすぎない」という原則に従い、ソースコードで実在確認した指紋のみを Sigma・Suricata・ATT&CK・MISP/CSV・ホストトリアージへ落とし込み、再現テスト付きで配布しています。",
    honestyBanner:
      "範囲の明示：全ルールと指標は Liminwall 自身のコード上の観測可能事実に基づく防御資料です。汎用的な攻撃すべてを網羅するものではなく、環境ごとのベースライン調整を前提とします。",
    sigmaTitle: "Sigma ルール（原子 5 種 ＋ 行動相関 4 種）",
    sigmaLead:
      "ホスト・SIEM 層向けにベンダー中立の Sigma 形式で提供。相関ルールは原子ルールを ID 参照するため sigma/ ツリー全体を sigma convert して Splunk や Elasticsearch へ変換します。",
    sigmaRules: [
      {
        name: "liminwall_enrich_user_agent.yml",
        kind: "Atomic",
        level: "high",
        sourceEvidence: "enrich/enrich.go",
        description:
          "資産エンリッチメントが送出する liminwall-enrich/1.0 User-Agent のインバウンド検知。",
      },
      {
        name: "liminwall_selfupdate_egress.yml",
        kind: "Atomic",
        level: "medium",
        sourceEvidence: "selfupdate/github.go",
        description: "自己更新チェックのアウトバウンド liminwall-selfupdate User-Agent 指標。",
      },
      {
        name: "liminwall_guard_audit_framing.yml",
        kind: "Atomic",
        level: "high",
        sourceEvidence: "guard/guard.go",
        description: "プラットフォームガードがツール実行を遮断した際に残る監査マーカー。",
      },
      {
        name: "destructive_command_hunting.yml",
        kind: "Atomic",
        level: "medium",
        sourceEvidence: "db/db.go (deny seed)",
        description:
          "ガード既定拒否リストに基づく破壊的シェル・DB コマンドの汎用ハンティング指標。",
      },
      {
        name: "liminwall_recording_proxy_ca.yml",
        kind: "Atomic",
        level: "medium",
        sourceEvidence: "traffic/traffic.go",
        description:
          "記録プロキシが _ca/mitmproxy-ca-cert.pem 配置で生成する MITM CA アーティファクト。",
      },
      {
        name: "correlation/liminwall_enrich_scan_velocity.yml",
        kind: "Correlation",
        level: "high",
        sourceEvidence: "event_count",
        description: "単一送信元から短時間窓に集中する liminwall-enrich/1.0 プローブ速度を検知。",
      },
      {
        name: "correlation/liminwall_enrich_fanout.yml",
        kind: "Correlation",
        level: "high",
        sourceEvidence: "value_count",
        description: "単一送信元が複数ホストへ機械的速度で横展開するファンアウト行動を検知。",
      },
      {
        name: "correlation/liminwall_guard_block_burst.yml",
        kind: "Correlation",
        level: "high",
        sourceEvidence: "event_count",
        description: "同一ホストでガード統制マーカーが連続発生する実行中インスタンスの兆候を検知。",
      },
      {
        name: "correlation/liminwall_guard_marker_then_destructive.yml",
        kind: "Correlation",
        level: "high",
        sourceEvidence: "temporal",
        description:
          "同一ホスト・時間窓内でガードマーカーと破壊コマンドが連続出現する多段階行動を検知。",
      },
    ],
    suricataTitle: "ネットワーク層ルール（Suricata）",
    suricataLead:
      "Liminwall 固有のネットワーク文字列が確認できる 2 種の User-Agent に意図的に絞り込み、誤検知を抑えています（sid 1000001–1000003）。",
    suricataRules: [
      {
        name: "sid 1000001 / 1000002",
        kind: "Suricata",
        level: "high",
        sourceEvidence: "detections/suricata/liminwall.rules",
        description: "liminwall-enrich/1.0 の存在署名および高速列挙バリアント検知。",
      },
      {
        name: "sid 1000003",
        kind: "Suricata",
        level: "medium",
        sourceEvidence: "norma/tool/webfetch.go",
        description: "norma SDK WebFetch が送出する norma/0.4 User-Agent 存在署名。",
      },
    ],
    attackTitle: "MITRE ATT&CK カバレッジレイヤー",
    attackSummary:
      "detections/attack/liminwall_navigator_layer.json は全ルールの attack.* タグのみから機械生成され、推測によるタグ付けは一切ありません。一貫性テストがルール集合とのズレを CI で防止します。",
    attackStats: [
      { label: "対象タクティク", value: "6" },
      { label: "マッピング技術", value: "8" },
      { label: "推測タグ", value: "0" },
    ],
    iocTitle: "機械可読 IoC（CSV / MISP JSON）",
    iocBody:
      "detections/indicators/liminwall_indicators.csv と liminwall_indicators.misp.json を同時提供。すべての行に出典ソースファイルと対応ルールを併記し、汎用コマンドや非固有 UA は誤検知防止のため取り込み一覧から除外しています。",
    triageTitle: "ホスト単体トリアージ（liminwall_host_triage.py）",
    triageBody:
      "SIEM やネットワークセンサーがない環境で、不審ホスト 1 台のシェルから読み取り専用で点検するための Python 標準ライブラリ完結スクリプトです。ログでは観測できない 3 つのホスト・DB 指標（リッスンポート・記録プロキシ・PostgreSQL 探索スキーマ）や子プロセス環境変数痕跡まで検査します。",
    triageCommand: "python3 detections/triage/liminwall_host_triage.py --self-test",
    triageLimits: [
      "各検出はトリアージの手がかりであり、単独で侵害を断定する根拠にはなりません",
      "追加パッケージ不要・ネットワーク送信なしの読み取り専用設計です",
    ],
    verifyTitle: "検知テストハーネスのローカル再実行",
    verifyCommand: "./detections/tests/run-all.sh",
  },
  legal: {
    whitehatIndex: "GOVERNANCE // WHITEHAT & LAW",
    whitehatTitle: "ホワイトハット方針と法令告知",
    whitehatLead:
      "Liminwall は、許可された範囲の防御検証・侵害調査・検知ルール改善のためのプロジェクトです。方針に反する記述や挙動は不具合として修正します。",
    whitehatWarningTitle: "許可のない使用は違法となり得ます",
    whitehatWarningBody:
      "2026 年 10 月には派生元プロジェクト（ARTEX）が外部で不正利用されたとの報道がありました。Liminwall は攻撃の助長ではなく、防御側が自律型 AI 攻撃の原理を理解し、検知・遮断・封じ込め能力を養うために公開しています。ご自身が所有するか書面で明示許可を得た対象以外に対して、スキャン・探知・エクスプロイトを行わないでください。",
    whitehatSections: [
      {
        id: "criteria",
        heading: "1. 「ホワイト」の 6 基準",
        paragraphs: [
          "本プロジェクトの設計・既定動作・文書は、次の 6 基準に適合し続けることを条件とします。",
        ],
        bullets: [
          "許可の原則：能動的操作は所有または書面許可のある対象のみに限定する",
          "正直さ：ツールの能力や限界を誇張・隠蔽せず、事実と推測を分けて記す",
          "監査性：何を・いつ・どの対象へ行ったかを改ざん検知ログで追跡可能にする",
          "最小権限・既定安全：既定ビルドは防御専用（RFC 0003）とし、侵襲的操作を既定無効化する",
          "責任ある開示：発見した脆弱性は対象所有者へ適切な手続きで開示する",
          "検知回避をしない：防御側の検知やログ記録を欺く機能を正当化しない",
        ],
      },
      {
        id: "permitted-prohibited",
        heading: "2. 許容される利用と禁止事項",
        paragraphs: [
          "許容される利用は、自己所有資産の診断、書面（契約・SOW・許可書）で範囲と期間が明示されたペネトレーションテスト、隔離ラボ（OWASP Juice Shop 等）での学習・検知研究、および主催者許可のある CTF に限られます。",
        ],
        bullets: [
          "禁止：許可のない第三者のシステム・ネットワーク・アカウントへの操作",
          "禁止：所有対象以外の実環境からのデータ持ち出し",
          "禁止：防御側の検知・記録を回避・妨害する目的での利用",
          "禁止：本ツールを攻撃代行サービスとして第三者へ提供すること",
        ],
      },
      {
        id: "jp-law",
        heading: "3. 日本の関連法令要旨（法的助言ではありません）",
        paragraphs: [
          "日本国内での利用・対象においては、以下の法令に留意してください（対象の所在地の法令も別途確認が必要です）。",
        ],
        bullets: [
          "不正アクセス行為の禁止等に関する法律（平成 11 年法律第 128 号）：権限なく他人の識別符号を入力し、またはアクセス制御を免れる指令等によりコンピューターを利用可能な状態にする行為を禁止。",
          "刑法第 234 条の 2（電子計算機損壊等業務妨害）：業務に用いるコンピューターや電磁的記録を損壊し、または虚偽情報・不正指令により意図に反する動作をさせて業務を妨害する行為を禁止。",
          "個人情報の保護に関する法律：許可を得た診断であっても、個人情報に触れ得る場合の取得・閲覧・保管・削除は法令および許可範囲に従うこと。",
        ],
      },
      {
        id: "us-law",
        heading: "4. 米国連邦法の要旨（参考情報・法的助言ではありません）",
        paragraphs: [
          "対象または利用者が米国に関わる場合、合衆国法典の以下の規定および各州法が問題となり得ます。",
        ],
        bullets: [
          "CFAA（18 U.S.C. § 1030）：権限なく、または権限を超えて保護されたコンピューターへ故意にアクセスし情報を取得・損害を与える行為（未遂・共謀含む）を禁止。",
          "通信の傍受（18 U.S.C. § 2511）：電子通信の故意の傍受を禁止。記録プロキシでの記録は許可を得た対象との自己の通信のみに限定すること。",
          "保存された通信への不正アクセス（18 U.S.C. § 2701）：電子通信サービス設備への無権限アクセスによる取得・改変・妨害を禁止。",
        ],
      },
      {
        id: "disclosure",
        heading: "5. 脆弱性報告（責任ある開示）",
        paragraphs: [
          "Liminwall 本体（サーバー認証・暗号・隔離・供給網等）の脆弱性は、公開 Issue へ投稿せず GitHub リポジトリの Security タブ「Report a vulnerability」（Private Vulnerability Reporting）から非公開で報告してください。",
        ],
      },
    ],
    termsIndex: "LEGAL // TERMS OF USE (JA)",
    termsTitle: "Liminwall 利用規約（日本語）",
    termsLead:
      "本規約は、Liminwall の公式サイト・ドキュメント・ソフトウェア（以下「本ソフトウェア等」）を利用する際の条件、安全上の責務、免責、および準拠法・管轄を定めます。",
    termsEffective: "発効日：2026-12-22 · 正本：日本語および英語の双方を提供",
    termsSections: [
      {
        id: "t-license",
        heading: "第 1 条（オープンソースライセンスとの関係）",
        paragraphs: [
          "本ソフトウェアのソースコードおよびバイナリは GNU Affero General Public License v3.0（AGPL-3.0）の下で配布されます（法的効力を持つ正文はリポジトリ直下の英語 LICENSE です）。",
          "本規約は AGPL-3.0 が付与する自由（使用・研究・改変・再配布の権利）を制限するものではありません。一方、本ソフトウェアの運用・利用に伴う法令順守、安全境界の遵守、および当プロジェクト運営者・貢献者に対する無保証・免責・紛争解決の条件について以下を定めます。",
        ],
      },
      {
        id: "t-scope",
        heading: "第 2 条（許可対象限定の原則・No Hack Back）",
        paragraphs: [
          "利用者は、本ソフトウェアの全機能ビルド（LIMINWALL_OFFENSIVE=1）を含む能動的な検査・シミュレーション機能を、自らが所有する環境、または所有者から書面による明示的な許可と範囲・期間の合意を得た環境に対してのみ利用するものとします。",
          "Liminwall ICE を含む防御・封じ込め機能は管理下システム内部での排除と証拠保全のみを目的とし、外部端末への報復攻撃（Hack Back）・サービス妨害（DoS）・無権限の侵入・データ窃取に利用してはなりません。",
        ],
      },
      {
        id: "t-disclaimer",
        heading: "第 3 条（無保証・免責）",
        paragraphs: [
          "本ソフトウェア等および本サイトに掲載するドキュメント・検知ルール・演習証跡はすべて「現状のまま（AS IS）」で提供され、商品性・特定目的適合性・完全性・本番環境における検知精度・非侵害性について、明示・黙示を問わず一切の保証を行いません。",
          "利用者が本ソフトウェア等を利用したこと、または利用できなかったことにより生じた直接的・間接的・特別・付随的・結果的損害、データ損失、システム停止、第三者との法的紛争について、原作者・メンテナー・貢献者は適用法令で許される最大限の範囲で責任を負いません。利用に伴う一切の法的責任は利用者本人が負うものとします。",
        ],
      },
      {
        id: "t-privacy",
        heading: "第 4 条（外部送信・機密管理）",
        paragraphs: [
          "本公式サイトは静的サイトとして構成され、訪問者のトラッキングや第三者広告 Cookie を設定しません。Liminwall 本体で AI 調査等を利用する場合、利用者が設定した LLM プロバイダーへ選択済み根拠データが送信される点を理解のうえ、法令および社内規程に従って管理してください。",
        ],
      },
      {
        id: "t-jurisdiction",
        heading: "第 5 条（準拠法および専属的合意管轄裁判所）",
        paragraphs: [
          "本規約の解釈および適用は日本法に準拠するものとします。",
          "本ソフトウェア等または本規約に関して運営者・メンテナーと利用者との間に生じた一切の紛争については、訴額のいかんにかかわらず、東京地方裁判所を第一審の専属的合意管轄裁判所とします。",
        ],
      },
    ],
    noticeIndex: "LEGAL // PROVENANCE & NOTICE",
    noticeTitle: "由来・帰属・ライセンス告知（NOTICE）",
    noticeLead:
      "GNU AGPL-3.0 第 5 条 (a) の改変告知要件に基づき、Liminwall の派生系譜、独自拡張の履歴、および第三者コンポーネントの帰属を明記します。",
    noticeLicenseBoxTitle: "GNU Affero General Public License v3.0（AGPL-3.0）",
    noticeLicenseBoxBody:
      "Liminwall は GNU AGPL-3.0 の下で配布されるフリーソフトウェアです。改変版をネットワーク経由でユーザーへ提供する場合、対応する完全なソースコードを公開する義務が生じます。法的効力を持つ正文はリポジトリ直下の LICENSE（英語原文）です。",
    noticeTimelineTitle: "改変・リブランド履歴（GNU AGPL-3.0 §5(a)）",
    noticeTimelineBody:
      "上流オープンソースプロジェクトをフォークしたのち、防御中心アーキテクチャ・閉ループ検知検証（AegisLoop）・耐量子計算機暗号（RFC 0008）・能動封じ込め（Liminwall ICE、RFC 0009）・供給網保護（RFC 0010）・隔離防衛シミュレーション訓練モード（RFC 0011）・タスク/ブラウザ単位コンテナ分離（RFC 0004）を独自実装し、2026-12-22 に Kurogaki として独立リブランド、2026-12-15 に Liminwall へ改称しました。",
    noticeAttributionsTitle: "派生元および第三者コンポーネント帰属一覧（全 4 件）",
    noticeAttributions: [
      {
        name: "ARTEX（原典上流プロジェクト）",
        license: "GNU AGPL-3.0",
        repo: "https://github.com/Autumn-27/artex（2026-12 時点で GitHub 上に公開なし）",
        role: "自律型診断エンジンの原典ベース。AGPL-3.0 原文を LICENSE にそのまま保持。",
      },
      {
        name: "artex-ko（防御・ローカライズ系譜）",
        license: "GNU AGPL-3.0",
        repo: "https://github.com/jiwoochris/artex-ko（現 artex-global へリダイレクト）",
        role: "防御・検知ガイド構成、Sigma/Suricata 検知テストハーネス、閉ループ検証の初期基盤。",
      },
      {
        name: "norma（Agent SDK & 適応ツール）",
        license: "Apache License 2.0",
        repo: "https://github.com/Autumn-27/norma（Copyright 2026 Autumn-27）",
        role: "外部 Go モジュール依存および internal/ai/webfetch/・internal/ai/filetools/ の改変元（fail-closed プロキシ・Tor 遮断・os.Root 境界を追加）。",
      },
      {
        name: "Next.js Admin Dashboard UI Base（web/）",
        license: "MIT License",
        repo: "web/LICENSE（Copyright (c) 2024 Mohammed Arham Khan）",
        role: "本体管理画面 web/ の初期 UI テンプレート基盤（本公式サイト site/ とは分離）。",
      },
    ],
  },
  glossary: [
    {
      term: "防御専用ビルド（Defense-Only）",
      definition:
        "既定のビルド構成。攻撃シミュレーション API をコンパイル時に除外し 404 固定で遮断します。",
      rfc: "RFC 0003",
    },
    {
      term: "閉ループ検知検証（AegisLoop）",
      definition:
        "実ログ根拠の準備、候補ルール評価（TP/FP/TN/FN）、再検証を再現可能に回す検知改善サイクル。",
      rfc: "RFC 0001",
    },
    {
      term: "5 段階能動封じ込め（Liminwall ICE）",
      definition:
        "WHITE〜ABSOLUTE の 5 段階で管理下システム内の侵害を即時排除・保全する決定論ステートマシン。",
      rfc: "RFC 0009",
    },
    {
      term: "Liminal 空間封じ込め",
      definition:
        "おとり・HMAC カナリア・終わらない廊下・Mirror Hall により、実 DB に 0 B のアクセスで攻撃者を足止め・検知する欺瞞防壁。",
      rfc: "RFC 0009",
    },
    {
      term: "耐量子計算機暗号（PQC）",
      definition:
        "NIST 標準の ML-KEM・ML-DSA-87・HPKE および SHA3-512 / HS512 によるソフトウェア耐量子化（物理 QKD とは別）。",
      rfc: "RFC 0008",
    },
    {
      term: "改ざん検知ハッシュ連鎖ログ",
      definition:
        "直前イベントの SHA-256 を次イベントへ連結し VerifyChain で改ざんを検出できる監査記録。",
      rfc: "RFC 0009",
    },
    {
      term: "フェイルクローズ（Fail-Closed）",
      definition:
        "封鎖記録・署名鍵・設定の破損や読取不能時に、許可側ではなく安全側（拒否・封鎖）へ倒す設計原則。",
      rfc: "RFC 0009 / 0010",
    },
    {
      term: "封じ込め作戦室（Containment Ops）",
      definition: "本番 ICE から完全分離された本体内蔵のターン制サイバー防衛訓練モード。",
      rfc: "RFC 0011",
    },
  ],
};

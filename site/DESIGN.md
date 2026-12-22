# Liminwall Official Website — Design System (`Liminal Precision`)

> 建築図面（Architectural Monograph）× 主権防衛計器（Sovereign Defense Instrument）。
> Liminwall の由来である **Liminal（境界空間・無限回廊・欺瞞空間）＋ Wall（決定論的防壁・境界強制）** を、空間グリッド・5 段階ニュートラル標高・ICE 計器スペクトル・日英デュアルスクリプト組版・`<= 180ms` 決定論モーションへ一貫実装するための正本規約です。

関連仕様：[RFC インデックス (0001–0011)](../docs/rfcs/README.md) · [RFC 0009: Liminwall ICE](../docs/rfcs/0009-liminwall-ice.md) · [RFC 0008: PQC](../docs/rfcs/0008-post-quantum.md) · [ホワイトハット方針](../docs/security/whitehat-policy.md) · [由来と帰属 (NOTICE)](../NOTICE)

---

## 1. 空間レイアウト骨格（Blueprint Spine 建築グリッド）

- **連続構造レール（Continuous Structural Rails）**：最大幅 `1320px` コンテナの左右両端にページ上下貫通の `1px solid var(--edge)` 縦レールを通し、各セクション境界は水平 `1px` 基準線（Datum Line）で区切る。主要交点には発光なしの `7px × 7px` 極細十字目盛り（`+`、`--edge-strong`）を配する。
- **非対称 12 カラム・モノグラフ（`>= 1024px`）**：
  - 左 3 カラム：スティッキー仕様レール（セクション番号 `01 // BOUNDARY`・対応 `RFC`・不変条件 `INVARIANT` を `11px` Monospace で固定）
  - 右 9 カラム：図版・計器・技術マトリクス本編
  - `< 1024px` では単一カラムへ整然と折りたたみ、`390px` で横溢れ `0px` を維持する。
- **4px グリッドと同心円角丸（Concentric Radii）**：
  - 余白・コントロール高さは `4px` 倍数。同一行のボタン・タブ・入力欄の高さを `1px` の狂いもなく揃える。
  - 外枠 `8px`、内部部品 `4px`〜`6px`（または `0px` 貫通ディバイダ）。$R_{\text{outer}} = R_{\text{inner}} + \text{Padding}$ を守り、多重カードの 3 重入れ子と `9999px` ピル乱用を禁止する。

---

## 2. Light / Dark 完全対等 5 段階ニュートラル・トークン

ハードコード色や `#ffffffXX` べた書きを禁止し、以下の CSS カスタムプロパティのみで全画面を構成する。

| 役割トークン | Light（Architectural Vellum） | Dark（Monolith Obsidian） | 用途 |
|---|---|---|---|
| `--ground` | `#f6f7f9` | `#090b0e` | ページ最背面キャンバス |
| `--panel` | `#ffffff` | `#111419` | 主要サーフェス・ドキュメント本文・コード面 |
| `--raised` | `#eceff4` | `#181c23` | タブ帯・計器ヘッダー帯・テーブルヘッダー・パスパルトゥ枠 |
| `--overlay` | `#fcfcfd` | `#1f242e` | コマンド検索モーダル・メニュー・ポップオーバー |
| `--edge` / `--edge-strong` | `#dce1e8` / `#bfc7d4` | `#252b36` / `#394252` | 1px 構造境界・ホバー境界・十字目盛り |
| `--text` | `#14171f` | `#eef1f6` | 主見出し・主本文 |
| `--text-secondary` | `#404856` | `#b8c0ce` | リード文・補足・ナビ項目 |
| `--text-faint` | `#596272` | `#94a0b2` | メタ情報・RFC 番号・キャプション（全背景上で `>= 4.5:1`） |
| `--accent` / `--accent-ink` | `#1b4fd8` / `#ffffff` | `#7aa7ff` / `#090b0e` | 唯一の機能アクセント（リンク・アクティブ枠・主 CTA） |

---

## 3. ICE 5 段階セマンティック・スペクトル（計器式バッジ規約）

ICE 5 段階の色は **ICE 計器・状態バッジ・左端/上端 `2px` 構造バー・`6px × 6px` 角形ピップのみ** に限定する。

- **半透明カラー背景・ICE ベタ塗り＋白文字は厳禁**（合成コントラスト低下を防ぐ）。
- すべての状態バッジは **ソリッドな `--panel` または `--raised` 背景 ＋ `1px solid var(--edge-strong)` 外枠 ＋ 左端 `2px` 色バー（または `6px × 6px` 角形ピップ）＋ 下記トークン文字色** で構成し、全背景上で WCAG 2.1 AA（`>= 4.5:1`、実測 `>= 5.62:1`）を数学的に保証する。

| レベル | トークン | Light | Dark | 役割 |
|---|---|---|---|---|
| LEVEL 1 `WHITE ICE` | `--ice-white` | `#475569` | `#cbd5e1` | 監視・SHA-256 ハッシュ連鎖記録 |
| LEVEL 2 `BLUE ICE` | `--ice-blue` | `#1b4fd8` | `#7aa7ff` | 決定論的拒否・境界遮断 |
| LEVEL 3 `RED ICE` | `--ice-red` | `#b91c3c` | `#fb7185` | JWT `jti` 即時失効・SSE 強制切断 |
| LEVEL 4 `BLACK ICE` | `--ice-black` | `#92400e` | `#fbbf24` | ランナー PGID `SIGKILL`・PQ 自動証拠封緘 |
| LEVEL 5 `ABSOLUTE ICE` | `--ice-absolute` | `#991b1b` | `#f87171` | 永続緊急封鎖・Fail-Closed（二重罫線） |

---

## 4. 日英デュアルスクリプト・タイポグラフィ

- **フォント**：セルフホスト `Geist` / `Geist Mono`（外部 CDN 通信 0）＋和文システムゴシック（`"Hiragino Kaku Gothic ProN"`, `"Hiragino Sans"`, `"Noto Sans JP"`, `"Yu Gothic UI"`）。
- **日本語（`html[lang="ja"]`）**：本文 `line-height: 1.8`、`letter-spacing: 0.01em`、`text-autospace: normal`、見出し `line-height: 1.3`・`letter-spacing: -0.01em`・`word-break: auto-phrase; line-break: strict; text-wrap: balance;`＋主要見出しの `<wbr>` 併用。
- **英語（`html[lang="en"]`）**：本文 `line-height: 1.64`、`letter-spacing: 0`、見出し `line-height: 1.15`・`letter-spacing: -0.025em`。
- **数値・コード**：すべての数値・ポート・件数・ハッシュ桁に `font-variant-numeric: tabular-nums`。長いハッシュ・URL・カナリアトークンは `overflow-wrap: anywhere` で `390px` 溢れを防止。

---

## 5. モーション規律（`<= 180ms` 上限）

- CSS トークン：`--duration-fast: 120ms`、`--duration-base: 160ms`、`--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`。
- Tailwind `duration-200`（`0.20s`）以上・常時パルス・ホバー浮き上がり・スクロールジャックは全面禁止。
- `@media (prefers-reduced-motion: reduce)` 下では全要素で `animation: none !important; transition-duration: 0s !important;` を強制し、実行中アニメーション `0`・遷移時間 `0s` を保証する。

---

## 6. バイリンガル用語集（JA ↔ EN 固定表記）

| 概念 | 日本語（固定表記） | 英語（固定表記） |
|---|---|---|
| Liminwall | Liminwall | Liminwall |
| Defense-Only Build | 防御専用ビルド（Defense-Only） | Defense-Only Build |
| Closed-Loop Verification | 閉ループ検知検証（AegisLoop） | Closed-Loop Detection Verification (AegisLoop) |
| Active Intrusion Containment | 5 段階能動封じ込め（Liminwall ICE） | 5-Stage Active Intrusion Containment (Liminwall ICE) |
| Liminal Deception | Liminal 空間封じ込め | Liminal Space Containment |
| Post-Quantum Cryptography | 耐量子計算機暗号（PQC） | Post-Quantum Cryptography (PQC) |
| Hash-Chained Audit Log | 改ざん検知ハッシュ連鎖ログ | Tamper-Evident SHA-256 Audit Chain |
| Fail-Closed | フェイルクローズ（Fail-Closed） | Fail-Closed |
| Containment Ops | 封じ込め作戦室（Containment Ops） | LIMINWALL // CONTAINMENT OPS |

---

## 7. AI スロップ禁止リスト

1. 紫〜青〜ピンクの SaaS グラデーション・グラデーション文字（`background-clip: text`）
2. ぼやけた背景ブロブ・発光ネオングロー（`box-shadow: 0 0 40px ...`）
3. 絵文字アイコン・言語切替の国旗絵文字（アイコンは 1.5px 単色 SVG、言語は `日本語` / `English` 表記のみ）
4. 捏造マーケティング数値・感嘆符（`!`）・誇張語（`revolutionary`, `military-grade`, `unhackable`, `next-gen`）
5. モック画面や限定演習数値を本番精度保証と誤認させる記載

---

## 8. 検証ゲート

変更のたびに以下をすべて通過させる（テスト弱化・skip 禁止）：

1. `cd site && bun test`（日英全辞書キー・プレースホルダー・配列長一致＋全 Light/Dark トークン WCAG AA `>= 4.5:1` 数学検証）
2. `cd site && bun run typecheck`（`tsc --noEmit` — 0 errors）
3. `cd site && bun run check`（`biome check` — 0 errors / 0 warnings）
4. `cd site && bun run build`（Next.js 静的エクスポート `site/out/` — 0 errors、全内部リンク実在検証 0 broken）
5. `python3 -I scripts/ci/check-doc-links.py`（リポジトリ全体の Markdown リンク整合）
6. `cd site && bun run test:ui`（Playwright 実ブラウザ自動監査：`ja`/`en` × `light`/`dark` × `390/768/1440/2560px` × 全 7 ルート＋全インタラクティブ検証・2 回連続合格）

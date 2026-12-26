"use client";

import * as React from "react";

import Link from "next/link";

import { ArrowUpCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { api } from "@/lib/api";

/**
 * 頂部ヘッダーの更新通知バッジ。ページ読み込み時に 1 回だけ /api/update/check を参照し、
 * 更新がある場合のみ設定画面への計器バッジを表示する（バックエンド側で 30 分キャッシュ済み）。
 * 取得失敗時は静かに非表示とし、詳細は設定画面の「更新を確認」で案内する。
 */
export function UpdateBadge() {
  const t = useTranslations("header");
  const [latest, setLatest] = React.useState("");

  React.useEffect(() => {
    let alive = true;
    api
      .checkUpdate()
      .then((r) => {
        if (alive && r.has_update && r.latest) setLatest(r.latest.replace(/^v(?=\d)/, ""));
      })
      .catch(() => {
        // ネットワーク未接続・API 制限時はヘッダーにエラーを出さない。
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!latest) return null;

  return (
    <Link
      prefetch={false}
      href="/system/settings"
      title={t("updateTitle", { latest })}
      className="lw-instrument-badge border-input bg-card hover:bg-accent focus-visible:ring-ring/50 rounded-[4px] border border-l-2 border-l-[var(--accent-brand)] text-[var(--accent-brand)] tabular-nums transition-colors duration-[120ms] focus-visible:ring-2 focus-visible:outline-none"
    >
      <ArrowUpCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="hidden sm:inline">{t("updateBadge", { latest })}</span>
      <span className="sm:hidden">{t("updateBadgeShort")}</span>
    </Link>
  );
}

"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { AssetInterceptKind, AssetInterceptRuleInput } from "@/lib/types";

// 用 NativeSelect（原生 <select>）而非 shadcn Select：这个编辑器会用在 Sheet 抽屉内，
// shadcn Select 的下拉 portal 到 body、点击外部会触发抽屉的「点击外部关闭」误关；原生下拉无此问题。
// label は描画時に t(`kind.${value}`) で解決する（ASSET_INTERCEPT_KIND_OPTIONS の外部の利用箇所はない）。
export const ASSET_INTERCEPT_KIND_OPTIONS: {
  value: AssetInterceptKind;
  placeholder: string;
}[] = [
  { value: "exact_domain", placeholder: "example.gov.cn" },
  { value: "exact_ip", placeholder: "203.0.113.10" },
  { value: "exact_url", placeholder: "https://example.com/login" },
  { value: "fuzzy_domain", placeholder: ".gov.cn" },
  { value: "fuzzy_ip", placeholder: "203.0.113." },
  { value: "fuzzy_url", placeholder: "/admin" },
  { value: "cidr", placeholder: "192.168.0.0/16" },
];

// AssetInterceptRulesEditor 是「拦截/允许规则」的受控多行编辑区（拦截block/允许allow +
// 类型 + 匹配内容 + 备注），不自带持久化——由父组件决定何时提交。
export function AssetInterceptRulesEditor({
  value,
  onChange,
}: {
  value: AssetInterceptRuleInput[];
  onChange: (v: AssetInterceptRuleInput[]) => void;
}) {
  const t = useTranslations("assetInterceptRules");
  const actionLabel = t.has("actionLabel") ? t("actionLabel") : "ルール種別";
  const kindLabel = t.has("kindLabel") ? t("kindLabel") : "一致方式";
  const patternLabel = t.has("patternLabel") ? t("patternLabel") : "一致パターン";
  const noteLabel = t.has("noteLabel") ? t("noteLabel") : "備考";
  const removeLabel = t.has("remove") ? t("remove") : "ルールを削除";

  function update(i: number, patch: Partial<AssetInterceptRuleInput>) {
    onChange(value.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }
  function remove(i: number) {
    onChange(value.filter((_, idx) => idx !== i));
  }
  function add() {
    onChange([...value, { action: "block", kind: "fuzzy_domain", pattern: "", note: "", enabled: true }]);
  }
  return (
    <div className="grid gap-2">
      {value.map((r, i) => {
        const ph = ASSET_INTERCEPT_KIND_OPTIONS.find((o) => o.value === r.kind)?.placeholder ?? "";
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: 行无稳定 id，按索引受控即可
            key={i}
            className="border-border bg-card grid grid-cols-[84px_minmax(0,1fr)_auto] items-center gap-2 rounded-[6px] border p-2 sm:flex sm:items-center sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0"
          >
            <NativeSelect
              size="sm"
              className="w-full sm:w-[84px] sm:shrink-0"
              aria-label={actionLabel}
              value={r.action}
              onChange={(e) => update(i, { action: e.target.value as "block" | "allow" })}
            >
              <NativeSelectOption value="block">{t("action.block")}</NativeSelectOption>
              <NativeSelectOption value="allow">{t("action.allow")}</NativeSelectOption>
            </NativeSelect>
            <NativeSelect
              size="sm"
              className="w-full sm:w-[120px] sm:shrink-0"
              aria-label={kindLabel}
              value={r.kind}
              onChange={(e) => update(i, { kind: e.target.value as AssetInterceptKind })}
            >
              {ASSET_INTERCEPT_KIND_OPTIONS.map((o) => (
                <NativeSelectOption key={o.value} value={o.value}>
                  {t(`kind.${o.value}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={removeLabel}
              className="text-destructive hover:text-destructive col-start-3 row-start-1 size-8 shrink-0 sm:order-last"
              onClick={() => remove(i)}
            >
              <Trash2Icon className="size-4" />
            </Button>
            <Input
              className="col-span-3 min-w-0 sm:flex-1"
              aria-label={patternLabel}
              placeholder={ph}
              value={r.pattern}
              onChange={(e) => update(i, { pattern: e.target.value })}
            />
            <Input
              className="col-span-3 min-w-0 sm:w-[120px] sm:shrink-0"
              aria-label={noteLabel}
              placeholder={t("notePlaceholder")}
              value={r.note}
              onChange={(e) => update(i, { note: e.target.value })}
            />
          </div>
        );
      })}
      <Button type="button" size="sm" variant="outline" className="w-fit" onClick={add}>
        <PlusIcon className="size-4" /> {t("add")}
      </Button>
    </div>
  );
}

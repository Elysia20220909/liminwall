"use client";

import type * as React from "react";

import { SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

import { proxyFieldFromSettings, proxyStatus } from "./proxy-field";

interface WebSearchCardProps {
  loaded: boolean;
  saving: boolean;
  webSearch: boolean;
  backend: string;
  braveKeySet: boolean;
  braveKeyUnreadable: boolean;
  braveKeyInput: string;
  savingKey: boolean;
  tavilyKeySet: boolean;
  tavilyKeyUnreadable: boolean;
  tavilyKeyInput: string;
  savingTavilyKey: boolean;
  proxyInput: string;
  proxyUnreadable: boolean;
  proxyDirty: boolean;
  savingProxy: boolean;
  testing: boolean;
  richTags: Record<string, (chunks: React.ReactNode) => React.ReactNode>;
  onToggleWebSearch: (v: boolean) => void;
  onChangeBackend: (v: string) => void;
  onChangeBraveKey: (v: string) => void;
  onSaveBraveKey: () => void;
  onChangeTavilyKey: (v: string) => void;
  onSaveTavilyKey: () => void;
  onChangeProxy: (v: string) => void;
  onSaveProxy: () => void;
  onRunTest: () => void;
}

export function WebSearchCard({
  loaded,
  saving,
  webSearch,
  backend,
  braveKeySet,
  braveKeyUnreadable,
  braveKeyInput,
  savingKey,
  tavilyKeySet,
  tavilyKeyUnreadable,
  tavilyKeyInput,
  savingTavilyKey,
  proxyInput,
  proxyUnreadable,
  proxyDirty,
  savingProxy,
  testing,
  richTags,
  onToggleWebSearch,
  onChangeBackend,
  onChangeBraveKey,
  onSaveBraveKey,
  onChangeTavilyKey,
  onSaveTavilyKey,
  onChangeProxy,
  onSaveProxy,
  onRunTest,
}: WebSearchCardProps) {
  const t = useTranslations("settingsPage");
  const braveNeedsKey = webSearch && backend === "brave-free" && !braveKeySet;
  const braveDirty = braveKeyInput.trim() !== "";
  const tavilyDirty = tavilyKeyInput.trim() !== "";

  return (
    <Card className="mb-4 break-inside-avoid md:mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <SearchIcon className="size-4 shrink-0" />
          {t("webSearch.title")}
        </CardTitle>
        <CardDescription>{t.rich("webSearch.desc", richTags)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="web-search" className="text-sm font-normal text-muted-foreground">
            {webSearch ? t("webSearch.on") : t("webSearch.off")}
          </Label>
          <Switch
            id="web-search"
            checked={webSearch}
            disabled={!loaded || saving}
            onCheckedChange={onToggleWebSearch}
          />
        </div>

        {webSearch && (
          <div className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center sm:gap-4">
            <Label htmlFor="web-search-source" className="text-sm font-normal text-muted-foreground">
              {t("webSearch.sourceLabel")}
            </Label>
            <Select value={backend} disabled={!loaded || saving} onValueChange={onChangeBackend}>
              <SelectTrigger id="web-search-source" className="w-full shrink-0 sm:w-48">
                <SelectValue placeholder={t("webSearch.sourcePlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ddgs">{t("webSearch.sourceDdgs")}</SelectItem>
                <SelectItem value="brave-free">{t("webSearch.sourceBrave")}</SelectItem>
                <SelectItem value="tavily">{t("webSearch.sourceTavily")}</SelectItem>
                <SelectItem value="deepseek">{t("webSearch.sourceDeepseek")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {webSearch && backend === "deepseek" && (
          <div className="flex flex-col gap-2 rounded-[6px] bg-secondary p-3">
            <p className="text-sm font-medium">{t("webSearch.deepseekTitle")}</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {t.rich("webSearch.deepseekDesc1", richTags)}
            </p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {t.rich("webSearch.deepseekDesc2", richTags)}
            </p>
            <p className="text-muted-foreground text-xs leading-relaxed">{t("webSearch.deepseekDesc3")}</p>
          </div>
        )}

        {webSearch && backend === "brave-free" && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="brave-key" className="text-sm font-normal text-muted-foreground">
              {t("webSearch.braveKeyLabel")}
              {braveKeySet && <span className="ml-2 text-xs text-[var(--tone-green)]">{t("configured")}</span>}
              {braveKeyUnreadable && (
                <span className="ml-2 text-xs text-[var(--tone-red)]">{t("webSearch.keyUnreadable")}</span>
              )}
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="brave-key"
                type="password"
                autoComplete="off"
                placeholder={
                  braveKeySet ? t("webSearch.braveKeyPlaceholderSet") : t("webSearch.braveKeyPlaceholderUnset")
                }
                value={braveKeyInput}
                disabled={!loaded || savingKey}
                onChange={(e) => onChangeBraveKey(e.target.value)}
              />
              <Button
                type="button"
                variant={braveDirty ? "default" : "outline"}
                onClick={onSaveBraveKey}
                disabled={!loaded || savingKey || !braveDirty}
              >
                {t("save")}
              </Button>
            </div>
            {braveNeedsKey && <p className="text-xs text-[var(--tone-amber)]">{t("webSearch.braveNeedsKey")}</p>}
            <p className="text-muted-foreground text-xs">{t("webSearch.braveQuota")}</p>
          </div>
        )}

        {webSearch && backend === "tavily" && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="tavily-key" className="text-sm font-normal text-muted-foreground">
              {t("webSearch.tavilyKeyLabel")}
              {tavilyKeySet && <span className="ml-2 text-xs text-[var(--tone-green)]">{t("configured")}</span>}
              {tavilyKeyUnreadable && (
                <span className="ml-2 text-xs text-[var(--tone-red)]">{t("webSearch.keyUnreadable")}</span>
              )}
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="tavily-key"
                type="password"
                autoComplete="off"
                placeholder={
                  tavilyKeySet ? t("webSearch.tavilyKeyPlaceholderSet") : t("webSearch.tavilyKeyPlaceholderUnset")
                }
                value={tavilyKeyInput}
                disabled={!loaded || savingTavilyKey}
                onChange={(e) => onChangeTavilyKey(e.target.value)}
              />
              <Button
                type="button"
                variant={tavilyDirty ? "default" : "outline"}
                onClick={onSaveTavilyKey}
                disabled={!loaded || savingTavilyKey || !tavilyDirty}
              >
                {t("save")}
              </Button>
            </div>
            {!tavilyKeySet && <p className="text-xs text-[var(--tone-amber)]">{t("webSearch.tavilyNeedsKey")}</p>}
            <p className="text-muted-foreground text-xs">{t("webSearch.tavilyGetKey")}</p>
          </div>
        )}

        {webSearch && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="ws-proxy" className="text-sm font-normal text-muted-foreground">
              {t("webSearch.proxyLabel")}
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="ws-proxy"
                autoComplete="off"
                placeholder={t("webSearch.proxyPlaceholder")}
                value={proxyInput}
                disabled={!loaded || savingProxy}
                onChange={(e) => onChangeProxy(e.target.value)}
              />
              <Button
                type="button"
                variant={proxyDirty ? "default" : "outline"}
                onClick={onSaveProxy}
                disabled={!loaded || savingProxy}
              >
                {t("save")}
              </Button>
            </div>
            {proxyStatus(proxyInput, proxyUnreadable) === "unreadable" && (
              <p className="text-xs text-[var(--tone-amber)]">{t("webSearch.proxyUnreadable")}</p>
            )}
            {proxyFieldFromSettings(proxyInput, false).passwordMasked && (
              <p className="text-muted-foreground text-xs">{t("proxyMaskedHint")}</p>
            )}
            <p className="text-muted-foreground text-xs">{t("webSearch.proxyHint")}</p>
          </div>
        )}

        {webSearch && (
          <div className="flex flex-col items-start justify-between gap-3 border-t pt-4 sm:flex-row sm:items-center sm:gap-4">
            <p className="text-muted-foreground text-xs">{t("webSearch.testHint")}</p>
            <Button
              type="button"
              variant="outline"
              onClick={onRunTest}
              disabled={!loaded || testing}
              className="shrink-0"
            >
              {testing ? t("webSearch.testRunning") : t("webSearch.testButton")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

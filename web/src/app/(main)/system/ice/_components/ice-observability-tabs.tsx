"use client";

import { AlertTriangle, Copy, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ICEDecoysResponse, ICEEvent, ICEEvidenceResponse, ICEStatus } from "@/lib/types";

import { fmtBytes, fmtDateTime, postureBadgeClass } from "./ice-helpers";

export function ICEDeceptionTab({
  decoys,
  decoysError,
  loading,
  onCopy,
  onReload,
}: {
  decoys: ICEDecoysResponse | null;
  decoysError: string | null;
  loading: boolean;
  onCopy: (text: string, message: string) => Promise<void>;
  onReload: () => Promise<void>;
}) {
  const t = useTranslations("icePage");
  const loadingText = t.has("loadingState") ? t("loadingState") : "読み込み中…";
  const unavailableText = t.has("unavailableState") ? t("unavailableState") : "未取得（再読み込みしてください）";
  const copyCanaryAria = t.has("copyCanaryAria") ? t("copyCanaryAria") : t("copyCanary");
  const decoysErrorMsg = decoysError
    ? t.has("decoysLoadError")
      ? t("decoysLoadError", { detail: decoysError })
      : `Liminal 囮・カナリア情報の取得に失敗しました：${decoysError}`
    : null;

  return (
    <div className="space-y-6">
      {decoysErrorMsg ? (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertDescription className="text-xs [overflow-wrap:anywhere]">{decoysErrorMsg}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("liminalHits")}</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">{decoys ? decoys.stats.decoy_hits : "—"}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("liminalCanary")}</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {decoys ? decoys.stats.canary_replays : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("liminalCorridor")}</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {decoys ? decoys.stats.corridor_visits : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("liminalShadow")}</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {decoys ? decoys.stats.shadow_trapped : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("liminalTarpit")}</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {decoys ? `${decoys.stats.tarpit_active} / ${decoys.stats.tarpit_limit}` : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="text-base">{t("canaryTitle")}</CardTitle>
          <CardDescription className="text-xs leading-relaxed">{t("canaryDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            readOnly
            aria-label={t("canaryTitle")}
            value={decoys?.fresh_canary ?? ""}
            placeholder={loading ? loadingText : "—"}
            className="min-w-0 font-mono text-xs"
          />
          <div className="flex shrink-0 gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label={copyCanaryAria}
              disabled={!decoys?.fresh_canary}
              onClick={() => void onCopy(decoys?.fresh_canary ?? "", t("copiedCanary"))}
            >
              <Copy className="mr-1.5 size-3.5" aria-hidden="true" />
              {t("copyCanary")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => void onReload()} disabled={loading}>
              <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
              {t("regenerateCanary")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="text-base tabular-nums">
            {decoys ? t("decoyCatalogTitle", { count: decoys.decoys.length }) : t("decoyCatalogTitle", { count: "—" })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!decoys ? (
            <p className="text-muted-foreground text-sm">{loading ? loadingText : unavailableText}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("colPath")}</TableHead>
                    <TableHead>{t("colMatch")}</TableHead>
                    <TableHead>{t("colKind")}</TableHead>
                    <TableHead>{t("colDesc")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {decoys.decoys.map((item) => (
                    <TableRow key={`${item.kind}:${item.path}`}>
                      <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">{item.path}</TableCell>
                      <TableCell className="text-xs">
                        <Badge variant="outline">{item.prefix ? t("matchPrefix") : t("matchExact")}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">{item.kind}</TableCell>
                      <TableCell className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                        {item.description}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ICEEvidenceTab({
  evidence,
  evidenceError,
  loading,
  onCopy,
}: {
  evidence: ICEEvidenceResponse | null;
  evidenceError: string | null;
  loading: boolean;
  onCopy: (text: string, message: string) => Promise<void>;
}) {
  const t = useTranslations("icePage");
  const loadingText = t.has("loadingState") ? t("loadingState") : "読み込み中…";
  const unavailableText = t.has("unavailableState") ? t("unavailableState") : "未取得（再読み込みしてください）";
  const evidenceErrorMsg = evidenceError
    ? t.has("evidenceLoadError")
      ? t("evidenceLoadError", { detail: evidenceError })
      : `耐量子証拠一覧の取得に失敗しました：${evidenceError}`
    : null;

  return (
    <div className="space-y-4">
      {evidenceErrorMsg ? (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertDescription className="text-xs [overflow-wrap:anywhere]">{evidenceErrorMsg}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="text-base tabular-nums">
            {t("evidenceTitle", { count: evidence ? evidence.count : "—" })}
          </CardTitle>
          <CardDescription className="text-xs">{t("evidenceDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {!evidence ? (
            <p className="text-muted-foreground text-sm">{loading ? loadingText : unavailableText}</p>
          ) : evidence.records.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("evidenceEmpty")}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("colTime")}</TableHead>
                    <TableHead>{t("colTrigger")}</TableHead>
                    <TableHead>{t("colTarget")}</TableHead>
                    <TableHead>{t("colFile")}</TableHead>
                    <TableHead>{t("colProtection")}</TableHead>
                    <TableHead>{t("colHash")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {evidence.records.map((rec) => {
                    const hashPreview = rec.sha256.slice(0, 14);
                    const copyAria = t.has("copyHashAria")
                      ? t("copyHashAria", { hash: hashPreview })
                      : `SHA-256 ハッシュ ${hashPreview} をコピー`;
                    return (
                      <TableRow key={rec.filename}>
                        <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                          {fmtDateTime(rec.timestamp)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={postureBadgeClass(rec.trigger)}>
                            {rec.trigger}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">
                          {rec.scope}
                          {rec.target ? `:${rec.target}` : ""}
                        </TableCell>
                        <TableCell className="font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
                          {rec.filename} ({fmtBytes(rec.size_bytes)})
                        </TableCell>
                        <TableCell className="text-xs">
                          {rec.encrypted ? (
                            <Badge
                              variant="outline"
                              className="border-input bg-card border-l-2 border-l-[var(--tone-green)] font-mono text-[var(--tone-green)]"
                            >
                              {rec.pq_suite || t("pqBadgeEncrypted")}
                            </Badge>
                          ) : (
                            <Badge variant="outline">{t("pqBadgePlain")}</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 font-mono text-xs tabular-nums"
                            title={t("copyHash")}
                            aria-label={copyAria}
                            onClick={() => void onCopy(rec.sha256, t("copiedHash"))}
                          >
                            {hashPreview}…
                            <Copy className="ml-1 size-3" aria-hidden="true" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ICELedgerTab({
  status,
  eventsNewest,
  loading,
}: {
  status: ICEStatus | null;
  eventsNewest: ICEEvent[];
  loading: boolean;
}) {
  const t = useTranslations("icePage");
  const loadingText = t.has("loadingState") ? t("loadingState") : "読み込み中…";
  const unavailableText = t.has("unavailableState") ? t("unavailableState") : "未取得（再読み込みしてください）";

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base tabular-nums">
          {t("ledgerTitle", { count: status ? eventsNewest.length : "—" })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!status ? (
          <p className="text-muted-foreground text-sm">{loading ? loadingText : unavailableText}</p>
        ) : eventsNewest.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("ledgerEmpty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("colSeq")}</TableHead>
                  <TableHead>{t("colTime")}</TableHead>
                  <TableHead>{t("colLevel")}</TableHead>
                  <TableHead>{t("colAction")}</TableHead>
                  <TableHead>{t("colTarget")}</TableHead>
                  <TableHead>{t("colActor")}</TableHead>
                  <TableHead>{t("colReason")}</TableHead>
                  <TableHead>{t("colHash")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {eventsNewest.map((ev) => (
                  <TableRow key={ev.seq}>
                    <TableCell className="font-mono text-xs tabular-nums">{ev.seq}</TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                      {fmtDateTime(ev.time)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={postureBadgeClass(ev.level_tag)}>
                        {ev.level_tag}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">{ev.action}</TableCell>
                    <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">
                      {ev.scope}
                      {ev.target ? `:${ev.target}` : ""}
                    </TableCell>
                    <TableCell className="text-xs [overflow-wrap:anywhere]">{ev.actor}</TableCell>
                    <TableCell className="max-w-xs text-xs [overflow-wrap:anywhere]" title={ev.reason}>
                      {ev.reason || "—"}
                    </TableCell>
                    <TableCell
                      className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere] tabular-nums"
                      title={ev.hash}
                    >
                      {ev.hash.slice(0, 12)}…
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

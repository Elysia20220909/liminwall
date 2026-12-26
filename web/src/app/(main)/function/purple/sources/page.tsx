"use client";

import * as React from "react";

import Link from "next/link";

import { AlertCircleIcon, ArrowLeftIcon, CableIcon, CheckCircle2Icon, PencilIcon, RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { HttpError } from "@/lib/api";
import { type SecuritySource, type SecuritySourceConfig, securityApi } from "@/lib/security-api";
import { cn } from "@/lib/utils";

const DEFAULT_CONFIG: SecuritySourceConfig = {
  base_url: "",
  index: "main",
  audit_sourcetype: "liminwall:audit",
  alert_sourcetype: "liminwall:alert",
  correlation_field: "liminwall_verification_id",
  action_field: "action",
  tls_fingerprint: "",
};
const CONFIG_FIELDS = [
  "index",
  "audit_sourcetype",
  "alert_sourcetype",
  "correlation_field",
  "action_field",
  "tls_fingerprint",
] as const;

export default function PurpleSourcesPage() {
  const t = useTranslations("purple.sources");
  const tp = useTranslations("purple");
  const fieldId = React.useId();
  const [sources, setSources] = React.useState<SecuritySource[] | null>(null);
  const [editing, setEditing] = React.useState<SecuritySource | null>(null);
  const [name, setName] = React.useState("");
  const [config, setConfig] = React.useState<SecuritySourceConfig>({ ...DEFAULT_CONFIG });
  const [enabled, setEnabled] = React.useState(true);
  const [authMode, setAuthMode] = React.useState<"keep" | "token" | "basic">("token");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [token, setToken] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [loadError, setLoadError] = React.useState("");
  const [testResult, setTestResult] = React.useState<{ id: string; detail: string } | null>(null);
  const seq = React.useRef(0);

  const load = React.useCallback(async () => {
    const request = ++seq.current;
    setLoading(true);
    setLoadError("");
    try {
      const result = await securityApi.sources();
      if (request === seq.current) setSources(result.sources);
    } catch (e) {
      if (request === seq.current) setLoadError((e as Error).message);
    } finally {
      if (request === seq.current) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);

  const edit = (source: SecuritySource | null) => {
    setEditing(source);
    setName(source?.name ?? "");
    setConfig(source ? { ...source.config } : { ...DEFAULT_CONFIG });
    setEnabled(source?.enabled ?? true);
    setAuthMode(source?.credential_set ? "keep" : "token");
    setUsername("");
    setPassword("");
    setToken("");
    setError("");
  };

  const save = async () => {
    if (busy) return;
    if ((authMode === "token" && !token.trim()) || (authMode === "basic" && (!username.trim() || !password))) {
      setError(t("credentialsRequired"));
      return;
    }
    setBusy("save");
    setError("");
    try {
      let credentials: { token?: string; username?: string; password?: string } = {};
      if (authMode === "token") credentials = { token: token.trim() };
      else if (authMode === "basic") credentials = { username: username.trim(), password };
      await securityApi.saveSource(editing?.id ?? null, {
        name: name.trim(),
        config,
        enabled,
        expected_revision: editing?.revision ?? 0,
        ...credentials,
      });
      edit(null);
      setTestResult(null);
      await load();
      toast.success(t("saved"));
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) {
        await load();
        setError(t("conflict"));
      } else setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const test = async (source: SecuritySource) => {
    if (busy) return;
    setBusy(source.id);
    setError("");
    setTestResult(null);
    try {
      const result = await securityApi.testSource(source.id);
      if (result.ok) setTestResult({ id: source.id, detail: result.detail });
      else setError(result.detail);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const retryLabel = tp.has("retry") ? tp("retry") : tp("refresh");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link href="/function/purple">
              <ArrowLeftIcon aria-hidden="true" />
              {tp("title")}
            </Link>
          </Button>
          <span className="text-muted-foreground" aria-hidden="true">
            /
          </span>
          <CableIcon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        </div>
        <p className="text-muted-foreground max-w-3xl text-sm [overflow-wrap:anywhere]">{t("description")}</p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertCircleIcon className="size-4" aria-hidden="true" />
          <AlertDescription className="text-destructive/90 [overflow-wrap:anywhere]">{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">
                {editing ? t("editTitle", { name: editing.name }) : t("createTitle")}
              </h2>
            </CardTitle>
            <CardDescription className="[overflow-wrap:anywhere]">{t("formDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <fieldset className="flex flex-col gap-4" disabled={Boolean(busy)}>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`${fieldId}-name`}>{t("name")}</Label>
                  <Input
                    id={`${fieldId}-name`}
                    required
                    maxLength={120}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`${fieldId}-url`}>{t("base_url")}</Label>
                  <Input
                    id={`${fieldId}-url`}
                    type="url"
                    pattern="https://.+"
                    placeholder="https://splunk.example.com:8089"
                    className="font-mono text-xs"
                    required
                    maxLength={2048}
                    value={config.base_url}
                    onChange={(event) => setConfig({ ...config, base_url: event.target.value })}
                  />
                  <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{t("urlHelp")}</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {CONFIG_FIELDS.map((key) => (
                    <div key={key} className="flex flex-col gap-2">
                      <Label htmlFor={`${fieldId}-${key}`}>{t(key)}</Label>
                      <Input
                        id={`${fieldId}-${key}`}
                        className="font-mono text-xs"
                        required={key !== "tls_fingerprint"}
                        maxLength={128}
                        value={config[key]}
                        onChange={(event) => setConfig({ ...config, [key]: event.target.value })}
                      />
                    </div>
                  ))}
                </div>
                <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{t("fingerprintHelp")}</p>
                <div className="flex flex-col gap-2">
                  <span id={`${fieldId}-auth-label`} className="text-sm leading-none font-medium">
                    {t("authentication")}
                  </span>
                  <Select
                    value={authMode}
                    onValueChange={(value) => {
                      setAuthMode(value as "keep" | "token" | "basic");
                      setUsername("");
                      setPassword("");
                      setToken("");
                    }}
                    disabled={Boolean(busy)}
                  >
                    <SelectTrigger id={`${fieldId}-auth`} aria-labelledby={`${fieldId}-auth-label`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {editing?.credential_set ? <SelectItem value="keep">{t("auth.keep")}</SelectItem> : null}
                      <SelectItem value="token">{t("auth.token")}</SelectItem>
                      <SelectItem value="basic">{t("auth.basic")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {authMode === "token" ? (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor={`${fieldId}-token`}>{t("token")}</Label>
                    <Input
                      id={`${fieldId}-token`}
                      type="password"
                      autoComplete="new-password"
                      className="font-mono text-xs"
                      required
                      maxLength={8192}
                      value={token}
                      onChange={(event) => setToken(event.target.value)}
                    />
                  </div>
                ) : null}
                {authMode === "basic" ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`${fieldId}-username`}>{t("username")}</Label>
                      <Input
                        id={`${fieldId}-username`}
                        autoComplete="off"
                        className="font-mono text-xs"
                        required
                        maxLength={256}
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`${fieldId}-password`}>{t("password")}</Label>
                      <Input
                        id={`${fieldId}-password`}
                        type="password"
                        autoComplete="new-password"
                        className="font-mono text-xs"
                        required
                        maxLength={8192}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </div>
                  </div>
                ) : null}
                <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{t("credentialsHelp")}</p>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={`${fieldId}-enabled`}
                    checked={enabled}
                    onCheckedChange={(checked) => setEnabled(checked === true)}
                    disabled={Boolean(busy)}
                  />
                  <Label htmlFor={`${fieldId}-enabled`} className="cursor-pointer font-normal">
                    {t("enabled")}
                  </Label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={!name.trim() || !config.base_url.trim()}>
                    {busy === "save" ? <Spinner /> : null}
                    {t("save")}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => edit(null)}>
                    {editing ? t("cancelEdit") : t("clear")}
                  </Button>
                </div>
              </fieldset>
            </form>
          </CardContent>
        </Card>

        <Card className="bg-card border-border gap-0 overflow-hidden py-0">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 py-4">
            <CardTitle>
              <h2 className="text-base font-semibold">{t("listTitle")}</h2>
            </CardTitle>
            <Button variant="ghost" size="sm" disabled={loading || Boolean(busy)} onClick={() => void load()}>
              <RefreshCwIcon className={cn(loading && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
              {tp("refresh")}
            </Button>
          </CardHeader>
          <CardContent className="border-t p-0">
            {loadError ? (
              <div className="p-4">
                <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
                    <AlertDescription className="text-destructive/90 [overflow-wrap:anywhere]">
                      {loadError}
                    </AlertDescription>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 shrink-0"
                    disabled={loading}
                    onClick={() => void load()}
                  >
                    <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                    {retryLabel}
                  </Button>
                </Alert>
              </div>
            ) : null}
            {sources === null && loading ? (
              <div className="p-4">
                <Skeleton className="h-24" />
              </div>
            ) : null}
            {sources?.length === 0 ? (
              <p className="text-muted-foreground px-4 py-8 text-center text-sm">{t("empty")}</p>
            ) : null}
            {sources && sources.length > 0 ? (
              <div className="divide-y">
                {sources.map((source) => (
                  <div key={source.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium [overflow-wrap:anywhere]">{source.name}</p>
                        <p className="text-muted-foreground mt-1 font-mono text-xs [overflow-wrap:anywhere]">
                          {source.config.base_url}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          source.enabled
                            ? "border-input border-l-2 border-l-[var(--tone-green)] text-[var(--tone-green)]"
                            : "text-muted-foreground",
                        )}
                      >
                        {source.enabled ? t("active") : t("disabled")}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground mt-2 text-xs tabular-nums">
                      {t("revision", { n: source.revision })} ·{" "}
                      {source.credential_set ? t("credentialsSet") : t("credentialsMissing")}
                    </p>
                    <p className="text-muted-foreground mt-1 font-mono text-xs [overflow-wrap:anywhere]">
                      {source.config.index} · {source.config.audit_sourcetype} / {source.config.alert_sourcetype}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => edit(source)}>
                        <PencilIcon aria-hidden="true" />
                        {t("edit")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={Boolean(busy) || !source.credential_set}
                        onClick={() => void test(source)}
                      >
                        {busy === source.id ? <Spinner /> : <CableIcon aria-hidden="true" />}
                        {t("test")}
                      </Button>
                    </div>
                    {testResult?.id === source.id ? (
                      <div className="border-input bg-card mt-3 flex items-start gap-2 rounded-[4px] border border-l-2 border-l-[var(--tone-green)] px-3 py-2 text-xs text-[var(--tone-green)]">
                        <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <span className="font-mono [overflow-wrap:anywhere]">{testResult.detail}</span>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

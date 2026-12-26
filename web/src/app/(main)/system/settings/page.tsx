"use client";

import * as React from "react";

import {
  CpuIcon,
  FlaskConicalIcon,
  GlobeIcon,
  KeyboardIcon,
  NetworkIcon,
  RadioTowerIcon,
  ShieldAlertIcon,
  TerminalIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { type ChatSendMode, setChatSendMode, useChatSendMode, useChatSendModeOptions } from "@/lib/chat-send-mode";
import type { Settings } from "@/lib/types";

import { proxyFieldFromSettings, proxyForSave, proxyStatus } from "./_components/proxy-field";
import { UpdateCard } from "./_components/update-card";
import { WebSearchCard } from "./_components/web-search-card";

interface SavedTextFields {
  globalProxy: string;
  proxy: string;
  pyInterp: string;
  workers: string;
}

export default function SystemSettingsPage() {
  const t = useTranslations("settingsPage");
  const richTags = {
    b: (chunks: React.ReactNode) => <b>{chunks}</b>,
    br: () => <br />,
    code: (chunks: React.ReactNode) => <span className="font-mono">{chunks}</span>,
  };
  const [trafficCapture, setTrafficCapture] = React.useState(false);
  const [agentTrafficBinding, setAgentTrafficBinding] = React.useState(false);
  const [webSearch, setWebSearch] = React.useState(false);
  const [backend, setBackend] = React.useState("ddgs");
  const [braveKeySet, setBraveKeySet] = React.useState(false);
  const [braveKeyInput, setBraveKeyInput] = React.useState("");
  const [tavilyKeySet, setTavilyKeySet] = React.useState(false);
  // 保存済みのキーを復号できない（RFC 0006）。キーの入力し直しを促す。
  const [braveKeyUnreadable, setBraveKeyUnreadable] = React.useState(false);
  const [tavilyKeyUnreadable, setTavilyKeyUnreadable] = React.useState(false);
  const [tavilyKeyInput, setTavilyKeyInput] = React.useState("");
  const [savingTavilyKey, setSavingTavilyKey] = React.useState(false);
  const [proxyInput, setProxyInput] = React.useState("");
  const [savingProxy, setSavingProxy] = React.useState(false);
  const [globalProxyInput, setGlobalProxyInput] = React.useState("");
  // 保存済みのプロキシを復号できない（RFC 0006）。サーバーはそのプロキシを使わず、直接接続もしない。
  const [proxyUnreadable, setProxyUnreadable] = React.useState(false);
  const [globalProxyUnreadable, setGlobalProxyUnreadable] = React.useState(false);
  const [savingGlobalProxy, setSavingGlobalProxy] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [savingKey, setSavingKey] = React.useState(false);
  const [pyInterp, setPyInterp] = React.useState("");
  const [workers, setWorkers] = React.useState("3");
  const [savingWorkers, setSavingWorkers] = React.useState(false);
  const [savedFields, setSavedFields] = React.useState<SavedTextFields>({
    globalProxy: "",
    proxy: "",
    pyInterp: "",
    workers: "3",
  });
  // 操作约束注入范围(默认都开)。
  const [injectPlanner, setInjectPlanner] = React.useState(true);
  const [injectWorker, setInjectWorker] = React.useState(true);
  // 实验功能:noa 上下文压缩(默认关)。
  const [noaCompaction, setNoaCompaction] = React.useState(false);
  // 纯前端偏好：不走 /api/settings，直接读写 localStorage。
  const sendMode = useChatSendMode();
  const sendModeOptions = useChatSendModeOptions();

  const apply = React.useCallback((s: Settings) => {
    setTrafficCapture(!!s.traffic_capture);
    setAgentTrafficBinding(!!s.agent_traffic_binding);
    setWebSearch(!!s.web_search_enabled);
    setBackend(s.web_search_backend || "ddgs");
    setBraveKeySet(!!s.brave_key_set);
    setTavilyKeySet(!!s.tavily_key_set);
    setBraveKeyUnreadable(!!s.brave_key_unreadable);
    setTavilyKeyUnreadable(!!s.tavily_key_unreadable);
    // パスワードは伏せて返る。伏せ字のまま保存すると、サーバーは保存済みのパスワードを使う。
    const searchProxy = proxyFieldFromSettings(s.web_search_proxy, s.web_search_proxy_unreadable);
    const globalProxy = proxyFieldFromSettings(s.global_proxy, s.global_proxy_unreadable);
    const nextPy = s.python_interpreter ?? "";
    const nextWorkers = String(s.workers ?? 3);
    setProxyInput(searchProxy.input);
    setProxyUnreadable(searchProxy.unreadable);
    setGlobalProxyInput(globalProxy.input);
    setGlobalProxyUnreadable(globalProxy.unreadable);
    setPyInterp(nextPy);
    setWorkers(nextWorkers);
    setSavedFields({
      globalProxy: globalProxy.input,
      proxy: searchProxy.input,
      pyInterp: nextPy,
      workers: nextWorkers,
    });
    setInjectPlanner(s.constraints_inject_planner !== false);
    setInjectWorker(s.constraints_inject_worker !== false);
    setNoaCompaction(!!s.noa_compaction);
  }, []);

  const loadSettings = React.useCallback(() => {
    setLoadError(null);
    api
      .settings()
      .then((s) => {
        apply(s);
        setLoaded(true);
      })
      .catch((e) => {
        const msg = (e as Error).message;
        setLoadError(msg);
        toast.error(t("toast.loadFailed", { error: msg }));
      });
  }, [apply, t]);

  React.useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveWorkers = () => {
    const n = Number(workers);
    if (!Number.isInteger(n) || n <= 0) {
      toast.error(t("toast.workersInvalid"));
      return;
    }
    setSavingWorkers(true);
    api
      .setSettings({ workers: n })
      .then((s) => {
        apply(s);
        toast.success(t("toast.workersSaved"));
      })
      .catch((e) => toast.error(t("toast.saveFailed", { error: (e as Error).message })))
      .finally(() => setSavingWorkers(false));
  };

  const savePython = () => {
    setSaving(true);
    api
      .setSettings({ python_interpreter: pyInterp.trim() })
      .then((s) => {
        apply(s);
        toast.success(t("toast.pythonSaved"));
      })
      .catch((e) => toast.error(t("toast.saveFailed", { error: (e as Error).message })))
      .finally(() => setSaving(false));
  };

  const detectPython = () => {
    setSaving(true);
    api
      .detectPython()
      .then((r) => setPyInterp(r.python_interpreter))
      .catch((e) => toast.error(t("toast.detectPythonFailed", { error: (e as Error).message })))
      .finally(() => setSaving(false));
  };

  const toggleTraffic = (v: boolean) => {
    setTrafficCapture(v);
    setSaving(true);
    api
      .setSettings({ traffic_capture: v })
      .then(apply)
      .catch((e) => {
        setTrafficCapture(!v);
        toast.error(t("toast.saveFailed", { error: (e as Error).message }));
      })
      .finally(() => setSaving(false));
  };

  const toggleInjectPlanner = (v: boolean) => {
    setInjectPlanner(v);
    api
      .setSettings({ constraints_inject_planner: v })
      .then(apply)
      .catch((e) => {
        setInjectPlanner(!v);
        toast.error(t("toast.saveFailed", { error: (e as Error).message }));
      });
  };

  const toggleAgentTrafficBinding = (v: boolean) => {
    setAgentTrafficBinding(v);
    setSaving(true);
    api
      .setSettings({ agent_traffic_binding: v })
      .then((s) => {
        apply(s);
        toast.success(v ? t("toast.bindingOn") : t("toast.bindingOff"));
      })
      .catch((e) => {
        setAgentTrafficBinding(!v);
        toast.error(t("toast.saveFailed", { error: (e as Error).message }));
      })
      .finally(() => setSaving(false));
  };

  const toggleInjectWorker = (v: boolean) => {
    setInjectWorker(v);
    api
      .setSettings({ constraints_inject_worker: v })
      .then(apply)
      .catch((e) => {
        setInjectWorker(!v);
        toast.error(t("toast.saveFailed", { error: (e as Error).message }));
      });
  };

  const toggleNoaCompaction = (v: boolean) => {
    setNoaCompaction(v);
    api
      .setSettings({ noa_compaction: v })
      .then((s) => {
        apply(s);
        toast.success(v ? t("toast.noaOn") : t("toast.noaOff"));
      })
      .catch((e) => {
        setNoaCompaction(!v);
        toast.error(t("toast.saveFailed", { error: (e as Error).message }));
      });
  };

  // Persist a web-search patch (enable and/or backend). Optimistic with refetch.
  const saveWebSearch = (patch: Partial<Settings>) => {
    setSaving(true);
    api
      .setSettings(patch)
      .then((s) => {
        apply(s);
        toast.success(t("toast.webSearchSaved"));
      })
      .catch((e) => {
        toast.error(t("toast.saveFailed", { error: (e as Error).message }));
        api
          .settings()
          .then(apply)
          .catch(() => undefined);
      })
      .finally(() => setSaving(false));
  };

  const saveBraveKey = () => {
    setSavingKey(true);
    api
      .setSettings({ brave_search_api_key: braveKeyInput })
      .then((s) => {
        apply(s);
        setBraveKeyInput("");
        toast.success(t("toast.braveKeySaved"));
      })
      .catch((e) => toast.error(t("toast.saveFailed", { error: (e as Error).message })))
      .finally(() => setSavingKey(false));
  };

  const saveTavilyKey = () => {
    setSavingTavilyKey(true);
    api
      .setSettings({ tavily_search_api_key: tavilyKeyInput })
      .then((s) => {
        apply(s);
        setTavilyKeyInput("");
        toast.success(t("toast.tavilyKeySaved"));
      })
      .catch((e) => toast.error(t("toast.saveFailed", { error: (e as Error).message })))
      .finally(() => setSavingTavilyKey(false));
  };

  const saveProxy = () => {
    setSavingProxy(true);
    api
      .setSettings({ web_search_proxy: proxyForSave(proxyInput) })
      .then((s) => {
        apply(s);
        toast.success(proxyForSave(proxyInput) ? t("toast.proxySaved") : t("toast.proxyCleared"));
      })
      .catch((e) => toast.error(t("toast.saveFailed", { error: (e as Error).message })))
      .finally(() => setSavingProxy(false));
  };

  const saveGlobalProxy = () => {
    setSavingGlobalProxy(true);
    api
      .setSettings({ global_proxy: proxyForSave(globalProxyInput) })
      .then((s) => {
        apply(s);
        toast.success(proxyForSave(globalProxyInput) ? t("toast.globalProxySaved") : t("toast.globalProxyCleared"));
      })
      .catch((e) => toast.error(t("toast.saveFailed", { error: (e as Error).message })))
      .finally(() => setSavingGlobalProxy(false));
  };

  // Run a real "test" search ("test") against the CURRENT form values (backend +
  // proxy + entered key), falling back to saved values server-side. Toasts result.
  const runTest = () => {
    setTesting(true);
    api
      .testWebSearch({
        web_search_backend: backend,
        web_search_proxy: proxyForSave(proxyInput),
        brave_search_api_key: braveKeyInput,
        tavily_search_api_key: tavilyKeyInput,
      })
      .then((r) => {
        if (r.ok) toast.success(t("toast.testSuccess", { backend: r.backend ?? "", count: r.count ?? 0 }));
        else toast.error(t("toast.testFailed", { error: r.error || t("toast.testUnknownError") }));
      })
      .catch((e) => toast.error(t("toast.testFailed", { error: (e as Error).message })))
      .finally(() => setTesting(false));
  };

  const globalProxyDirty = globalProxyInput !== savedFields.globalProxy;
  const proxyDirty = proxyInput !== savedFields.proxy;
  const pythonDirty = pyInterp !== savedFields.pyInterp;
  const workersDirty = workers !== savedFields.workers;

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>

      {loadError && (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <TriangleAlertIcon />
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
          <AlertAction>
            <Button type="button" size="sm" variant="outline" onClick={loadSettings}>
              {t("retry")}
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* 多列而非 grid：网络搜索卡片比其余高数倍，且高度随所选后端变化（brave/tavily
          的 key 输入是条件渲染）。grid 会按最高的一张撑满整行、在旁边留下大片空白，
          多列则自动按内容高度平衡填充。卡片间距靠 mb 而非 gap——多列布局下
          column-gap 只管列间距，行间距要由子元素自己给。 */}
      <div className="columns-1 gap-4 md:gap-6 lg:columns-2">
        <UpdateCard />

        <Card className="mb-4 break-inside-avoid md:mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <RadioTowerIcon className="size-4 shrink-0" />
              {t("trafficCapture.title")}
            </CardTitle>
            <CardDescription>{t.rich("trafficCapture.desc", richTags)}</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-4">
            <Label htmlFor="traffic-capture" className="text-sm font-normal text-muted-foreground">
              {trafficCapture ? t("trafficCapture.on") : t("trafficCapture.off")}
            </Label>
            <Switch
              id="traffic-capture"
              checked={trafficCapture}
              disabled={!loaded || saving}
              onCheckedChange={toggleTraffic}
            />
          </CardContent>
        </Card>

        <Card className="mb-4 break-inside-avoid md:mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <NetworkIcon className="size-4 shrink-0" />
              {t("agentBinding.title")}
            </CardTitle>
            <CardDescription id="agent-traffic-binding-description">
              {t.rich("agentBinding.desc", richTags)}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-4">
            <Label htmlFor="agent-traffic-binding" className="text-sm font-normal text-muted-foreground">
              {agentTrafficBinding ? t("agentBinding.on") : t("agentBinding.off")}
            </Label>
            <Switch
              id="agent-traffic-binding"
              aria-describedby="agent-traffic-binding-description"
              checked={agentTrafficBinding}
              disabled={!loaded || saving}
              onCheckedChange={toggleAgentTrafficBinding}
            />
          </CardContent>
        </Card>

        <Card className="mb-4 break-inside-avoid md:mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <GlobeIcon className="size-4 shrink-0" />
              {t("globalProxy.title")}
            </CardTitle>
            <CardDescription>{t.rich("globalProxy.desc", richTags)}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Label htmlFor="global-proxy" className="text-sm font-normal text-muted-foreground">
              {t("globalProxy.addrLabel")}
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="global-proxy"
                autoComplete="off"
                placeholder={t("globalProxy.placeholder")}
                value={globalProxyInput}
                disabled={!loaded || savingGlobalProxy}
                onChange={(e) => setGlobalProxyInput(e.target.value)}
              />
              <Button
                type="button"
                variant={globalProxyDirty ? "default" : "outline"}
                onClick={saveGlobalProxy}
                disabled={!loaded || savingGlobalProxy}
              >
                {t("save")}
              </Button>
            </div>
            <p
              className={
                proxyStatus(globalProxyInput, globalProxyUnreadable) === "unreadable"
                  ? "text-xs text-[var(--tone-amber)]"
                  : "text-muted-foreground text-xs"
              }
            >
              {t(`globalProxy.${proxyStatus(globalProxyInput, globalProxyUnreadable)}`)}
            </p>
            {proxyFieldFromSettings(globalProxyInput, false).passwordMasked && (
              <p className="text-muted-foreground text-xs">{t("proxyMaskedHint")}</p>
            )}
          </CardContent>
        </Card>

        <Card className="mb-4 break-inside-avoid md:mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlertIcon className="size-4 shrink-0" />
              {t("constraints.title")}
            </CardTitle>
            <CardDescription>{t.rich("constraints.desc", richTags)}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="inject-planner" className="text-sm font-normal text-muted-foreground">
                {t("constraints.injectPlanner")}
                {injectPlanner ? t("onSuffix") : t("offSuffix")}
              </Label>
              <Switch
                id="inject-planner"
                checked={injectPlanner}
                disabled={!loaded}
                onCheckedChange={toggleInjectPlanner}
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="inject-worker" className="text-sm font-normal text-muted-foreground">
                {t("constraints.injectWorker")}
                {injectWorker ? t("onSuffix") : t("offSuffix")}
              </Label>
              <Switch
                id="inject-worker"
                checked={injectWorker}
                disabled={!loaded}
                onCheckedChange={toggleInjectWorker}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="mb-4 break-inside-avoid md:mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FlaskConicalIcon className="size-4 shrink-0" />
              {t("experimental.title")}
            </CardTitle>
            <CardDescription>{t.rich("experimental.desc", richTags)}</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-4">
            <Label htmlFor="noa-compaction" className="text-sm font-normal text-muted-foreground">
              {t("experimental.noaLabel")}
              {noaCompaction ? t("onSuffix") : t("offSuffix")}
            </Label>
            <Switch
              id="noa-compaction"
              checked={noaCompaction}
              disabled={!loaded}
              onCheckedChange={toggleNoaCompaction}
            />
          </CardContent>
        </Card>

        <WebSearchCard
          loaded={loaded}
          saving={saving}
          webSearch={webSearch}
          backend={backend}
          braveKeySet={braveKeySet}
          braveKeyUnreadable={braveKeyUnreadable}
          braveKeyInput={braveKeyInput}
          savingKey={savingKey}
          tavilyKeySet={tavilyKeySet}
          tavilyKeyUnreadable={tavilyKeyUnreadable}
          tavilyKeyInput={tavilyKeyInput}
          savingTavilyKey={savingTavilyKey}
          proxyInput={proxyInput}
          proxyUnreadable={proxyUnreadable}
          proxyDirty={proxyDirty}
          savingProxy={savingProxy}
          testing={testing}
          richTags={richTags}
          onToggleWebSearch={(v) => {
            setWebSearch(v);
            saveWebSearch({ web_search_enabled: v });
          }}
          onChangeBackend={(v) => {
            setBackend(v);
            saveWebSearch({ web_search_backend: v });
          }}
          onChangeBraveKey={setBraveKeyInput}
          onSaveBraveKey={saveBraveKey}
          onChangeTavilyKey={setTavilyKeyInput}
          onSaveTavilyKey={saveTavilyKey}
          onChangeProxy={setProxyInput}
          onSaveProxy={saveProxy}
          onRunTest={runTest}
        />

        <Card className="mb-4 break-inside-avoid md:mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TerminalIcon className="size-4 shrink-0" />
              {t("python.title")}
            </CardTitle>
            <CardDescription>{t.rich("python.desc", richTags)}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label={t("python.title")}
                className="min-w-0 flex-1 font-mono text-sm"
                placeholder={t("python.placeholder")}
                value={pyInterp}
                disabled={!loaded || saving}
                onChange={(e) => setPyInterp(e.target.value)}
              />
              <Button type="button" variant="outline" onClick={detectPython} disabled={!loaded || saving}>
                {t("python.detect")}
              </Button>
              <Button
                type="button"
                variant={pythonDirty ? "default" : "outline"}
                onClick={savePython}
                disabled={!loaded || saving}
              >
                {t("save")}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="mb-4 break-inside-avoid md:mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CpuIcon className="size-4 shrink-0" />
              {t("workers.title")}
            </CardTitle>
            <CardDescription>{t.rich("workers.desc", richTags)}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Input
                aria-label={t("workers.title")}
                type="number"
                min={1}
                className="w-32 font-mono text-sm tabular-nums"
                placeholder="3"
                value={workers}
                disabled={!loaded || savingWorkers}
                onChange={(e) => setWorkers(e.target.value)}
              />
              <Button
                type="button"
                variant={workersDirty ? "default" : "outline"}
                onClick={saveWorkers}
                disabled={!loaded || savingWorkers}
              >
                {t("save")}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="mb-4 break-inside-avoid md:mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyboardIcon className="size-4 shrink-0" />
              {t("sendKey.title")}
            </CardTitle>
            <CardDescription>{t.rich("sendKey.desc", richTags)}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center sm:gap-4">
            <Label htmlFor="chat-send-mode" className="text-sm font-normal text-muted-foreground">
              {t("sendKey.label")}
            </Label>
            <Select value={sendMode} onValueChange={(v) => setChatSendMode(v as ChatSendMode)}>
              <SelectTrigger id="chat-send-mode" className="w-full sm:w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sendModeOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

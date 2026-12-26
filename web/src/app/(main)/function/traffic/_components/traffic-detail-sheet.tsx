"use client";

import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

import { HttpCodeBlock } from "@/components/http-code-block";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TrafficDetail, TrafficExchange } from "@/lib/types";
import { cn } from "@/lib/utils";

import { fmtTrafficTime, MethodBadge, requestWithHost, statusTone } from "./traffic-helpers";

interface TrafficDetailSheetProps {
  selected: TrafficExchange | null;
  detail: TrafficDetail | null;
  loading: boolean;
  onClose: () => void;
}

export function TrafficDetailSheet({ selected, detail, loading, onClose }: TrafficDetailSheetProps) {
  const t = useTranslations("traffic");

  return (
    <Sheet open={selected !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[48rem]! sm:max-w-[48rem]!">
        {selected ? (
          <>
            <SheetHeader className="border-b px-5 py-4">
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <MethodBadge method={selected.method} />
                <Badge variant="outline" className={cn("font-mono tabular-nums", statusTone(selected.status))}>
                  {selected.status}
                </Badge>
                <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                  {fmtTrafficTime(selected.ts)}
                </span>
              </div>
              <SheetTitle className="font-mono [overflow-wrap:anywhere]">{selected.host}</SheetTitle>
              <SheetDescription className="font-mono [overflow-wrap:anywhere]">{selected.url}</SheetDescription>
            </SheetHeader>
            <Tabs defaultValue="request" className="min-h-0 flex-1 gap-0">
              <TabsList className="mx-5 mt-4 grid w-auto grid-cols-2">
                <TabsTrigger value="request">{t("detail.request")}</TabsTrigger>
                <TabsTrigger value="response">{t("detail.response")}</TabsTrigger>
              </TabsList>
              <TabsContent value="request" className="min-h-0 overflow-auto">
                {loading ? (
                  <div className="text-muted-foreground flex items-center gap-2 p-5 text-xs">
                    <Loader2Icon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    {t("detail.loadingMsg")}
                  </div>
                ) : (
                  <HttpCodeBlock raw={requestWithHost(detail?.req ?? "", selected)} className="mx-5 my-4" />
                )}
              </TabsContent>
              <TabsContent value="response" className="min-h-0 overflow-auto">
                {loading ? (
                  <div className="text-muted-foreground flex items-center gap-2 p-5 text-xs">
                    <Loader2Icon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    {t("detail.loadingMsg")}
                  </div>
                ) : (
                  <HttpCodeBlock raw={detail?.resp ?? ""} className="mx-5 my-4" />
                )}
              </TabsContent>
            </Tabs>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

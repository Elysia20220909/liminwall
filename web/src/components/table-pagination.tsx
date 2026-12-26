"use client";

import { useEffect, useRef } from "react";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem } from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface TablePaginationProps {
  page: number; // 1-based
  pageSize: number;
  total: number; // total (after filtering)
  onPageChange: (p: number) => void;
  onPageSizeChange?: (s: number) => void;
  pageSizeOptions?: number[];
  compact?: boolean;
  hidePageSize?: boolean;
  disabled?: boolean;
}

type PageToken = number | "ellipsis-left" | "ellipsis-right";

// pageWindows returns the sequence of page numbers / ellipsis to render.
function pageWindows(page: number, total: number): PageToken[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: PageToken[] = [1];
  if (page > 3) out.push("ellipsis-left");
  const lo = Math.max(2, page - 1);
  const hi = Math.min(total - 1, page + 1);
  for (let i = lo; i <= hi; i++) out.push(i);
  if (page < total - 2) out.push("ellipsis-right");
  out.push(total);
  return out;
}

export function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
  compact = false,
  hidePageSize = false,
  disabled = false,
}: TablePaginationProps) {
  const t = useTranslations("pagination");
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const from = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, total);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  useEffect(() => {
    if (page !== safePage) onPageChangeRef.current(safePage);
  }, [page, safePage]);

  const showPageSize = !hidePageSize && Boolean(onPageSizeChange);
  const perPageLabel = t.has("perPageLabel") ? t("perPageLabel") : t("perPage");

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2",
        compact ? "px-0 py-1" : "border-t px-4 py-2 lg:px-6",
      )}
    >
      <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
        {showPageSize && (
          <>
            <Select value={String(pageSize)} disabled={disabled} onValueChange={(v) => onPageSizeChange?.(Number(v))}>
              <SelectTrigger size="sm" aria-label={perPageLabel} className="h-7 w-16 tabular-nums">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((s) => (
                  <SelectItem key={s} value={String(s)} className="tabular-nums">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span>{t("perPage")}</span>
          </>
        )}
        {total > 0 ? (
          <span className="tabular-nums">{t("range", { from, to, total })}</span>
        ) : (
          <span className="tabular-nums">{t("empty")}</span>
        )}
      </div>

      {totalPages > 1 && (
        <Pagination className="mx-0 w-auto justify-end">
          <PaginationContent>
            <PaginationItem>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled || safePage === 1}
                onClick={() => onPageChange(safePage - 1)}
                aria-label={t("prev")}
              >
                <ChevronLeftIcon className="size-4" />
              </Button>
            </PaginationItem>
            {pageWindows(safePage, totalPages).map((p) =>
              typeof p === "string" ? (
                <PaginationItem key={p}>
                  <PaginationEllipsis />
                </PaginationItem>
              ) : (
                <PaginationItem key={p}>
                  <Button
                    type="button"
                    variant={p === safePage ? "outline" : "ghost"}
                    size="icon-sm"
                    disabled={disabled}
                    className="tabular-nums"
                    onClick={() => onPageChange(p)}
                    aria-current={p === safePage ? "page" : undefined}
                  >
                    {p}
                  </Button>
                </PaginationItem>
              ),
            )}
            <PaginationItem>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled || safePage === totalPages}
                onClick={() => onPageChange(safePage + 1)}
                aria-label={t("next")}
              >
                <ChevronRightIcon className="size-4" />
              </Button>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </div>
  );
}

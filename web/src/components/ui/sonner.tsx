"use client"

import type * as React from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

import { usePreferencesStore } from "@/stores/preferences/preferences-provider"

const Toaster = ({ ...props }: ToasterProps) => {
  const resolvedThemeMode = usePreferencesStore((s) => s.resolvedThemeMode)

  return (
    <Sonner
      theme={resolvedThemeMode}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4 text-[var(--tone-green)]" />
        ),
        info: (
          <InfoIcon className="size-4 text-[var(--tone-blue)]" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4 text-[var(--tone-amber)]" />
        ),
        error: (
          <OctagonXIcon className="size-4 text-[var(--tone-red)]" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "8px",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }

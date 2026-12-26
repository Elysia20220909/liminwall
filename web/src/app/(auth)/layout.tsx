import type { ReactNode } from "react";

export default function AuthLayout({ children }: { readonly children: ReactNode }) {
  return <main className="bg-background text-foreground min-h-dvh">{children}</main>;
}

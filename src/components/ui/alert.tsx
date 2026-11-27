import type { ReactNode } from "react";
import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = {
  error: { icon: CircleAlert, box: "border-destructive/30 bg-destructive/5", icon_: "text-destructive" },
  warning: { icon: TriangleAlert, box: "border-warning/40 bg-warning/10", icon_: "text-warning" },
  info: { icon: Info, box: "border-border bg-muted/50", icon_: "text-muted-foreground" },
} as const;

type AlertProps = {
  tone?: keyof typeof TONES;
  /** One short line in bold, e.g. "Couldn't record the purchase". The children say why and what to do. */
  title?: ReactNode;
  children?: ReactNode;
  /** A button or link to fix it, shown on the right. */
  action?: ReactNode;
  className?: string;
};

/** A message about the whole form or section -- not one field (those stay as a line under the field).
 *  Icon + words, never colour alone, and announced to screen readers. */
export function Alert({ tone = "error", title, children, action, className }: AlertProps) {
  const t = TONES[tone];
  const Icon = t.icon;
  return (
    <div
      role={tone === "info" ? "status" : "alert"}
      className={cn("flex items-start gap-3 rounded-lg border px-3.5 py-3 text-sm", t.box, className)}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", t.icon_)} aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-medium text-foreground">{title}</p>}
        {children && <div className="text-muted-foreground [&_strong]:text-foreground">{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

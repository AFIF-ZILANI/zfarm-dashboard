import { useState } from "react";
import { cn } from "@/lib/utils";

/** The photo, or the first letter of the name when there's none or it fails to load (a broken image icon otherwise). */
export function EmployeeAvatar({ name, url, className }: { name: string; url?: string | null; className: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (url && failed !== url) {
    return <img src={url} alt="" onError={() => setFailed(url)} className={cn("shrink-0 rounded-full object-cover", className)} />;
  }
  return (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center rounded-full bg-muted font-medium text-muted-foreground", className)}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

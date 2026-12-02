import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { usePageTitle } from "@/components/layout/use-page-title";

export type PageSection = { id: string; label: string; content: ReactNode };

/** A section whose pages each have their own path (/finance/pnl, /inventory/items), chosen in the sidebar.
 * The bare base path (or an unknown page) goes to the first one. */
export function SectionPage({ base, title, sections }: { base: string; title: string; sections: PageSection[] }) {
  const { pathname } = useLocation();
  const id = pathname.slice(base.length + 1).split("/")[0];
  const active = sections.find((s) => s.id === id);
  usePageTitle(active ? `${title} · ${active.label}` : title);

  if (!active) return <Navigate to={`${base}/${sections[0]!.id}`} replace />;

  return (
    <section key={active.id} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300">
      {active.content}
    </section>
  );
}

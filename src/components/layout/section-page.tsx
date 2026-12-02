import type { ReactNode } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router";
import { usePageTitle } from "@/components/layout/use-page-title";

export type PageSection = { id: string; label: string; content: ReactNode };

/**
 * A section whose pages each have their own path (/finance/pnl, /inventory/items), chosen in the sidebar.
 * The bare base path goes to the first page. Old ?tab= links (bookmarks, alert links) are sent on to the
 * matching path with the rest of their query kept, so nothing that was shared before breaks.
 */
export function SectionPage({ base, title, sections }: { base: string; title: string; sections: PageSection[] }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const id = pathname.slice(base.length + 1).split("/")[0];
  const active = sections.find((s) => s.id === id);
  usePageTitle(active ? `${title} · ${active.label}` : title);

  if (!active) {
    const legacy = params.get("tab");
    const target = sections.find((s) => s.id === legacy) ?? sections[0]!;
    params.delete("tab");
    const query = params.toString();
    return <Navigate to={`${base}/${target.id}${query ? `?${query}` : ""}`} replace />;
  }

  return (
    <section key={active.id} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300">
      {active.content}
    </section>
  );
}

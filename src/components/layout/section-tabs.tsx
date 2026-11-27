import { NavLink, useLocation } from "react-router";
import { cn } from "@/lib/utils";
import { SYSTEM_NAV } from "@/components/layout/nav-config";
import { childActive, useOperationalNav } from "@/components/layout/nav-active";

/**
 * Below lg the sidebar is an icon rail with no room for a section's pages (Inventory's tabs, a batch's
 * Mortality/Weight/…), so they show here as a scrollable tab row above the page. Same nav config as the
 * sidebar, so the two can't disagree. Hidden at lg and up, where the sidebar shows them.
 */
export function SectionTabs() {
  const { pathname, search } = useLocation();
  const items = [...useOperationalNav(), ...SYSTEM_NAV];
  const section = items.find((i) => i.children && (pathname === i.to || pathname.startsWith(`${i.to}/`)));
  // A batch's own pages only once a batch is open; /batches and /batches/new have none.
  if (!section?.children) return null;

  return (
    <nav aria-label={`${section.label} pages`} className="-mx-6 mb-5 overflow-x-auto border-b border-border px-6 lg:hidden">
      <div className="flex w-max gap-1">
        {section.children.map((child, i) => {
          const active = childActive(child, i, pathname, search);
          return (
            <NavLink
              key={child.to}
              to={child.to}
              end
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
                active
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <child.icon className="size-3.5 shrink-0" />
              {child.label}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

import { matchPath, useLocation } from "react-router";
import { batchNavChildren, OPERATIONAL_NAV, type NavChild, type NavItem } from "@/components/layout/nav-config";

/** Path children match on the path; ?tab= children on the tab param, the first one being the default. */
export function childActive(child: NavChild, index: number, pathname: string, search: string) {
  const [path, query] = child.to.split("?");
  if (pathname !== path) return false;
  if (!query) return true;
  const current = new URLSearchParams(search).get("tab");
  return current ? current === new URLSearchParams(query).get("tab") : index === 0;
}

/** Inside a batch, Batches gets that batch's pages as sub-navigation. */
export function useOperationalNav(): NavItem[] {
  const { pathname } = useLocation();
  const id = matchPath("/batches/:id/:section?", pathname)?.params.id;
  if (!id || id === "new") return OPERATIONAL_NAV;
  return OPERATIONAL_NAV.map((item) => (item.to === "/batches" ? { ...item, children: batchNavChildren(id) } : item));
}

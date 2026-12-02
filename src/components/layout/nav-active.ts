import { matchPath, useLocation } from "react-router";
import { batchNavChildren, OPERATIONAL_NAV, type NavChild, type NavItem } from "@/components/layout/nav-config";

/** A sub-page link is current on exactly its own path. */
export function childActive(child: NavChild, pathname: string) {
  return pathname === child.to;
}

/** Inside a batch, Batches gets that batch's pages as sub-navigation. */
export function useOperationalNav(): NavItem[] {
  const { pathname } = useLocation();
  const id = matchPath("/batches/:id/:section?", pathname)?.params.id;
  if (!id || id === "new") return OPERATIONAL_NAV;
  return OPERATIONAL_NAV.map((item) => (item.to === "/batches" ? { ...item, children: batchNavChildren(id) } : item));
}

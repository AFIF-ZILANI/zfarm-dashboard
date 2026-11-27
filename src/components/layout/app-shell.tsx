import { Outlet, useLocation } from "react-router";
import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";
import { PageTitleProvider } from "@/components/layout/page-title";
import { PageErrorBoundary } from "@/components/layout/page-error-boundary";
import { SectionTabs } from "@/components/layout/section-tabs";
import { useTheme } from "next-themes";

export function AppShell() {
  const theme = useTheme();
  const { pathname } = useLocation();
  return (
    <PageTitleProvider>
      <div className="min-h-svh bg-background">
        <Sidebar theme={theme} />
        <div className="pl-16 lg:pl-60">
          <TopBar theme={theme} />
          <main className="mx-auto max-w-360 px-6 py-6">
            <SectionTabs />
            {/* Keyed on the path: leaving a crashed page clears the error. */}
            <PageErrorBoundary key={pathname}>
              <Outlet />
            </PageErrorBoundary>
          </main>
        </div>
      </div>
    </PageTitleProvider>
  );
}

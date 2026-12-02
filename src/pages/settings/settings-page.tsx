import type { ReactNode } from "react";
import { Navigate, useParams } from "react-router";
import { Layers, Package, Ruler, Truck } from "lucide-react";
import { usePageTitle } from "@/components/layout/use-page-title";
import { LookupManagerCard } from "@/pages/settings/lookup-manager-card";
import { DevicesTab } from "@/pages/settings/devices-tab";
import { AccountSection } from "@/pages/settings/account-section";
import { RoleSalaryCard } from "@/pages/settings/role-salary-card";
import { VaccineTemplatesTab } from "@/pages/settings/vaccine-templates-tab";
import { FarmDayCard } from "@/pages/settings/farm-day-card";
import { SettlementCard } from "@/pages/settings/settlement-card";
import { SplitCard } from "@/pages/settings/split-card";

type Section = {
  id: string;
  label: string;
  description: string;
  content: ReactNode;
};

// The sidebar links to these (nav-config.ts SYSTEM_NAV) -- keep the two lists in step.
const SECTIONS: Section[] = [
  {
    id: "categories-units",
    label: "Categories & units",
    description:
      "The lists behind the item, expense and supplier dropdowns. Renaming keeps the code, so old records stay linked.",
    content: (
      <div className="grid gap-4 xl:grid-cols-2">
        <LookupManagerCard
          title="Item categories"
          singular="Item category"
          endpoint="/item-categories"
          queryKey="item-categories"
          icon={Package}
        />
        <LookupManagerCard title="Units" singular="Unit" endpoint="/units" queryKey="units" icon={Ruler} freeLabel />
        <LookupManagerCard
          title="Expense categories"
          singular="Expense category"
          endpoint="/expense-categories"
          queryKey="expense-categories"
          icon={Layers}
        />
        <LookupManagerCard
          title="Supplier categories"
          singular="Supplier category"
          endpoint="/supplier-supply-categories"
          queryKey="supplier-supply-categories"
          icon={Truck}
        />
      </div>
    ),
  },
  {
    id: "vaccine-templates",
    label: "Vaccine templates",
    description: "Vaccine schedules to apply to a batch, plus the purposes and diseases they draw on.",
    content: <VaccineTemplatesTab />,
  },
  {
    id: "roles",
    label: "Roles & salaries",
    description: "The roles you hire into and the standard pay for each.",
    content: <RoleSalaryCard />,
  },
  {
    id: "devices",
    label: "Devices",
    description: "Phones paired to send sales into the farm.",
    content: <DevicesTab />,
  },
  {
    id: "farm-day",
    label: "Farm day",
    description: "When the farm's day turns over.",
    content: <FarmDayCard />,
  },
  {
    id: "settlement",
    label: "Settlement window",
    description: "How long a sold batch stays open for late costs and income.",
    content: <SettlementCard />,
  },
  {
    id: "profit-split",
    label: "Default profit split",
    description: "How a closed batch's profit is shared out, unless you split it differently.",
    content: <SplitCard />,
  },
  {
    id: "account",
    label: "Account",
    description: "Your profile, password and sign-in.",
    content: <AccountSection />,
  },
];

export function SettingsPage() {
  const { section } = useParams();
  const active = SECTIONS.find((s) => s.id === section);
  usePageTitle(active ? `Settings · ${active.label}` : "Settings");
  if (!active) return <Navigate to="/settings/categories-units" replace />;

  return (
    <section
      key={active.id}
      className="flex animate-in flex-col gap-4 duration-300 fade-in-0 slide-in-from-bottom-1"
    >
      {/* The top bar already names the section; this says what it is for. */}
      <p className="max-w-2xl text-sm text-muted-foreground">{active.description}</p>
      {active.content}
    </section>
  );
}

import { useState } from "react";
import { BatchReadOnly } from "@/pages/batches/batch-read-only";
import { TruncatedText } from "@/components/shared/truncated-text";
import { Plus, Pill } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/shared/data-table";
import { SectionHeader } from "@/components/shared/section-header";
import { useAllRows } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import type { Batch, Medication } from "@/pages/batches/types";
import { MedicationFormDialog } from "@/pages/batches/tabs/medication-form-dialog";

export function TreatmentsTab({ batch }: { batch: Batch }) {
  const [medicationOpen, setMedicationOpen] = useState(false);

  const { data: medications, isLoading: medicationsLoading, error: listError, refetch: refetchList } = useAllRows<Medication>(`/medications?batch_id=${batch.id}`);

  const { data: admins } = useAllRows<{ id: string; profile: { id: string; name: string } }>("/admins");
  const { data: doctors } = useAllRows<{ id: string; profile: { id: string; name: string } }>("/doctors");

  const adminName = (profileId: string) =>
    admins?.results.find((a) => a.profile.id === profileId)?.profile.name ?? "—";
  const doctorName = (doctorId: string | null) =>
    doctorId ? (doctors?.results.find((d) => d.id === doctorId)?.profile.name ?? "—") : "—";

  const medicationColumns: Column<Medication>[] = [
    { key: "date", header: "Date", render: (m) => formatDate(m.date), sortValue: (m) => m.date },
    { key: "medicine", header: "Medicine", render: (m) => <TruncatedText text={m.medicine_name} className="max-w-48" /> },
    { key: "dosage", header: "Dosage", render: (m) => m.dosage },
    { key: "cause", header: "Cause", render: (m) => m.cause ?? "—" },
    { key: "administered_by", header: "Administered by", render: (m) => adminName(m.administered_by_id) },
    { key: "doctor", header: "Doctor", render: (m) => doctorName(m.doctor_id) },
    { key: "remarks", header: "Remarks", render: (m) => m.remarks ?? "—" },
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <SectionHeader title="Medications" description="Treatments given to this batch, and who administered them.">
          {batch.status === "RUNNING" ? (
            <Button size="sm" onClick={() => setMedicationOpen(true)}>
              <Plus />
              Log medication
            </Button>
          ) : (
            <BatchReadOnly status={batch.status} />
          )}
        </SectionHeader>
        <DataTable
          columns={medicationColumns}
          rows={(medications?.results ?? []).slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())}
          rowKey={(m) => m.id}
          isLoading={medicationsLoading}
          error={listError}
          onRetry={refetchList}
          noun="medications"
          empty={{
            icon: Pill,
            title: "No medications logged for this batch",
            description: "Record a treatment to keep the health history complete.",
            action: batch.status === "RUNNING" ? { label: "Log medication", onClick: () => setMedicationOpen(true) } : undefined,
          }}
          footer={
            medications && medications.total > medications.results.length
              ? `Showing the latest ${medications.results.length} of ${medications.total} medications.`
              : undefined
          }
        />
      </div>

      <MedicationFormDialog open={medicationOpen} onOpenChange={setMedicationOpen} batch={batch} />
    </div>
  );
}

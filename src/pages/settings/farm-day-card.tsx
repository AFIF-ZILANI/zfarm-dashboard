import { useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useConfirm } from "@/components/shared/confirm-dialog";
import { usePatchData } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { SettingForm } from "@/pages/settings/setting-form";

// Capped at 06:00 by the server: later would push stored dates (midnight UTC = 06:00 Dhaka) a day back.
const HOURS = [0, 1, 2, 3, 4, 5, 6];
const label = (h: number) => `${String(h).padStart(2, "0")}:00${h === 0 ? " (midnight)" : ""}`;

export function FarmDayCard() {
  const { me, refetch } = useAuth();
  const saved = me?.farm_day_start_hour ?? 0;
  const [draft, setDraft] = useState<number | null>(null);
  const hour = draft ?? saved;
  const { confirm, confirmDialog } = useConfirm();
  const queryClient = useQueryClient();
  const save = usePatchData<{ day_start_hour: number }, { day_start_hour: number }>("/farm-settings", [
    "farm-settings",
  ]);

  const onSave = async () => {
    const ok = await confirm({
      title: `Start the farm day at ${label(hour)}?`,
      description: `Batch ages, "today", daily totals and charts all follow it. Entries logged between midnight and ${label(Math.max(hour, saved))} may move to a different day in reports.`,
      confirmLabel: "Change",
    });
    if (!ok) return;
    save.mutate(
      { day_start_hour: hour },
      {
        onSuccess: async () => {
          await refetch();
          setDraft(null);
          toast.success(`Farm day now starts at ${label(hour)}`);
          // Every day-derived number on screen (ages, charts, "today") is stale now.
          void queryClient.invalidateQueries();
        },
        onError: (error) =>
          toast.error("Couldn't change the farm day", {
            description: error.message,
          }),
      }
    );
  };

  return (
    <SettingForm
      title="Day starts at"
      description="Night work counts toward the day it started. With 04:00, a death logged at 01:30 belongs to the previous day. Real times are always kept; only the day they count toward changes."
      dirty={hour !== saved}
      canSave={hour !== saved}
      saving={save.isPending}
      onSave={() => void onSave()}
      onDiscard={() => setDraft(null)}
      hint="Bangladesh time (UTC+6), whatever device opens the app."
    >
      <Select value={String(hour)} onValueChange={(v) => setDraft(Number(v))}>
        <SelectTrigger aria-label="Farm day starts at" className="w-48">
          <SelectValue>{(v: string) => label(Number(v))}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {HOURS.map((h) => (
            <SelectItem key={h} value={String(h)}>
              {label(h)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {confirmDialog}
    </SettingForm>
  );
}

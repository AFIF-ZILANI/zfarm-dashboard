import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Loader2, Plus, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { DataTable, type Column } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ActorSelect } from "@/components/shared/actor-select";
import { useConfirm } from "@/components/shared/confirm-dialog";
import { useGetData, usePostData } from "@/lib/api";
import { formatDateTime, humanizeEnum } from "@/lib/utils";

type Device = {
  id: string;
  label: string;
  platform: string | null;
  last_seen_at: string | null;
  revoked_at: string | null;
  created_at: string;
  profile: { id: string; name: string };
};

type PairingCode = { code: string; expires_at: string };

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Devices are paired, never given a password: the pairing code is the only
 * credential and it is single-use. Every EXPO_PUBLIC_* value in the mobile app
 * is baked into its APK, so a shared secret was never an option. */
export function DevicesTab() {
  const [pairOpen, setPairOpen] = useState(false);
  const [profileId, setProfileId] = useState("");
  const [issued, setIssued] = useState<PairingCode | null>(null);
  const [copied, setCopied] = useState(false);
  const { confirm, confirmDialog } = useConfirm();

  const { data, isLoading, error: listError, refetch: refetchList } = useGetData<Device[]>("/devices", ["devices"]);
  const createCode = usePostData<PairingCode, { profile_id: string }>("/devices/pairing-codes", ["devices"]);
  const revoke = usePostData<Device, { id: string }>((v) => `/devices/${v.id}/revoke`, ["devices"]);

  const devices = data ?? [];
  const active = devices.filter((d) => !d.revoked_at).length;

  const onRevoke = async (d: Device) => {
    const ok = await confirm({
      title: `Revoke ${d.label}?`,
      description: `It stops sending sales right away. To use it again you'll have to pair it with a new code.`,
      confirmLabel: "Revoke",
      destructive: true,
    });
    if (!ok) return;
    revoke.mutate(
      { id: d.id },
      {
        onSuccess: () => toast.success(`${d.label} revoked`),
        onError: (error) =>
          toast.error(`Couldn't revoke ${d.label}`, {
            description: error.message,
          }),
      }
    );
  };

  const columns: Column<Device>[] = [
    {
      key: "label",
      header: "Device",
      render: (d) => (
        <div className="flex flex-col">
          <span className={d.revoked_at ? "text-muted-foreground" : "font-medium"}>{d.label}</span>
          {d.platform && <span className="text-xs text-muted-foreground">{humanizeEnum(d.platform)}</span>}
        </div>
      ),
      sortValue: (d) => d.label,
    },
    {
      key: "operator",
      header: "Records as",
      render: (d) => d.profile.name,
      sortValue: (d) => d.profile.name,
    },
    {
      key: "last_seen",
      header: "Last synced",
      render: (d) => (
        <span className="text-muted-foreground">{d.last_seen_at ? formatDateTime(d.last_seen_at) : "Never"}</span>
      ),
      sortValue: (d) => d.last_seen_at ?? "",
    },
    {
      key: "status",
      header: "Status",
      render: (d) =>
        d.revoked_at ? <StatusBadge tone="neutral" label="Revoked" /> : <StatusBadge tone="success" label="Active" />,
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (d) =>
        d.revoked_at ? null : (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
            disabled={revoke.isPending && revoke.variables?.id === d.id}
            onClick={() => void onRevoke(d)}
          >
            Revoke
          </Button>
        ),
    },
  ];

  const handleIssue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileId || createCode.isPending) return;
    createCode.mutate(
      { profile_id: profileId },
      {
        onSuccess: (code) => setIssued(code),
        onError: (error) =>
          toast.error("Couldn't create a pairing code", {
            description: error.message,
          }),
      }
    );
  };

  const copyCode = async () => {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the code and copy it by hand.");
    }
  };

  const closePairing = () => {
    setPairOpen(false);
    setIssued(null);
    setProfileId("");
    setCopied(false);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Paired phones</CardTitle>
        <CardDescription>
          {isLoading || listError
            ? " "
            : devices.length === 0
              ? "Phones running PoultryScale send their sales here once paired."
              : `${active} active${devices.length > active ? ` · ${devices.length - active} revoked` : ""}`}
        </CardDescription>
        <CardAction>
          <Button size="sm" onClick={() => setPairOpen(true)}>
            <Plus />
            Pair a device
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          rows={devices}
          rowKey={(d) => d.id}
          exportable={false}
          isLoading={isLoading}
          error={listError}
          onRetry={refetchList}
          noun="devices"
          empty={{
            icon: Smartphone,
            title: "No devices paired yet",
            description: "Pair a phone to let it send sales into FMS.",
            action: {
              label: "Pair a device",
              onClick: () => setPairOpen(true),
            },
          }}
        />
      </CardContent>

      <Dialog open={pairOpen} onOpenChange={(open) => (open ? setPairOpen(true) : closePairing())}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleIssue} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{issued ? "Enter this code on the phone" : "Pair a device"}</DialogTitle>
              <DialogDescription>
                {issued
                  ? `Type it into PoultryScale. It works once and expires at ${time(issued.expires_at)}.`
                  : "Every sale this phone sends will be recorded against the person you pick here."}
              </DialogDescription>
            </DialogHeader>

            {issued ? (
              <div className="flex items-center justify-center gap-3 rounded-lg border bg-muted/40 py-6">
                <span
                  className="select-all font-mono text-3xl tracking-[0.3em] tabular-nums"
                  aria-label={`Pairing code ${issued.code.split("").join(" ")}`}
                >
                  {issued.code}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copy code"
                  onClick={() => void copyCode()}
                >
                  {copied ? <Check className="text-success" /> : <Copy />}
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pair_profile">Records as</Label>
                <ActorSelect id="pair_profile" value={profileId} onChange={setProfileId} />
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant={issued ? "default" : "outline"} onClick={closePairing}>
                {issued ? "Done" : "Cancel"}
              </Button>
              {!issued && (
                <Button type="submit" disabled={!profileId || createCode.isPending}>
                  {createCode.isPending && <Loader2 className="animate-spin" />}
                  {createCode.isPending ? "Creating…" : "Create code"}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </Card>
  );
}

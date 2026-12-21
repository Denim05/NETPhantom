import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, KeyRound, ShieldAlert } from "lucide-react";
import { appConfig } from "@/config";
import { api, ApiError } from "@/lib/api-client";
import type { AgentEnrollResponse, AgentSummaryResponse } from "@/lib/types";
import { useUiStore } from "@/stores/ui-store";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField, Input } from "@/components/ui/input";

export function EnrollAgentDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const [agentName, setAgentName] = React.useState("");
  const [intervalSec, setIntervalSec] = React.useState("5");
  const [pingTargets, setPingTargets] = React.useState("1.1.1.1, 8.8.8.8");
  const [dnsDomains, setDnsDomains] = React.useState("example.com");
  const [referenceDns, setReferenceDns] = React.useState("1.1.1.1");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [enrolled, setEnrolled] = React.useState<AgentEnrollResponse | null>(null);
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<"token" | "cmd" | null>(null);

  const enrollMutation = useMutation({
    mutationFn: api.enrollAgent,
    onSuccess: (res) => {
      setEnrolled(res);
      setFormError(null);
      void qc.invalidateQueries({ queryKey: ["agents"] });
      void qc.invalidateQueries({ queryKey: ["devices"] });
      void qc.invalidateQueries({ queryKey: ["telemetry", "overview"] });
      pushToast({
        variant: "success",
        title: "Local agent enrolled",
        description: `Copy the one-time token for ${res.agent_name} now — it cannot be retrieved again.`,
      });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : "Enrollment failed.");
    },
  });

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setAgentName("");
      setIntervalSec("5");
      setPingTargets("1.1.1.1, 8.8.8.8");
      setDnsDomains("example.com");
      setReferenceDns("1.1.1.1");
      setFormError(null);
      setEnrolled(null);
      setAcknowledged(false);
      setCopiedKey(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = agentName.trim();
    if (trimmedName.length < 2) {
      setFormError("Agent name must be at least 2 characters.");
      return;
    }
    const parsedInterval = Number.parseInt(intervalSec, 10);
    if (Number.isNaN(parsedInterval) || parsedInterval < 2 || parsedInterval > 60) {
      setFormError("Probe interval must be between 2 and 60 seconds.");
      return;
    }
    const targets = pingTargets
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const domains = dnsDomains
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (targets.length === 0 || domains.length === 0) {
      setFormError("Provide at least one public ping target and one DNS domain.");
      return;
    }

    enrollMutation.mutate({
      agent_name: trimmedName,
      probe_config: {
        interval_seconds: parsedInterval,
        ping_targets: targets,
        dns_domains: domains,
        reference_dns: referenceDns.trim() || "1.1.1.1",
        probes_per_cycle: 5,
      },
    });
  };

  const copyValue = async (value: string, key: "token" | "cmd") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      pushToast({ variant: "warning", title: "Clipboard blocked", description: "Select and copy manually." });
    }
  };

  const startCommand = enrolled
    ? `$env:NETPHANTOM_SERVER_URL="${appConfig.apiBaseUrl}"; $env:NETPHANTOM_AGENT_ID="${enrolled.agent_id}"; $env:NETPHANTOM_AGENT_TOKEN="${enrolled.one_time_token}"; python -m netphantom_agent`
    : "";

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent size="md">
        {!enrolled ? (
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>Enroll Local Windows Agent</DialogTitle>
              <DialogDescription>
                Generate a scoped, SHA-256 hashed Bearer credential for a read-only local agent.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              {formError && (
                <div role="alert" className="rounded-[var(--radius-md)] border border-[#ef4444]/60 bg-[#341319] px-3 py-2 text-[12.5px] text-[#fca5a5]">
                  {formError}
                </div>
              )}

              <FormField
                id="enroll-agent-name"
                label="Agent Display Name"
                hint="Example: DevLaptop-Win11 or LabWorkstation-02"
                required
              >
                <Input
                  id="enroll-agent-name"
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="DevLaptop-Win11"
                  maxLength={120}
                  autoFocus
                />
              </FormField>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField id="enroll-interval" label="Probe Interval (2–60s)" required>
                  <Input
                    id="enroll-interval"
                    mono
                    unit="sec"
                    type="number"
                    min={2}
                    max={60}
                    value={intervalSec}
                    onChange={(e) => setIntervalSec(e.target.value)}
                  />
                </FormField>
                <FormField id="enroll-ref-dns" label="Reference DNS Resolver" required>
                  <Input
                    id="enroll-ref-dns"
                    mono
                    value={referenceDns}
                    onChange={(e) => setReferenceDns(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField
                id="enroll-targets"
                label="Public Ping Targets (comma-separated)"
                hint="Private RFC1918 and cloud metadata IPs are rejected server-side (SSRF protection)."
              >
                <Input
                  id="enroll-targets"
                  mono
                  value={pingTargets}
                  onChange={(e) => setPingTargets(e.target.value)}
                />
              </FormField>

              <FormField id="enroll-dns" label="DNS Verification Domains (comma-separated)">
                <Input
                  id="enroll-dns"
                  mono
                  value={dnsDomains}
                  onChange={(e) => setDnsDomains(e.target.value)}
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" onClick={() => handleClose(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={enrollMutation.isPending}>
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Generate One-Time Token
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>One-Time Agent Token Issued</DialogTitle>
              <DialogDescription>
                Agent <span className="font-medium text-[var(--text-primary)]">{enrolled.agent_name}</span> registered in{" "}
                <span className="font-mono-tech">PENDING</span> status.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[#d97706]/70 bg-[#2d210b] p-3 text-[12.5px] text-[#fcd34d]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{enrolled.warning}</span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                  <span>One-Time Bearer Token</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void copyValue(enrolled.one_time_token, "token")}
                  >
                    {copiedKey === "token" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#34d399]" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy Token
                      </>
                    )}
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-inset)] p-3 font-mono-tech text-[12px] text-[#6ee7b7]">
                  {enrolled.one_time_token}
                </pre>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                  <span>Windows PowerShell Launch Template (Phase 4 Agent)</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void copyValue(startCommand, "cmd")}
                  >
                    {copiedKey === "cmd" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#34d399]" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy Command
                      </>
                    )}
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3 font-mono-tech text-[11.5px] text-[var(--text-secondary)]">
                  {startCommand}
                </pre>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-[12.5px] text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                  className="h-4 w-4 accent-[#2563eb]"
                />
                <span>I have stored this one-time token securely and understand it cannot be shown again.</span>
              </label>
            </DialogBody>
            <DialogFooter>
              <Button disabled={!acknowledged} onClick={() => handleClose(false)}>
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RevokeAgentDialog({
  agent,
  onOpenChange,
}: {
  agent: AgentSummaryResponse | null;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const revokeMutation = useMutation({
    mutationFn: (agentId: string) => api.revokeAgent(agentId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["agents"] });
      void qc.invalidateQueries({ queryKey: ["devices"] });
      void qc.invalidateQueries({ queryKey: ["telemetry", "overview"] });
      pushToast({
        variant: "warning",
        title: "Agent token revoked",
        description: agent ? `${agent.agent_name} will immediately receive HTTP 401.` : undefined,
      });
      onOpenChange(false);
    },
    onError: (err) => {
      pushToast({
        variant: "error",
        title: "Revocation failed",
        description: err instanceof ApiError ? err.message : "Could not revoke agent token.",
      });
    },
  });

  return (
    <Dialog open={Boolean(agent)} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#fca5a5]">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            Revoke Agent Token
          </DialogTitle>
          <DialogDescription>
            This action is immediate and irreversible. An audit log record will be written.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3 text-[13px] text-[var(--text-secondary)]">
          <p>
            Revoking{" "}
            <span className="font-semibold text-[var(--text-primary)]">{agent?.agent_name}</span>{" "}
            (<span className="font-mono-tech text-[12px]">{agent?.token_prefix}…</span>) will immediately
            invalidate its SHA-256 token hash. Any running local agent using this credential will fail
            authentication with HTTP <span className="font-mono-tech">401</span>.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={revokeMutation.isPending}
            onClick={() => agent && revokeMutation.mutate(agent.agent_id)}
          >
            Revoke Token Permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

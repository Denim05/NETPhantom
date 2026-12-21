import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  FlaskConical,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { useDemoSessionMutation, useLoginMutation } from "@/hooks/use-auth";
import { NetPhantomLogo } from "@/components/brand/NetPhantomLogo";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PanelBody } from "@/components/ui/card";
import { FormField, Input, PasswordInput } from "@/components/ui/input";
import { SpotlightCard } from "@/components/ui/spotlight-card";

export function LoginPage() {
  const loginMutation = useLoginMutation();
  const demoMutation = useDemoSessionMutation();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [clientError, setClientError] = React.useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: ["health", "live"],
    queryFn: api.healthLive,
    retry: 1,
    staleTime: 30_000,
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setClientError("Enter both your operator email and password.");
      return;
    }
    try {
      await loginMutation.mutateAsync({ email: trimmedEmail, password });
    } catch {
      // Handled via loginMutation.error
    }
  };

  const handleDemoEntry = async () => {
    try {
      await demoMutation.mutateAsync();
    } catch {
      // Handled via demoMutation.error
    }
  };

  const loginServerError =
    loginMutation.error instanceof ApiError ? loginMutation.error.message : null;
  const demoServerError =
    demoMutation.error instanceof ApiError ? demoMutation.error.message : null;

  return (
    <main
      id="main-content"
      className="bg-ambient-field flex min-h-screen flex-col justify-between px-4 py-8 sm:px-6 lg:py-12"
    >
      <div className="mx-auto w-full max-w-[960px]">
        {/* Top Brand & Live Platform Status Bar */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <NetPhantomLogo />
            <span className="hidden sm:inline text-[12.5px] text-[var(--text-muted)]">
              See What Your Network Hides.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {healthQuery.data ? (
              <>
                <Badge variant="success" size="sm">
                  API Online · {healthQuery.data.version}
                </Badge>
                <Badge variant="info" size="sm">
                  {healthQuery.data.realtime_transport_mode === "websocket"
                    ? "WS / HTTP Sync"
                    : "HTTP Polling"}
                </Badge>
              </>
            ) : healthQuery.isError ? (
              <Badge variant="warning" size="sm">
                API Offline (Start Backend :8000)
              </Badge>
            ) : (
              <Badge variant="neutral" size="sm">
                Checking API…
              </Badge>
            )}
          </div>
        </header>

        {/* Hero Heading */}
        <section className="mb-7 max-w-[680px]">
          <h1 className="font-display text-[26px] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[30px]">
            Evidence-First Network Monitoring, Simulation &amp; Root Cause Analysis
          </h1>
          <p className="mt-2 text-[14px] leading-[1.5] text-[var(--text-secondary)]">
            Sign in with operator credentials to enroll read-only local Windows monitoring agents,
            or launch an isolated one-click Demo Sandbox session to inspect NetPhantom&apos;s
            simulated workspace and diagnostic architecture.
          </p>
        </section>

        {/* Two-Column Entry Gate: Operator Login + 1-Click Demo Sandbox (DEC-003, UX-DEC-04/05) */}
        <div className="grid gap-5 md:grid-cols-12">
          {/* Operator Authentication Card (Glass Level 2 + Native Spotlight) */}
          <SpotlightCard
            className="md:col-span-7"
            surface="glass-l2"
            provenanceRail="real"
            spotTone="emerald"
          >
            <PanelBody className="p-5 sm:p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <ProvenanceBadge source="REAL_AGENT" size="sm" />
                <Badge variant="neutral" size="xs">
                  OPERATOR ACCESS
                </Badge>
              </div>

              <div className="mb-4">
                <h2 className="type-section-title text-[var(--text-primary)]">
                  Operator Sign In
                </h2>
                <p className="mt-1 text-[13px] leading-[1.45] text-[var(--text-secondary)]">
                  Full access to real local agent enrollment, Device Center, and Settings.
                </p>
              </div>

              {(clientError || loginServerError) && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2 rounded-[var(--radius-md)] border border-[#ef4444]/60 bg-[#341319] px-3 py-2.5 text-[12.5px] text-[#fca5a5]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{clientError ?? loginServerError}</span>
                </div>
              )}

              <form onSubmit={(e) => void handleLogin(e)} className="space-y-4" noValidate>
                <FormField id="login-email" label="Operator Email" required>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@example.local"
                    invalid={Boolean(clientError && !email.trim())}
                  />
                </FormField>

                <FormField id="login-password" label="Password" required>
                  <PasswordInput
                    id="login-password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter operator password"
                    invalid={Boolean(clientError && !password)}
                  />
                </FormField>

                <Button
                  type="submit"
                  size="lg"
                  loading={loginMutation.isPending}
                  className="w-full"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Sign In as Operator
                </Button>
              </form>

              <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-[11.5px] text-[var(--text-secondary)]">
                Sessions use HttpOnly cookies backed by OWASP Argon2id password verification.
                NetPhantom is strictly read-only and never alters host network configurations.
              </p>
            </PanelBody>
          </SpotlightCard>

          {/* 1-Click Demo Sandbox Entry Card (DEC-003, Glass Level 2 + Native Spotlight) */}
          <SpotlightCard
            className="md:col-span-5 flex flex-col justify-between"
            surface="glass-l2"
            provenanceRail="demo"
            spotTone="amber"
          >
            <PanelBody className="flex flex-1 flex-col justify-between p-5 sm:p-6">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <ProvenanceBadge source="DEMO_SANDBOX" size="sm" />
                  <ProvenanceBadge source="SIMULATED_ENGINE" size="xs" />
                </div>

                <h2 className="type-section-title text-[var(--text-primary)]">
                  Explore Demo Sandbox
                </h2>
                <p className="mt-1.5 text-[13px] leading-[1.45] text-[var(--text-secondary)]">
                  No credentials required. Launch a scoped guest reviewer session to inspect
                  NetPhantom&apos;s interface, virtual device inventory, and diagnostic workbenches.
                </p>

                {demoServerError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] border border-[#ef4444]/60 bg-[#341319] px-3 py-2.5 text-[12.5px] text-[#fca5a5]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{demoServerError}</span>
                  </div>
                )}

                <ul className="mt-4 space-y-2.5 text-[12.5px] text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2">
                    <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
                    <span>All virtual workspaces remain explicitly tagged <strong className="text-[#c4b5fd]">SIMULATED</strong>.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6ee7b7]" aria-hidden="true" />
                    <span>Real agent enrollment, tokens, and settings mutations are strictly blocked (<span className="font-mono-tech">HTTP 403</span>).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60a5fa]" aria-hidden="true" />
                    <span>Honest empty &amp; offline states — zero fabricated live metrics.</span>
                  </li>
                </ul>
              </div>

              <div className="mt-6">
                <Button
                  variant="violet-action"
                  size="lg"
                  loading={demoMutation.isPending}
                  onClick={() => void handleDemoEntry()}
                  className="w-full"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Enter Demo Sandbox
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <p className="mt-2.5 text-center font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  60-minute ephemeral guest session · POST /api/v1/auth/demo-session
                </p>
              </div>
            </PanelBody>
          </SpotlightCard>
        </div>
      </div>

      <footer className="mx-auto mt-10 flex w-full max-w-[960px] flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4 text-[11.5px] text-[var(--text-muted)]">
        <span>NetPhantom · Phase 3 Foundation Shell</span>
        <span className="font-mono-tech">
          Real vs. Simulated Provenance Strictly Isolated
        </span>
      </footer>
    </main>
  );
}

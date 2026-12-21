import * as React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuthSession } from "@/hooks/use-auth";
import { NetPhantomLogo } from "@/components/brand/NetPhantomLogo";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { LocalMonitorPage } from "@/pages/LocalMonitorPage";
import { DeviceCenterPage } from "@/pages/DeviceCenterPage";
import { PhantomSimPage } from "@/pages/PhantomSimPage";
import { PhantomTracePage } from "@/pages/PhantomTracePage";
import { PhantomDetectPage } from "@/pages/PhantomDetectPage";
import { PhantomAIPage } from "@/pages/PhantomAIPage";
import { DiagnosticHistoryPage } from "@/pages/DiagnosticHistoryPage";
import { AnalyticsReportsPage } from "@/pages/AnalyticsReportsPage";
import { SettingsPage } from "@/pages/SettingsPage";

const LazyDesignLabPage = React.lazy(() => import("@/pages/DesignLabPage"));

function SessionBootScreen() {
  return (
    <main
      id="main-content"
      className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-app)] px-4"
      aria-busy="true"
      aria-label="Restoring NetPhantom session"
    >
      <NetPhantomLogo />
      <p className="mt-3 font-mono-tech text-[12px] text-[var(--text-muted)]">
        Verifying session…
      </p>
    </main>
  );
}

export function App() {
  const { data: session, isLoading } = useAuthSession();

  if (isLoading) {
    return <SessionBootScreen />;
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={session ? <Navigate to="/" replace /> : <LoginPage />}
      />

      <Route
        element={session ? <AppShell session={session} /> : <Navigate to="/login" replace />}
      >
        <Route path="/" element={<OverviewPage />} />
        <Route path="/local-monitor" element={<LocalMonitorPage />} />
        <Route path="/devices" element={<DeviceCenterPage />} />
        <Route path="/sim" element={<PhantomSimPage />} />
        <Route path="/trace" element={<PhantomTracePage />} />
        <Route path="/detect" element={<PhantomDetectPage />} />
        <Route path="/ai" element={<PhantomAIPage />} />
        <Route path="/history" element={<DiagnosticHistoryPage />} />
        <Route path="/analytics" element={<AnalyticsReportsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route
          path="/design-lab"
          element={
            <React.Suspense
              fallback={
                <div className="p-6 font-mono-tech text-[12px] text-[var(--text-muted)]">
                  Loading Visual Concept Lab…
                </div>
              }
            >
              <LazyDesignLabPage />
            </React.Suspense>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to={session ? "/" : "/login"} replace />} />
    </Routes>
  );
}

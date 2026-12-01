// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TimelineAssistant } from "@/components/TimelineAssistant";
import { createEmptyDraft } from "@/lib/appcc-data";
import { createDefaultSchedule } from "@/lib/kitchen-schedule";
import type { NotificationsSummary } from "@/lib/reminders-engine";

const SAMPLE_NOTIFICATIONS: NotificationsSummary = {
  urgentAlerts: [
    {
      id: "alert-1",
      title: "Revisar cámaras de mañana",
      detail: "Control pendiente",
      priority: "warning",
      badge: "Aviso",
      actionLabel: "Revisar",
      actionTarget: "manana",
    },
  ],
  manualReminders: [],
  undoneManualCount: 0,
  suggestions: [],
  periodicSummary: {
    tasks: [],
    overdueCount: 0,
    dueCount: 0,
    upcomingCount: 0,
    actionableCount: 0,
  },
  criticalCount: 0,
  attentionCount: 1,
  totalCount: 1,
  hasOutOfRange: false,
  badgeTone: "warning",
};

describe("TimelineAssistant zero-JS CSS sticky progress & alerts layout", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("separates scroll-away turn summary from CSS sticky progress/tabs + alerts bar and scrolls smoothly to top on actions", () => {
    const scrollSpy = vi.fn();
    Object.defineProperty(window, "scrollTo", {
      value: scrollSpy,
      writable: true,
      configurable: true,
    });

    const noop = () => {};
    render(
      <TimelineAssistant
        draft={createEmptyDraft("2026-12-01")}
        todayKey="2026-12-01"
        nowMinutes={9 * 60}
        fechaTexto="Martes, 1 de diciembre"
        userIdentity="Norman (admin@cocina.es)"
        schedule={createDefaultSchedule()}
        progress={{ completed: 0, total: 10, percent: 0 }}
        outOfRange={[]}
        ordersSummary={{ completed: 0, total: 1 }}
        todayShiftRecords={{}}
        onTempChange={noop}
        onToggleSign={noop}
        onCheckToggle={noop}
        onOrderToggle={noop}
        onQualityChange={noop}
        onBuffetOpeningChange={noop}
        onFryersChange={noop}
        onFryerLimitChange={noop}
        onJarsChange={noop}
        onShowCookingChange={noop}
        onMarkShowCookingDoneToday={noop}
        onMarkPeriodicDone={noop}
        onSetPeriodicLastDone={noop}
        notificationsSummary={SAMPLE_NOTIFICATIONS}
        onOpenNotifications={noop}
        onOpenIncidentModal={noop}
        onGoToZone={noop}
        onGoToControl={noop}
      />,
    );

    const summaryCard = screen.getByRole("region", { name: "Resumen del turno" });
    const stickyBar = screen.getByTestId("timeline-sticky-bar");
    const progressBar = screen.getByRole("region", { name: "Progreso y control de turno" });
    const alertsBar = screen.getByTestId("timeline-alerts-bar");
    const tasksList = screen.getByTestId("timeline-tasks-list");
    const shiftTablist = screen.getByRole("tablist", { name: "Bloques horarios del turno" });

    // Summary scrolls away naturally; compact progress + tabs + alerts stay pinned via CSS sticky
    expect(stickyBar.className).toContain("sticky");
    expect(stickyBar.className).toContain("top-14");
    expect(stickyBar.contains(summaryCard)).toBe(false);
    expect(stickyBar.contains(progressBar)).toBe(true);
    expect(stickyBar.contains(shiftTablist)).toBe(true);
    expect(stickyBar.contains(alertsBar)).toBe(true);
    expect(tasksList.contains(stickyBar)).toBe(false);

    // Clicking the compact counter smoothly returns to the top summary
    fireEvent.click(screen.getByRole("button", { name: "Volver al resumen del turno" }));
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });

    // Switching shift resets window scroll to top
    const tabs = screen.getAllByRole("tab");
    fireEvent.click(tabs[1]!);
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0 });
  });
});

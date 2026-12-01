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

describe("TimelineAssistant fixed collapsible progress & alerts layout", () => {
  afterEach(() => {
    cleanup();
  });

  it("keeps progress & alerts bar fixed outside tasks scroll, collapses progress on scroll down, and restores on expand or shift change", () => {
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

    const fixedHeaderCard = screen.getByRole("region", { name: "Progreso y control de turno" });
    const alertsBar = screen.getByTestId("timeline-alerts-bar");
    const tasksScroll = screen.getByTestId("timeline-tasks-scroll");
    const shiftTablist = screen.getByRole("tablist", { name: "Bloques horarios del turno" });

    expect(fixedHeaderCard.getAttribute("data-compact")).toBe("false");
    expect(fixedHeaderCard.contains(shiftTablist)).toBe(true);
    expect(tasksScroll.contains(fixedHeaderCard)).toBe(false);
    expect(tasksScroll.contains(alertsBar)).toBe(false);
    expect(tasksScroll.className).toContain("overflow-y-auto");
    expect(tasksScroll.className).toContain("flex-1");
    expect(tasksScroll.className).toContain("min-h-0");

    const scrollSpy = vi.fn();
    tasksScroll.scrollTo = scrollSpy;

    // Wait past initial 260ms lock before scrolling
    vi.useFakeTimers();
    vi.advanceTimersByTime(350);

    Object.defineProperty(tasksScroll, "scrollTop", { value: 120, writable: true, configurable: true });
    fireEvent.scroll(tasksScroll);

    expect(fixedHeaderCard.getAttribute("data-compact")).toBe("true");
    expect(fixedHeaderCard.contains(screen.getByRole("tablist", { name: "Bloques horarios del turno" }))).toBe(true);

    // Expanding manually restores full header and scrolls back to top
    const expandBtn = screen.getByRole("button", { name: "Expandir resumen del turno" });
    fireEvent.click(expandBtn);
    expect(fixedHeaderCard.getAttribute("data-compact")).toBe("false");
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });

    // Switching shift tab resets scroll and keeps card expanded
    vi.advanceTimersByTime(350);
    Object.defineProperty(tasksScroll, "scrollTop", { value: 120, writable: true, configurable: true });
    fireEvent.scroll(tasksScroll);
    expect(fixedHeaderCard.getAttribute("data-compact")).toBe("true");

    const tabs = screen.getAllByRole("tab");
    fireEvent.click(tabs[1]!);
    expect(fixedHeaderCard.getAttribute("data-compact")).toBe("false");
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0 });

    vi.useRealTimers();
  });
});

import { Check, ChevronDown, Clock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getGroupItemKey, type ChecklistGroup } from "@/lib/appcc-data";
import { getGroupProgress } from "@/lib/timeline-blocks";

interface AppccChecklistAccordionProps {
  group: ChecklistGroup;
  checks: Record<string, boolean>;
  onCheckToggle: (key: string, checked: boolean) => void;
  defaultOpen?: boolean;
  autoCollapseOnComplete?: boolean;
  isOpen?: boolean;
  onToggleOpen?: () => void;
  timeBadge?: string | undefined;
}

export function AppccChecklistAccordion({
  group,
  checks,
  onCheckToggle,
  defaultOpen,
  autoCollapseOnComplete = true,
  isOpen,
  onToggleOpen,
  timeBadge,
}: AppccChecklistAccordionProps) {
  const { completed, total, isComplete } = getGroupProgress(group, checks);
  const effectiveTimeBadge = group.scheduledTime || timeBadge;
  const isControlled = isOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState<boolean>(() => defaultOpen ?? !isComplete);
  const resolvedOpen = isControlled ? isOpen : internalOpen;
  const prevCompleteRef = useRef(isComplete);

  useEffect(() => {
    if (!isControlled && autoCollapseOnComplete && !prevCompleteRef.current && isComplete) {
      setInternalOpen(false);
    }
    prevCompleteRef.current = isComplete;
  }, [autoCollapseOnComplete, isComplete, isControlled]);

  return (
    <section
      className={`overflow-hidden rounded-[22px] transition-all duration-200 ${
        isComplete
          ? "bg-primary text-primary-foreground shadow-[0_12px_28px_-10px_rgba(16,185,129,0.5)]"
          : "border border-border/80 bg-card text-foreground shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)]"
      }`}
    >
      <button
        type="button"
        aria-expanded={resolvedOpen}
        onClick={() => {
          if (isControlled) {
            onToggleOpen?.();
          } else {
            setInternalOpen((open) => !open);
          }
        }}
        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left"
      >
        <div className="flex min-w-0 items-center gap-3.5">
          {isComplete ? (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-2xs">
              <Check className="size-5 stroke-[2.75]" />
            </span>
          ) : (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-[11px] font-bold text-muted-foreground">
              {effectiveTimeBadge || `${total - completed}`}
            </span>
          )}
          <div className="min-w-0">
            <h3
              className={`truncate text-[15px] font-bold tracking-tight ${
                isComplete ? "text-white" : "text-foreground"
              }`}
            >
              {group.title}
            </h3>
            <p
              className={`mt-0.5 text-xs font-medium ${
                isComplete ? "text-white/85" : "text-muted-foreground"
              }`}
            >
              {completed} de {total} controles
            </p>
          </div>
        </div>

        <ChevronDown
          className={`size-5 shrink-0 transition-transform duration-200 ${
            isComplete ? "text-white/90" : "text-muted-foreground"
          } ${resolvedOpen ? "rotate-180" : ""}`}
        />
      </button>

      {resolvedOpen && (
        <div
          className={
            isComplete
              ? "mx-2.5 mb-2.5 rounded-2xl bg-card p-3 text-foreground"
              : "border-t border-border/60 px-3.5 pb-4 pt-3"
          }
        >
          <div className="space-y-2.5">
            {group.items.map((itemText, idx) => {
              const key = getGroupItemKey(group, idx);
              const checked = Boolean(checks[key]);
              const itemTime = group.itemTimes?.[idx];
              return (
                <label
                  key={key}
                  className={`flex cursor-pointer items-center gap-3.5 rounded-2xl border px-3.5 py-3.5 select-none transition-all ${
                    checked
                      ? "border-primary/25 bg-status-ok-bg/75"
                      : "border-border/90 bg-card hover:border-primary/40"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => onCheckToggle(key, e.target.checked)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full transition-colors ${
                      checked
                        ? "bg-primary text-white"
                        : "border-2 border-muted-foreground/35 bg-card"
                    }`}
                  >
                    {checked && <Check className="size-3.5 stroke-[3]" />}
                  </span>
                  <span
                    className={`flex-1 text-sm font-medium leading-snug ${
                      checked ? "text-foreground/65 line-through" : "text-foreground"
                    }`}
                  >
                    {itemText}
                  </span>
                  {itemTime && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
                      <Clock className="size-3" />
                      {itemTime}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

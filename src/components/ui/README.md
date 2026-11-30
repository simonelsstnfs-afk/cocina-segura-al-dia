# UI Primitives (`src/components/ui`)

## Overview
Reusable shadcn/ui and Radix UI primitive components styled with Tailwind CSS (`@/lib/utils` `cn` helper) and `class-variance-authority` (`cva`) variants. Only the active primitives used by the application are retained here (`button.tsx` and `dialog.tsx`).

## Interface
- `button.tsx`: `Button`, `buttonVariants`, `ButtonProps`
- `dialog.tsx`: `Dialog`, `DialogPortal`, `DialogOverlay`, `DialogTrigger`, `DialogClose`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`

## Invariants
- Presentational primitives remain domain-agnostic and do not import application state or business rules from `@/lib/appcc-*` or `@/lib/kitchen-*`.

## Side Effects
- None (React component definitions only).

## Verification
- Run: `npm.cmd test`

# EGM Drift Report — 2026-11-28

## README.md
No drift detected.

## drizzle/README.md
No drift detected.

## drizzle/migrations/README.md
No drift detected.

## src/README.md
No drift detected.

## src/components/README.md
No drift detected.

## src/components/ui/README.md
No drift detected.

## src/hooks/README.md
No drift detected.

## src/integrations/README.md
No drift detected.

## src/integrations/lovable/README.md
No drift detected.

## src/integrations/supabase/README.md
No drift detected.

## src/lib/README.md
No drift detected.

## src/routes/README.md
- `[__root.tsx:RootComponent]` Side Effects states that `supabase.auth.onAuthStateChange` invalidates both `router` and `queryClient` on `SIGNED_IN`, `SIGNED_OUT`, and `USER_UPDATED`, whereas `src/routes/__root.tsx` skips `queryClient.invalidateQueries()` when `event === "SIGNED_OUT"` (only `router.invalidate()` runs on `SIGNED_OUT`).
- `[auth.tsx:AuthPage]` Side Effects omits `sonner` toast notifications (`toast.error`) and navigation to `"/"` on active session / sign-in / sign-up completion.
- `[reset-password.tsx:ResetPasswordPage]` Side Effects omits navigation to `"/"` (`navigate({ to: "/", replace: true })`) after `supabase.auth.updateUser` succeeds.

## src/routes/_authenticated/README.md
No drift detected.

# Routes

## Overview
TanStack Start uses **file-based routing**. Every `.tsx` file in this directory
defines a route. Do **not** create `src/pages/`, `src/routes/_app/index.tsx`, or
`app/layout.tsx` — those are Next.js / Remix conventions. The only root layout
is `src/routes/__root.tsx`.

`routeTree.gen.ts` is auto-generated. Don't edit it by hand.

## Interface
- `Route` (`__root.tsx:Route`): Root route created with `createRootRouteWithContext<{ queryClient: QueryClient }>()` providing `RootShell`, `RootComponent` (`QueryClientProvider`, `<Outlet />`, `<Toaster />`), `NotFoundComponent`, and `ErrorComponent`.
- `Route` (`auth.tsx:Route`): Public route for `"/auth"` validating optional `?codigo=` search parameter and rendering `AuthPage` (email/password sign-in, invite-gated sign-up via `/api/auth/config`, and admin-recovery guidance).
- `Route` (`reset-password.tsx:Route`): Authenticated route for `"/reset-password"` rendering `ResetPasswordPage` for mandatory temporary-password updates or voluntary password changes (with current password verification).
- [Authenticated Routes](./_authenticated/README.md): Auth-gated layout and main shared APPCC workspace (`/_authenticated/`).

## Invariants
- `[__root.tsx:RootComponent]` Must preserve `<Outlet />` inside `QueryClientProvider` so all child routes render.
- `[auth.tsx:Route.validateSearch]` Normalizes the `codigo` search parameter to an uppercase trimmed string or omits it when empty.
- `[auth.tsx:AuthPage]` Redirects to `"/reset-password"` if `user.mustChangePassword` is true, or `"/"` otherwise; allows legacy sign-in passwords while enforcing `authConfig.minPasswordLength` (default 10) and invite code (when `requiresInviteCode` is true) on sign-up.
- `[reset-password.tsx:ResetPasswordPage]` Enforces a minimum 10-character password, current password when `user.mustChangePassword` is false, and confirmation match before calling `changeOwnPassword`.
- `routeTree.gen.ts` must never be edited manually.

## Side Effects
- `[__root.tsx:RootComponent]` Listens to `AUTH_CHANGE_EVENT` (`appcc-auth-changed`) to invalidate `router` and `queryClient`, and registers `/sw.js` Service Worker outside test runs.
- `[auth.tsx:AuthPage]` Stores `codigo` in `window.sessionStorage` (`appcc_pending_invite`), calls `/api/auth/login` or `/api/auth/register` via `auth-client.ts`, and navigates cleanly.
- `[reset-password.tsx:ResetPasswordPage]` Calls `/api/auth/change-password`, displays `sonner` toast notifications, and navigates to `"/"`.

## Verification
- Run: `npm.cmd test`

# Routes

## Overview
TanStack Start uses **file-based routing**. Every `.tsx` file in this directory
defines a route. Do **not** create `src/pages/`, `src/routes/_app/index.tsx`, or
`app/layout.tsx` — those are Next.js / Remix conventions. The only root layout
is `src/routes/__root.tsx`.

`routeTree.gen.ts` is auto-generated. Don't edit it by hand.

## Conventions

| File | URL |
| --- | --- |
| `index.tsx` | `/` |
| `about.tsx` | `/about` |
| `users/index.tsx` | `/users` |
| `users/$id.tsx` | `/users/:id` (dynamic — bare `$`, no curly braces) |
| `posts/{-$category}.tsx` | `/posts/:category?` (optional segment) |
| `files/$.tsx` | `/files/*` (splat — read via `_splat` param, never `*`) |
| `_layout.tsx` | layout route (renders children via `<Outlet />`) |
| `__root.tsx` | app shell — wraps every page; preserve `<Outlet />` |

## Interface
- `Route` (`__root.tsx:Route`): Root route created with `createRootRouteWithContext<{ queryClient: QueryClient }>()` providing `RootShell`, `RootComponent` (`QueryClientProvider`, `<Outlet />`, `<Toaster />`), `NotFoundComponent`, and `ErrorComponent`.
- `Route` (`auth.tsx:Route`): Public route for `"/auth"` validating optional `?codigo=` search parameter and rendering `AuthPage` (Google/Lovable OAuth, email sign-in/sign-up, and password reset).
- `Route` (`reset-password.tsx:Route`): Route for `"/reset-password"` rendering `ResetPasswordPage` to update the authenticated user's password.
- [Authenticated Routes](./_authenticated/README.md): Auth-gated layout and main shared APPCC workspace (`/_authenticated/`).

## Invariants
- `[__root.tsx:RootComponent]` Must preserve `<Outlet />` inside `QueryClientProvider` so all child routes render.
- `[auth.tsx:Route.validateSearch]` Normalizes the `codigo` search parameter to an uppercase trimmed string or omits it when empty.
- `[auth.tsx:AuthPage]` Redirects to `"/"` when `supabase.auth.getUser()` returns an active user; enforces a minimum 6-character password for email sign-in and sign-up.
- `[reset-password.tsx:ResetPasswordPage]` Enforces a minimum 6-character password before calling `supabase.auth.updateUser({ password })`.
- `routeTree.gen.ts` must never be edited manually.

## Side Effects
- `[__root.tsx:RootComponent]` Subscribes to `supabase.auth.onAuthStateChange` to invalidate `router` on `SIGNED_IN`, `SIGNED_OUT`, and `USER_UPDATED`, and invalidates `queryClient` on `SIGNED_IN` and `USER_UPDATED` (skipping `queryClient.invalidateQueries()` on `SIGNED_OUT`); registers `/sw.js` Service Worker outside test runs.
- `[__root.tsx:ErrorComponent]` Reports uncaught route errors via `reportLovableError(error, { boundary: "tanstack_root_error_component" })` and logs to `console.error`.
- `[auth.tsx:AuthPage]` Stores `codigo` in `window.sessionStorage` (`appcc_pending_invite`), displays `sonner` toast error notifications (`toast.error`), calls `lovable.auth.signInWithOAuth` and `supabase.auth` (`getUser`, `signInWithPassword`, `signUp`, `resetPasswordForEmail`), supports one-tap local demo role login when `isLocalDevMode()` is enabled, and navigates to `"/"` on active session, sign-in, or sign-up completion.
- `[reset-password.tsx:ResetPasswordPage]` Calls `supabase.auth.updateUser({ password })`, displays `sonner` toast notifications, and navigates to `"/"` (`navigate({ to: "/", replace: true })`) on success.

## Verification
- Run: `npm test`

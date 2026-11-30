import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { fetchCurrentUser } from "@/lib/auth-client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { user, fromCache } = await fetchCurrentUser();
    if (!user) {
      throw redirect({ to: "/auth" });
    }
    if (!fromCache && user.mustChangePassword) {
      throw redirect({ to: "/reset-password" });
    }
    return { user };
  },
  component: () => <Outlet />,
});

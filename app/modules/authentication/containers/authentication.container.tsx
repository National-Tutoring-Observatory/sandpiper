import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { SkipLink } from "@/components/ui/skipLink";
import { LoaderPinwheel } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, useMatch } from "react-router";
import AppSidebar from "~/modules/app/components/appSidebar";
import { AuthenticationContext } from "~/modules/authentication/authentication.context";
import useCache from "~/modules/cache/hooks/useCache";
import { connectSockets } from "~/modules/sockets/sockets";
import MaintenanceBanner from "~/modules/systemSettings/components/maintenanceBanner";
import type { User } from "~/modules/users/users.types";
import Splash from "../components/splash";

export default function AuthenticationContainer({
  children,
}: {
  children: ReactNode;
}) {
  const authenticationCache = useCache({ api: "/api/authentication" });
  const isHomeRoute = useMatch("/");
  const isInviteRoute = useMatch("/invite/:id");
  const isJoinRoute = useMatch("/join/:slug");
  const isSignupRoute = useMatch("/signup");
  const isOnboardingRoute = useMatch("/onboarding");
  const isPrivacyRoute = useMatch("/privacy");
  const lastFetchRef = useRef<number>(0);
  const MIN_FETCH_INTERVAL = 1 * 60 * 1000;
  const prevAuthRef = useRef<User | null>(null);
  const location = useLocation();
  const isFetching = authenticationCache.isPending;
  const authentication: User | null = authenticationCache.data ?? null;

  useEffect(() => {
    if (authenticationCache.isPending || authenticationCache.isFetching) return;

    if (authentication) {
      prevAuthRef.current = authentication;
      connectSockets();
    } else if (prevAuthRef.current) {
      window.location.reload();
    }
  }, [authenticationCache.isFetching]);

  // reload authentication on client-side navigation so the server
  // updates `lastActivity` and keeps the session alive while browsing.
  // Rate-limit requests to avoid excessive backend calls
  useEffect(() => {
    if (authenticationCache.isPending) return;
    const now = Date.now();
    if (now - (lastFetchRef.current || 0) > MIN_FETCH_INTERVAL) {
      lastFetchRef.current = now;
      authenticationCache.fetch();
    }
  }, [location.pathname]);

  if (
    isInviteRoute ||
    isJoinRoute ||
    isSignupRoute ||
    isOnboardingRoute ||
    isPrivacyRoute
  ) {
    return <Outlet />;
  }

  if (isFetching) {
    return (
      <div className="flex h-screen w-screen items-center justify-center">
        <LoaderPinwheel className="animate-spin" />
      </div>
    );
  }

  if (!authentication) {
    return isHomeRoute ? <Splash /> : <Navigate to="/signup" replace />;
  }

  return (
    <AuthenticationContext value={authentication}>
      <MaintenanceBanner />
      <SidebarProvider defaultOpen={true}>
        <SkipLink href="#main-content" className="focus:top-4 focus:left-4">
          Skip to main content
        </SkipLink>
        <AppSidebar />
        <SidebarInset
          id="main-content"
          tabIndex={-1}
          aria-label="Main content"
          className="focus-visible:outline-none"
        >
          {children}
        </SidebarInset>
      </SidebarProvider>
    </AuthenticationContext>
  );
}

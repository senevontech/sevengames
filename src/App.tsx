import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { syncPlayPurchases } from "./lib/playBilling";
import { isNative } from "./lib/native";
import { useOnline } from "./lib/online";
import { useTokens } from "./lib/tokens";
import { startNotifications } from "./lib/notifications";
import { Navigate, Route, Routes as RouterRoutes, useLocation } from "react-router-dom";
import { AuthProvider, useAuthContext } from "./context/AuthContext";
import SiteChrome from "./components/SiteChrome";
// the home page is part of the first download (it's where nearly everyone lands)
import Game2 from "./pages/Game2";
// Every page is its own download, fetched when first opened (they ship inside the app, so the
// app still works offline). The home page's chunk is fetched first; the rest wait their turn.
const GamePage = lazy(() => import("./pages/GamePage"));
const Login = lazy(() => import("./pages/Login"));
const Profile = lazy(() => import("./pages/Profile"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const LegalPage = lazy(() => import("./pages/LegalPage"));
const About = lazy(() => import("./pages/About"));
const GuidePage = lazy(() => import("./pages/GuidePage").then((m) => ({ default: m.GuidePage })));
const GuidesIndex = lazy(() => import("./pages/GuidePage").then((m) => ({ default: m.GuidesIndex })));
const ContactPage = lazy(() => import("./pages/ContactPage"));
const ConnectGame = lazy(() => import("./pages/ConnectGame"));
const Admin = lazy(() => import("./pages/admin/Admin"));
const TokensPage = lazy(() => import("./pages/TokensPage"));
const Leaderboards = lazy(() => import("./pages/Leaderboards"));
const PlayerPage = lazy(() => import("./pages/PlayerPage"));
const GetApp = lazy(() => import("./pages/GetApp"));
const RewardsPage = lazy(() => import("./pages/RewardsPage"));
const ClubsPage = lazy(() => import("./pages/ClubsPage"));
const SeneviPage = lazy(() => import("./pages/SeneviPage"));
const BusinessPage = lazy(() => import("./pages/BusinessPage"));
const AdFreePromo = lazy(() => import("./components/AdFreePromo"));
// small toast when a gift / friend request / new follower arrives live (the bell holds them all)
const NotifToast = lazy(() => import("./components/NotifToast"));
import Celebrations from "./components/Celebrations";
import RobotsMeta from "./components/RobotsMeta";

/** /tokens → /chips, keeping ?query and #hash */
function ToChips() {
  const { search, hash } = useLocation();
  return <Navigate to={`/chips${search}${hash}`} replace />;
}
import { TokensProvider } from "./lib/tokens";
import { ShopProvider } from "./lib/shop";
import { startOfflineSync } from "./lib/offlineQueue";
import OfflineBanner from "./components/OfflineBanner";
import AppBanner from "./components/AppBanner";
import ExternalGamePrompt from "./components/ExternalGamePrompt";
import SoftPage from "./components/SoftPage";

import { trackPageview } from "./lib/track";
import { applyStoredReferral, captureReferral } from "./lib/engagement";

// The /home2 test page and the category carousels: code-split.
const Home2 = lazy(() => import("./pages/Home2"));
const CategoryPage = lazy(() => import("./pages/CategoryPage"));


/** The home page lives outside the Shell (it has its own nav and background). */
function Landing() {
  const location = useLocation();
  useEffect(() => {
    trackPageview(location.pathname);
  }, [location.pathname]);
  return (
    <Game2 />
  );
}

/** Account + info pages: the soft frame (global header, light / dark, footer), no sidebar. */
const SOFT_PAGES: [string, ReactNode][] = [
  ["/login", <Login />],
  ["/profile", <Profile />],
  ["/auth/callback", <AuthCallback />],
  ["/privacy", <LegalPage doc="privacy" />],
  ["/terms", <LegalPage doc="terms" />],
  ["/refunds", <LegalPage doc="refunds" />],
  ["/about", <About />],
  ["/guides", <GuidesIndex />],
  ["/guide/:id", <GuidePage />],
  ["/contact", <ContactPage />],
  ["/connect/:id", <ConnectGame />],
  ["/leaderboards", <Leaderboards />],
  ["/player/:id", <PlayerPage />],
];

/** Pages outside the Shell still count page views. */
function Tracked({ children }: { children: ReactNode }) {
  const location = useLocation();
  useEffect(() => {
    trackPageview(location.pathname);
  }, [location.pathname]);
  return <>{children}</>;
}

/** Game pages: the global header over the fit-to-screen game (SiteChrome). Unknown paths → home. */
function Shell() {
  const location = useLocation();
  useEffect(() => {
    trackPageview(location.pathname);
  }, [location.pathname]);

  return (
    <SiteChrome>
      <Suspense fallback={<div className="page-loading" role="status" aria-label="Loading" />}>
      <RouterRoutes location={location}>
        <Route path="/game/:id" element={<GamePage />} />
        {/* The old home page is retired; old links land on the new one */}
        <Route path="/classic" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </RouterRoutes>
      </Suspense>
    </SiteChrome>
  );
}

/** Invite links (?ref=CODE): remember the code, and use it once the visitor has signed in. */
function ReferralCapture() {
  const { user } = useAuthContext();
  const { refresh } = useTokens();
  useEffect(() => captureReferral(window.location.search), []);
  useEffect(() => {
    if (!user) return;
    void applyStoredReferral().then((amount) => {
      if (amount > 0) void refresh();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  return null;
}

/** Sends progress made offline once the player is known (and whenever the connection returns). */
/** The player's notifications (nav bell + toast): load, then live. A gift refreshes the chips. */
function NotifSync() {
  const { user } = useAuthContext();
  const { refresh } = useTokens();
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => startNotifications(user?.id ?? null, () => void refreshRef.current()), [user?.id]);
  return null;
}

function OfflineSync() {
  const { user } = useAuthContext();
  const { refresh } = useTokens();
  const online = useOnline();
  useEffect(() => startOfflineSync(user?.id ?? null), [user?.id]);
  // the app: hand Google Play purchases still open (or renewed) to the server, then refresh tokens
  useEffect(() => {
    if (!isNative || !user || !online) return;
    void syncPlayPurchases(user.id).then(() => refresh());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, online]);
  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <OfflineBanner />
      <AppBanner />
      <ExternalGamePrompt />
      <TokensProvider>
      <OfflineSync />
      <NotifSync />
      <ReferralCapture />
      <Suspense fallback={null}>
        <AdFreePromo />
        <NotifToast />
        <Celebrations />
      </Suspense>
      <ShopProvider>
      <RobotsMeta />
      <RouterRoutes>
        <Route
          path="/admin/*"
          element={
            <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
              <Admin />
            </Suspense>
          }
        />
        <Route path="/" element={<Landing />} />
        {SOFT_PAGES.map(([path, page]) => (
          <Route
            key={path}
            path={path}
            element={
              <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
                <Tracked>
                  <SoftPage>{page}</SoftPage>
                </Tracked>
              </Suspense>
            }
          />
        ))}
        {/* soft page in the home page's frame (header, light/dark, footer) */}
        {/* the currency is now called Chips: old /tokens links (and their #buy / #plus) still land */}
        <Route path="/tokens" element={<ToChips />} />
        <Route
          path="/chips"
          element={
            <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
              <Tracked>
                <SoftPage>
                  <TokensPage />
                </SoftPage>
              </Tracked>
            </Suspense>
          }
        />
        <Route
          path="/senevi"
          element={
            <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
              <Tracked>
                <SoftPage>
                  <SeneviPage />
                </SoftPage>
              </Tracked>
            </Suspense>
          }
        />
        {["/clubs", "/clubs/:tag"].map((path) => (
          <Route
            key={path}
            path={path}
            element={
              <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
                <Tracked>
                  <SoftPage>
                    <ClubsPage />
                  </SoftPage>
                </Tracked>
              </Suspense>
            }
          />
        ))}
        <Route
          path="/rewards"
          element={
            <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
              <Tracked>
                <SoftPage>
                  <RewardsPage />
                </SoftPage>
              </Tracked>
            </Suspense>
          }
        />
        <Route
          path="/business"
          element={
            <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
              <Tracked>
                <SoftPage>
                  <BusinessPage />
                </SoftPage>
              </Tracked>
            </Suspense>
          }
        />
        {/* website only (GetApp sends the app back home); soft page with its own nav like the home page */}
        <Route
          path="/app"
          element={
            <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
              <Tracked>
                <GetApp />
              </Tracked>
            </Suspense>
          }
        />
        {/* Old home page addresses land on the new one */}
        <Route path="/home3" element={<Navigate to="/" replace />} />
        <Route path="/game2" element={<Navigate to="/" replace />} />
        {/* Full-screen carousel per category */}
        <Route
          path="/category/:slug"
          element={
            <Suspense fallback={<div style={{ minHeight: "100vh", background: "#121212" }} />}>
              <CategoryPage />
            </Suspense>
          }
        />
        {/* The globe page is retired: every game is on the home page */}
        <Route path="/games" element={<Navigate to="/" replace />} />
        <Route
          path="/home2"
          element={
            <Suspense fallback={<div style={{ minHeight: "100vh", background: "#e7ebe8" }} />}>
              <Home2 />
            </Suspense>
          }
        />
        <Route path="*" element={<Shell />} />
      </RouterRoutes>
      </ShopProvider>
      </TokensProvider>
    </AuthProvider>
  );
}

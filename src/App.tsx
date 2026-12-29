import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useServices } from "./app/services";
import Layout, { Frame } from "./components/Layout";
import Add from "./pages/Add";
import Chat from "./pages/Chat";
import Expenses from "./pages/Expenses";
import NotFound from "./pages/NotFound";
import Privacy from "./pages/Privacy";
import Settings from "./pages/Settings";
import Setup from "./pages/Setup";
import { useLive } from "./lib/useLive";

function useProfile() {
  const { ledger } = useServices();
  return useLive(() => ledger.getProfile(), [ledger]);
}

/** Everything except setup needs a profile. New visitors are sent to setup first. */
function RequireProfile() {
  const { value: profile, loading } = useProfile();
  if (loading) return <Frame><p>Loading...</p></Frame>;
  if (!profile) return <Navigate to="/setup" replace />;
  return <Outlet />;
}

function SetupRoute() {
  const { value: profile, loading } = useProfile();
  if (loading) return <Frame><p>Loading...</p></Frame>;
  if (profile) return <Navigate to="/" replace />;
  return (
    <Frame>
      <Setup />
    </Frame>
  );
}

/** The privacy note is open to everyone, even before setup. */
function PrivacyRoute() {
  const { value: profile } = useProfile();
  return (
    <Frame nav={!!profile}>
      <Privacy />
    </Frame>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="setup" element={<SetupRoute />} />
      <Route path="privacy" element={<PrivacyRoute />} />
      <Route element={<RequireProfile />}>
        <Route element={<Layout />}>
          <Route index element={<Chat />} />
          <Route path="expenses" element={<Expenses />} />
          <Route path="add" element={<Add />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}

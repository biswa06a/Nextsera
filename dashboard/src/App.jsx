import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { PageLoader } from './components/ui.jsx';
import { useAuth } from './context/AuthContext.jsx';
import Login from './pages/Login.jsx';
import GuildSelect from './pages/GuildSelect.jsx';
import Overview from './pages/Overview.jsx';
import Moderation from './pages/Moderation.jsx';
import AutoMod from './pages/AutoMod.jsx';
import Welcome from './pages/Welcome.jsx';
import Verification from './pages/Verification.jsx';
import Roles from './pages/Roles.jsx';
import Channels from './pages/Channels.jsx';
import Giveaways from './pages/Giveaways.jsx';
import Tickets from './pages/Tickets.jsx';
import Logs from './pages/Logs.jsx';
import BotSettings from './pages/BotSettings.jsx';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function RequireGuild({ children }) {
  const { guilds, loading } = useAuth();
  if (loading) return <PageLoader label="Loading servers…" />;
  if (!guilds.length) return <Navigate to="/servers" replace />;
  return children;
}

export default function App() {
  const { user, loading } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={user && !loading ? <Navigate to="/servers" replace /> : <Login />} />
      <Route
        path="/servers"
        element={
          <RequireAuth>
            <GuildSelect />
          </RequireAuth>
        }
      />
      <Route
        path="/g/:guildId"
        element={
          <RequireAuth>
            <RequireGuild>
              <Layout />
            </RequireGuild>
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="overview" replace />} />
        <Route path="overview" element={<Overview />} />
        <Route path="moderation" element={<Moderation />} />
        <Route path="automod" element={<AutoMod />} />
        <Route path="welcome" element={<Welcome />} />
        <Route path="verification" element={<Verification />} />
        <Route path="roles" element={<Roles />} />
        <Route path="channels" element={<Channels />} />
        <Route path="giveaways" element={<Giveaways />} />
        <Route path="tickets" element={<Tickets />} />
        <Route path="logs" element={<Logs />} />
        <Route path="settings" element={<BotSettings />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/servers' : '/login'} replace />} />
    </Routes>
  );
}

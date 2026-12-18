import React from 'react';
import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PlayerProvider } from './context/PlayerContext';
import { SessionProvider } from './context/SessionContext';
import { ThemeProvider } from './context/ThemeContext';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { LiveCameraPage } from './pages/LiveCameraPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { MusicPlayerPage } from './pages/MusicPlayerPage';
import { PlaylistsPage } from './pages/PlaylistsPage';
import { HistoryPage } from './pages/HistoryPage';
import { FavouritesPage } from './pages/FavouritesPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ExperimentsPage } from './pages/ExperimentsPage';
import { SettingsPrivacyPage } from './pages/SettingsPrivacyPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { TermsPage } from './pages/TermsPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-[#686B73] text-sm">
        Loading AffectiveBeat...
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <div className="film-grain" aria-hidden="true" />
        <BrowserRouter>
          <AuthProvider>
            <PlayerProvider>
              <SessionProvider>
                <Routes>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/privacy" element={<PrivacyPage />} />
                  <Route path="/terms" element={<TermsPage />} />
                  <Route element={<Layout />}>
                    <Route path="/experiments" element={<ExperimentsPage />} />
                    <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
                    <Route path="/camera" element={<RequireAuth><LiveCameraPage /></RequireAuth>} />
                    <Route path="/recommendations" element={<RequireAuth><RecommendationsPage /></RequireAuth>} />
                    <Route path="/player" element={<RequireAuth><MusicPlayerPage /></RequireAuth>} />
                    <Route path="/playlists" element={<RequireAuth><PlaylistsPage /></RequireAuth>} />
                    <Route path="/history" element={<RequireAuth><HistoryPage /></RequireAuth>} />
                    <Route path="/favourites" element={<RequireAuth><FavouritesPage /></RequireAuth>} />
                    <Route path="/analytics" element={<RequireAuth><AnalyticsPage /></RequireAuth>} />
                    <Route path="/settings" element={<RequireAuth><SettingsPrivacyPage /></RequireAuth>} />
                  </Route>
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </SessionProvider>
            </PlayerProvider>
          </AuthProvider>
        </BrowserRouter>
      </MotionConfig>
    </ThemeProvider>
  );
}

export default App;

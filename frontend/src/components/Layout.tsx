import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Camera,
  Clock,
  Disc3,
  Heart,
  Home,
  LayoutDashboard,
  ListMusic,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';
import { MiniPlayer } from './MiniPlayer';
import { ThemeToggle } from './ThemeToggle';
import { EASE_OUT } from './MotionPrimitives';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/camera', label: 'Live Camera', icon: Camera },
  { to: '/recommendations', label: 'Recommendations', icon: Sparkles },
  { to: '/player', label: 'Music Player', icon: Disc3 },
  { to: '/playlists', label: 'Playlists', icon: ListMusic },
  { to: '/history', label: 'History', icon: Clock },
  { to: '/favourites', label: 'Favourites', icon: Heart },
  { to: '/analytics', label: 'Session Telemetry', icon: Activity },
  { to: '/experiments', label: 'Benchmarks', icon: BarChart3 },
  { to: '/settings', label: 'Settings & Privacy', icon: Settings },
];

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex bg-transparent text-[#121317]">
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-30 bg-[#121317]/25 backdrop-blur-[2px] lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 sidebar-surface backdrop-blur flex flex-col transition-transform duration-200 ease-out ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--border-hairline)]">
          <NavLink to="/" className="flex items-center">
            <BrandMark subtitle="Local mood player" />
          </NavLink>
          <button
            className="lg:hidden text-[#45474D] hover:text-[#121317]"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" strokeWidth={1.65} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          <NavLink
            to="/"
            onClick={() => setMobileOpen(false)}
            className="relative flex items-center gap-3 px-3 py-2 rounded-full text-sm text-[#45474D] hover:text-[#121317] transition-colors"
          >
            <Home className="w-4 h-4 shrink-0" strokeWidth={1.65} />
            Home
          </NavLink>
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
            const active = location.pathname === to;
            return (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                className={`relative flex items-center gap-3 px-3 py-2 rounded-full text-sm transition-colors ${
                  active ? 'text-[#121317] font-medium' : 'text-[#45474D] hover:text-[#121317]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeNavPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-white border border-[#E5E7EB] shadow-[0_1px_2px_rgba(18,19,23,0.05)]"
                  />
                )}
                <Icon className="relative z-10 w-4 h-4 shrink-0" strokeWidth={1.65} />
                <span className="relative z-10 truncate">{label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E5E7EB] space-y-2.5">
          <div className="px-3 py-2 rounded-xl bg-white border border-[#E5E7EB] flex items-center gap-2 text-[11px] text-[#45474D]">
            <ShieldCheck className="w-4 h-4 text-[#0D7490] shrink-0" strokeWidth={1.65} />
            <span>On-device CV · Zero retention</span>
          </div>
          {user && (
            <div className="flex items-center justify-between gap-2 px-2 py-1">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#121317] truncate">{user.username}</div>
                <div className="text-[11px] text-[#686B73] truncate">{user.is_guest ? 'Guest account' : user.email}</div>
              </div>
              <button
                onClick={handleLogout}
                className="p-1.5 rounded-full text-[#686B73] hover:text-[#9F1239] hover:bg-[#FFF1F2] transition-colors"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.65} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area (generous pb-32 so floating MiniPlayer never overlaps) */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-8 flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-card-glass)] backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" strokeWidth={1.65} />
            </button>
            <span className="lg:hidden text-sm font-semibold tracking-[-0.02em]">AffectiveBeat</span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle showLabel />
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 lg:px-10 py-6 sm:py-8 pb-32 max-w-[1260px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EASE_OUT }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>

        <MiniPlayer />
      </div>
    </div>
  );
}

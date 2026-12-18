import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { ThemeToggle } from '../components/ThemeToggle';
import { LEGAL_CONTACT_EMAIL, LEGAL_LAST_UPDATED } from '../lib/legal';

export function PrivacyPage() {
  return (
    <div className="min-h-screen bg-transparent text-[var(--text-primary)] overflow-x-hidden">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 py-6 sm:py-10 space-y-12">
        <header className="flex items-center justify-between gap-4 pb-5 hairline-b">
          <Link to="/" className="hover:opacity-90 transition-opacity">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.65} />
              Home
            </Link>
          </div>
        </header>

        <main className="space-y-10">
          <div className="space-y-3 pb-8 hairline-b">
            <div className="eyebrow">Legal · Privacy</div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em]">
              Privacy Policy
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Plain-spoken summary of what AffectiveBeat stores, how your camera stays on your device, and how to delete your data. Last updated {LEGAL_LAST_UPDATED}.
            </p>
          </div>

          <section className="space-y-3 pb-8 hairline-b">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">What we collect</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              When you create an account or continue as a guest, we store only what the player needs to work across sessions:
            </p>
            <ul className="space-y-2 text-sm text-[var(--text-secondary)] leading-relaxed list-disc list-inside">
              <li><strong className="text-[var(--text-primary)] font-medium">Account details:</strong> Email address, display name, and a salted, hashed password (never stored in plain text).</li>
              <li><strong className="text-[var(--text-primary)] font-medium">Listening preferences & activity:</strong> Mood scores, recommendation decision logs, genre preferences, listening history, playlists, and favourites.</li>
              <li><strong className="text-[var(--text-primary)] font-medium">Uploaded audio:</strong> Any audio files you choose to upload to your private library. These files are served strictly to your authenticated account.</li>
            </ul>
          </section>

          <section className="space-y-3 pb-8 hairline-b">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">On-device webcam privacy</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Your camera stays off by default. When you explicitly start live camera mode on{' '}
              <Link to="/camera" className="text-[var(--status-active)] hover:underline">/camera</Link>, frames are analyzed{' '}
              <strong className="text-[var(--text-primary)] font-medium">locally in your browser</strong> using{' '}
              <span className="font-mono text-[13px] text-[var(--text-primary)]">@vladmandic/face-api</span>. Video frames and facial images are{' '}
              <strong className="text-[var(--text-primary)] font-medium">never uploaded, recorded, or stored</strong> on any server. Only the resulting five-category expression scores leave the browser to rank your music queue, and the camera stops immediately when you press Stop or leave the page.
            </p>
          </section>

          <section className="space-y-3 pb-8 hairline-b">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Essential local storage</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              We use browser <span className="font-mono text-[13px] text-[var(--text-primary)]">localStorage</span> only for essentials—your theme preference (
              <span className="font-mono text-[13px] text-[var(--text-primary)]">affectivebeat_theme</span>) and your login session token (
              <span className="font-mono text-[13px] text-[var(--text-primary)]">affectivebeat_token</span>). We do not use third-party advertising networks, behavioral tracking pixels, or analytics cookies.
            </p>
          </section>

          <section className="space-y-3 pb-8 hairline-b">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Your rights & account deletion</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              You can export your session telemetry as CSV from{' '}
              <Link to="/analytics" className="text-[var(--status-active)] hover:underline">/analytics</Link>, clear logs anytime, and permanently delete your account from{' '}
              <Link to="/settings" className="text-[var(--status-active)] hover:underline">/settings</Link>. Deletion calls{' '}
              <span className="font-mono text-[13px] text-[var(--text-primary)]">DELETE /api/auth/me</span>, which removes your profile, preferences, playlists, history, recommendation logs, in-memory filter state, and uploaded audio files on disk.
            </p>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Our handling follows core consent, purpose limitation, and erasure principles aligned with India’s Digital Personal Data Protection (DPDP) Act and the GDPR: we ask for explicit permission before activating your camera, limit data use strictly to music playback and ranking, and let you delete everything directly without emailing support.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Contact</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              For privacy questions, access requests, or data concerns, email{' '}
              <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="text-[var(--status-active)] hover:underline font-medium">
                {LEGAL_CONTACT_EMAIL}
              </a>.
            </p>
          </section>
        </main>

        <footer className="pt-6 pb-4 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>AffectiveBeat — Music by mood</span>
          <div className="flex items-center gap-3">
            <Link to="/terms" className="hover:text-[var(--text-primary)] transition-colors">Terms</Link>
            <span aria-hidden="true">·</span>
            <Link to="/" className="hover:text-[var(--text-primary)] transition-colors">Home</Link>
          </div>
        </footer>
      </div>
    </div>
  );
}

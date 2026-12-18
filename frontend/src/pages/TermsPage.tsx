import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { ThemeToggle } from '../components/ThemeToggle';
import { LEGAL_CONTACT_EMAIL, LEGAL_LAST_UPDATED } from '../lib/legal';

export function TermsPage() {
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
            <div className="eyebrow">Legal · Terms</div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em]">
              Terms of Service
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Simple ground rules for using AffectiveBeat. Last updated {LEGAL_LAST_UPDATED}.
            </p>
          </div>

          <section className="space-y-3 pb-8 hairline-b">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Not medical advice</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Facial expression estimates in AffectiveBeat are strictly for{' '}
              <strong className="text-[var(--text-primary)] font-medium">music curation and entertainment</strong>. They are not medical, psychological, mental-health, or diagnostic advice, and they should never be used to make health, safety, employment, or identity decisions.
            </p>
          </section>

          <section className="space-y-3 pb-8 hairline-b">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">User-uploaded audio & copyright</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              You may only upload audio files (such as <span className="font-mono text-[13px] text-[var(--text-primary)]">.mp3</span> or{' '}
              <span className="font-mono text-[13px] text-[var(--text-primary)]">.wav</span>) that you own or have explicit permission to store and play. Uploaded tracks remain private to your account and are deleted automatically if you delete your account.
            </p>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              If you believe content hosted by a deployment infringes your copyright, send a takedown notice (DMCA or applicable local notice) with details of the work to{' '}
              <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="text-[var(--status-active)] hover:underline font-medium">
                {LEGAL_CONTACT_EMAIL}
              </a>.
            </p>
          </section>

          <section className="space-y-3 pb-8 hairline-b">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Acceptable use & age note</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Do not misuse AffectiveBeat—no attempting unauthorized access to other users’ accounts or uploaded files, no automated abuse or scraping, and no uploading unlawful or harmful material. The app is intended for users aged 13+ (or 18+ where required for independent digital consent in your jurisdiction, including deployments subject to India’s DPDP Act).
            </p>
          </section>

          <section className="space-y-3 pb-8 hairline-b">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Local-only camera consent</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Live camera capture only begins after you explicitly give permission and start the camera on{' '}
              <Link to="/camera" className="text-[var(--status-active)] hover:underline">/camera</Link>. Frames stay in your browser memory and capture stops immediately when you click Stop or leave the page. You can use the entire player manually without ever turning on a camera.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Changes & contact</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              We may update these terms as the project evolves. Questions can be sent to{' '}
              <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="text-[var(--status-active)] hover:underline font-medium">
                {LEGAL_CONTACT_EMAIL}
              </a>.
            </p>
          </section>
        </main>

        <footer className="pt-6 pb-4 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>AffectiveBeat — Music by mood</span>
          <div className="flex items-center gap-3">
            <Link to="/privacy" className="hover:text-[var(--text-primary)] transition-colors">Privacy</Link>
            <span aria-hidden="true">·</span>
            <Link to="/" className="hover:text-[var(--text-primary)] transition-colors">Home</Link>
          </div>
        </footer>
      </div>
    </div>
  );
}

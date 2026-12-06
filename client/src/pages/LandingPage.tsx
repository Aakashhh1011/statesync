import {
  ArrowRight,
  CloudOff,
  GitCompare,
  Layers,
  Laptop,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import React from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { Button } from '../components/ui/Button';

export const LandingPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const theme = useAuthStore((s) => s.theme);
  const toggleTheme = useAuthStore((s) => s.toggleTheme);

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="StateSync" className="h-8 w-8 rounded-lg" />
            <span className="text-base font-semibold tracking-tight">StateSync</span>
          </Link>

          <div className="flex items-center gap-3">
            <button
              onClick={toggleTheme}
              className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] cursor-pointer"
            >
              {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </button>
            {user ? (
              <Link to="/overview">
                <Button size="sm">
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Sign In
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm">Get Started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-20 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-400">
            <Sparkles className="h-3.5 w-3.5" />
            SNH-WD-01 · Websites That Resume Themselves
          </div>

          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">
            Don&apos;t just save where users were.{' '}
            <span className="text-indigo-400">Restore exactly what they were doing.</span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
            StateSync is a local-first cross-device workflow engine. Every unsaved edit, widget
            configuration, open panel, calculation, scroll offset, and workflow stage persists
            instantly to IndexedDB and synchronizes across devices in real time.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link to={user ? '/demo' : '/register'}>
              <Button size="lg">
                <PlayCircle className="h-4 w-4" />
                {user ? 'Launch Live Cross-Device Demo' : 'Create Account & Start'}
              </Button>
            </Link>
            <Link to="/login">
              <Button variant="outline" size="lg">
                Sign In to Workspace
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Architecture Flow Visual */}
        <div className="mt-16 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-6 sm:p-8">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Local-First Synchronization Pipeline
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Strict state versioning guarantees Device B only restores server-confirmed state.
              </p>
            </div>
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-muted)]">
              IndexedDB → Queue → REST + Socket.IO → PostgreSQL JSONB
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            {[
              {
                step: '01',
                title: 'Capture & Persist Locally',
                desc: 'Zustand + browser lifecycle hooks write snapshots immediately to IndexedDB via Dexie.',
                icon: Layers,
              },
              {
                step: '02',
                title: 'Offline Queue & Retry',
                desc: 'Disconnected edits stay safely queued on Device A with exponential backoff sync.',
                icon: CloudOff,
              },
              {
                step: '03',
                title: 'Versioned Sync & Merge',
                desc: 'Express + Prisma validate baseVersion, auto-merge disjoint fields, and emit Socket.IO updates.',
                icon: RefreshCw,
              },
              {
                step: '04',
                title: 'Zero-Loss Conflict UI',
                desc: 'Overlapping critical edits trigger side-by-side resolution while preserving history.',
                icon: GitCompare,
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-indigo-400">
                    {item.step}
                  </span>
                  <item.icon className="h-4 w-4 text-[var(--text-muted)]" />
                </div>
                <h3 className="mt-3 text-sm font-semibold">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Feature Highlights */}
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
            <Laptop className="h-5 w-5 text-indigo-400" />
            <h3 className="mt-3 text-sm font-semibold">Side-by-Side Live Demo</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Test Device A (Laptop) and Device B (Tablet) side by side with two isolated IndexedDB
              databases, Zustand stores, and Socket.IO connections.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h3 className="mt-3 text-sm font-semibold">Strict Security & Sanitization</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Passwords and tokens are stripped before snapshot persistence. Restored sessions
              always re-verify JWT authorization with the server.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
            <Sparkles className="h-5 w-5 text-cyan-400" />
            <h3 className="mt-3 text-sm font-semibold">Instant Context Reconstruction</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Return days later or switch browsers and resume exact dashboard layouts, unsaved
              notes, calculations, and unfinished actions.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

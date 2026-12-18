import { ArrowRight, Gift, LifeBuoy, ScrollText, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const FEATURES = [
  { icon: ShieldCheck, title: 'Moderation & AutoMod', text: 'Case tracking, temp punishments, raid protection and configurable filters.' },
  { icon: Sparkles, title: 'Welcome & Verification', text: 'Custom embeds, autoroles and button-based verification gates.' },
  { icon: Gift, title: 'Giveaways', text: 'Button entries, role requirements, secure winners and instant rerolls.' },
  { icon: LifeBuoy, title: 'Tickets', text: 'Private channels, claims, transcripts and full audit logging.' },
];

export default function Login() {
  const { error } = useAuth();

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-neon-purple/20 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[420px] w-[520px] rounded-full bg-blue-500/10 blur-[120px]" />

      <div className="relative z-10 grid w-full max-w-5xl items-center gap-10 lg:grid-cols-2">
        <div className="animate-fade-up">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-neon-purple/30 bg-neon-purple/10 px-3 py-1 text-xs font-semibold text-neon-violet">
            <span className="h-1.5 w-1.5 animate-pulse-glow rounded-full bg-neon-violet" />
            All-in-one Discord management
          </div>
          <h1 className="font-display text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl">
            NEXT&apos;S ERA
            <span className="block neon-text">Command Center</span>
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-slate-400">
            A complete, self-hosted control panel for your Discord server. Moderate, automate, engage and audit — all
            from one futuristic dashboard.
          </p>

          <a href="/api/auth/login" className="btn-primary mt-8 px-6 py-3 text-base">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
              <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
            </svg>
            Continue with Discord
            <ArrowRight className="h-4 w-4" />
          </a>

          {error && <p className="mt-4 text-sm text-red-300">{error}</p>}
          <p className="mt-4 text-xs text-slate-500">
            We only request <span className="text-slate-400">identify</span> and <span className="text-slate-400">guilds</span>{' '}
            to confirm which servers you can manage. No messages or private data are read.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map((f, i) => (
            <div
              key={f.title}
              className="card card-hover card-pad animate-fade-up"
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-neon-purple/15 text-neon-violet ring-1 ring-inset ring-neon-purple/25">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="font-display text-sm font-semibold text-white">{f.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{f.text}</p>
            </div>
          ))}
          <div className="card card-pad sm:col-span-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <ScrollText className="h-4 w-4 text-neon-violet" /> Full audit trail
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Every moderation action, role change, ticket and giveaway is recorded in the database and routed to
              configurable Discord log channels.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

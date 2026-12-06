import type { ReactNode } from 'react';
import { BadgeCheck, BarChart3, Landmark, ShieldCheck } from 'lucide-react';
import { LogoMark } from '@/components/layout/logo';

const HIGHLIGHTS = [
  { icon: ShieldCheck, title: 'Maker-checker by design', text: 'Every approval, disbursement and reversal needs a second person.' },
  { icon: BarChart3, title: 'Live portfolio insight', text: 'Arrears, PAR and collections the moment a receipt is issued.' },
  { icon: Landmark, title: 'Double-entry accounting', text: 'Loan events post balanced journals automatically.' },
];

/** Split-screen frame for sign-in pages: brand story on the left, the form on the right. */
export function AuthShell({ title, description, children }: { title: string; description: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-hero text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="bg-dot-grid pointer-events-none absolute inset-0 text-white opacity-[0.08]" aria-hidden />
        <div className="pointer-events-none absolute -top-32 -right-32 size-[28rem] rounded-full bg-white/10 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-40 -left-24 size-[26rem] rounded-full bg-fuchsia-400/20 blur-3xl" aria-hidden />
        <div className="relative flex items-center gap-3">
          <span className="rounded-[11px] ring-1 ring-white/30">
            <LogoMark className="size-10" />
          </span>
          <div className="leading-tight">
            <p className="font-display text-lg font-bold">Finance ERP</p>
            <p className="text-sm text-white/70">Lending &amp; accounting</p>
          </div>
        </div>
        <div className="relative max-w-lg space-y-8">
          <h2 className="text-4xl leading-[1.15] font-bold tracking-tight xl:text-[2.75rem]">Lending, collections and accounting in one place.</h2>
          <ul className="space-y-5">
            {HIGHLIGHTS.map((h) => (
              <li key={h.title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/12 ring-1 ring-white/20 backdrop-blur">
                  <h.icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-semibold">{h.title}</span>
                  <span className="block text-sm text-white/75">{h.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative flex items-center gap-2 text-sm text-white/70">
          <BadgeCheck className="size-4" aria-hidden /> Built for Sri Lankan finance companies · LKR · NIC-based KYC
        </p>
      </aside>
      <main className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm animate-in duration-500 fade-in-0 slide-in-from-bottom-2">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <LogoMark className="size-9" />
            <p className="font-display text-lg font-bold">Finance ERP</p>
          </div>
          <h1 className="text-[1.75rem] font-bold tracking-tight">{title}</h1>
          <div className="mt-1.5 mb-8 text-sm text-muted-foreground">{description}</div>
          {children}
        </div>
      </main>
    </div>
  );
}

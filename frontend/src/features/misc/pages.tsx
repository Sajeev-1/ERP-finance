import { Construction, ShieldOff } from 'lucide-react';
import { Link, useParams, useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/states';
import { PageHeader } from '@/components/common/page-header';
import { humanize } from '@/lib/format';

const PHASES: Record<string, { title: string; phase: string; features: string[] }> = {
  employees: { title: 'Employees', phase: 'Phase 2', features: ['Employee master & documents', 'Designations and reporting lines', 'Branch assignment'] },
  attendance: { title: 'Attendance', phase: 'Phase 2', features: ['Daily attendance & shifts', 'Biometric import', 'Late / early reports'] },
  leave: { title: 'Leave management', phase: 'Phase 2', features: ['Leave types & entitlements', 'Approval workflow', 'Leave balances'] },
  payroll: { title: 'Payroll', phase: 'Phase 2', features: ['Monthly payroll runs', 'EPF (8% / 12%) and ETF (3%)', 'APIT tax tables', 'Payroll journal postings'] },
  cash: { title: 'Cash management', phase: 'Phase 3', features: ['Teller tills & vault', 'Cash counts & denominations', 'Inter-branch cash transfers'] },
  banks: { title: 'Bank management', phase: 'Phase 3', features: ['Bank accounts', 'Deposits & withdrawals', 'Bank reconciliation'] },
};

export function ComingSoonPage() {
  const { module = '' } = useParams();
  const info = PHASES[module] ?? { title: humanize(module), phase: 'a later phase', features: [] };
  return (
    <>
      <PageHeader title={info.title} description={`Planned for ${info.phase}`} />
      <EmptyState
        icon={<Construction className="size-8" />}
        title="Coming soon"
        description={
          <>
            This module is part of the roadmap. The platform (users, branches, accounting, audit) is ready for it.
            {info.features.length ? (
              <ul className="mt-3 list-inside list-disc text-left">
                {info.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            ) : null}
          </>
        }
      />
    </>
  );
}

export function ForbiddenPage() {
  return (
    <EmptyState
      icon={<ShieldOff className="size-8" />}
      title="Access denied"
      description="Your role does not include permission to view this page. Ask an administrator if you need access."
      action={
        <Button asChild variant="outline">
          <Link to="/">Back to dashboard</Link>
        </Button>
      }
    />
  );
}

export function NotFoundPage() {
  return (
    <EmptyState
      title="Page not found"
      description="The page you requested does not exist."
      action={
        <Button asChild variant="outline">
          <Link to="/">Back to dashboard</Link>
        </Button>
      }
    />
  );
}

export function RouteErrorPage() {
  const error = useRouteError();
  const message = error instanceof Error ? error.message : 'Unexpected error';
  const chunkError = /dynamically imported module|Failed to fetch/i.test(message);
  return (
    <div className="p-6">
      <EmptyState
        title={chunkError ? 'A new version is available' : 'Something went wrong'}
        description={chunkError ? 'The application was updated. Reload to continue.' : message}
        action={<Button onClick={() => window.location.reload()}>Reload</Button>}
      />
    </div>
  );
}

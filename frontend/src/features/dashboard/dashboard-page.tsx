import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowUpRight, Banknote, ClipboardList, FilePlus2, HandCoins, MessageSquare, Percent, ShieldCheck, UserPlus, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { BranchFilter } from '@/components/common/branch-filter';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { useAuth, useCan } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { apiGet } from '@/lib/api/http';
import { formatDate, formatLkr, formatNumber, formatPercent, greeting, humanize } from '@/lib/format';
import { HorizontalBars, TREND_SERIES, TrendChart, TrendTable, type TrendPoint } from './charts';

interface DashboardSummary {
  asOf: string;
  lending: null | {
    portfolio: { activeLoans: number; principalOutstandingCents: number; totalOutstandingCents: number; arrearsCents: number; loansInArrears: number; par30Percent: number; nplPercent: number };
    monthToDate: { disbursedCents: number; collectedCents: number };
    pipeline: Record<string, { count: number; amountCents: number }>;
    trend: TrendPoint[];
    byProduct: Array<{ product: string; loans: number; outstandingCents: number }>;
    arrearsBuckets: Array<{ code: string; label: string; loans: number; outstandingCents: number; arrearsCents: number }>;
    byBranch: Array<{ branchId: string; code: string; name: string; loans: number; outstandingCents: number; par30Percent: number }> | null;
  };
  customers: null | { activeCustomers: number; newThisMonth: number; kycPendingVerification: number };
  frontOffice: null | { openInquiries: number; followUpsDue: number };
}

export function DashboardPage() {
  const { user } = useAuth();
  const canView = useCan('dashboard.view');
  const { values, set } = useListParams();
  const query = useQuery({
    queryKey: ['dashboard', values.branchId],
    queryFn: () => apiGet<DashboardSummary>('/dashboard/summary', { branchId: values.branchId }),
    enabled: canView,
    refetchInterval: 5 * 60_000,
  });

  const firstName = user?.fullName.split(' ')[0] ?? '';
  const canCreateCustomer = useCan('customers.create');
  const canCreateLoan = useCan('loans.create');

  if (!canView) {
    return <PageHeader eyebrow="Welcome" title={`${greeting()}, ${firstName}`} description="Use the menu or press Ctrl K to open your work areas." />;
  }

  return (
    <>
      <PageHeader
        eyebrow="Dashboard"
        title={`${greeting()}, ${firstName}`}
        description={query.data ? <>Here's your portfolio at a glance · Business date {formatDate(query.data.asOf)}</> : "Here's your portfolio at a glance"}
        actions={
          <>
            <BranchFilter value={values.branchId} onChange={(branchId) => set({ branchId })} />
            {canCreateCustomer && (
              <Button asChild variant="outline">
                <Link to="/customers/new">
                  <UserPlus /> New customer
                </Link>
              </Button>
            )}
            {canCreateLoan && (
              <Button asChild>
                <Link to="/loans/applications/new">
                  <FilePlus2 /> New application
                </Link>
              </Button>
            )}
          </>
        }
      />
      <QueryState query={query}>
        {(d) => (
          <div className="space-y-5">
            {d.lending && (
              <>
                <section aria-label="Portfolio KPIs" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard featured label="Portfolio outstanding" value={formatLkr(d.lending.portfolio.principalOutstandingCents)} hint={`${formatNumber(d.lending.portfolio.activeLoans)} active loans · principal`} icon={<Wallet className="size-5" />} />
                  <StatCard label="Disbursed this month" value={formatLkr(d.lending.monthToDate.disbursedCents)} icon={<Banknote className="size-5" />} />
                  <StatCard label="Collected this month" value={formatLkr(d.lending.monthToDate.collectedCents)} icon={<HandCoins className="size-5" />} />
                  <StatCard
                    label="Arrears"
                    value={formatLkr(d.lending.portfolio.arrearsCents)}
                    hint={`${formatNumber(d.lending.portfolio.loansInArrears)} loans overdue`}
                    tone={d.lending.portfolio.arrearsCents > 0 ? 'warning' : 'default'}
                    icon={<AlertTriangle className="size-5" />}
                  />
                  <StatCard label="PAR 30" value={formatPercent(d.lending.portfolio.par30Percent)} hint="Principal > 30 days past due" tone={d.lending.portfolio.par30Percent > 5 ? 'danger' : 'default'} icon={<Percent className="size-5" />} />
                  <StatCard label="NPL ratio" value={formatPercent(d.lending.portfolio.nplPercent)} hint="Principal ≥ NPL threshold" tone={d.lending.portfolio.nplPercent > 5 ? 'danger' : 'default'} icon={<Percent className="size-5" />} />
                  <StatCard
                    label="Applications in progress"
                    value={formatNumber(Object.entries(d.lending.pipeline).filter(([s]) => s !== 'APPROVED').reduce((t, [, v]) => t + v.count, 0))}
                    hint={<HintLink to="/loans/inbox">Open approval inbox</HintLink>}
                    icon={<ClipboardList className="size-5" />}
                  />
                  <StatCard label="Awaiting disbursement" value={formatNumber(d.lending.pipeline.APPROVED?.count ?? 0)} hint={formatLkr(d.lending.pipeline.APPROVED?.amountCents ?? 0)} icon={<Banknote className="size-5" />} />
                </section>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                  <TrendCard data={d.lending.trend} />
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Loan pipeline</CardTitle>
                      <CardDescription>Applications by stage</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Pipeline pipeline={d.lending.pipeline} />
                    </CardContent>
                  </Card>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Portfolio by product</CardTitle>
                      <CardDescription>Principal outstanding</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {d.lending.byProduct.length ? (
                        <HorizontalBars ariaLabel="Principal outstanding by product" valueLabel="Outstanding" data={d.lending.byProduct.map((p) => ({ name: p.product, value: p.outstandingCents, count: p.loans }))} />
                      ) : (
                        <p className="py-8 text-center text-sm text-muted-foreground">No active loans</p>
                      )}
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Arrears ageing</CardTitle>
                      <CardDescription>Active loans by days past due</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Bucket</TableHead>
                            <TableHead className="text-right">Loans</TableHead>
                            <TableHead className="text-right">Principal O/S</TableHead>
                            <TableHead className="text-right">Arrears</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {d.lending.arrearsBuckets.map((b) => (
                            <TableRow key={b.code}>
                              <TableCell>
                                <StatusBadge status={b.code} label={b.label} />
                              </TableCell>
                              <TableCell className="tabular text-right">{formatNumber(b.loans)}</TableCell>
                              <TableCell className="tabular text-right">{formatLkr(b.outstandingCents)}</TableCell>
                              <TableCell className="tabular text-right">{formatLkr(b.arrearsCents)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                </div>

                {d.lending.byBranch && d.lending.byBranch.length > 1 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Branch comparison</CardTitle>
                      <CardDescription>Select a branch to filter the dashboard</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Branch</TableHead>
                            <TableHead className="text-right">Active loans</TableHead>
                            <TableHead className="text-right">Principal O/S</TableHead>
                            <TableHead className="text-right">PAR 30</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {d.lending.byBranch.map((b) => (
                            <TableRow key={b.branchId} className="cursor-pointer" onClick={() => set({ branchId: b.branchId })}>
                              <TableCell>
                                <span className="font-medium">{b.code}</span> <span className="text-muted-foreground">{b.name}</span>
                              </TableCell>
                              <TableCell className="tabular text-right">{formatNumber(b.loans)}</TableCell>
                              <TableCell className="tabular text-right">{formatLkr(b.outstandingCents)}</TableCell>
                              <TableCell className="tabular text-right">{formatPercent(b.par30Percent)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                )}
              </>
            )}

            {(d.customers || d.frontOffice) && (
              <section aria-label="Customer and front-office KPIs" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {d.customers && (
                  <>
                    <StatCard label="Active customers" value={formatNumber(d.customers.activeCustomers)} hint={`${formatNumber(d.customers.newThisMonth)} new this month`} icon={<Users className="size-5" />} />
                    <StatCard
                      label="KYC awaiting verification"
                      value={formatNumber(d.customers.kycPendingVerification)}
                      hint={<HintLink to="/kyc">Open KYC queue</HintLink>}
                      tone={d.customers.kycPendingVerification ? 'warning' : 'default'}
                      icon={<ShieldCheck className="size-5" />}
                    />
                  </>
                )}
                {d.frontOffice && (
                  <>
                    <StatCard label="Open inquiries" value={formatNumber(d.frontOffice.openInquiries)} icon={<MessageSquare className="size-5" />} />
                    <StatCard
                      label="Follow-ups due"
                      value={formatNumber(d.frontOffice.followUpsDue)}
                      hint={<HintLink to="/inquiries?followUp=overdue">{humanize('VIEW_FOLLOW_UPS')}</HintLink>}
                      tone={d.frontOffice.followUpsDue ? 'warning' : 'default'}
                      icon={<MessageSquare className="size-5" />}
                    />
                  </>
                )}
              </section>
            )}
          </div>
        )}
      </QueryState>
    </>
  );
}

function HintLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">
      {children} <ArrowUpRight className="size-3" aria-hidden />
    </Link>
  );
}

function TrendCard({ data }: { data: TrendPoint[] }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const totals = TREND_SERIES.map((s) => ({ ...s, total: data.reduce((t, p) => t + p[s.key], 0) }));
  return (
    <Card className="xl:col-span-2">
      <CardHeader>
        <CardTitle className="text-base">Disbursements vs collections</CardTitle>
        <CardDescription>Last 12 months</CardDescription>
        <CardAction>
          <Tabs value={view} onValueChange={(v) => setView(v as 'chart' | 'table')}>
            <TabsList variant="segmented" aria-label="View as" className="h-8">
              <TabsTrigger value="chart" className="text-xs">
                Chart
              </TabsTrigger>
              <TabsTrigger value="table" className="text-xs">
                Table
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Legend with 12-month totals: identity is never colour alone. */}
        <ul className="flex flex-wrap gap-x-8 gap-y-2" aria-label="Legend">
          {totals.map((s) => (
            <li key={s.key} className="flex items-center gap-2.5">
              <span className="size-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden />
              <span className="text-sm text-muted-foreground">{s.name}</span>
              <span className="tabular font-display text-sm font-semibold">{formatLkr(s.total)}</span>
            </li>
          ))}
        </ul>
        {view === 'chart' ? <TrendChart data={data} /> : <TrendTable data={data} />}
      </CardContent>
    </Card>
  );
}

const PIPELINE_STAGES = ['SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED', 'RETURNED', 'APPROVED'];

function Pipeline({ pipeline }: { pipeline: Record<string, { count: number; amountCents: number }> }) {
  const max = Math.max(1, ...PIPELINE_STAGES.map((s) => pipeline[s]?.count ?? 0));
  return (
    <ul className="space-y-1">
      {PIPELINE_STAGES.map((s) => {
        const count = pipeline[s]?.count ?? 0;
        return (
          <li key={s}>
            <Link to={`/loans/applications?status=${s}`} className="group block rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/70">
              <span className="flex items-center justify-between gap-3 text-sm">
                <StatusBadge status={s} />
                <span className="tabular text-right">
                  <span className="font-display font-semibold">{formatNumber(count)}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{formatLkr(pipeline[s]?.amountCents ?? 0)}</span>
                </span>
              </span>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span className="block h-full rounded-full bg-primary/70 transition-all group-hover:bg-primary" style={{ width: `${(count / max) * 100}%` }} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

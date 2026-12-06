import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, ClipboardCheck, Loader2, Pencil, Plus, Send, Undo2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailList } from '@/components/common/detail-list';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { EmptyState, LoadingBlock, QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useAuth, useCan } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { apiGet, apiList, apiPatch, apiPost } from '@/lib/api/http';
import { formatDate, formatDateTime, formatLkr, formatPercent, humanize } from '@/lib/format';
import { DocumentsPanel } from '@/features/documents/documents-panel';
import type { Customer } from '@/features/customers/api';
import { APPLICATION_STATUSES } from '@/features/shared/constants';
import { calculate, idOf, refName, type LoanApplication } from './api';
import { ApplicationForm, toApplicationDto, type ApplicationFormValues } from './application-form';
import { DisburseDialog } from './disburse-dialog';
import { ScheduleSummary, ScheduleTable } from './schedule-table';

type AppRow = Pick<LoanApplication, '_id' | 'applicationNumber' | 'customerName' | 'customerNumber' | 'requestedAmountCents' | 'approvedAmountCents' | 'tenure' | 'status' | 'submittedAt' | 'createdAt' | 'approvalTier'> & {
  product: { name: string };
  branchId: { code: string } | string;
};

const appColumns = (withTier = false): Column<AppRow>[] => [
  { key: 'no', header: 'Application', sortKey: 'createdAt', cell: (r) => <span className="font-medium">{r.applicationNumber}</span> },
  { key: 'customer', header: 'Customer', cell: (r) => r.customerName },
  { key: 'product', header: 'Product', cell: (r) => r.product?.name, hideOnMobile: true },
  { key: 'amount', header: 'Amount', align: 'right', sortKey: 'requestedAmountCents', cell: (r) => formatLkr(r.approvedAmountCents ?? r.requestedAmountCents) },
  { key: 'tenure', header: 'Tenure', align: 'right', cell: (r) => r.tenure, hideOnMobile: true },
  ...(withTier ? [{ key: 'tier', header: 'Approval tier', cell: (r: AppRow) => r.approvalTier?.name ?? '—', hideOnMobile: true }] : []),
  { key: 'branch', header: 'Branch', cell: (r) => (typeof r.branchId === 'object' ? r.branchId.code : ''), hideOnMobile: true },
  { key: 'date', header: 'Submitted', cell: (r) => formatDate(r.submittedAt ?? r.createdAt), hideOnMobile: true },
  { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
];

// ── Lists ────────────────────────────────────────────────────────────────

export function ApplicationsPage() {
  const { values, set } = useListParams();
  const query = useQuery({ queryKey: ['loan-applications', 'list', values], queryFn: () => apiList<AppRow>('/loan-applications', values) });
  return (
    <>
      <PageHeader
        title="Loan applications"
        actions={
          <Can perform="loans.create">
            <Button asChild>
              <Link to="/loans/applications/new">
                <Plus /> New application
              </Link>
            </Button>
          </Can>
        }
      />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Number or customer">
        <NativeSelect className="sm:w-44" value={values.status ?? ''} onChange={(e) => set({ status: e.target.value })} placeholder="All statuses" options={toOptions(APPLICATION_STATUSES, humanize)} />
        <BranchFilter value={values.branchId} onChange={(branchId) => set({ branchId })} />
      </TableToolbar>
      <DataTable
        columns={appColumns()}
        rows={query.data?.items}
        rowKey={(r) => r._id}
        loading={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        meta={query.data?.meta}
        onPageChange={(page) => set({ page }, false)}
        sort={values.sort}
        onSortChange={(sort) => set({ sort })}
        rowHref={(r) => `/loans/applications/${r._id}`}
      />
    </>
  );
}

export function InboxPage() {
  const query = useQuery({ queryKey: ['loan-applications', 'inbox'], queryFn: () => apiGet<AppRow[]>('/loan-applications/inbox'), refetchInterval: 60_000 });
  const groups: Array<{ status: string[]; title: string; hint: string }> = [
    { status: ['SUBMITTED', 'UNDER_REVIEW'], title: 'Awaiting credit review', hint: 'Review, assess and recommend' },
    { status: ['RECOMMENDED'], title: 'Awaiting your approval', hint: 'Within your approval authority' },
    { status: ['APPROVED'], title: 'Ready to disburse', hint: 'Approved and awaiting payout' },
    { status: ['RETURNED'], title: 'Returned to you for correction', hint: 'Fix and resubmit' },
  ];
  return (
    <>
      <PageHeader title="Approval inbox" description="Applications waiting for an action from you. You never see your own applications here." />
      <QueryState query={query}>
        {(rows) =>
          rows.length ? (
            <div className="space-y-6">
              {groups.map((g) => {
                const items = rows.filter((r) => g.status.includes(r.status));
                if (!items.length) return null;
                return (
                  <section key={g.title} className="space-y-2">
                    <h2 className="font-semibold">
                      {g.title} <span className="text-sm font-normal text-muted-foreground">· {items.length} · {g.hint}</span>
                    </h2>
                    <DataTable columns={appColumns(true)} rows={items} rowKey={(r) => r._id} rowHref={(r) => `/loans/applications/${r._id}`} />
                  </section>
                );
              })}
            </div>
          ) : (
            <EmptyState icon={<CheckCircle2 className="size-8" />} title="All caught up" description="Nothing is waiting for you right now." />
          )
        }
      </QueryState>
    </>
  );
}

// ── Create / edit ────────────────────────────────────────────────────────

export function ApplicationCreatePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const customerId = params.get('customerId');
  const customer = useQuery({ queryKey: ['customers', customerId], queryFn: () => apiGet<Customer>(`/customers/${customerId}`), enabled: !!customerId });
  const save = useMutation({
    mutationFn: (v: ApplicationFormValues) => apiPost<LoanApplication>('/loan-applications', toApplicationDto(v, false)),
    onSuccess: (a) => {
      toast.success(`Application ${a.applicationNumber} saved as draft`);
      void qc.invalidateQueries({ queryKey: ['loan-applications'] });
      navigate(`/loans/applications/${a._id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (customerId && customer.isPending) return <LoadingBlock />;
  const c = customer.data;
  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Applications', to: '/loans/applications' }, { label: 'New' }]} title="New loan application" description="Saved as a draft. Attach the required documents, then submit for review." />
      <ApplicationForm
        defaultValues={c ? { customer: { _id: c._id, customerNumber: c.customerNumber, fullName: c.fullName, kycStatus: c.kyc.status } } : {}}
        submitting={save.isPending}
        onSubmit={(v) => save.mutate(v)}
        onCancel={() => navigate(-1)}
      />
    </>
  );
}

export function ApplicationEditPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['loan-applications', id], queryFn: () => apiGet<LoanApplication>(`/loan-applications/${id}`) });
  const save = useMutation({
    mutationFn: (v: ApplicationFormValues) => apiPatch<LoanApplication>(`/loan-applications/${id}`, toApplicationDto(v, true)),
    onSuccess: () => {
      toast.success('Application updated');
      void qc.invalidateQueries({ queryKey: ['loan-applications'] });
      navigate(`/loans/applications/${id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <QueryState query={query}>
      {(a) => (
        <>
          <PageHeader breadcrumbs={[{ label: 'Applications', to: '/loans/applications' }, { label: a.applicationNumber, to: `/loans/applications/${id}` }, { label: 'Edit' }]} title={`Edit ${a.applicationNumber}`} />
          {!['DRAFT', 'RETURNED'].includes(a.status) ? (
            <EmptyState title="This application can no longer be edited" description={`It is ${humanize(a.status).toLowerCase()}.`} />
          ) : (
            <ApplicationForm
              isEdit
              defaultValues={{
                customer: { _id: a.customerId._id, customerNumber: a.customerNumber, fullName: a.customerName, kycStatus: a.customerId.kyc?.status },
                productId: a.productId,
                requestedAmountCents: a.requestedAmountCents,
                tenure: a.tenure,
                purpose: a.purpose,
                loanOfficerId: idOf(a.loanOfficerId),
                guarantors: a.guarantors.map((g) => ({ customer: { _id: g.customerId, customerNumber: g.customerNumber, fullName: g.name }, relationship: g.relationship })),
                collateral: a.collateral.map((c) => ({ type: c.type, description: c.description, valueCents: c.valueCents ?? null, reference: c.reference ?? '' })),
              }}
              submitting={save.isPending}
              onSubmit={(v) => save.mutate(v)}
              onCancel={() => navigate(-1)}
            />
          )}
        </>
      )}
    </QueryState>
  );
}

// ── Workflow dialogs ─────────────────────────────────────────────────────

function monthlyEquivalent(installmentCents: number, frequency: string) {
  return frequency === 'WEEKLY' ? Math.round((installmentCents * 52) / 12) : installmentCents;
}

function RecommendDialog({ app, onDone }: { app: LoanApplication; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [income, setIncome] = useState<number | null>(app.customerId.monthlyIncomeCents ?? null);
  const [expenses, setExpenses] = useState<number | null>(null);
  const [obligations, setObligations] = useState<number | null>(0);
  const [notes, setNotes] = useState('');
  const [comments, setComments] = useState('');
  const monthly = monthlyEquivalent(app.installmentCents, app.product.repaymentFrequency);
  const dsr = income && income > 0 ? ((monthly + (obligations ?? 0)) / income) * 100 : null;
  const save = useMutation({
    mutationFn: () =>
      apiPost(`/loan-applications/${app._id}/recommend`, {
        creditAssessment: { monthlyIncomeCents: income ?? 0, monthlyExpensesCents: expenses ?? 0, existingObligationsCents: obligations ?? 0, ...(notes ? { notes } : {}) },
        ...(comments ? { comments } : {}),
      }),
    onSuccess: () => {
      toast.success('Recommended for approval');
      setOpen(false);
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setIncome(app.customerId.monthlyIncomeCents ?? null);
          setExpenses(null);
          setObligations(0);
          setNotes('');
          setComments('');
          save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <ClipboardCheck /> Recommend
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Credit assessment</DialogTitle>
          <DialogDescription>Record the applicant's repayment capacity before recommending approval.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Monthly income" required>
            <MoneyInput value={income} onChange={setIncome} />
          </Field>
          <Field label="Monthly expenses" required>
            <MoneyInput value={expenses} onChange={setExpenses} />
          </Field>
          <Field label="Existing loan repayments / month" required className="sm:col-span-2">
            <MoneyInput value={obligations} onChange={setObligations} />
          </Field>
          <div className="rounded-lg border bg-muted/30 p-3 text-sm sm:col-span-2">
            <p>
              New installment (monthly equivalent): <span className="tabular font-medium">{formatLkr(monthly)}</span>
            </p>
            <p>
              Debt service ratio: <span className={`tabular font-semibold ${dsr !== null && dsr > 60 ? 'text-destructive' : ''}`}>{dsr === null ? '—' : formatPercent(dsr)}</span>
              {dsr !== null && dsr > 60 && <span className="ml-2 text-destructive">above 60%</span>}
            </p>
          </div>
          <Field label="Assessment notes" className="sm:col-span-2">
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <Field label="Comments to approver" className="sm:col-span-2">
            <Textarea rows={2} value={comments} onChange={(e) => setComments(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button disabled={income === null || expenses === null || obligations === null || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Recommend
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ApproveDialog({ app, onDone }: { app: LoanApplication; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<number | null>(app.requestedAmountCents);
  const [tenure, setTenure] = useState(String(app.tenure));
  const [comments, setComments] = useState('');
  const save = useMutation({
    mutationFn: () =>
      apiPost(`/loan-applications/${app._id}/approve`, {
        ...(amount && amount !== app.requestedAmountCents ? { approvedAmountCents: amount } : {}),
        ...(Number(tenure) !== app.tenure ? { approvedTenure: Number(tenure) } : {}),
        ...(comments ? { comments } : {}),
      }),
    onSuccess: () => {
      toast.success('Application approved');
      setOpen(false);
      onDone();
    },
    onError: (e) => toast.error(e instanceof ApiError && e.code === 'APPROVAL_AUTHORITY' ? `Outside your approval authority: ${e.message}` : errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setAmount(app.requestedAmountCents);
          setTenure(String(app.tenure));
          setComments('');
          save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <CheckCircle2 /> Approve
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Approve {app.applicationNumber}</DialogTitle>
          <DialogDescription>You may approve a lower amount or a different tenure within the product limits.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Approved amount" required hint={`Requested ${formatLkr(app.requestedAmountCents)}`}>
            <MoneyInput value={amount} onChange={setAmount} />
          </Field>
          <Field label="Approved tenure" required>
            <Input type="number" min={1} value={tenure} onChange={(e) => setTenure(e.target.value)} />
          </Field>
          <Field label="Comments" className="col-span-2">
            <Textarea rows={2} value={comments} onChange={(e) => setComments(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button disabled={!amount || amount > app.requestedAmountCents || Number(tenure) < 1 || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Approve
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Detail ───────────────────────────────────────────────────────────────

function SchedulePreview({ app }: { app: LoanApplication }) {
  const body = { productId: app.productId, principalCents: app.approvedAmountCents ?? app.requestedAmountCents, tenure: app.approvedTenure ?? app.tenure };
  const query = useQuery({ queryKey: ['loans', 'calculator', body], queryFn: () => calculate(body) });
  return (
    <QueryState query={query}>
      {(r) => (
        <div className="space-y-3">
          <ScheduleSummary result={r} />
          <p className="text-xs text-muted-foreground">Projected from today. Due dates are fixed when the loan is disbursed.</p>
          <ScheduleTable result={r} />
        </div>
      )}
    </QueryState>
  );
}

export function ApplicationDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { user } = useAuth();
  const canReview = useCan('loans.review');
  const canApprove = useCan('loans.approve');
  const canReject = canReview || canApprove;
  const query = useQuery({ queryKey: ['loan-applications', id], queryFn: () => apiGet<LoanApplication>(`/loan-applications/${id}`) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['loan-applications'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const act = async (path: string, body: object, done: string) => {
    try {
      await apiPost(`/loan-applications/${id}/${path}`, body);
      toast.success(done);
      refresh();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'DOCUMENTS_MISSING') {
        toast.error(`Upload the required documents first: ${(e.errors as string[] | undefined)?.map(humanize).join(', ') ?? ''}`);
      } else toast.error(errorMessage(e));
    }
  };

  return (
    <QueryState query={query}>
      {(a) => {
        const isMaker = idOf(a.createdBy) === user?.id;
        const isRecommender = idOf(a.recommendedBy) === user?.id;
        const editable = ['DRAFT', 'RETURNED'].includes(a.status);
        const inReview = ['SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED'].includes(a.status);
        const roleCodes = user?.roles.map((r) => r.code) ?? [];
        const amount = a.approvedAmountCents ?? a.requestedAmountCents;
        const inTier = !!a.approvalTier && a.approvalTier.roleCodes.some((r) => roleCodes.includes(r)) && (user?.approvalLimitCents ?? 0) >= a.requestedAmountCents;
        const cu = a.customerId;
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: 'Applications', to: '/loans/applications' }, { label: a.applicationNumber }]}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {a.applicationNumber} <StatusBadge status={a.status} />
                </span>
              }
              description={`${a.product.name} · ${formatLkr(amount)} over ${a.approvedTenure ?? a.tenure} ${a.product.repaymentFrequency === 'WEEKLY' ? 'weeks' : 'months'} · ${a.branchId.code}`}
              actions={
                <>
                  {editable && (
                    <Can perform="loans.create">
                      <Button asChild variant="outline">
                        <Link to={`/loans/applications/${id}/edit`}>
                          <Pencil /> Edit
                        </Link>
                      </Button>
                      <ConfirmDialog title="Submit for review?" description="The application is locked for editing while it is reviewed." reason="optional" confirmLabel="Submit" onConfirm={(c) => act('submit', c ? { comments: c } : {}, 'Submitted for review')} trigger={<Button><Send /> Submit</Button>} />
                    </Can>
                  )}
                  {a.status === 'SUBMITTED' && canReview && !isMaker && (
                    <Button variant="outline" onClick={() => void act('start-review', {}, 'Review started')}>
                      Start review
                    </Button>
                  )}
                  {['SUBMITTED', 'UNDER_REVIEW'].includes(a.status) && canReview && !isMaker && <RecommendDialog app={a} onDone={refresh} />}
                  {a.status === 'RECOMMENDED' && canApprove && !isMaker && !isRecommender && inTier && <ApproveDialog app={a} onDone={refresh} />}
                  {inReview && canReject && !isMaker && (
                    <>
                      <ConfirmDialog title="Return for correction?" reason="required" confirmLabel="Return" onConfirm={(reason) => act('return', { reason }, 'Returned to the maker')} trigger={<Button variant="outline"><Undo2 /> Return</Button>} />
                      <ConfirmDialog title="Reject this application?" description="This is final. The customer must apply again." destructive reason="required" confirmLabel="Reject" onConfirm={(reason) => act('reject', { reason }, 'Application rejected')} trigger={<Button variant="destructive"><XCircle /> Reject</Button>} />
                    </>
                  )}
                  {a.status === 'APPROVED' && (
                    <Can perform="loans.disburse">
                      <DisburseDialog app={a} />
                    </Can>
                  )}
                  {['DRAFT', 'RETURNED', 'APPROVED', ...(isMaker ? ['SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED'] : [])].includes(a.status) && (
                    <Can perform="loans.create">
                      <ConfirmDialog title="Cancel this application?" destructive reason="required" confirmLabel="Cancel application" onConfirm={(reason) => act('cancel', { reason }, 'Application cancelled')} trigger={<Button variant="ghost">Cancel application</Button>} />
                    </Can>
                  )}
                  {a.status === 'DISBURSED' && a.loanId && (
                    <Button asChild>
                      <Link to={`/loans/${a.loanId}`}>
                        Open loan <ArrowRight />
                      </Link>
                    </Button>
                  )}
                </>
              }
            />
            {a.status === 'RECOMMENDED' && canApprove && !isMaker && !isRecommender && !inTier && (
              <Alert className="mb-4">
                <AlertTitle>Outside your approval authority</AlertTitle>
                <AlertDescription>
                  This amount needs the “{a.approvalTier?.name}” tier ({a.approvalTier?.roleCodes.map(humanize).join(', ')}).
                </AlertDescription>
              </Alert>
            )}
            {(a.status === 'RETURNED' || a.status === 'REJECTED') && a.decisionNotes && (
              <Alert variant={a.status === 'REJECTED' ? 'destructive' : 'default'} className="mb-4">
                <AlertTitle>{a.status === 'REJECTED' ? 'Rejected' : 'Returned for correction'}</AlertTitle>
                <AlertDescription>{a.decisionNotes}</AlertDescription>
              </Alert>
            )}
            {editable && cu?.kyc?.status !== 'VERIFIED' && (
              <Alert className="mb-4">
                <AlertTitle>Applicant KYC is {humanize(cu?.kyc?.status).toLowerCase()}</AlertTitle>
                <AlertDescription>
                  KYC must be verified before submission. <Link to={`/customers/${cu?._id}`} className="underline">Open the customer</Link>
                </AlertDescription>
              </Alert>
            )}
            <Tabs defaultValue="overview">
              <TabsList className="mb-3">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="schedule">Schedule</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>
              <TabsContent value="overview" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Facility</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DetailList
                      items={[
                        { label: 'Requested', value: formatLkr(a.requestedAmountCents) },
                        { label: 'Approved', value: a.approvedAmountCents ? formatLkr(a.approvedAmountCents) : '—' },
                        { label: 'Tenure', value: `${a.tenure}${a.approvedTenure && a.approvedTenure !== a.tenure ? ` → ${a.approvedTenure}` : ''} ${a.product.repaymentFrequency === 'WEEKLY' ? 'weeks' : 'months'}` },
                        { label: 'Installment', value: formatLkr(a.installmentCents) },
                        { label: 'Rate', value: `${a.product.annualInterestRate}% p.a. ${humanize(a.product.interestMethod).toLowerCase()}` },
                        { label: 'Total interest', value: formatLkr(a.totalInterestCents) },
                        { label: 'Processing fee', value: formatLkr(a.processingFeeCents) },
                        { label: 'Documentation fee', value: formatLkr(a.documentationFeeCents) },
                        { label: 'Approval tier', value: a.approvalTier?.name ?? '—' },
                        { label: 'Loan officer', value: refName(a.loanOfficerId) },
                        { label: 'Purpose', value: a.purpose, full: true },
                      ]}
                    />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Applicant</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DetailList
                      items={[
                        { label: 'Customer', value: <Link to={`/customers/${cu?._id}`} className="text-primary hover:underline">{a.customerName} ({a.customerNumber})</Link>, full: true },
                        { label: 'NIC', value: <span className="font-mono">{cu?.nic ?? '—'}</span> },
                        { label: 'Mobile', value: cu?.mobile },
                        { label: 'KYC', value: <StatusBadge status={cu?.kyc?.status} /> },
                        { label: 'Risk rating', value: cu?.kyc?.riskRating ? humanize(cu.kyc.riskRating) : '—' },
                        { label: 'Declared income', value: cu?.monthlyIncomeCents != null ? formatLkr(cu.monthlyIncomeCents) : '—' },
                      ]}
                    />
                  </CardContent>
                </Card>
                {a.creditAssessment && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Credit assessment</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <DetailList
                        items={[
                          { label: 'Monthly income', value: formatLkr(a.creditAssessment.monthlyIncomeCents) },
                          { label: 'Monthly expenses', value: formatLkr(a.creditAssessment.monthlyExpensesCents) },
                          { label: 'Existing obligations', value: formatLkr(a.creditAssessment.existingObligationsCents) },
                          { label: 'Debt service ratio', value: a.creditAssessment.debtServiceRatio != null ? formatPercent(a.creditAssessment.debtServiceRatio) : '—' },
                          { label: 'Assessed by', value: `${refName(a.recommendedBy)} · ${formatDateTime(a.creditAssessment.assessedAt)}`, full: true },
                          a.creditAssessment.notes ? { label: 'Notes', value: a.creditAssessment.notes, full: true } : null,
                        ]}
                      />
                    </CardContent>
                  </Card>
                )}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Security</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <p className="mb-1 text-sm font-medium">Guarantors ({a.guarantors.length}/{a.product.minGuarantors} required)</p>
                      {a.guarantors.length ? (
                        <ul className="space-y-1 text-sm">
                          {a.guarantors.map((g) => (
                            <li key={g.customerId}>
                              <Link to={`/customers/${g.customerId}`} className="text-primary hover:underline">{g.name}</Link> <span className="text-muted-foreground">({g.customerNumber}{g.relationship ? ` · ${g.relationship}` : ''})</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-muted-foreground">None</p>
                      )}
                    </div>
                    <div>
                      <p className="mb-1 text-sm font-medium">Collateral{a.product.requiresCollateral ? ' (required)' : ''}</p>
                      {a.collateral.length ? (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Type</TableHead>
                              <TableHead>Description</TableHead>
                              <TableHead className="text-right">Value</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {a.collateral.map((c, i) => (
                              <TableRow key={i}>
                                <TableCell>{humanize(c.type)}</TableCell>
                                <TableCell>
                                  {c.description}
                                  {c.reference ? <span className="block text-xs text-muted-foreground">{c.reference}</span> : null}
                                </TableCell>
                                <TableCell className="tabular text-right">{c.valueCents ? formatLkr(c.valueCents) : '—'}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      ) : (
                        <p className="text-sm text-muted-foreground">None</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="schedule">
                <Card>
                  <CardContent>
                    <SchedulePreview app={a} />
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="documents">
                <Card>
                  <CardContent>
                    <DocumentsPanel entityType="LOAN_APPLICATION" entityId={a._id} required={a.product.requiredDocuments} />
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="history">
                <Card>
                  <CardContent>
                    {a.history.length ? (
                      <ol className="space-y-4 border-l pl-4">
                        {a.history.map((h) => (
                          <li key={h._id} className="relative">
                            <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-primary" aria-hidden />
                            <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                              {humanize(h.action)} <StatusBadge status={h.toStatus} />
                            </p>
                            {h.comments && <p className="text-sm text-muted-foreground">{h.comments}</p>}
                            <p className="text-xs text-muted-foreground">
                              {h.userName} ({h.roleCodes.map(humanize).join(', ')}) · {formatDateTime(h.createdAt)}
                              {h.amountCents ? ` · ${formatLkr(h.amountCents)}` : ''}
                            </p>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-sm text-muted-foreground">Created {formatDateTime(a.createdAt)} by {refName(a.createdBy)}. No workflow actions yet.</p>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        );
      }}
    </QueryState>
  );
}

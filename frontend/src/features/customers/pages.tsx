import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BadgeCheck, Loader2, MessageSquarePlus, Pencil, Plus, ShieldAlert, Send } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailList } from '@/components/common/detail-list';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { EmptyState, LoadingBlock, QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { InitialsAvatar, PersonCell } from '@/components/common/initials-avatar';
import { Field } from '@/components/forms/field';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useAuth, useCan } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiList, apiPatch, apiPost } from '@/lib/api/http';
import { formatDate, formatDateTime, formatLkr, humanize } from '@/lib/format';
import { DocumentsPanel } from '@/features/documents/documents-panel';
import { getInquiry } from '@/features/inquiries/api';
import { CUSTOMER_STATUSES, CUSTOMER_TYPES, INTERACTION_TYPES, KYC_STATUSES, RISK_RATINGS } from '@/features/shared/constants';
import { branchOf, type Customer } from './api';
import { CustomerForm, toCustomerDto, type CustomerFormValues } from './customer-form';
import { useResettableState } from '@/hooks/use-dialog-state';

const refName = (r: { fullName: string } | string | null | undefined) => (r && typeof r === 'object' ? r.fullName : '—');

// ── List ─────────────────────────────────────────────────────────────────

export function CustomersPage() {
  const { values, set } = useListParams();
  const query = useQuery({ queryKey: ['customers', 'list', values], queryFn: () => apiList<Customer>('/customers', values) });
  const columns: Column<Customer>[] = [
    { key: 'no', header: 'Customer No', sortKey: 'customerNumber', cell: (r) => <span className="font-medium text-primary">{r.customerNumber}</span> },
    { key: 'name', header: 'Name', sortKey: 'fullName', cell: (r) => <PersonCell name={r.fullName} sub={humanize(r.type)} /> },
    { key: 'id', header: 'NIC / Reg. no', cell: (r) => <span className="font-mono text-xs">{r.type === 'INDIVIDUAL' ? r.nic : r.businessRegNo}</span>, hideOnMobile: true },
    { key: 'mobile', header: 'Mobile', cell: (r) => r.mobile, hideOnMobile: true },
    { key: 'city', header: 'City', cell: (r) => r.address?.city, hideOnMobile: true },
    { key: 'branch', header: 'Branch', cell: (r) => branchOf(r.branchId).code, hideOnMobile: true },
    { key: 'kyc', header: 'KYC', cell: (r) => <StatusBadge status={r.kyc.status} /> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} />, hideOnMobile: true },
  ];
  return (
    <>
      <PageHeader
        title="Customers"
        description="Individual and corporate customers with KYC status"
        actions={
          <Can perform="customers.create">
            <Button asChild>
              <Link to="/customers/new">
                <Plus /> New customer
              </Link>
            </Button>
          </Can>
        }
      />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Name, NIC, mobile or number">
        <NativeSelect className="sm:w-36" value={values.type ?? ''} onChange={(e) => set({ type: e.target.value })} placeholder="All types" options={toOptions(CUSTOMER_TYPES, humanize)} />
        <NativeSelect className="sm:w-40" value={values.kycStatus ?? ''} onChange={(e) => set({ kycStatus: e.target.value })} placeholder="Any KYC" options={toOptions(KYC_STATUSES, humanize)} />
        <NativeSelect className="sm:w-36" value={values.status ?? ''} onChange={(e) => set({ status: e.target.value })} placeholder="Any status" options={toOptions(CUSTOMER_STATUSES, humanize)} />
        <BranchFilter value={values.branchId} onChange={(branchId) => set({ branchId })} />
      </TableToolbar>
      <DataTable
        columns={columns}
        rows={query.data?.items}
        rowKey={(r) => r._id}
        loading={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        meta={query.data?.meta}
        onPageChange={(page) => set({ page }, false)}
        sort={values.sort}
        onSortChange={(sort) => set({ sort })}
        rowHref={(r) => `/customers/${r._id}`}
      />
    </>
  );
}

// ── Create / edit ────────────────────────────────────────────────────────

interface DuplicateMatch {
  _id: string;
  customerNumber: string;
  fullName: string;
  nic?: string;
  mobile: string;
  branchId: { code: string } | string;
}

export function CustomerCreatePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const fromInquiry = params.get('fromInquiry');
  const inquiry = useQuery({ queryKey: ['inquiries', fromInquiry], queryFn: () => getInquiry(fromInquiry!), enabled: !!fromInquiry });
  const [duplicates, setDuplicates] = useState<DuplicateMatch[] | null>(null);
  const [pending, setPending] = useState<CustomerFormValues | null>(null);

  const save = useMutation({
    mutationFn: async (v: CustomerFormValues) => {
      const dto = toCustomerDto(v, false);
      if (fromInquiry) return (await apiPost<{ customer: Customer }>(`/inquiries/${fromInquiry}/convert`, dto)).customer;
      return apiPost<Customer>('/customers', dto);
    },
    onSuccess: (c) => {
      toast.success(`Customer ${c.customerNumber} registered`);
      void qc.invalidateQueries({ queryKey: ['customers'] });
      void qc.invalidateQueries({ queryKey: ['inquiries'] });
      navigate(`/customers/${c._id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  // Check NIC / mobile / BR number against existing customers before saving.
  const submit = async (v: CustomerFormValues) => {
    try {
      const matches = await apiGet<DuplicateMatch[]>('/customers/duplicates', { nic: v.type === 'INDIVIDUAL' ? v.nic : undefined, mobile: v.mobile, businessRegNo: v.type === 'CORPORATE' ? v.businessRegNo : undefined });
      if (matches.length) {
        setDuplicates(matches);
        setPending(v);
        return;
      }
    } catch {
      /* the API re-checks NIC uniqueness on save */
    }
    save.mutate(v);
  };

  if (fromInquiry && inquiry.isPending) return <LoadingBlock />;
  const inq = inquiry.data;
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Customers', to: '/customers' }, { label: 'New' }]}
        title={inq ? `Convert inquiry ${inq.inquiryNumber}` : 'Register customer'}
        description="The record is saved with KYC pending. Upload documents, then submit it for verification."
      />
      <CustomerForm
        defaultValues={inq ? { fullName: inq.name, mobile: inq.mobile, email: inq.email ?? '', nic: inq.nic ?? '', city: inq.city ?? '', branchId: typeof inq.branchId === 'object' ? inq.branchId._id : inq.branchId } : {}}
        submitting={save.isPending}
        onSubmit={(v) => void submit(v)}
        onCancel={() => navigate(-1)}
      />
      <Dialog open={!!duplicates} onOpenChange={(o) => !o && setDuplicates(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-warning" /> Possible duplicate
            </DialogTitle>
            <DialogDescription>These existing customers share the NIC, mobile or registration number.</DialogDescription>
          </DialogHeader>
          <ul className="divide-y rounded-md border text-sm">
            {duplicates?.map((d) => (
              <li key={d._id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div>
                  <p className="font-medium">{d.fullName}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.customerNumber} · {d.nic ?? d.mobile} · {typeof d.branchId === 'object' ? d.branchId.code : ''}
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link to={`/customers/${d._id}`}>Open</Link>
                </Button>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDuplicates(null)}>
              Go back
            </Button>
            <Button
              onClick={() => {
                setDuplicates(null);
                if (pending) save.mutate(pending);
              }}
            >
              Save anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function toFormValues(c: Customer): Partial<CustomerFormValues> {
  return {
    type: c.type,
    title: c.title ?? '',
    fullName: c.fullName,
    nameWithInitials: c.nameWithInitials ?? '',
    nic: c.nicMasked ? '' : (c.nic ?? ''),
    dateOfBirth: c.dateOfBirth?.slice(0, 10) ?? '',
    gender: c.gender ?? '',
    maritalStatus: c.maritalStatus ?? '',
    occupation: c.occupation ?? '',
    employer: c.employer ?? '',
    monthlyIncomeCents: c.monthlyIncomeCents ?? null,
    businessRegNo: c.businessRegNo ?? '',
    dateOfIncorporation: c.dateOfIncorporation?.slice(0, 10) ?? '',
    natureOfBusiness: c.natureOfBusiness ?? '',
    contactName: c.contactPerson?.name ?? '',
    contactDesignation: c.contactPerson?.designation ?? '',
    contactMobile: c.contactPerson?.mobile ?? '',
    mobile: c.mobile,
    phone: c.phone ?? '',
    email: c.email ?? '',
    line1: c.address.line1,
    line2: c.address.line2 ?? '',
    city: c.address.city,
    district: c.address.district,
    province: c.address.province,
    postalCode: c.address.postalCode ?? '',
    preferredLanguage: c.preferredLanguage ?? '',
  };
}

export function CustomerEditPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['customers', id], queryFn: () => apiGet<Customer>(`/customers/${id}`) });
  const save = useMutation({
    mutationFn: (v: CustomerFormValues) => apiPatch<Customer>(`/customers/${id}`, toCustomerDto(v, true)),
    onSuccess: () => {
      toast.success('Customer updated');
      void qc.invalidateQueries({ queryKey: ['customers'] });
      navigate(`/customers/${id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <QueryState query={query}>
      {(c) => (
        <>
          <PageHeader breadcrumbs={[{ label: 'Customers', to: '/customers' }, { label: c.customerNumber, to: `/customers/${id}` }, { label: 'Edit' }]} title={`Edit ${c.fullName}`} />
          {c.kyc.status === 'VERIFIED' && (
            <Alert className="mb-4">
              <ShieldAlert />
              <AlertTitle>KYC is verified</AlertTitle>
              <AlertDescription>Changing identity or address details sends the customer back for KYC re-verification.</AlertDescription>
            </Alert>
          )}
          <CustomerForm isEdit defaultValues={toFormValues(c)} submitting={save.isPending} onSubmit={(v) => save.mutate(v)} onCancel={() => navigate(-1)} />
        </>
      )}
    </QueryState>
  );
}

// ── Customer 360 ─────────────────────────────────────────────────────────

interface KycReview {
  _id: string;
  action: string;
  riskRating?: string;
  isPep?: boolean;
  remarks: string;
  userName: string;
  createdAt: string;
}

function KycTab({ customer }: { customer: Customer }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const reqs = useQuery({ queryKey: ['customers', customer._id, 'kyc-req'], queryFn: () => apiGet<{ required: string[]; present: string[]; missing: string[] }>(`/customers/${customer._id}/kyc/requirements`) });
  const history = useQuery({ queryKey: ['customers', customer._id, 'kyc-history'], queryFn: () => apiGet<KycReview[]>(`/customers/${customer._id}/kyc/history`) });
  const [risk, setRisk] = useState(customer.kyc.riskRating ?? 'LOW');
  const [pep, setPep] = useState(customer.kyc.isPep);
  const [remarks, setRemarks] = useState('');
  const refresh = () => void qc.invalidateQueries({ queryKey: ['customers'] });
  const act = async (path: string, body: object, done: string) => {
    try {
      await apiPost(`/customers/${customer._id}/kyc/${path}`, body);
      toast.success(done);
      setRemarks('');
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const submittedBy = customer.kyc.submittedBy;
  const isMaker = !!user && !!submittedBy && (typeof submittedBy === 'string' ? submittedBy : submittedBy._id) === user.id;
  const k = customer.kyc;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            KYC status <StatusBadge status={k.status} />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <DetailList
            items={[
              { label: 'Risk rating', value: k.riskRating ? <StatusBadge status={k.riskRating} /> : '—' },
              { label: 'Politically exposed', value: k.isPep ? 'Yes' : 'No' },
              { label: 'Submitted', value: k.submittedAt ? `${formatDateTime(k.submittedAt)} · ${refName(k.submittedBy)}` : '—' },
              { label: 'Reviewed', value: k.reviewedAt ? `${formatDateTime(k.reviewedAt)} · ${refName(k.reviewedBy)}` : '—' },
              k.remarks ? { label: 'Remarks', value: k.remarks, full: true } : null,
            ]}
          />
          {reqs.data && reqs.data.missing.length > 0 && (
            <Alert>
              <AlertTriangle />
              <AlertTitle>Documents missing</AlertTitle>
              <AlertDescription>Upload {reqs.data.missing.map(humanize).join(', ')} on the Documents tab before submitting.</AlertDescription>
            </Alert>
          )}
          {(k.status === 'PENDING' || k.status === 'REJECTED') && (
            <Can perform="customers.update">
              <div className="space-y-2 rounded-lg border p-3">
                <Field label="Remarks for the verifier (optional)">
                  <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                </Field>
                <Button disabled={!!reqs.data?.missing.length} onClick={() => void act('submit', remarks ? { remarks } : {}, 'Submitted for KYC verification')}>
                  <Send /> Submit for verification
                </Button>
              </div>
            </Can>
          )}
          {k.status === 'SUBMITTED' && (
            <Can perform="kyc.verify">
              {isMaker ? (
                <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">You submitted this KYC, so another user must verify it.</p>
              ) : (
                <div className="space-y-3 rounded-lg border p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Risk rating" required>
                      <NativeSelect value={risk} onChange={(e) => setRisk(e.target.value)} options={toOptions(RISK_RATINGS, humanize)} />
                    </Field>
                    <div className="flex items-end gap-2 pb-2">
                      <Checkbox id="pep" checked={pep} onCheckedChange={(v) => setPep(v === true)} />
                      <Label htmlFor="pep">Politically exposed person</Label>
                    </div>
                  </div>
                  <Field label="Remarks" hint="Required when rejecting">
                    <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => void act('verify', { riskRating: risk, isPep: pep, ...(remarks ? { remarks } : {}) }, 'KYC verified')}>
                      <BadgeCheck /> Verify
                    </Button>
                    <Button variant="destructive" disabled={remarks.trim().length < 3} onClick={() => void act('reject', { remarks }, 'KYC rejected')}>
                      Reject
                    </Button>
                  </div>
                </div>
              )}
            </Can>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Review history</CardTitle>
        </CardHeader>
        <CardContent>
          <QueryState query={history}>
            {(rows) =>
              rows.length ? (
                <ol className="space-y-3 border-l pl-4">
                  {rows.map((r) => (
                    <li key={r._id} className="relative">
                      <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-primary" aria-hidden />
                      <p className="text-sm font-medium">{humanize(r.action)}</p>
                      {r.remarks && <p className="text-sm text-muted-foreground">{r.remarks}</p>}
                      <p className="text-xs text-muted-foreground">
                        {r.userName} · {formatDateTime(r.createdAt)}
                        {r.riskRating ? ` · ${humanize(r.riskRating)} risk` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">No reviews yet.</p>
              )
            }
          </QueryState>
        </CardContent>
      </Card>
    </div>
  );
}

interface Interaction {
  _id: string;
  type: string;
  subject: string;
  notes: string;
  occurredAt: string;
  followUpDate?: string | null;
  createdBy?: { fullName: string };
}

function InteractionsTab({ customerId }: { customerId: string }) {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ['customers', customerId, 'interactions', page], queryFn: () => apiList<Interaction>(`/customers/${customerId}/interactions`, { page, limit: 20 }) });
  const [open, setOpen] = useState(false);
  const [form, setForm, resetForm] = useResettableState(() => ({ type: 'CALL', subject: '', notes: '', followUpDate: '' }));
  const save = useMutation({
    mutationFn: () => apiPost(`/customers/${customerId}/interactions`, { type: form.type, subject: form.subject, notes: form.notes || undefined, followUpDate: form.followUpDate || undefined }),
    onSuccess: () => {
      toast.success('Interaction logged');
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['customers', customerId, 'interactions'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-3">
      <Can perform="customers.update">
        <Dialog
          open={open}
          onOpenChange={(o) => {
            if (o) {
              resetForm();
              save.reset();
            }
            setOpen(o);
          }}
        >
          <DialogTrigger asChild>
            <Button variant="outline">
              <MessageSquarePlus /> Log interaction
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Log interaction</DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <NativeSelect value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} options={toOptions(INTERACTION_TYPES, humanize)} />
              </Field>
              <Field label="Follow-up date">
                <Input type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} />
              </Field>
              <Field label="Subject" required className="col-span-2">
                <Input value={form.subject} maxLength={150} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              </Field>
              <Field label="Notes" className="col-span-2">
                <Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </Field>
            </div>
            <DialogFooter>
              <Button disabled={form.subject.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>
                {save.isPending && <Loader2 className="animate-spin" />} Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Can>
      <QueryState query={query}>
        {(d) =>
          d.items.length ? (
            <Card className="divide-y py-0">
              {d.items.map((i) => (
                <div key={i._id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start">
                  <StatusBadge status={i.type} className="w-fit" />
                  <div className="min-w-0 flex-1 sm:px-3">
                    <p className="font-medium">{i.subject}</p>
                    {i.notes && <p className="text-sm whitespace-pre-line text-muted-foreground">{i.notes}</p>}
                  </div>
                  <p className="text-xs text-muted-foreground sm:text-right">
                    {formatDateTime(i.occurredAt)}
                    <br />
                    {i.createdBy?.fullName}
                    {i.followUpDate ? ` · follow up ${formatDate(i.followUpDate)}` : ''}
                  </p>
                </div>
              ))}
              {d.meta.pages > 1 && (
                <div className="flex justify-between px-4 py-2">
                  <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    Newer
                  </Button>
                  <Button variant="ghost" size="sm" disabled={page >= d.meta.pages} onClick={() => setPage(page + 1)}>
                    Older
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <EmptyState title="No interactions" description="Calls, visits and meetings with this customer appear here." />
          )
        }
      </QueryState>
    </div>
  );
}

interface LoanRow {
  _id: string;
  loanNumber: string;
  product: { name: string };
  principalCents: number;
  totalOutstandingCents: number;
  dpd: number;
  status: string;
  arrearsBucket: string;
  disbursementDate: string;
}
interface ApplicationRow {
  _id: string;
  applicationNumber: string;
  product: { name: string };
  requestedAmountCents: number;
  status: string;
  createdAt: string;
}

function LoansTab({ customerId }: { customerId: string }) {
  const loans = useQuery({ queryKey: ['loans', 'customer', customerId], queryFn: () => apiList<LoanRow>('/loans', { customerId, limit: 100 }) });
  const apps = useQuery({ queryKey: ['loan-applications', 'customer', customerId], queryFn: () => apiList<ApplicationRow>('/loan-applications', { customerId, limit: 100 }) });
  const loanCols: Column<LoanRow>[] = [
    { key: 'no', header: 'Loan', cell: (r) => <span className="font-medium">{r.loanNumber}</span> },
    { key: 'product', header: 'Product', cell: (r) => r.product.name, hideOnMobile: true },
    { key: 'date', header: 'Disbursed', cell: (r) => formatDate(r.disbursementDate), hideOnMobile: true },
    { key: 'principal', header: 'Principal', align: 'right', cell: (r) => formatLkr(r.principalCents) },
    { key: 'os', header: 'Outstanding', align: 'right', cell: (r) => formatLkr(r.totalOutstandingCents) },
    { key: 'dpd', header: 'DPD', align: 'right', cell: (r) => r.dpd },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status === 'ACTIVE' ? r.arrearsBucket : r.status} /> },
  ];
  const appCols: Column<ApplicationRow>[] = [
    { key: 'no', header: 'Application', cell: (r) => <span className="font-medium">{r.applicationNumber}</span> },
    { key: 'product', header: 'Product', cell: (r) => r.product.name, hideOnMobile: true },
    { key: 'date', header: 'Created', cell: (r) => formatDate(r.createdAt), hideOnMobile: true },
    { key: 'amount', header: 'Requested', align: 'right', cell: (r) => formatLkr(r.requestedAmountCents) },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="font-medium">Loan accounts</h3>
        <DataTable columns={loanCols} rows={loans.data?.items} rowKey={(r) => r._id} loading={loans.isPending} error={loans.error} rowHref={(r) => `/loans/${r._id}`} empty={<EmptyState title="No loans" />} />
      </section>
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-medium">Applications</h3>
          <Can perform="loans.create">
            <Button asChild size="sm" variant="outline">
              <Link to={`/loans/applications/new?customerId=${customerId}`}>
                <Plus /> New application
              </Link>
            </Button>
          </Can>
        </div>
        <DataTable columns={appCols} rows={apps.data?.items} rowKey={(r) => r._id} loading={apps.isPending} error={apps.error} rowHref={(r) => `/loans/applications/${r._id}`} empty={<EmptyState title="No applications" />} />
      </section>
    </div>
  );
}

export function CustomerDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const canLoans = useCan('loans.read');
  const query = useQuery({ queryKey: ['customers', id], queryFn: () => apiGet<Customer>(`/customers/${id}`) });
  const kycReq = useQuery({ queryKey: ['customers', id, 'kyc-req'], queryFn: () => apiGet<{ required: string[] }>(`/customers/${id}/kyc/requirements`) });
  const setStatus = async (status: string, reason: string) => {
    try {
      await apiPost(`/customers/${id}/status`, { status, ...(reason ? { reason } : {}) });
      toast.success(`Customer marked ${humanize(status).toLowerCase()}`);
      void qc.invalidateQueries({ queryKey: ['customers'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <QueryState query={query}>
      {(c) => {
        const individual = c.type === 'INDIVIDUAL';
        const a = c.address;
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: 'Customers', to: '/customers' }, { label: c.customerNumber }]}
              title={
                <span className="flex flex-wrap items-center gap-3">
                  <InitialsAvatar name={c.fullName} className="size-11 text-sm" />
                  <span>
                    {c.title ? `${c.title}. ` : ''}
                    {c.fullName}
                  </span>
                  <span className="flex items-center gap-2">
                    <StatusBadge status={c.status} /> <StatusBadge status={c.kyc.status} label={`KYC ${humanize(c.kyc.status).toLowerCase()}`} />
                  </span>
                </span>
              }
              description={`${c.customerNumber} · ${humanize(c.type)} · ${branchOf(c.branchId).code} · since ${formatDate(c.createdAt)}`}
              actions={
                <Can perform="customers.update">
                  <Button asChild variant="outline">
                    <Link to={`/customers/${id}/edit`}>
                      <Pencil /> Edit
                    </Link>
                  </Button>
                  {CUSTOMER_STATUSES.filter((s) => s !== c.status).map((s) => (
                    <ConfirmDialog
                      key={s}
                      title={`Mark customer as ${humanize(s).toLowerCase()}?`}
                      description={s === 'BLACKLISTED' ? 'Blacklisted customers cannot apply for new loans.' : undefined}
                      reason={s === 'ACTIVE' ? 'optional' : 'required'}
                      destructive={s === 'BLACKLISTED'}
                      onConfirm={(reason) => setStatus(s, reason)}
                      trigger={<Button variant={s === 'BLACKLISTED' ? 'destructive' : 'outline'}>{s === 'ACTIVE' ? 'Reactivate' : humanize(s)}</Button>}
                    />
                  ))}
                </Can>
              }
            />
            {c.status === 'BLACKLISTED' && (
              <Alert variant="destructive" className="mb-4">
                <ShieldAlert />
                <AlertTitle>Blacklisted</AlertTitle>
                <AlertDescription>{c.statusReason || 'No reason recorded.'}</AlertDescription>
              </Alert>
            )}
            <Tabs defaultValue="profile">
              <TabsList className="mb-3">
                <TabsTrigger value="profile">Profile</TabsTrigger>
                <TabsTrigger value="kyc">KYC</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
                {canLoans && <TabsTrigger value="loans">Loans</TabsTrigger>}
                <TabsTrigger value="interactions">Interactions</TabsTrigger>
              </TabsList>
              <TabsContent value="profile" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{individual ? 'Personal details' : 'Business details'}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DetailList
                      items={
                        individual
                          ? [
                              { label: 'NIC', value: <span className="font-mono">{c.nic}</span> },
                              { label: 'Name with initials', value: c.nameWithInitials || '—' },
                              { label: 'Date of birth', value: formatDate(c.dateOfBirth) },
                              { label: 'Gender', value: humanize(c.gender ?? '') || '—' },
                              { label: 'Marital status', value: humanize(c.maritalStatus ?? '') || '—' },
                              { label: 'Occupation', value: c.occupation || '—' },
                              { label: 'Employer', value: c.employer || '—' },
                              { label: 'Monthly income', value: c.monthlyIncomeCents != null ? formatLkr(c.monthlyIncomeCents) : '—' },
                            ]
                          : [
                              { label: 'Registration no.', value: c.businessRegNo },
                              { label: 'Incorporated', value: formatDate(c.dateOfIncorporation) },
                              { label: 'Nature of business', value: c.natureOfBusiness || '—' },
                              { label: 'Monthly turnover', value: c.monthlyIncomeCents != null ? formatLkr(c.monthlyIncomeCents) : '—' },
                              { label: 'Contact person', value: c.contactPerson ? `${c.contactPerson.name}${c.contactPerson.designation ? ` (${c.contactPerson.designation})` : ''}` : '—' },
                              { label: 'Contact mobile', value: c.contactPerson?.mobile || '—' },
                            ]
                      }
                    />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Contact</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DetailList
                      items={[
                        { label: 'Mobile', value: <a href={`tel:${c.mobile}`} className="text-primary hover:underline">{c.mobile}</a> },
                        { label: 'Landline', value: c.phone || '—' },
                        { label: 'E-mail', value: c.email || '—' },
                        { label: 'Language', value: humanize(c.preferredLanguage ?? '') || '—' },
                        { label: 'Address', value: [a.line1, a.line2, a.city, a.postalCode].filter(Boolean).join(', '), full: true },
                        { label: 'District', value: a.district },
                        { label: 'Province', value: a.province },
                        { label: 'Relationship officer', value: c.relationshipOfficerId?.fullName ?? '—' },
                        { label: 'Registered by', value: refName(c.createdBy) },
                      ]}
                    />
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="kyc">
                <KycTab customer={c} />
              </TabsContent>
              <TabsContent value="documents">
                <Card>
                  <CardContent>
                    <DocumentsPanel entityType="CUSTOMER" entityId={c._id} required={kycReq.data?.required} />
                  </CardContent>
                </Card>
              </TabsContent>
              {canLoans && (
                <TabsContent value="loans">
                  <LoansTab customerId={c._id} />
                </TabsContent>
              )}
              <TabsContent value="interactions">
                <InteractionsTab customerId={c._id} />
              </TabsContent>
            </Tabs>
          </>
        );
      }}
    </QueryState>
  );
}

// ── KYC queue ────────────────────────────────────────────────────────────

export function KycQueuePage() {
  const { values, set } = useListParams({ kycStatus: 'SUBMITTED' });
  const query = useQuery({ queryKey: ['customers', 'kyc-queue', values], queryFn: () => apiList<Customer>('/customers', { ...values, sort: values.sort ?? 'createdAt' }) });
  const columns: Column<Customer>[] = [
    { key: 'no', header: 'Customer', cell: (r) => <span className="font-medium">{r.customerNumber}</span> },
    { key: 'name', header: 'Name', cell: (r) => r.fullName },
    { key: 'type', header: 'Type', cell: (r) => humanize(r.type), hideOnMobile: true },
    { key: 'branch', header: 'Branch', cell: (r) => branchOf(r.branchId).code, hideOnMobile: true },
    { key: 'submitted', header: 'Submitted', cell: (r) => (r.kyc.submittedAt ? formatDateTime(r.kyc.submittedAt) : '—') },
    { key: 'by', header: 'By', cell: (r) => refName(r.kyc.submittedBy), hideOnMobile: true },
    { key: 'kyc', header: 'KYC', cell: (r) => <StatusBadge status={r.kyc.status} /> },
  ];
  return (
    <>
      <PageHeader title="KYC verification queue" description="Customers waiting for a second user to verify their identity documents" />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })}>
        <NativeSelect className="sm:w-40" value={values.kycStatus ?? ''} onChange={(e) => set({ kycStatus: e.target.value })} placeholder="Any KYC" options={toOptions(KYC_STATUSES, humanize)} />
        <BranchFilter value={values.branchId} onChange={(branchId) => set({ branchId })} />
      </TableToolbar>
      <DataTable
        columns={columns}
        rows={query.data?.items}
        rowKey={(r) => r._id}
        loading={query.isPending}
        error={query.error}
        meta={query.data?.meta}
        onPageChange={(page) => set({ page }, false)}
        rowHref={(r) => `/customers/${r._id}`}
        empty={<EmptyState title="Queue is clear" description="No customers are waiting for KYC verification." />}
      />
    </>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Loader2, MessageSquarePlus, Plus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailList } from '@/components/common/detail-list';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { PersonCell } from '@/components/common/initials-avatar';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiList, apiPatch, apiPost } from '@/lib/api/http';
import { businessToday, formatDate, formatDateTime, formatLkr, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useActiveProducts, useUserLookup } from '@/features/shared/api';
import { INQUIRY_SOURCES, INQUIRY_STATUSES, INQUIRY_TRANSITIONS, INQUIRY_TYPES } from '@/features/shared/constants';
import { DocumentsPanel } from '@/features/documents/documents-panel';
import { getInquiry, type Inquiry } from './api';

const branchCode = (b: Inquiry['branchId']) => (typeof b === 'string' ? '' : b.code);

// ── List ─────────────────────────────────────────────────────────────────

export function InquiriesPage() {
  const { values, set, page } = useListParams();
  const query = useQuery({
    queryKey: ['inquiries', values],
    queryFn: () => apiList<Inquiry>('/inquiries', values),
  });
  const stats = useQuery({ queryKey: ['inquiries', 'stats', values.branchId], queryFn: () => apiGet<{ byStatus: Record<string, number>; followUpsDueToday: number; followUpsOverdue: number }>('/inquiries/stats', { branchId: values.branchId }) });
  const today = businessToday();

  const columns: Column<Inquiry>[] = [
    { key: 'no', header: 'Inquiry', sortKey: 'createdAt', cell: (r) => <span className="font-medium">{r.inquiryNumber}</span> },
    { key: 'name', header: 'Name', cell: (r) => <PersonCell name={r.name} /> },
    { key: 'mobile', header: 'Mobile', cell: (r) => r.mobile, hideOnMobile: true },
    { key: 'type', header: 'Interest', cell: (r) => humanize(r.inquiryType), hideOnMobile: true },
    { key: 'amount', header: 'Amount (LKR)', align: 'right', cell: (r) => (r.requestedAmountCents ? formatLkr(r.requestedAmountCents) : '—'), hideOnMobile: true },
    { key: 'source', header: 'Source', cell: (r) => humanize(r.source), hideOnMobile: true },
    {
      key: 'follow',
      header: 'Next follow-up',
      sortKey: 'nextFollowUpDate',
      cell: (r) => (r.nextFollowUpDate ? <span className={cn(r.nextFollowUpDate.slice(0, 10) < today && 'font-medium text-destructive')}>{formatDate(r.nextFollowUpDate)}</span> : '—'),
    },
    { key: 'officer', header: 'Assigned', cell: (r) => r.assignedTo?.fullName ?? '—', hideOnMobile: true },
    { key: 'branch', header: 'Branch', cell: (r) => branchCode(r.branchId), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <>
      <PageHeader title="Inquiries" description="Walk-in, phone and online leads with follow-up tracking" actions={<Can perform="inquiries.manage"><InquiryFormDialog /></Can>} />
      {stats.data && (
        <div className="mb-4 flex flex-wrap gap-2">
          {INQUIRY_STATUSES.map((s) => (
            <button key={s} type="button" onClick={() => set({ status: values.status === s ? null : s })} className={cn('rounded-full border px-3 py-1 text-xs', values.status === s ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
              {humanize(s)} · {stats.data.byStatus[s] ?? 0}
            </button>
          ))}
          <button type="button" onClick={() => set({ followUp: values.followUp === 'overdue' ? null : 'overdue' })} className={cn('rounded-full border px-3 py-1 text-xs', values.followUp === 'overdue' ? 'border-destructive bg-destructive text-white' : 'border-destructive/40 text-destructive hover:bg-destructive/10')}>
            Overdue follow-ups · {stats.data.followUpsOverdue}
          </button>
          <button type="button" onClick={() => set({ followUp: values.followUp === 'today' ? null : 'today' })} className={cn('rounded-full border px-3 py-1 text-xs', values.followUp === 'today' ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
            Due today · {stats.data.followUpsDueToday}
          </button>
        </div>
      )}
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Name, mobile, NIC or number">
        <NativeSelect className="sm:w-44" value={values.source ?? ''} onChange={(e) => set({ source: e.target.value })} placeholder="All sources" options={toOptions(INQUIRY_SOURCES, humanize)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={values.mine === 'true'} onChange={(e) => set({ mine: e.target.checked ? 'true' : null })} /> Assigned to me
        </label>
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
        onPageChange={(p) => set({ page: p }, false)}
        sort={values.sort}
        onSortChange={(sort) => set({ sort })}
        rowHref={(r) => `/inquiries/${r._id}`}
      />
      <span className="sr-only">Page {page}</span>
    </>
  );
}

// ── Create / edit ────────────────────────────────────────────────────────

const inquirySchema = z.object({
  source: z.string().min(1, 'Select a source'),
  inquiryType: z.string().optional(),
  name: z.string().trim().min(2, 'Enter the name').max(150),
  mobile: z.string().trim().regex(/^(?:\+94|0)7\d{8}$/, 'Use 07XXXXXXXX'),
  email: z.union([z.literal(''), z.string().email('Invalid e-mail')]).optional(),
  nic: z.string().optional(),
  city: z.string().max(80).optional(),
  productId: z.string().optional(),
  requestedAmountCents: z.number().int().positive().nullable().optional(),
  requestedTenureMonths: z.union([z.literal(''), z.coerce.number().int().min(1).max(120)]).optional(),
  notes: z.string().max(2000).optional(),
  assignedTo: z.string().optional(),
  nextFollowUpDate: z.string().optional(),
});
type InquiryForm = z.input<typeof inquirySchema>;

function compact<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== null && v !== undefined)) as Partial<T>;
}

/** Form values for a new inquiry, or the current values of the one being edited. */
function inquiryDefaults(inquiry?: Inquiry): InquiryForm {
  return inquiry
    ? {
        source: inquiry.source,
        inquiryType: inquiry.inquiryType,
        name: inquiry.name,
        mobile: inquiry.mobile,
        email: inquiry.email ?? '',
        nic: inquiry.nic ?? '',
        city: inquiry.city ?? '',
        productId: typeof inquiry.productId === 'object' && inquiry.productId ? inquiry.productId._id : '',
        requestedAmountCents: inquiry.requestedAmountCents ?? null,
        requestedTenureMonths: inquiry.requestedTenureMonths ?? '',
        notes: inquiry.notes ?? '',
        assignedTo: inquiry.assignedTo?._id ?? '',
        nextFollowUpDate: inquiry.nextFollowUpDate?.slice(0, 10) ?? '',
      }
    : { source: 'WALK_IN', inquiryType: 'LOAN', name: '', mobile: '', nextFollowUpDate: '' };
}

export function InquiryFormDialog({ inquiry }: { inquiry?: Inquiry }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const products = useActiveProducts();
  const officers = useUserLookup('inquiries.manage');
  const form = useForm<InquiryForm>({
    resolver: zodResolver(inquirySchema),
    defaultValues: inquiryDefaults(inquiry),
  });
  const save = useMutation({
    mutationFn: (values: InquiryForm) => {
      const all = { ...values, requestedTenureMonths: values.requestedTenureMonths === '' ? undefined : Number(values.requestedTenureMonths) };
      // On edit, emptied fields are sent as null so the server clears them; a new inquiry simply omits them.
      const body = inquiry ? Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v === '' || v === undefined ? null : v])) : compact(all);
      return inquiry ? apiPatch<Inquiry>(`/inquiries/${inquiry._id}`, body) : apiPost<Inquiry>('/inquiries', body);
    },
    onSuccess: (saved) => {
      toast.success(inquiry ? 'Inquiry updated' : `Inquiry ${saved.inquiryNumber} created`);
      void qc.invalidateQueries({ queryKey: ['inquiries'] });
      setOpen(false);
      if (!inquiry) navigate(`/inquiries/${saved._id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const err = form.formState.errors;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          form.reset(inquiryDefaults(inquiry));
          save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>{inquiry ? <Button variant="outline">Edit</Button> : <Button><Plus /> New inquiry</Button>}</DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{inquiry ? `Edit ${inquiry.inquiryNumber}` : 'New inquiry'}</DialogTitle>
        </DialogHeader>
        <form id="inquiry-form" onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
          <Field label="Name" required error={err.name?.message}>
            <Input {...form.register('name')} />
          </Field>
          <Field label="Mobile" required error={err.mobile?.message}>
            <Input inputMode="tel" {...form.register('mobile')} />
          </Field>
          <Field label="Source" required error={err.source?.message}>
            <NativeSelect options={toOptions(INQUIRY_SOURCES, humanize)} {...form.register('source')} />
          </Field>
          <Field label="Interested in">
            <NativeSelect options={toOptions(INQUIRY_TYPES, humanize)} {...form.register('inquiryType')} />
          </Field>
          <Field label="Product">
            <NativeSelect placeholder="—" options={(products.data ?? []).map((p) => ({ value: p._id, label: p.name }))} {...form.register('productId')} />
          </Field>
          <Field label="Requested amount">
            <Controller control={form.control} name="requestedAmountCents" render={({ field }) => <MoneyInput value={field.value ?? null} onChange={field.onChange} />} />
          </Field>
          <Field label="Tenure (months)" error={err.requestedTenureMonths?.message}>
            <Input type="number" min={1} {...form.register('requestedTenureMonths')} />
          </Field>
          <Field label="NIC">
            <Input {...form.register('nic')} />
          </Field>
          <Field label="E-mail" error={err.email?.message}>
            <Input type="email" {...form.register('email')} />
          </Field>
          <Field label="City">
            <Input {...form.register('city')} />
          </Field>
          <Field label="Assign to">
            <NativeSelect placeholder="Me" options={(officers.data ?? []).map((u) => ({ value: u._id, label: u.fullName }))} {...form.register('assignedTo')} />
          </Field>
          <Field label="Next follow-up">
            <Input type="date" min={businessToday()} {...form.register('nextFollowUpDate')} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea rows={3} {...form.register('notes')} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="inquiry-form" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Detail ───────────────────────────────────────────────────────────────

function FollowUpDialog({ inquiry }: { inquiry: Inquiry }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('CONTACTED');
  const [next, setNext] = useState('');
  const save = useMutation({
    mutationFn: () => apiPost(`/inquiries/${inquiry._id}/follow-ups`, compact({ note, status, nextFollowUpDate: next })),
    onSuccess: () => {
      toast.success('Follow-up recorded');
      void qc.invalidateQueries({ queryKey: ['inquiries'] });
      setOpen(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setNote('');
          setStatus('CONTACTED');
          setNext('');
          save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <MessageSquarePlus /> Log follow-up
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Log follow-up</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="What happened?" required>
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status after">
              <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} options={toOptions(['CONTACTED', 'FOLLOW_UP'], humanize)} />
            </Field>
            <Field label="Next follow-up">
              <Input type="date" min={businessToday()} value={next} onChange={(e) => setNext(e.target.value)} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={note.trim().length < 2 || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function InquiryDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ['inquiries', id], queryFn: () => getInquiry(id) });
  const setStatus = async (status: string, reason: string) => {
    try {
      await apiPost(`/inquiries/${id}/status`, compact({ status, reason }));
      toast.success(`Marked ${humanize(status).toLowerCase()}`);
      void qc.invalidateQueries({ queryKey: ['inquiries'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <QueryState query={query}>
      {(inq) => {
        const customer = typeof inq.customerId === 'object' ? inq.customerId : null;
        const open = inq.status !== 'CONVERTED' && inq.status !== 'CLOSED';
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: 'Inquiries', to: '/inquiries' }, { label: inq.inquiryNumber }]}
              title={
                <span className="flex items-center gap-3">
                  {inq.name} <StatusBadge status={inq.status} />
                </span>
              }
              description={`${inq.inquiryNumber} · ${humanize(inq.source)} · received ${formatDateTime(inq.createdAt)}`}
              actions={
                <Can perform="inquiries.manage">
                  {open && <FollowUpDialog inquiry={inq} />}
                  {open && <InquiryFormDialog inquiry={inq} />}
                  {(INQUIRY_TRANSITIONS[inq.status] ?? []).map((s) => (
                    <ConfirmDialog
                      key={s}
                      title={`Mark as ${humanize(s).toLowerCase()}?`}
                      reason={s === 'CLOSED' ? 'required' : 'optional'}
                      destructive={s === 'CLOSED'}
                      onConfirm={(reason) => setStatus(s, reason)}
                      trigger={<Button variant="outline">{s === 'CLOSED' ? 'Close' : humanize(s)}</Button>}
                    />
                  ))}
                  {open && (
                    <Can perform="customers.create">
                      <Button onClick={() => navigate(`/customers/new?fromInquiry=${inq._id}`)}>
                        <UserPlus /> Convert to customer
                      </Button>
                    </Can>
                  )}
                </Can>
              }
            />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="text-base">Details</CardTitle>
                </CardHeader>
                <CardContent>
                  <DetailList
                    items={[
                      { label: 'Mobile', value: inq.mobile },
                      { label: 'E-mail', value: inq.email || '—' },
                      { label: 'NIC', value: inq.nic || '—' },
                      { label: 'City', value: inq.city || '—' },
                      { label: 'Interested in', value: humanize(inq.inquiryType) },
                      { label: 'Product', value: typeof inq.productId === 'object' && inq.productId ? inq.productId.name : '—' },
                      { label: 'Requested amount', value: inq.requestedAmountCents ? formatLkr(inq.requestedAmountCents) : '—' },
                      { label: 'Tenure', value: inq.requestedTenureMonths ? `${inq.requestedTenureMonths} months` : '—' },
                      { label: 'Assigned to', value: inq.assignedTo?.fullName ?? '—' },
                      { label: 'Next follow-up', value: formatDate(inq.nextFollowUpDate) },
                      { label: 'Branch', value: branchCode(inq.branchId) },
                      customer && {
                        label: 'Customer',
                        value: (
                          <Link to={`/customers/${customer._id}`} className="text-primary hover:underline">
                            <ArrowRightLeft className="mr-1 inline size-3" />
                            {customer.customerNumber} — {customer.fullName}
                          </Link>
                        ),
                      },
                      { label: 'Notes', value: inq.notes || '—', full: true },
                      inq.closeReason ? { label: 'Close reason', value: inq.closeReason, full: true } : null,
                    ]}
                  />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Follow-up history</CardTitle>
                </CardHeader>
                <CardContent>
                  {inq.followUps.length ? (
                    <ol className="space-y-3 border-l pl-4">
                      {[...inq.followUps].reverse().map((f, i) => (
                        <li key={i} className="relative">
                          <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-primary" aria-hidden />
                          <p className="text-sm">{f.note}</p>
                          <p className="text-xs text-muted-foreground">
                            {f.byName} · {formatDateTime(f.createdAt ?? f.at)}
                            {f.nextFollowUpDate ? ` · next ${formatDate(f.nextFollowUpDate)}` : ''}
                          </p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-sm text-muted-foreground">No follow-ups yet.</p>
                  )}
                </CardContent>
              </Card>
              <Card className="lg:col-span-3">
                <CardHeader>
                  <CardTitle className="text-base">Documents</CardTitle>
                </CardHeader>
                <CardContent>
                  <DocumentsPanel entityType="INQUIRY" entityId={inq._id} />
                </CardContent>
              </Card>
            </div>
          </>
        );
      }}
    </QueryState>
  );
}

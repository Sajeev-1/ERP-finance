import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Lock, LockOpen, Pencil, Plus, Printer } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BranchFilter } from '@/components/common/branch-filter';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiPatch, apiPost, saveBlob } from '@/lib/api/http';
import { businessToday, formatAmount, formatDate, formatDateTime, formatLkr, humanize, startOfMonth } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ACCOUNT_TYPES } from '@/features/shared/constants';
import { useAccounts, type BalanceRow, type GlAccount, type JournalEntry } from './api';
import { useResettableState } from '@/hooks/use-dialog-state';

// ── Chart of accounts ────────────────────────────────────────────────────

function AccountDialog({ account, accounts }: { account?: GlAccount; accounts: GlAccount[] }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm, resetForm] = useResettableState(() => ({
    code: account?.code ?? '',
    name: account?.name ?? '',
    type: account?.type ?? 'EXPENSE',
    parentId: account?.parentId ?? '',
    isGroup: account?.isGroup ?? false,
    isCashOrBank: account?.isCashOrBank ?? false,
    isActive: account?.isActive ?? true,
    description: account?.description ?? '',
  }));
  const parents = accounts.filter((a) => a.isGroup && a.type === form.type && a._id !== account?._id);
  const save = useMutation({
    mutationFn: () =>
      account
        ? apiPatch(`/accounting/accounts/${account._id}`, { name: form.name, isGroup: form.isGroup, isCashOrBank: form.isCashOrBank, isActive: form.isActive, description: form.description })
        : apiPost('/accounting/accounts', { code: form.code, name: form.name, type: form.type, ...(form.parentId ? { parentId: form.parentId } : {}), isGroup: form.isGroup, isCashOrBank: form.isCashOrBank, ...(form.description ? { description: form.description } : {}) }),
    onSuccess: () => {
      toast.success(account ? 'Account updated' : 'Account created');
      void qc.invalidateQueries({ queryKey: ['accounting'] });
      setOpen(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          resetForm(); save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        {account ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${account.code}`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> New account
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account ? `Edit ${account.code}` : 'New GL account'}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Code" required hint="3–10 digits">
            <Input value={form.code} disabled={!!account} inputMode="numeric" onChange={(e) => setForm({ ...form, code: e.target.value })} />
          </Field>
          <Field label="Type" required>
            <NativeSelect value={form.type} disabled={!!account} onChange={(e) => setForm({ ...form, type: e.target.value as GlAccount['type'], parentId: '' })} options={toOptions(ACCOUNT_TYPES, humanize)} />
          </Field>
          <Field label="Name" required className="col-span-2">
            <Input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          {!account && (
            <Field label="Parent group" className="col-span-2">
              <NativeSelect value={form.parentId} placeholder="— Top level —" onChange={(e) => setForm({ ...form, parentId: e.target.value })} options={parents.map((p) => ({ value: p._id, label: `${p.code} — ${p.name}` }))} />
            </Field>
          )}
          <Field label="Description" className="col-span-2">
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <div className="col-span-2 flex flex-wrap gap-4 text-sm">
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={form.isGroup} disabled={account?.isSystem} onCheckedChange={(v) => setForm({ ...form, isGroup: v === true })} /> Group (not postable)
            </Label>
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={form.isCashOrBank} disabled={form.isGroup || form.type !== 'ASSET'} onCheckedChange={(v) => setForm({ ...form, isCashOrBank: v === true })} /> Cash / bank account
            </Label>
            {account && (
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={form.isActive} disabled={account.isSystem} onCheckedChange={(v) => setForm({ ...form, isActive: v === true })} /> Active
              </Label>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button disabled={save.isPending || !form.name.trim() || !/^\d{3,10}$/.test(form.code)} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Depth from the parent chain so the chart renders as an indented tree. */
function depthMap(accounts: Array<{ code: string; parentCode: string | null }>) {
  const parent = new Map(accounts.map((a) => [a.code, a.parentCode]));
  const depth = new Map<string, number>();
  for (const a of accounts) {
    let d = 0;
    let p = a.parentCode;
    while (p && d < 8) {
      d++;
      p = parent.get(p) ?? null;
    }
    depth.set(a.code, d);
  }
  return depth;
}

export function AccountsPage() {
  const [inactive, setInactive] = useState(false);
  const [search, setSearch] = useState('');
  const query = useAccounts(inactive);
  return (
    <>
      <PageHeader
        title="Chart of accounts"
        actions={
          <Can perform="accounting.manageAccounts">
            <AccountDialog accounts={query.data ?? []} />
          </Can>
        }
      />
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input aria-label="Search accounts" placeholder="Search code or name" value={search} onChange={(e) => setSearch(e.target.value)} className="sm:w-72" />
        <Label className="flex items-center gap-2 text-sm font-normal">
          <Checkbox checked={inactive} onCheckedChange={(v) => setInactive(v === true)} /> Show inactive
        </Label>
      </div>
      <QueryState query={query}>
        {(accounts) => {
          const depth = depthMap(accounts);
          const term = search.trim().toLowerCase();
          const rows = term ? accounts.filter((a) => a.code.includes(term) || a.name.toLowerCase().includes(term)) : accounts;
          return (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="hidden md:table-cell">Flags</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((a) => (
                    <TableRow key={a._id} className={cn(a.isGroup && 'bg-muted/40 font-medium', !a.isActive && 'opacity-50')}>
                      <TableCell className="font-mono">{a.code}</TableCell>
                      <TableCell style={{ paddingLeft: `${0.5 + (term ? 0 : (depth.get(a.code) ?? 0)) * 1.25}rem` }}>{a.name}</TableCell>
                      <TableCell>{humanize(a.type)}</TableCell>
                      <TableCell className="hidden space-x-1 md:table-cell">
                        {a.isGroup && <StatusBadge status="GROUP" label="Group" tone="neutral" />}
                        {a.isCashOrBank && <StatusBadge status="CASH" label="Cash/bank" tone="info" />}
                        {a.isSystem && <StatusBadge status="SYSTEM" label="System" tone="neutral" />}
                        {!a.isActive && <StatusBadge status="INACTIVE" />}
                      </TableCell>
                      <TableCell>
                        <Can perform="accounting.manageAccounts">
                          <AccountDialog account={a} accounts={accounts} />
                        </Can>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          );
        }}
      </QueryState>
    </>
  );
}

// ── Fiscal periods ───────────────────────────────────────────────────────

interface FiscalPeriod {
  _id: string;
  name: string;
  fiscalYear: string;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'CLOSED';
  closedAt?: string | null;
  closedBy?: { fullName: string } | null;
}

export function PeriodsPage() {
  const qc = useQueryClient();
  const [year, setYear] = useState('');
  const query = useQuery({ queryKey: ['accounting', 'periods', year], queryFn: () => apiGet<FiscalPeriod[]>('/accounting/periods', year ? { fiscalYear: year } : undefined) });
  const act = async (path: string, body: object, done: string) => {
    try {
      await apiPost(path, body);
      toast.success(done);
      void qc.invalidateQueries({ queryKey: ['accounting', 'periods'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const years = [...new Set((query.data ?? []).map((p) => p.fiscalYear))];
  return (
    <>
      <PageHeader
        title="Fiscal periods"
        description="Fiscal year April–March. Closed periods reject new postings, including back-dated receipts and disbursements."
        actions={
          <Can perform="periods.manage">
            <ConfirmDialog title="Generate the next fiscal year?" description="Creates the 12 monthly periods of the fiscal year after the latest one." confirmLabel="Generate" onConfirm={() => {
              const latest = query.data?.[0];
              const next = latest ? new Date(Date.parse(latest.endDate) + 86_400_000).toISOString().slice(0, 10) : businessToday();
              return act('/accounting/periods/generate', { date: next }, 'Fiscal year generated');
            }} trigger={<Button variant="outline"><Plus /> Next fiscal year</Button>} />
          </Can>
        }
      />
      <div className="mb-3">
        <NativeSelect className="sm:w-48" value={year} onChange={(e) => setYear(e.target.value)} placeholder="Recent periods" options={toOptions(years)} />
      </div>
      <QueryState query={query}>
        {(rows) => (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead>Fiscal year</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Closed</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p._id}>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell>{p.fiscalYear}</TableCell>
                    <TableCell>{formatDate(p.startDate)}</TableCell>
                    <TableCell>{formatDate(p.endDate)}</TableCell>
                    <TableCell>
                      <StatusBadge status={p.status} />
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">{p.closedAt ? `${formatDateTime(p.closedAt)} · ${p.closedBy?.fullName ?? ''}` : ''}</TableCell>
                    <TableCell className="text-right">
                      <Can perform="periods.manage">
                        {p.status === 'OPEN' ? (
                          <ConfirmDialog title={`Close ${p.name}?`} description="No entries can be posted into a closed period until it is reopened." confirmLabel="Close period" onConfirm={() => act(`/accounting/periods/${p._id}/close`, {}, `${p.name} closed`)} trigger={<Button size="sm" variant="outline"><Lock /> Close</Button>} />
                        ) : (
                          <ConfirmDialog title={`Reopen ${p.name}?`} confirmLabel="Reopen" onConfirm={() => act(`/accounting/periods/${p._id}/reopen`, {}, `${p.name} reopened`)} trigger={<Button size="sm" variant="ghost"><LockOpen /> Reopen</Button>} />
                        )}
                      </Can>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </QueryState>
    </>
  );
}

// ── Financial reports ────────────────────────────────────────────────────

function exportCsv(name: string, header: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const s = String(v);
    // Neutralise spreadsheet formulas and quote every cell.
    return `"${(/^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  saveBlob(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
}
const cents = (c: number) => (c / 100).toFixed(2);

function ReportActions({ onCsv }: { onCsv?: () => void }) {
  return (
    <div className="no-print flex gap-2">
      {onCsv && (
        <Button variant="outline" size="sm" onClick={onCsv}>
          <Download /> CSV
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={() => window.print()}>
        <Printer /> Print
      </Button>
    </div>
  );
}

function BalancedBadge({ balanced }: { balanced: boolean }) {
  return <StatusBadge status={balanced ? 'BALANCED' : 'UNBALANCED'} label={balanced ? 'Balanced' : 'Out of balance'} tone={balanced ? 'success' : 'danger'} />;
}

interface TrialBalance {
  asOf: string;
  lines: Array<BalanceRow & { closingDebitCents: number; closingCreditCents: number }>;
  totalDebitCents: number;
  totalCreditCents: number;
  balanced: boolean;
}

function TrialBalanceView({ asOf, branchId }: { asOf: string; branchId?: string }) {
  const query = useQuery({ queryKey: ['accounting', 'tb', asOf, branchId], queryFn: () => apiGet<TrialBalance>('/accounting/reports/trial-balance', { asOf, branchId }) });
  return (
    <QueryState query={query}>
      {(tb) => {
        const lines = tb.lines.filter((l) => l.closingDebitCents || l.closingCreditCents);
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                As of {formatDate(tb.asOf)} <BalancedBadge balanced={tb.balanced} />
              </p>
              <ReportActions onCsv={() => exportCsv(`trial-balance-${asOf}`, ['Code', 'Account', 'Type', 'Debit', 'Credit'], lines.map((l) => [l.code, l.name, l.type, cents(l.closingDebitCents), cents(l.closingCreditCents)]))} />
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">Code</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead className="hidden sm:table-cell">Type</TableHead>
                    <TableHead className="text-right">Debit</TableHead>
                    <TableHead className="text-right">Credit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="tabular">
                  {lines.map((l) => (
                    <TableRow key={l.code}>
                      <TableCell className="font-mono">{l.code}</TableCell>
                      <TableCell>{l.name}</TableCell>
                      <TableCell className="hidden sm:table-cell">{humanize(l.type)}</TableCell>
                      <TableCell className="text-right">{l.closingDebitCents ? formatAmount(l.closingDebitCents) : ''}</TableCell>
                      <TableCell className="text-right">{l.closingCreditCents ? formatAmount(l.closingCreditCents) : ''}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter className="tabular">
                  <TableRow>
                    <TableCell colSpan={2}>Total</TableCell>
                    <TableCell className="hidden sm:table-cell" />
                    <TableCell className="text-right">{formatAmount(tb.totalDebitCents)}</TableCell>
                    <TableCell className="text-right">{formatAmount(tb.totalCreditCents)}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          </div>
        );
      }}
    </QueryState>
  );
}

interface Ledger {
  account: { code: string; name: string; type: string };
  openingBalanceCents: number;
  closingBalanceCents: number;
  totalDebitCents: number;
  totalCreditCents: number;
  lines: Array<{ entryId: string; jvNumber: string; date: string; narration: string; source: string; debitCents: number; creditCents: number; balanceCents: number }>;
}

function LedgerView({ from, to, branchId }: { from: string; to: string; branchId?: string }) {
  const accounts = useAccounts();
  const [accountId, setAccountId] = useState('');
  const query = useQuery({ queryKey: ['accounting', 'gl', accountId, from, to, branchId], queryFn: () => apiGet<Ledger>('/accounting/reports/general-ledger', { accountId, from, to, branchId }), enabled: !!accountId });
  const postable = (accounts.data ?? []).filter((a) => !a.isGroup);
  return (
    <div className="space-y-3">
      <NativeSelect className="sm:w-96" aria-label="Account" value={accountId} onChange={(e) => setAccountId(e.target.value)} placeholder="Select an account…" options={postable.map((a) => ({ value: a._id, label: `${a.code} — ${a.name}` }))} />
      {accountId && (
        <QueryState query={query}>
          {(gl) => (
            <>
              <div className="flex items-center justify-between">
                <p className="text-sm">
                  <span className="font-medium">
                    {gl.account.code} {gl.account.name}
                  </span>{' '}
                  · opening {formatLkr(gl.openingBalanceCents)} · closing <span className="font-medium">{formatLkr(gl.closingBalanceCents)}</span>
                </p>
                <ReportActions onCsv={() => exportCsv(`ledger-${gl.account.code}-${from}-${to}`, ['Date', 'JV', 'Narration', 'Source', 'Debit', 'Credit', 'Balance'], gl.lines.map((l) => [l.date.slice(0, 10), l.jvNumber, l.narration, l.source, cents(l.debitCents), cents(l.creditCents), cents(l.balanceCents)]))} />
              </div>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>JV</TableHead>
                      <TableHead>Narration</TableHead>
                      <TableHead className="text-right">Debit</TableHead>
                      <TableHead className="text-right">Credit</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="tabular">
                    <TableRow className="bg-muted/40">
                      <TableCell colSpan={5}>Opening balance</TableCell>
                      <TableCell className="text-right">{formatAmount(gl.openingBalanceCents)}</TableCell>
                    </TableRow>
                    {gl.lines.map((l, i) => (
                      <TableRow key={`${l.entryId}-${i}`}>
                        <TableCell>{formatDate(l.date)}</TableCell>
                        <TableCell>
                          <Link to={`/accounting/journals/${l.entryId}`} className="font-mono text-xs text-primary hover:underline">
                            {l.jvNumber}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-80 truncate">{l.narration}</TableCell>
                        <TableCell className="text-right">{l.debitCents ? formatAmount(l.debitCents) : ''}</TableCell>
                        <TableCell className="text-right">{l.creditCents ? formatAmount(l.creditCents) : ''}</TableCell>
                        <TableCell className="text-right">{formatAmount(l.balanceCents)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter className="tabular">
                    <TableRow>
                      <TableCell colSpan={3}>Period total</TableCell>
                      <TableCell className="text-right">{formatAmount(gl.totalDebitCents)}</TableCell>
                      <TableCell className="text-right">{formatAmount(gl.totalCreditCents)}</TableCell>
                      <TableCell className="text-right">{formatAmount(gl.closingBalanceCents)}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </>
          )}
        </QueryState>
      )}
    </div>
  );
}

function Section({ title, rows, total }: { title: string; rows: BalanceRow[]; total: number }) {
  const shown = rows.filter((r) => r.balanceCents !== 0);
  return (
    <>
      <TableRow className="bg-muted/40">
        <TableCell colSpan={2} className="font-semibold">
          {title}
        </TableCell>
      </TableRow>
      {shown.map((r) => (
        <TableRow key={r.code}>
          <TableCell>
            <span className="mr-2 font-mono text-xs text-muted-foreground">{r.code}</span>
            {r.name}
          </TableCell>
          <TableCell className="text-right">{formatAmount(r.balanceCents)}</TableCell>
        </TableRow>
      ))}
      <TableRow className="font-medium">
        <TableCell>Total {title.toLowerCase()}</TableCell>
        <TableCell className="text-right">{formatAmount(total)}</TableCell>
      </TableRow>
    </>
  );
}

interface ProfitLoss {
  income: BalanceRow[];
  expenses: BalanceRow[];
  totalIncomeCents: number;
  totalExpenseCents: number;
  netProfitCents: number;
}

function ProfitLossView({ from, to, branchId }: { from: string; to: string; branchId?: string }) {
  const query = useQuery({ queryKey: ['accounting', 'pl', from, to, branchId], queryFn: () => apiGet<ProfitLoss>('/accounting/reports/profit-and-loss', { from, to, branchId }) });
  return (
    <QueryState query={query}>
      {(pl) => (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {formatDate(from)} – {formatDate(to)} · cash-basis interest and penalty income
            </p>
            <ReportActions />
          </div>
          <div className="max-w-2xl overflow-x-auto rounded-lg border">
            <Table>
              <TableBody className="tabular">
                <Section title="Income" rows={pl.income} total={pl.totalIncomeCents} />
                <Section title="Expenses" rows={pl.expenses} total={pl.totalExpenseCents} />
              </TableBody>
              <TableFooter className="tabular">
                <TableRow>
                  <TableCell className="font-semibold">{pl.netProfitCents >= 0 ? 'Net profit' : 'Net loss'}</TableCell>
                  <TableCell className={cn('text-right font-semibold', pl.netProfitCents < 0 && 'text-destructive')}>{formatAmount(pl.netProfitCents)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </div>
      )}
    </QueryState>
  );
}

interface BalanceSheet {
  asOf: string;
  assets: BalanceRow[];
  liabilities: BalanceRow[];
  equity: BalanceRow[];
  currentEarningsCents: number;
  totalAssetsCents: number;
  totalLiabilitiesCents: number;
  totalEquityCents: number;
  balanced: boolean;
}

function BalanceSheetView({ asOf, branchId }: { asOf: string; branchId?: string }) {
  const query = useQuery({ queryKey: ['accounting', 'bs', asOf, branchId], queryFn: () => apiGet<BalanceSheet>('/accounting/reports/balance-sheet', { asOf, branchId }) });
  return (
    <QueryState query={query}>
      {(bs) => (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              As of {formatDate(bs.asOf)} <BalancedBadge balanced={bs.balanced} />
            </p>
            <ReportActions />
          </div>
          <div className="max-w-2xl overflow-x-auto rounded-lg border">
            <Table>
              <TableBody className="tabular">
                <Section title="Assets" rows={bs.assets} total={bs.totalAssetsCents} />
                <Section title="Liabilities" rows={bs.liabilities} total={bs.totalLiabilitiesCents} />
                <Section title="Equity" rows={[...bs.equity, { code: '—', name: 'Current earnings (unappropriated)', type: 'EQUITY', parentCode: null, debitCents: 0, creditCents: 0, balanceCents: bs.currentEarningsCents }]} total={bs.totalEquityCents} />
              </TableBody>
              <TableFooter className="tabular">
                <TableRow>
                  <TableCell className="font-semibold">Liabilities + equity</TableCell>
                  <TableCell className="text-right font-semibold">{formatAmount(bs.totalLiabilitiesCents + bs.totalEquityCents)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </div>
      )}
    </QueryState>
  );
}

function DaybookView({ from, to, branchId }: { from: string; to: string; branchId?: string }) {
  const query = useQuery({ queryKey: ['accounting', 'daybook', from, to, branchId], queryFn: () => apiGet<{ entries: JournalEntry[]; totalDebitCents: number; totalCreditCents: number }>('/accounting/reports/daybook', { from, to, branchId }) });
  return (
    <QueryState query={query}>
      {(d) => (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {d.entries.length} entries · Dr {formatLkr(d.totalDebitCents)} · Cr {formatLkr(d.totalCreditCents)}
            </p>
            <ReportActions
              onCsv={() =>
                exportCsv(
                  `daybook-${from}-${to}`,
                  ['Date', 'JV', 'Source', 'Narration', 'Account', 'Debit', 'Credit'],
                  d.entries.flatMap((e) => e.lines.map((l) => [e.date.slice(0, 10), e.jvNumber, e.source, e.narration, `${l.accountCode} ${l.accountName}`, cents(l.debitCents), cents(l.creditCents)])),
                )
              }
            />
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>JV</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular">
                {d.entries.map((e) => (
                  <Fragment key={e._id}>
                    <TableRow className="bg-muted/40">
                      <TableCell>{formatDate(e.date)}</TableCell>
                      <TableCell>
                        <Link to={`/accounting/journals/${e._id}`} className="font-mono text-xs text-primary hover:underline">
                          {e.jvNumber}
                        </Link>
                      </TableCell>
                      <TableCell colSpan={3} className="text-xs">
                        {humanize(e.source)} · {e.narration} {e.status === 'REVERSED' && <StatusBadge status="REVERSED" />}
                      </TableCell>
                    </TableRow>
                    {e.lines.map((l, i) => (
                      <TableRow key={`${e._id}-${i}`}>
                        <TableCell colSpan={2} />
                        <TableCell className={l.creditCents ? 'pl-8' : ''}>
                          <span className="mr-2 font-mono text-xs text-muted-foreground">{l.accountCode}</span>
                          {l.accountName}
                        </TableCell>
                        <TableCell className="text-right">{l.debitCents ? formatAmount(l.debitCents) : ''}</TableCell>
                        <TableCell className="text-right">{l.creditCents ? formatAmount(l.creditCents) : ''}</TableCell>
                      </TableRow>
                    ))}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </QueryState>
  );
}

export function FinancialReportsPage() {
  const today = businessToday();
  const { values, set } = useListParams({ report: 'tb', from: startOfMonth(today), to: today, asOf: today });
  const r = values.report;
  const pointInTime = r === 'tb' || r === 'bs';
  const tabs = useMemo(
    () => [
      { value: 'tb', label: 'Trial balance' },
      { value: 'pl', label: 'Profit & loss' },
      { value: 'bs', label: 'Balance sheet' },
      { value: 'gl', label: 'General ledger' },
      { value: 'daybook', label: 'Daybook' },
    ],
    [],
  );
  return (
    <>
      <PageHeader title="Financial reports" description="Built from posted journal entries" />
      <Tabs value={r} onValueChange={(report) => set({ report }, false)}>
        <div className="no-print mb-4 flex flex-col gap-3">
          <TabsList>
            {tabs.map((t) => (
              <TabsTrigger key={t.value} value={t.value}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="flex flex-wrap items-center gap-2">
            {pointInTime ? (
              <Input type="date" aria-label="As of" className="w-40" value={values.asOf} max={today} onChange={(e) => set({ asOf: e.target.value }, false)} />
            ) : (
              <>
                <Input type="date" aria-label="From" className="w-40" value={values.from} onChange={(e) => set({ from: e.target.value }, false)} />
                <Input type="date" aria-label="To" className="w-40" value={values.to} onChange={(e) => set({ to: e.target.value }, false)} />
              </>
            )}
            <BranchFilter value={values.branchId} onChange={(branchId) => set({ branchId }, false)} />
          </div>
        </div>
        <Card>
          <CardHeader className="print-only">
            <CardTitle>{tabs.find((t) => t.value === r)?.label}</CardTitle>
          </CardHeader>
          <CardContent>
            <TabsContent value="tb">
              <TrialBalanceView asOf={values.asOf} branchId={values.branchId} />
            </TabsContent>
            <TabsContent value="pl">
              <ProfitLossView from={values.from} to={values.to} branchId={values.branchId} />
            </TabsContent>
            <TabsContent value="bs">
              <BalanceSheetView asOf={values.asOf} branchId={values.branchId} />
            </TabsContent>
            <TabsContent value="gl">
              <LedgerView from={values.from} to={values.to} branchId={values.branchId} />
            </TabsContent>
            <TabsContent value="daybook">
              <DaybookView from={values.from} to={values.to} branchId={values.branchId} />
            </TabsContent>
          </CardContent>
        </Card>
      </Tabs>
    </>
  );
}

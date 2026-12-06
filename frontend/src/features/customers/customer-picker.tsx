import { useQuery } from '@tanstack/react-query';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FieldControlContext, useFieldControl } from '@/components/forms/field-control';
import { StatusBadge } from '@/components/common/status-badge';
import { useDebounce } from '@/hooks/use-debounce';
import { apiList } from '@/lib/api/http';
import { cn } from '@/lib/utils';
import type { Customer } from './api';

export interface PickedCustomer {
  _id: string;
  customerNumber: string;
  fullName: string;
  kycStatus?: string;
}

/** Searchable customer selector (name, NIC, mobile or customer number). */
export function CustomerPicker({ value, onChange, excludeIds = [], placeholder = 'Search customer…', id }: { value: PickedCustomer | null; onChange: (c: PickedCustomer | null) => void; excludeIds?: string[]; placeholder?: string; id?: string }) {
  const a11y = useFieldControl({ id });
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const term = useDebounce(search, 300);
  const results = useQuery({
    queryKey: ['customers', 'picker', term],
    queryFn: () => apiList<Customer>('/customers', { search: term, limit: 10, status: 'ACTIVE' }),
    enabled: open && term.trim().length >= 2,
  });
  const items = (results.data?.items ?? []).filter((c) => !excludeIds.includes(c._id));
  return (
    <div className="flex gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button {...a11y} type="button" variant="outline" role="combobox" aria-expanded={open} className="min-w-0 flex-1 justify-between font-normal">
            <span className={cn('truncate', !value && 'text-muted-foreground')}>{value ? `${value.fullName} (${value.customerNumber})` : placeholder}</span>
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(28rem,90vw)] p-0" align="start">
          {/* The search box belongs to the popover, not to the surrounding form field. */}
          <FieldControlContext.Provider value={null}>
            <div className="flex items-center gap-2 border-b px-3">
              <Search className="size-4 text-muted-foreground" aria-hidden />
              <Input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type at least 2 characters" className="border-0 shadow-none focus-visible:ring-0" aria-label="Search customers" />
            </div>
            <ul className="max-h-72 overflow-y-auto py-1" role="listbox">
              {term.trim().length < 2 ? (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">Search by name, NIC, mobile or number</li>
              ) : results.isPending ? (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">Searching…</li>
              ) : items.length === 0 ? (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">No active customers found</li>
              ) : (
                items.map((c) => (
                  <li key={c._id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={value?._id === c._id}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        onChange({ _id: c._id, customerNumber: c.customerNumber, fullName: c.fullName, kycStatus: c.kyc.status });
                        setOpen(false);
                      }}
                    >
                      <Check className={cn('size-4', value?._id === c._id ? 'opacity-100' : 'opacity-0')} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{c.fullName}</span>
                        <span className="block text-xs text-muted-foreground">
                          {c.customerNumber} · {c.nic ?? c.businessRegNo ?? ''} · {c.mobile}
                        </span>
                      </span>
                      <StatusBadge status={c.kyc.status} />
                    </button>
                  </li>
                ))
              )}
            </ul>
          </FieldControlContext.Provider>
        </PopoverContent>
      </Popover>
      {value && (
        <Button type="button" variant="ghost" size="icon" aria-label="Clear" onClick={() => onChange(null)}>
          <X />
        </Button>
      )}
    </div>
  );
}

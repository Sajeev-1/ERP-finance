import { forwardRef, type InputHTMLAttributes } from 'react';
import { Input } from '@/components/ui/input';
import { formatDate, humanize } from '@/lib/format';
import { parseNic } from '@/lib/nic';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: string; onChange: (value: string) => void };

/** NIC entry that shows the derived date of birth and gender as the user types. */
export const NicInput = forwardRef<HTMLInputElement, Props>(function NicInput({ value, onChange, ...rest }, ref) {
  const info = value ? parseNic(value) : null;
  return (
    <div className="space-y-1">
      <Input ref={ref} value={value} onChange={(e) => onChange(e.target.value.toUpperCase().replace(/\s/g, ''))} maxLength={12} placeholder="e.g. 198534000937 or 853400937V" autoComplete="off" {...rest} />
      {value.length >= 10 ? (
        <p className="text-xs text-muted-foreground">
          {info ? (
            <>
              {info.format === 'OLD' ? 'Old format' : 'New format'} · Born {info.dateOfBirth ? formatDate(info.dateOfBirth) : `${info.birthYear} (invalid day)`} · {humanize(info.gender)}
            </>
          ) : (
            <span className="text-destructive">Not a valid Sri Lankan NIC</span>
          )}
        </p>
      ) : null}
    </div>
  );
});

import { forwardRef, useEffect, useState, type InputHTMLAttributes } from 'react';
import { Input } from '@/components/ui/input';
import { formatAmount } from '@/lib/format';
import { centsToInput, parseMoneyToCents } from '@/lib/money';
import { cn } from '@/lib/utils';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number | null | undefined;
  onChange: (cents: number | null) => void;
};

/** Shows LKR with thousands separators; emits integer cents (or null when empty/invalid). */
export const MoneyInput = forwardRef<HTMLInputElement, Props>(function MoneyInput({ value, onChange, className, onBlur, ...rest }, ref) {
  const [text, setText] = useState(() => (value == null ? '' : formatAmount(value)));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(value == null ? '' : formatAmount(value));
  }, [value, focused]);

  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs text-muted-foreground">LKR</span>
      <Input
        ref={ref}
        inputMode="decimal"
        autoComplete="off"
        className={cn('tabular pl-11 text-right', className)}
        value={text}
        onFocus={(e) => {
          // Swap to the unformatted amount for editing. Write it to the element now and select it:
          // a re-render changing the value would drop the selection (e.g. from tabbing in), so typing
          // would append to the old amount instead of replacing it.
          const el = e.currentTarget;
          const raw = value == null ? '' : centsToInput(value);
          el.value = raw;
          el.select();
          setFocused(true);
          setText(raw);
        }}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseMoneyToCents(e.target.value));
        }}
        onBlur={(e) => {
          setFocused(false);
          const cents = parseMoneyToCents(text);
          setText(cents == null ? text : formatAmount(cents));
          onBlur?.(e);
        }}
        {...rest}
      />
    </div>
  );
});

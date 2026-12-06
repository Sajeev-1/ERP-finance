import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { useFieldControl } from './field-control';

export interface Option {
  value: string;
  label: string;
}

/**
 * Native <select> styled like shadcn inputs: fully accessible, works with
 * react-hook-form `register`, and behaves well on mobile.
 */
export const NativeSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { options: Option[]; placeholder?: string }>(function NativeSelect(
  { options, placeholder, className, ...own },
  ref,
) {
  const rest = useFieldControl(own);
  // Filter dropdowns outside a <Field> are named by their placeholder ("All statuses").
  const unlabeled = !rest.id && !rest['aria-label'] && !rest['aria-labelledby'];
  return (
    <select
      ref={ref}
      data-slot="native-select"
      aria-label={unlabeled ? placeholder : undefined}
      className={cn(
        'flex h-9 w-full min-w-0 cursor-pointer appearance-none rounded-lg border border-input bg-card py-1 pr-8 pl-3 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive dark:bg-input/20',
        className,
      )}
      {...rest}
    >
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
});

export const toOptions = (values: readonly string[], label: (v: string) => string = (v) => v) => values.map((v) => ({ value: v, label: label(v) }));

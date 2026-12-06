import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { FieldControlContext, type FieldControlProps } from './field-control';
import { cn } from '@/lib/utils';

/** Label + control + help/error text, wired for accessibility. */
export function Field({ label, error, hint, required, className, children }: { label: string; error?: string; hint?: ReactNode; required?: boolean; className?: string; children: ReactElement<Record<string, unknown>> }) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const a11y: FieldControlProps = { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy };
  // Form controls get the props directly; anything else (a Controller, a layout div) relies on the
  // context, which the inputs read — cloning onto a div would duplicate the id.
  const direct = isValidElement(children) && (typeof children.type !== 'string' || /^(input|select|textarea|button)$/.test(children.type));
  const control = direct ? cloneElement(children, a11y as Record<string, unknown>) : children;
  return (
    <FieldControlContext.Provider value={a11y}>
      <div className={cn('space-y-1.5', className)}>
        <Label htmlFor={id}>
          {label}
          {required ? <span className="text-destructive" aria-hidden> *</span> : null}
        </Label>
        {control}
        {error ? (
          <p id={`${id}-error`} className="text-xs text-destructive">
            {error}
          </p>
        ) : hint ? (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
    </FieldControlContext.Provider>
  );
}

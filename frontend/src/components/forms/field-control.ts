import { createContext, useContext } from 'react';

export interface FieldControlProps {
  id?: string;
  'aria-invalid'?: boolean | 'true' | 'false' | 'grammar' | 'spelling';
  'aria-describedby'?: string;
}

/**
 * Accessibility wiring from the enclosing <Field> (label `for`, error/hint description).
 * Field also passes these props to its direct child, but that cannot reach an input
 * nested inside a wrapper such as react-hook-form's <Controller> or a layout <div>.
 */
export const FieldControlContext = createContext<FieldControlProps | null>(null);

/** Fills in the enclosing Field's id / aria props; props set explicitly always win. */
export function useFieldControl<T extends FieldControlProps>(props: T): T {
  const field = useContext(FieldControlContext);
  if (!field) return props;
  return {
    ...props,
    id: props.id ?? field.id,
    'aria-invalid': props['aria-invalid'] ?? field['aria-invalid'],
    'aria-describedby': props['aria-describedby'] ?? field['aria-describedby'],
  };
}

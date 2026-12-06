import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/forms/field';
import { useAuth } from '@/hooks/use-auth';
import { errorMessage } from '@/lib/api/errors';
import { changePassword, logout } from './session';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z
      .string()
      .min(10, 'At least 10 characters')
      .regex(/[A-Z]/, 'Add an upper-case letter')
      .regex(/[a-z]/, 'Add a lower-case letter')
      .regex(/\d/, 'Add a digit')
      .regex(/[^A-Za-z0-9]/, 'Add a symbol'),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ['newPassword'], message: 'Choose a different password' });
type FormValues = z.infer<typeof schema>;

export function ChangePasswordPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });
  const forced = user?.mustChangePassword;

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      await changePassword(v.currentPassword, v.newPassword);
      toast.success('Password changed. Other sessions were signed out.');
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  });

  return (
    <div className="flex min-h-[70svh] items-center justify-center p-4">
      <Card className="w-full max-w-md shadow-elevated">
        <CardHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <KeyRound className="size-5" aria-hidden />
          </div>
          <CardTitle className="text-xl">{forced ? 'Set a new password' : 'Change password'}</CardTitle>
          <CardDescription>{forced ? 'For security you must replace the temporary password before continuing.' : 'All other sessions will be signed out.'}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Field label="Current password" error={form.formState.errors.currentPassword?.message}>
              <Input type="password" autoComplete="current-password" {...form.register('currentPassword')} />
            </Field>
            <Field label="New password" error={form.formState.errors.newPassword?.message} hint="10+ characters with upper and lower case, a digit and a symbol.">
              <Input type="password" autoComplete="new-password" {...form.register('newPassword')} />
            </Field>
            <Field label="Confirm new password" error={form.formState.errors.confirm?.message}>
              <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="animate-spin" />} Update password
              </Button>
              {forced ? (
                <Button type="button" variant="outline" onClick={() => void logout().then(() => navigate('/login'))}>
                  Sign out
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={() => navigate(-1)}>
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

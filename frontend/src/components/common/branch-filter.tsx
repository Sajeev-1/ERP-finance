import { NativeSelect } from '@/components/forms/native-select';
import { useAuth } from '@/hooks/use-auth';
import { useAccessibleBranches } from '@/features/shared/api';

/** Branch selector shown only to users who can see more than one branch. */
export function BranchFilter({ value, onChange, className }: { value?: string; onChange: (branchId: string) => void; className?: string }) {
  const { user } = useAuth();
  const branches = useAccessibleBranches();
  if (!user || (!user.allBranches && user.branches.length <= 1)) return null;
  return (
    <NativeSelect
      aria-label="Branch"
      className={className ?? 'sm:w-52'}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder="All my branches"
      options={(branches.data ?? []).map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` }))}
    />
  );
}

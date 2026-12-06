import { useEffect, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useDebounce } from '@/hooks/use-debounce';

/** Search box + filter slot shown above list tables. */
export function TableToolbar({ search, onSearch, placeholder = 'Search…', children }: { search?: string; onSearch?: (value: string) => void; placeholder?: string; children?: ReactNode }) {
  const [text, setText] = useState(search ?? '');
  const debounced = useDebounce(text);
  // Follow the URL when it changes from outside (e.g. a search launched from the command menu).
  useEffect(() => {
    setText(search ?? '');
  }, [search]);
  useEffect(() => {
    if (onSearch && debounced !== (search ?? '')) onSearch(debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  return (
    <div className="no-print mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      {onSearch ? (
        <div className="relative sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="pl-9" aria-label="Search" />
        </div>
      ) : null}
      {children}
    </div>
  );
}

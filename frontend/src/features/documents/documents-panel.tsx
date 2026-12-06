import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Can } from '@/components/common/permission-gate';
import { EmptyState, QueryState } from '@/components/common/states';
import { Field } from '@/components/forms/field';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { useCan } from '@/hooks/use-auth';
import { errorMessage } from '@/lib/api/errors';
import { apiDelete, apiGet, downloadFile, http, openFile } from '@/lib/api/http';
import { formatDateTime, humanize } from '@/lib/format';
import { DOCUMENT_CATEGORIES } from '@/features/shared/constants';

interface StoredDocument {
  _id: string;
  category: string;
  description: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  createdBy?: { fullName: string };
}

type EntityType = 'CUSTOMER' | 'INQUIRY' | 'LOAN_APPLICATION' | 'LOAN' | 'JOURNAL_ENTRY';
const MAX_MB = 10;

/** Upload / list / view documents attached to any entity (PDF, JPEG, PNG, WebP). */
export function DocumentsPanel({ entityType, entityId, required = [] }: { entityType: EntityType; entityId: string; required?: string[] }) {
  const qc = useQueryClient();
  const key = ['documents', entityType, entityId];
  const query = useQuery({ queryKey: key, queryFn: () => apiGet<StoredDocument[]>('/documents', { entityType, entityId }), enabled: useCan('documents.read') });
  const [category, setCategory] = useState<string>(required[0] ?? 'OTHER');
  const [description, setDescription] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append('entityType', entityType);
      form.append('entityId', entityId);
      form.append('category', category);
      if (description) form.append('description', description);
      form.append('file', file);
      return http.post('/documents', form);
    },
    onSuccess: () => {
      toast.success('Document uploaded');
      setDescription('');
      if (fileRef.current) fileRef.current.value = '';
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const remove = async (id: string) => {
    await apiDelete(`/documents/${id}`);
    toast.success('Document removed');
    void qc.invalidateQueries({ queryKey: key });
  };

  const present = new Set(query.data?.map((d) => d.category));
  return (
    <div className="space-y-4">
      {required.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {required.map((c) => (
            <span key={c} className={present.has(c) ? 'rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-300'}>
              {present.has(c) ? '✓' : '•'} {humanize(c)}
            </span>
          ))}
        </div>
      )}
      <Can perform="documents.upload">
        <div className="grid grid-cols-1 items-end gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-[12rem_1fr_auto]">
          <Field label="Category">
            <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)} options={toOptions(DOCUMENT_CATEGORIES, humanize)} />
          </Field>
          <Field label="Description (optional)">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} />
          </Field>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="sr-only"
              id={`upload-${entityId}`}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > MAX_MB * 1024 * 1024) return void toast.error(`Files must be under ${MAX_MB} MB`);
                upload.mutate(file);
              }}
            />
            <Button asChild disabled={upload.isPending}>
              <label htmlFor={`upload-${entityId}`} className="cursor-pointer">
                {upload.isPending ? <Loader2 className="animate-spin" /> : <Upload />} Upload file
              </label>
            </Button>
          </div>
        </div>
      </Can>
      <QueryState query={query}>
        {(docs) =>
          docs.length ? (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>File</TableHead>
                    <TableHead className="hidden md:table-cell">Uploaded</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {docs.map((d) => (
                    <TableRow key={d._id}>
                      <TableCell className="font-medium">{humanize(d.category)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <FileText className="size-4 text-muted-foreground" aria-hidden />
                          <span className="max-w-48 truncate">{d.originalName}</span>
                          <span className="text-xs text-muted-foreground">{(d.sizeBytes / 1024).toFixed(0)} KB</span>
                        </div>
                        {d.description && <p className="text-xs text-muted-foreground">{d.description}</p>}
                      </TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                        {formatDateTime(d.createdAt)} · {d.createdBy?.fullName}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button variant="ghost" size="icon-sm" aria-label="View" onClick={() => void openFile(`/documents/${d._id}/download`).catch((e) => toast.error(errorMessage(e)))}>
                          <Eye />
                        </Button>
                        <Button variant="ghost" size="icon-sm" aria-label="Download" onClick={() => void downloadFile(`/documents/${d._id}/download`, undefined, d.originalName).catch((e) => toast.error(errorMessage(e)))}>
                          <Download />
                        </Button>
                        <Can perform="documents.delete">
                          <ConfirmDialog
                            title="Remove document?"
                            description="The file is kept for audit but hidden from the record."
                            destructive
                            confirmLabel="Remove"
                            onConfirm={() => remove(d._id).catch((e) => toast.error(errorMessage(e)))}
                            trigger={
                              <Button variant="ghost" size="icon-sm" aria-label="Remove">
                                <Trash2 />
                              </Button>
                            }
                          />
                        </Can>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState title="No documents" description="Upload NIC copies, proof of address and other supporting documents." />
          )
        }
      </QueryState>
    </div>
  );
}

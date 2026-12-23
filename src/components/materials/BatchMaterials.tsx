import { useCallback, useRef, useState } from 'react';
import { BookOpen, Eye, FileText, FolderUp, Pencil, Trash2, Upload, Users } from 'lucide-react';
import { LinkFields } from '@/components/ui/LinkFields';
import { cleanUrl, linkLabel, parseLinks, type LinkDraft } from '@/lib/utils/links';
import { Card, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Table, THead, TBody, TR, TH, TD } from '@/components/ui/Table';
import { ErrorState } from '@/components/ui/ErrorState';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { FormField } from '@/components/ui/FormField';
import { SearchSelect } from '@/components/ui/SearchSelect';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { MaterialViewer } from '@/components/portal/MaterialViewer';
import { MaterialViewsModal } from '@/components/materials/MaterialViewsModal';
import {
  MATERIAL_MAX_BYTES,
  addMaterialLinks,
  updateMaterialLink,
  deleteMaterial,
  deleteBatchMaterials,
  getMaterialsByBatch,
  getMaterialsForEveryone,
  getTutors,
  uploadMaterials,
} from '@/lib/supabase';
import { ACCEPTED_FILE_ACCEPT, ACCEPTED_TYPES, extensionOf, filesFromDataTransfer, fileTypeLabel } from '@/lib/utils/files';
import type { LinkItem, Material, Tutor } from '@/lib/types';
import { useAuth } from '@/lib/context/AuthContext';
import { useToast } from '@/lib/context/ToastContext';
import { useConfirm } from '@/lib/context/ConfirmContext';
import { errorMessage } from '@/lib/utils/errors';
import { useReloadableSection } from '@/lib/hooks/useInitialLoad';
import { formatDateTime, formatFileSize } from '@/lib/utils/format';

// One batch's study material: list, upload, preview, open-log.
export function BatchMaterials({
  batchId,
  batchCode,
  title = 'Study material',
}: {
  // null = not tied to a batch, i.e. for every student.
  batchId: string | null;
  batchCode?: string;
  title?: string;
}) {
  const { user } = useAuth();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [preview, setPreview] = useState<Material | null>(null);
  const [viewsFor, setViewsFor] = useState<Material | null>(null);
  const [editing, setEditing] = useState<Material | null>(null);
  const [purging, setPurging] = useState(false);
  const { showToast } = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    // Cleared first: the previous batch's material must not sit under the new label.
    setMaterials([]);
    const [rows, tutorRows] = await Promise.all([
      batchId ? getMaterialsByBatch(batchId) : getMaterialsForEveryone(),
      getTutors(),
    ]);
    setMaterials(rows);
    setTutors(tutorRows);
  }, [batchId]);

  const { error, reload } = useReloadableSection(load);

  const handleDelete = async (material: Material) => {
    const ok = await confirm({
      title: `Delete “${material.title}”?`,
      message: 'Students lose access. This cannot be undone.',
      confirmLabel: 'Delete material',
      danger: true,
    });
    if (!ok) return;

    try {
      await deleteMaterial(material);
      void reload();
      showToast('Material deleted');
    } catch (err) {
      showToast(errorMessage(err, 'Could not delete material'), 'error');
    }
  };

  // Wipes every file for this batch, rows and objects together.
  const handlePurge = async () => {
    if (!batchId) return;
    const ok = await confirm({
      title: `Delete all ${materials.length} items?`,
      message: 'Files and links. This cannot be undone.',
      confirmLabel: 'Delete all',
      danger: true,
    });
    if (!ok) return;

    setPurging(true);
    try {
      const removed = await deleteBatchMaterials(batchId, true);
      showToast(`${removed} ${removed === 1 ? 'item' : 'items'} deleted`);
      void reload();
    } catch (err) {
      showToast(errorMessage(err, 'Could not delete the files'), 'error');
    }
    setPurging(false);
  };

  if (error) return <Card><ErrorState message={error} onRetry={reload} /></Card>;

  return (
    <>
      <Card className="material-card">
        <CardHeader
          title={title}
          className="card-header-gap"
          action={
            <div className="flex flex-wrap justify-end gap-2">
              {batchId && materials.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="action-button-icon action-button-danger"
                  onClick={handlePurge}
                  loading={purging}
                  aria-label="Delete all files"
                  title="Delete all files"
                >
                  <Trash2 size={16} />
                </Button>
              )}
              <Button size="sm" className="action-button-compact" onClick={() => setShowUpload(true)}>
                <Upload size={14} /> Upload
              </Button>
            </div>
          }
        />

        {materials.length === 0 ? (
          <EmptyState icon={<BookOpen size={32} />} title="No material uploaded" />
        ) : (
          <Table maxHeight="none" className="data-table-compact">
            <THead>
              <TR>
                <TH>Title</TH>
                <TH>Type</TH>
                <TH>Uploaded</TH>
                <TH>Tutor</TH>
                <TH>Size</TH>
                <TH><span className="sr-only">Actions</span></TH>
              </TR>
            </THead>
            <TBody>
              {materials.map((material) => (
                <TR key={material.id}>
                  <TD>
                    <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                      <span className="text-[var(--text-muted)]">{material.batch_id ? <FileText size={16} /> : <Users size={16} />}</span>
                      {material.title}
                    </span>
                  </TD>
                  <TD className="cell-secondary">{material.url ? linkLabel(material.url) : fileTypeLabel(material.mime_type, material.storage_path ?? '')}</TD>
                  <TD className="cell-muted whitespace-nowrap">{formatDateTime(material.created_at)}</TD>
                  <TD className="cell-secondary">{material.tutor?.name ?? '—'}</TD>
                  <TD className="cell-muted whitespace-nowrap">{material.size_bytes ? formatFileSize(Number(material.size_bytes)) : '—'}</TD>
                  <TD align="right">
                    <div className="flex items-center justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setViewsFor(material)}>
                        <Eye size={15} /> Opens
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => (material.url ? window.open(material.url, '_blank', 'noopener,noreferrer') : setPreview(material))}>
                        {material.url ? 'Open' : 'Preview'}
                      </Button>
                      {material.url && (
                        <Button size="sm" variant="ghost" onClick={() => setEditing(material)} aria-label={`Edit ${material.title}`}>
                          <Pencil size={15} />
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="material-admin-delete"
                        onClick={() => handleDelete(material)}
                        aria-label={`Delete ${material.title}`}
                      >
                        <Trash2 size={17} />
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <UploadModal
        open={showUpload}
        batchId={batchId}
        batchCode={batchCode}
        tutors={tutors}
        uploadedBy={user?.id}
        onClose={() => setShowUpload(false)}
        onUploaded={(count) => {
          void reload();
          showToast(count === 1 ? 'Material added' : `${count} items added`);
        }}
      />

      {editing && (
        <EditLinkModal
          material={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void reload(); showToast('Link saved'); }}
        />
      )}

      {/* Admins preview through the same reader students get. */}
      <MaterialViewer material={preview} onClose={() => setPreview(null)} />
      <MaterialViewsModal material={viewsFor} onClose={() => setViewsFor(null)} />
    </>
  );
}

function EditLinkModal({ material, onClose, onSaved }: { material: Material; onClose: () => void; onSaved: () => void }) {
  const [url, setUrl] = useState(material.url ?? '');
  const [title, setTitle] = useState(material.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clean = cleanUrl(url);

  const save = async () => {
    if (!clean) return;
    setBusy(true);
    try {
      await updateMaterialLink(material.id, { url: clean, title: title.trim() || material.title });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the link'));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? () => {} : onClose}
      title="Edit link"
      footer={
        <>
          <Button className="action-button-compact" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button className="action-button-compact" onClick={save} loading={busy} disabled={!clean}>Save</Button>
        </>
      }
    >
      <div className="popup-form-spaced">
        <FormField label="Link" required>
          <input value={url} onChange={(event) => setUrl(event.target.value)} inputMode="url" spellCheck={false} disabled={busy} />
          {!clean && <p className="field-hint">Use full https:// links</p>}
        </FormField>
        <FormField label="Name">
          <input value={title} onChange={(event) => setTitle(event.target.value)} disabled={busy} />
        </FormField>
        {error && <InlineAlert>{error}</InlineAlert>}
      </div>
    </Modal>
  );
}

function UploadModal({
  open,
  batchId,
  batchCode,
  tutors,
  uploadedBy,
  onClose,
  onUploaded,
}: {
  open: boolean;
  // null = for every student.
  batchId: string | null;
  batchCode?: string;
  tutors: Tutor[];
  uploadedBy?: string;
  onClose: () => void;
  onUploaded: (count: number) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [folder, setFolder] = useState<string | null>(null);
  const [suffix, setSuffix] = useState('');
  const [description, setDescription] = useState('');
  const [tutorId, setTutorId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<LinkDraft[]>([]);
  const links = parseLinks(drafts);
  const total = files.length + (links?.length ?? 0);
  // A folder names itself; otherwise files and unnamed links are named from this field.
  const needsName = !folder && !suffix.trim() && (files.length > 0 || Boolean(links?.some((link) => !link.name)));
  const ready = links !== null && total > 0 && !needsName;

  const reset = () => {
    setDrafts([]);
    setFiles([]);
    setFolder(null);
    setSuffix('');
    setDescription('');
    setTutorId('');
    setError('');
    setBusy(false);
    setProgress({ done: 0, total: 0 });
    if (fileRef.current) fileRef.current.value = '';
    if (folderRef.current) folderRef.current.value = '';
  };

  const close = () => {
    reset();
    onClose();
  };

  // Folder uploads keep their filenames; single files are renamed from the batch code.
  const dropExtension = (name: string) => name.replace(/\.[a-z0-9]+$/i, '');

  // Files and links in one upload share the numbering.
  const numbered = (index: number) =>
    total === 1 ? `${batchCode}${suffix.trim()}` : `${batchCode}${suffix.trim()}-${String(index + 1).padStart(2, '0')}`;

  const titleFor = (file: File, index: number) => {
    if (folder) return dropExtension(file.name);
    if (!batchCode) return suffix.trim() || dropExtension(file.name);
    return numbered(index);
  };

  // A typed name wins over the batch code.
  const linkTitle = (link: LinkItem, index: number) =>
    link.name || (folder ? linkLabel(link.url) : batchCode ? numbered(files.length + index) : suffix.trim() || linkLabel(link.url));

  const addFiles = (chosen: File[], relativePath?: string) => {
    setError('');
    setFolder(relativePath ? relativePath.split('/')[0] : null);

    const accepted = chosen.filter((file) => ACCEPTED_TYPES.has(extensionOf(file.name)));
    const skipped = chosen.length - accepted.length;
    const tooBig = accepted.filter((file) => file.size > MATERIAL_MAX_BYTES);

    if (tooBig.length > 0) {
      setError(
        `${tooBig[0].name} is ${formatFileSize(tooBig[0].size)}. The limit is 50 MB per file — ` +
        'split it, or upload the parts as a folder.',
      );
      setFiles([]);
      return;
    }
    if (accepted.length === 0) {
      setError(chosen.length > 0 ? 'Nothing in that selection can be uploaded' : '');
      setFiles([]);
      return;
    }
    if (skipped > 0) {
      setError(`${skipped} unsupported ${skipped === 1 ? 'file was' : 'files were'} skipped`);
    }

    setFiles(accepted);
    if (!batchCode && accepted.length === 1 && !suffix.trim()) {
      setSuffix(dropExtension(accepted[0].name));
    }
  };

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(event.target.files ?? [])];
    const relative = (chosen[0] as File & { webkitRelativePath?: string })?.webkitRelativePath;
    addFiles(chosen, relative);
  };

  const [dragOver, setDragOver] = useState(false);

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (busy) return;
    const dropped = await filesFromDataTransfer(event.dataTransfer);
    // A path with a "/" in it came from a folder — group under its first segment, same as the folder picker.
    const folderHint = dropped.find((d) => d.relativePath.includes('/'))?.relativePath;
    addFiles(dropped.map((d) => d.file), folderHint);
  };

  const submit = async () => {
    if (!ready || !links) return;

    setBusy(true);
    setError('');
    setProgress({ done: 0, total: files.length });

    try {
      const result = await uploadMaterials(
        files,
        { batchId, tutorId: tutorId || null, folder, description, uploadedBy, title: titleFor },
        (done, total) => setProgress({ done, total }),
      );

      if (result.failed.length > 0) {
        setError(
          `${result.failed.length} failed: ${result.failed.map((f) => `${f.name} (${f.reason})`).join(', ')}`,
        );
        setBusy(false);
        if (result.uploaded.length > 0) onUploaded(result.uploaded.length);
        return;
      }

      if (links.length > 0) {
        await addMaterialLinks(
          { batchId, tutorId, folder, description, uploadedBy },
          links.map((link, index) => ({ url: link.url, title: linkTitle(link, index) })),
        );
      }

      reset();
      onClose();
      onUploaded(result.uploaded.length + links.length);
    } catch (err) {
      setError(errorMessage(err, 'Upload failed'));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : close}
      title="Add material"
      size="lg"
      footer={
        <>
          <Button className="action-button-compact" variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
          <Button
            className="action-button-compact"
            onClick={submit}
            loading={busy}
            disabled={!ready}
          >
            {busy && progress.total > 1 ? `Uploading ${progress.done}/${progress.total}` : 'Upload'}
          </Button>
        </>
      }
    >
      <div className="popup-form-spaced">
        <div className="material-pick-row">
          <label className="import-dropzone">
            <Upload size={16} />
            {files.length === 1 ? files[0].name : files.length > 1 ? `${files.length} files` : 'Choose files'}
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPTED_FILE_ACCEPT}
              multiple
              onChange={pick}
              className="hidden"
              disabled={busy}
            />
          </label>

          <label className="import-dropzone">
            <FolderUp size={16} />
            {folder ? `Folder: ${folder}` : 'Choose a folder'}
            {/* Non-standard but supported everywhere this app runs; the files
                inside are uploaded as one material each. */}
            <input
              ref={folderRef}
              type="file"
              accept={ACCEPTED_FILE_ACCEPT}
              multiple
              // @ts-expect-error -- webkitdirectory is not in React's DOM typings
              webkitdirectory=""
              directory=""
              onChange={pick}
              className="hidden"
              disabled={busy}
            />
          </label>
        </div>

        <div
          className={`drop-zone ${dragOver ? 'is-active' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <Upload size={18} />
          <p>Drag and drop files here</p>
        </div>

        <FormField label="Links">
          <LinkFields value={drafts} onChange={setDrafts} disabled={busy} />
        </FormField>

        {folder ? (
          <FormField label="Name">
            <p className="material-folder-note">
              {files.length} files parsed, grouped under :
              <strong> {folder}</strong>.
            </p>
          </FormField>
        ) : batchCode ? (
          <FormField label="Name" required>
            <div className="material-name-row">
              <span className="material-name-prefix" title="From the batch code">{batchCode}</span>
              <input
                value={suffix}
                onChange={(event) => setSuffix(event.target.value)}
                disabled={busy}
                required
              />
            </div>
            <p className="field-hint">
              Students see <strong>{`${batchCode}${suffix.trim() || '…'}`}</strong>
              {total > 1 ? ', numbered -01, -02 …' : ''}
            </p>
          </FormField>
        ) : (
          <FormField label="Title" required>
            <input
              value={suffix}
              onChange={(event) => setSuffix(event.target.value)}
              disabled={busy}
              required
            />
          </FormField>
        )}

        <FormField label="Tutor">
          <SearchSelect
            options={[
              { value: '', label: 'No tutor' },
              ...tutors.map((tutor) => ({ value: tutor.id, label: tutor.name })),
            ]}
            value={tutorId || null}
            onChange={setTutorId}
            placeholder="No tutor"
            searchPlaceholder="Search tutors"
            emptyText="No tutors found"
            className={busy ? 'pointer-events-none opacity-60' : ''}
          />
        </FormField>

        <FormField label="Description">
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} disabled={busy} />
        </FormField>

        {error && <InlineAlert>{error}</InlineAlert>}
      </div>
    </Modal>
  );
}

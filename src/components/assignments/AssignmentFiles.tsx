import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, ExternalLink, File, FileText, Image, Link2, Loader2, Paperclip, Presentation, Table2, Trash2, Upload, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CardHeader } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { FilePreview, MaterialViewer } from '@/components/portal/MaterialViewer';
import {
  MATERIAL_MAX_BYTES,
  deleteMaterial,
  getMaterialsByAssignment,
  uploadMaterials,
} from '@/lib/supabase';
import type { LinkItem, Material } from '@/lib/types';
import { linkEmbed, linkImage, linkLabel } from '@/lib/utils/links';
import { ACCEPTED_FILE_ACCEPT, ACCEPTED_TYPES, extensionOf, fileTypeLabel } from '@/lib/utils/files';
import { useAuth } from '@/lib/context/AuthContext';
import { useToast } from '@/lib/context/ToastContext';
import { useConfirm } from '@/lib/context/ConfirmContext';
import { errorMessage } from '@/lib/utils/errors';
import { useReloadableSection } from '@/lib/hooks/useInitialLoad';
import { formatFileSize } from '@/lib/utils/format';

// Keyed by fileTypeLabel
const FILE_ICONS: Record<string, LucideIcon> = { PDF: FileText, Text: FileText, Image, Sheet: Table2, Slides: Presentation, Archive };

interface AssignmentFilesProps {
  assignmentId: string;
  /** The assignment's batch — the file inherits it, so access follows enrolment. */
  batchId: string;
  /** Student view: preview tiles, never upload or delete. */
  readOnly?: boolean;
  /** The assignment's links, shown in the student view. */
  links?: LinkItem[] | null;
}

/** Handouts attached to one assignment: `materials` rows with an `assignment_id`. */
export function AssignmentFiles({ assignmentId, batchId, readOnly, links }: AssignmentFilesProps) {
  const { user } = useAuth();
  const [files, setFiles] = useState<Material[]>([]);
  const [open, setOpen] = useState<Material | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setFiles(await getMaterialsByAssignment(assignmentId));
  }, [assignmentId]);

  const { error, reload } = useReloadableSection(load);

  const attach = async (picked: File[]) => {
    const chosen = picked.filter((file) => ACCEPTED_TYPES.has(extensionOf(file.name)));
    if (chosen.length === 0) return;

    const tooBig = chosen.find((file) => file.size > MATERIAL_MAX_BYTES);
    if (tooBig) {
      showToast(`${tooBig.name} is ${formatFileSize(tooBig.size)}, over the 50 MB limit`, 'error');
      return;
    }

    setBusy(true);
    setProgress({ done: 0, total: chosen.length });
    try {
      const result = await uploadMaterials(
        chosen,
        {
          batchId,
          assignmentId,
          uploadedBy: user?.id,
          // The filename is the title: an attachment is known by what it is called.
          title: (file) => file.name.replace(/\.[a-z0-9]+$/i, ''),
        },
        (done, total) => setProgress({ done, total }),
      );

      void reload();
      if (result.failed.length > 0) {
        showToast(`${result.failed[0].name}: ${result.failed[0].reason}`, 'error');
      } else {
        showToast(result.uploaded.length === 1 ? 'File attached' : `${result.uploaded.length} files attached`);
      }
    } catch (err) {
      showToast(errorMessage(err, 'Upload failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = [...(event.target.files ?? [])];
    if (inputRef.current) inputRef.current.value = '';
    void attach(picked);
  };

  const remove = async (file: Material) => {
    const ok = await confirm({
      title: `Remove “${file.title}”?`,
      message: 'Students lose access to this file. This cannot be undone.',
      confirmLabel: 'Remove file',
      danger: true,
    });
    if (!ok) return;

    try {
      await deleteMaterial(file);
      void reload();
      showToast('File removed');
    } catch (err) {
      showToast(errorMessage(err, 'Could not remove the file'), 'error');
    }
  };

  if (readOnly) {
    // Nothing attached, nothing shown.
    if (files.length === 0 && !links?.length && !error) return null;
    return (
      <div className="assignment-files">
        <CardHeader title="Attachments" />
        {error && <p className="assignment-files-empty">{error}</p>}
        <ul className="attach-grid">
          {links?.map((link, at) => <LinkTile key={at} link={link} />)}
          {files.map((file) => {
            const kind = fileTypeLabel(file.mime_type, file.storage_path ?? '');
            const Icon = FILE_ICONS[kind] ?? File;
            return (
              <li key={file.id} className="attach-tile">
                <button type="button" className="attach-preview" onClick={() => setOpen(file)} aria-label={`Open ${file.title}`}>
                  <FilePreview material={file} fallback={<Icon size={36} />} />
                </button>
                <p className="attach-meta">
                  <span className="attach-kind">{kind}{file.size_bytes ? ` · ${formatFileSize(Number(file.size_bytes))}` : ''}</span>
                  <span className="attach-name">{file.title}</span>
                </p>
              </li>
            );
          })}
        </ul>
        <MaterialViewer material={open} onClose={() => setOpen(null)} />
      </div>
    );
  }

  return (
    <div
      className="assignment-files"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => { event.preventDefault(); void attach([...event.dataTransfer.files]); }}
    >
      <CardHeader
        title="Files"
        action={(
          <label className={`assignment-files-add ${busy ? 'is-busy' : ''}`}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {busy && progress.total > 1 ? `Uploading ${progress.done}/${progress.total}` : 'Attach files'}
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED_FILE_ACCEPT}
              multiple
              onChange={pick}
              className="hidden"
              disabled={busy}
            />
          </label>
        )}
      />

      {error ? (
        <p className="assignment-files-empty">{error}</p>
      ) : files.length === 0 ? (
        <p className="assignment-files-empty">
          Nothing attached yet. Drop files here: a brief, a starter file, the commands to run.
        </p>
      ) : (
        <ul className="assignment-files-list">
          {files.map((file) => (
            <li key={file.id} className="assignment-files-row">
              <button
                type="button"
                className="assignment-files-open"
                onClick={() => setOpen(file)}
                aria-label={`Open ${file.title}`}
              >
                <span className="assignment-files-kind">
                  {fileTypeLabel(file.mime_type, file.storage_path ?? '')}
                </span>
                <span className="assignment-files-name">{file.title}</span>
                {file.size_bytes && (
                  <span className="assignment-files-size">{formatFileSize(Number(file.size_bytes))}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => remove(file)}
                className="assignment-files-remove"
                aria-label={`Remove ${file.title}`}
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <MaterialViewer material={open} onClose={() => setOpen(null)} />
    </div>
  );
}

/** A live frame for Google files and YouTube, a card for any other link. */
function LinkTile({ link }: { link: LinkItem }) {
  const embed = linkEmbed(link.url);
  const label = linkLabel(link.url);
  const name = link.name || label;
  const image = linkImage(link.url);
  const [broken, setBroken] = useState(false);

  return (
    <li className={`attach-tile ${embed ? 'is-wide' : ''}`}>
      {embed ? (
        <iframe src={embed} title={name} className="attach-frame" loading="lazy" allow="fullscreen" />
      ) : (
        <a href={link.url} target="_blank" rel="noreferrer" className="attach-preview" aria-label={`Open ${name}`}>
          {image && !broken ? <img src={image} alt="" onError={() => setBroken(true)} /> : <Link2 size={36} />}
        </a>
      )}
      <p className="attach-meta">
        <span className="attach-kind">{label}</span>
        <a href={link.url} target="_blank" rel="noreferrer" className="attach-name">
          {name} <ExternalLink size={13} className="shrink-0" />
        </a>
      </p>
    </li>
  );
}

/** The paperclip beside Export: a count of what is attached, and a popup to add and remove files. */
export function AssignmentFilesButton({ assignmentId, batchId }: { assignmentId: string; batchId: string }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);

  const refresh = useCallback(() => {
    getMaterialsByAssignment(assignmentId).then((files) => setCount(files.length)).catch(() => undefined);
  }, [assignmentId]);

  useEffect(() => { refresh(); }, [refresh]);

  const close = () => { setOpen(false); refresh(); };

  return (
    <>
      <Button size="sm" variant="secondary" className="action-button-compact" onClick={() => setOpen(true)} aria-label="Attach files" title="Attach files">
        <Paperclip size={14} /> {count > 0 ? count : 'Files'}
      </Button>
      <Modal open={open} onClose={close} title="Attached files" size="lg">
        <AssignmentFiles assignmentId={assignmentId} batchId={batchId} />
      </Modal>
    </>
  );
}

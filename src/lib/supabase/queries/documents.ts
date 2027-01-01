import { techError } from '@/lib/utils/errors';
import { supabase } from '../client';
import { ok, rows } from './result';
import type { Batch, BatchStudentMapping, DocumentKind, Student } from '@/lib/types';
import { fromDateValue } from '@/lib/utils/date';
import { buildDocumentPdf, type DocumentAssets, type DocumentDates } from '@/lib/utils/documents';
import { buildReceiptPdf, type ReceiptAssets, type ReceiptData } from '@/lib/utils/receipt';
import { internRole } from '../../../../supabase/functions/_shared/email';
import regularFont from '@/assets/fonts/manrope-400.woff?url';
import mediumFont from '@/assets/fonts/manrope-500.woff?url';
import boldFont from '@/assets/fonts/manrope-700.woff?url';

// The letterhead the HTML templates point at, delivered at A4 300 dpi so each PDF builds quickly.
const LETTERHEAD_URL = 'https://res.cloudinary.com/uxbtmcpx/image/upload/w_2480/v1798803839/deboistech_letterhead.png';

const BUCKET = 'documents';

const SHARE_COLUMN: Record<DocumentKind, 'offer_letter_shared' | 'cert_shared'> = {
  offer_letter: 'offer_letter_shared',
  cert: 'cert_shared',
};
const SHARED_AT_COLUMN: Record<DocumentKind, 'offer_letter_shared_at' | 'cert_shared_at'> = {
  offer_letter: 'offer_letter_shared_at',
  cert: 'cert_shared_at',
};
const PATH_COLUMN: Record<DocumentKind, 'offer_letter_path' | 'cert_path'> = {
  offer_letter: 'offer_letter_path',
  cert: 'cert_path',
};
const NAMES: Record<DocumentKind, string> = { offer_letter: 'Offer-Letter', cert: 'Internship-Certificate' };

const fetchBytes = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load the document files');
  return new Uint8Array(await response.arrayBuffer());
};

// Fonts and letterhead are fetched once per session, and again after a failure.
let assets: Promise<DocumentAssets> | undefined;
function loadAssets(): Promise<DocumentAssets> {
  assets ??= Promise.all([fetchBytes(regularFont), fetchBytes(mediumFont), fetchBytes(boldFont), fetchBytes(LETTERHEAD_URL)])
    .then(([regular, medium, bold, letterhead]) => ({ regular, medium, bold, letterhead }))
    .catch((err) => {
      assets = undefined;
      throw err;
    });
  return assets;
}

// The fee receipt: fonts and the logo, fetched once per session. It is built on each click and downloaded, never stored.
let receiptAssets: Promise<ReceiptAssets> | undefined;
export async function downloadFeeReceipt(data: ReceiptData): Promise<void> {
  receiptAssets ??= Promise.all([fetchBytes(regularFont), fetchBytes(boldFont), fetchBytes('/logo.png')])
    .then(([regular, bold, logo]) => ({ regular, bold, logo }))
    .catch((err) => {
      receiptAssets = undefined;
      throw err;
    });
  const bytes = await buildReceiptPdf(data, await receiptAssets);
  const slug = (text: string) => text.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `Fee-Receipt-${slug(data.studentId) || 'receipt'}-${slug(data.name)}.pdf`);
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

// One document on an admin's click, stored under the enrolment; the dates are the ones the admin typed
export async function generateAndStoreDocument(
  kind: DocumentKind,
  mapping: BatchStudentMapping,
  student: Student,
  batch: Batch,
  dates: DocumentDates,
): Promise<Partial<BatchStudentMapping>> {
  // A batch with no role yet falls back to the student's
  const role = batch.internship_role ?? student.internship_role;
  if (!role) throw new Error(`Set the internship role for ${batch.name} first`);
  const startOn = fromDateValue(dates.start);
  const endOn = fromDateValue(dates.end);
  const letterOn = fromDateValue(dates.letter);
  if (!startOn || !endOn || !letterOn) throw new Error('Pick the start, end and letter dates first');
  if (endOn < startOn) throw new Error('The end date is before the start date');

  const bytes = await buildDocumentPdf(
    kind,
    { name: student.name.trim(), code: student.student_code ?? '', role: internRole(role), startOn, endOn, letterOn },
    await loadAssets(),
  );
  const file = new File([bytes as BlobPart], `${NAMES[kind]}-${student.student_code ?? student.id}.pdf`, { type: 'application/pdf' });

  const path = `${mapping.id}/${kind}.pdf`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: 'application/pdf', upsert: true });
  if (error) throw techError(`Could not store the ${kind === 'offer_letter' ? 'offer letter' : 'certificate'}`, error.message);

  // The dates are kept so the mail says what the PDF says
  const patch = {
    [PATH_COLUMN[kind]]: path,
    ...(kind === 'offer_letter' ? { offer_start_on: dates.start } : { cert_start_on: dates.start, cert_end_on: dates.end }),
  };
  ok(await supabase.from('batch_student_mapping').update(patch).eq('id', mapping.id), 'The document was stored but the record could not be updated');
  // The role just stamped becomes the student's own
  if (student.internship_role !== role) {
    ok(await supabase.from('students').update({ internship_role: role }).eq('id', student.id), 'The document was stored but the student role could not be updated');
  }
  return patch;
}

type SharePatch = Pick<BatchStudentMapping, 'offer_letter_shared' | 'cert_shared' | 'offer_letter_shared_at' | 'cert_shared_at'>;

export async function setDocumentShared(mappingId: string, kind: DocumentKind, shared: boolean): Promise<SharePatch> {
  const patch: Record<string, boolean | string> = { [SHARE_COLUMN[kind]]: shared };
  // Only set on the way to true — un-sharing keeps the last share date rather than clearing it.
  if (shared) patch[SHARED_AT_COLUMN[kind]] = new Date().toISOString();

  ok(
    await supabase.from('batch_student_mapping').update(patch).eq('id', mappingId),
    'Could not update the release',
  );

  return patch as unknown as SharePatch;
}

/** RLS enforces the shared flag on the bucket too — this is not the only gate, just the UI's. */
export async function downloadStoredDocument(path: string, filename: string): Promise<void> {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error('The file is missing from storage');
  saveBlob(data, filename);
}

// Drops one generated document: the file, the path and the shared flag
export async function deleteStoredDocument(mappingId: string, kind: DocumentKind): Promise<Partial<BatchStudentMapping>> {
  const { error } = await supabase.storage.from(BUCKET).remove([`${mappingId}/${kind}.pdf`]);
  if (error) throw techError('Could not remove the file', error.message);
  const patch = { [PATH_COLUMN[kind]]: null, [SHARE_COLUMN[kind]]: false };
  ok(await supabase.from('batch_student_mapping').update(patch).eq('id', mappingId), 'The file was removed but the record could not be updated');
  return patch;
}

/** The files of enrolments that were just deleted: their rows cascade away, their storage does not. */
export async function removeStoredDocuments(mappingIds: string[]): Promise<void> {
  if (mappingIds.length === 0) return;
  const paths = mappingIds.flatMap((id) => (Object.keys(PATH_COLUMN) as DocumentKind[]).map((kind) => `${id}/${kind}.pdf`));
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  // ponytail: an orphaned file is a harmless storage-cleanup gap, not worth a retry queue for now.
  if (error) console.error('[removeStoredDocuments] files left behind:', error);
}

// Removes the files the database queued when documents were dropped (terminate, 90-day clean-up)
export async function processDocumentCleanup(): Promise<void> {
  const paths = rows<{ path: string }>(await supabase.from('document_cleanup').select('path'), 'Could not read the file clean-up list').map((r) => r.path);
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) throw techError('Could not remove old documents', error.message);
  ok(await supabase.from('document_cleanup').delete().in('path', paths), 'Could not clear the file clean-up list');
}

/** Opens the stored copy in a new tab, shared or not. */
export async function viewStoredDocument(path: string): Promise<void> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60);
  if (error || !data) throw new Error('The file is missing from storage');
  window.open(data.signedUrl, '_blank', 'noopener');
}

/** The edge function re-reads the stored file itself, with or without LMS access — nothing to pass but ids. */
export async function sendDocumentEmail(studentId: string, batchId: string, kind: DocumentKind): Promise<void> {
  const { data, error } = await supabase.functions.invoke('send-document', {
    body: { student_id: studentId, batch_id: batchId, doc_type: kind },
  });

  if (error) {
    const response = (error as { context?: Response }).context;
    const detail = response && typeof response.json === 'function'
      ? await response.json().then((body: { error?: string } | null) => body?.error).catch(() => undefined)
      : undefined;
    throw detail ? new Error(detail) : techError('Could not send the email', error.message);
  }
  if (data?.error) throw new Error(data.error);
}

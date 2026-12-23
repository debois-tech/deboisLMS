import { techError } from '@/lib/utils/errors';
import { supabase } from '../client';
import { maybeRow, ok, rows } from './result';
import { DOCX_TYPE, docxToPdf, extensionOf, fileMimeType, prepareImageForUpload } from '@/lib/utils/files';
import { stampMaterialFile } from '@/lib/utils/watermark';
import type { Material, MaterialView } from '@/lib/types';

const BUCKET = 'materials';

export { MATERIAL_MAX_BYTES } from '@/lib/utils/files';

// <batch|all>/materials/<uuid>.<ext>, or <batch|all>/assignments/<assignment>/<uuid>.<ext>
function storagePathFor(
  batchId: string | null,
  assignmentId: string | null | undefined,
  extension: string,
): string {
  const root = batchId ?? 'all';
  const name = `${crypto.randomUUID()}${extension ? `.${extension}` : ''}`;
  return assignmentId ? `${root}/assignments/${assignmentId}/${name}` : `${root}/materials/${name}`;
}

const SELECT = '*, batch:batches(*), tutor:tutors(*)';

export async function getMaterialsByBatch(batchId: string): Promise<Material[]> {
  return rows<Material>(
    await supabase
      .from('materials')
      .select(SELECT)
      .eq('batch_id', batchId)
      .is('assignment_id', null)
      .order('created_at', { ascending: false }),
    'Could not load study material',
  );
}

// Material not tied to any batch — visible to every student.
export async function getMaterialsForEveryone(): Promise<Material[]> {
  return rows<Material>(
    await supabase
      .from('materials')
      .select(SELECT)
      .is('batch_id', null)
      .is('assignment_id', null)
      .order('created_at', { ascending: false }),
    'Could not load study material',
  );
}

// Every material the student can open, newest first. RLS does the filtering.
export async function getMaterialsForStudent(): Promise<Material[]> {
  return rows<Material>(
    await supabase
      .from('materials')
      .select(SELECT)
      .is('assignment_id', null)
      .order('created_at', { ascending: false }),
    'Could not load your study material',
  );
}

// An assignment's handouts. Same table, same access rule as the batch's material.
export async function getMaterialsByAssignment(assignmentId: string): Promise<Material[]> {
  return rows<Material>(
    await supabase
      .from('materials')
      .select(SELECT)
      .eq('assignment_id', assignmentId)
      .order('created_at', { ascending: false }),
    'Could not load the assignment files',
  );
}

async function getMaterialById(id: string): Promise<Material | undefined> {
  return maybeRow<Material>(
    await supabase.from('materials').select('*, batch:batches(*), tutor:tutors(*)').eq('id', id).single(),
    'Could not load this material',
  );
}

interface UploadMaterialInput {
  // null = for every student.
  batchId: string | null;
  // Set to attach the file to an assignment instead of the material library.
  assignmentId?: string | null;
  title: string;
  description?: string;
  tutorId?: string | null;
  // Folder name when this is part of a folder upload; listings group by it.
  folder?: string | null;
  file: File;
  uploadedBy?: string;
}

// Uploads the file first and only then writes the row; a failed insert removes the orphaned object.
async function uploadMaterial(input: UploadMaterialInput): Promise<Material> {
  // Converted first, so a PDF or image inherits the paged reader without its own path.
  const incoming = fileMimeType(input.file);
  const converted =
    incoming === DOCX_TYPE ? await docxToPdf(input.file)
    : await prepareImageForUpload(input.file);

  // Stamped once here — the stored bytes are the permanent watermarked copy.
  const file = await stampMaterialFile(converted);
  const mimeType = fileMimeType(file);
  const storagePath = storagePathFor(input.batchId, input.assignmentId, extensionOf(file.name));

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, file, { contentType: mimeType, upsert: false });

  if (uploadError) throw techError('Could not upload the file', uploadError.message);

  const { data, error } = await supabase
    .from('materials')
    .insert({
      batch_id: input.batchId,
      assignment_id: input.assignmentId ?? null,
      tutor_id: input.tutorId || null,
      title: input.title,
      description: input.description || null,
      folder: input.folder || null,
      storage_path: storagePath,
      mime_type: mimeType,
      size_bytes: file.size,
      uploaded_by: input.uploadedBy ?? null,
      // Set only when stampMaterialFile actually ran (PDF in, PDF out).
      watermarked_at: mimeType === 'application/pdf' ? new Date().toISOString() : null,
    })
    .select()
    .single();

  if (error) {
    await supabase.storage.from(BUCKET).remove([storagePath]);
    throw techError('Could not save the material', error.message);
  }

  return data as Material;
}

interface BulkUploadResult {
  uploaded: Material[];
  failed: { name: string; reason: string }[];
}

// Uploads a folder's worth of files, one material per file. One file's failure never stops the rest.
export async function uploadMaterials(
  files: File[],
  base: Omit<UploadMaterialInput, 'file' | 'title'> & { title: (file: File, index: number) => string },
  onProgress?: (done: number, total: number) => void,
): Promise<BulkUploadResult> {
  const result: BulkUploadResult = { uploaded: [], failed: [] };

  // Sequential on purpose: parallel uploads of large files saturate the connection.
  for (const [index, file] of files.entries()) {
    try {
      result.uploaded.push(
        await uploadMaterial({ ...base, file, title: base.title(file, index) }),
      );
    } catch (err) {
      result.failed.push({
        name: file.name,
        reason: err instanceof Error ? err.message : 'Upload failed',
      });
    }
    onProgress?.(index + 1, files.length);
  }

  return result;
}

/** Study-material links: rows with a url and no file. */
export async function addMaterialLinks(
  base: { batchId: string | null; tutorId?: string | null; folder?: string | null; description?: string; uploadedBy?: string },
  links: { title: string; url: string }[],
): Promise<void> {
  ok(
    await supabase.from('materials').insert(links.map((link) => ({
      batch_id: base.batchId,
      tutor_id: base.tutorId || null,
      folder: base.folder || null,
      description: base.description || null,
      uploaded_by: base.uploadedBy ?? null,
      title: link.title,
      url: link.url,
      mime_type: 'text/uri-list',
    }))),
    'Could not save the links',
  );
}

export async function updateMaterialLink(id: string, link: { title: string; url: string }): Promise<void> {
  ok(await supabase.from('materials').update(link).eq('id', id), 'Could not save the link');
}

/** Feeds the Opens list; best effort, never blocks. student_id comes from a column default. */
export function recordMaterialView(materialId: string): void {
  void supabase.from('material_views').insert({ material_id: materialId }).then(
    () => {},
    () => {},
  );
}

// File first: an orphaned row is visible and fixable, an orphaned object is not.
export async function deleteMaterial(material: Material): Promise<void> {
  if (material.storage_path) {
    const { error: storageError } = await supabase.storage.from(BUCKET).remove([material.storage_path]);
    if (storageError) throw techError('Could not delete the file', storageError.message);
  }

  ok(await supabase.from('materials').delete().eq('id', material.id), 'Could not delete the material');
}

// Storage has no prefix delete, so the paths come from the table while the rows still exist.
// studyOnly leaves assignment handouts alone, which is what the material list shows.
export async function deleteBatchMaterials(batchId: string, studyOnly = false): Promise<number> {
  const select = supabase.from('materials').select('storage_path').eq('batch_id', batchId);
  const found = rows<{ storage_path: string | null }>(
    await (studyOnly ? select.is('assignment_id', null) : select),
    'Could not list the files for this batch',
  );

  if (found.length === 0) return 0;

  // Links have no file behind them.
  const paths = found.flatMap((row) => row.storage_path ?? []);
  // Files first: an orphaned row is visible and fixable, an orphaned object is not.
  if (paths.length > 0) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths);
    if (error) throw techError('Could not delete the files', error.message);
  }

  const remove = supabase.from('materials').delete().eq('batch_id', batchId);
  ok(await (studyOnly ? remove.is('assignment_id', null) : remove), 'Could not clear the material rows');
  return found.length;
}

// Admin-only: who has opened this material, newest first.
export async function getMaterialViews(materialId: string): Promise<MaterialView[]> {
  return rows<MaterialView>(
    await supabase
      .from('material_views')
      .select('*, student:students(*)')
      .eq('material_id', materialId)
      .order('viewed_at', { ascending: false }),
    'Could not load the view log',
  );
}

interface OpenedMaterial {
  // Blob URL. The caller owns it and must `URL.revokeObjectURL` it.
  url: string;
  // What came back, which is not always what was uploaded: an image arrives as a PDF.
  type: string;
  // Present only for text, already decoded — the reader needs the string, not the blob.
  text?: string;
}

// Plain storage read — RLS on the bucket gates it, nothing stamps it on the way out.
export async function openMaterial(materialId: string, record = true): Promise<OpenedMaterial> {
  const material = await getMaterialById(materialId);
  if (!material?.storage_path) throw new Error('Could not open this material');

  const { data, error } = await supabase.storage.from(BUCKET).download(material.storage_path);
  if (error || !data) throw new Error('The file is missing from storage');

  if (record) recordMaterialView(materialId);

  const type = material.mime_type ?? data.type;
  return {
    url: URL.createObjectURL(data),
    type,
    text: type.startsWith('text/') ? await data.text() : undefined,
  };
}

// Saves a material to the visitor's device. Only for files no reader can show.
export async function downloadMaterial(material: Material): Promise<void> {
  const opened = await openMaterial(material.id);
  try {
    const link = document.createElement('a');
    link.href = opened.url;
    link.download = `${material.title}.${extensionOf(material.storage_path ?? '') || 'file'}`;
    link.click();
  } finally {
    URL.revokeObjectURL(opened.url);
  }
}

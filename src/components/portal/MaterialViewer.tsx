import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Download, Loader2, ShieldAlert, X } from 'lucide-react';
import * as pdfjs from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { downloadMaterial, openMaterial } from '@/lib/supabase';
import { useTheme } from '@/lib/context/ThemeContext';
import type { Material } from '@/lib/types';
import { fileTypeLabel, materialKind } from '@/lib/utils/files';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

/** The file itself, small: page one of a PDF or image, the first lines of a text. Not counted as an open. */
export function FilePreview({ material, fallback }: { material: Material; fallback: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState('');
  const [drawn, setDrawn] = useState(false);
  const kind = materialKind(material.mime_type);

  useEffect(() => {
    if (kind === 'download') return;
    let cancelled = false;
    let doc: pdfjs.PDFDocumentProxy | undefined;

    (async () => {
      const opened = await openMaterial(material.id, false);
      try {
        if (kind === 'text') {
          if (!cancelled) setText(opened.text?.slice(0, 600) ?? '');
          return;
        }
        doc = await pdfjs.getDocument({ url: opened.url }).promise;
        const page = await doc.getPage(1);
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (cancelled || !canvas || !context) return;
        const viewport = page.getViewport({ scale: 600 / page.getViewport({ scale: 1 }).width });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: context, viewport }).promise;
        if (!cancelled) setDrawn(true);
      } finally {
        URL.revokeObjectURL(opened.url);
        void doc?.destroy();
      }
    })().catch(console.error);

    return () => { cancelled = true; };
  }, [material.id, kind]);

  if (kind === 'text' && text) return <span className="attach-text">{text}</span>;
  return (
    <>
      {kind === 'paged' && <canvas ref={canvasRef} hidden={!drawn} />}
      {!drawn && fallback}
    </>
  );
}

interface MaterialViewerProps {
  material: Material | null;
  onClose: () => void;
}

// Read-only reader — viewing and downloading are both open; the watermark is the only safeguard.
export function MaterialViewer(props: MaterialViewerProps) {
  return <MaterialViewerBody key={props.material?.id ?? 'closed'} {...props} />;
}

function MaterialViewerBody({ material, onClose }: MaterialViewerProps) {
  const { theme } = useTheme();
  const pagesRef = useRef<HTMLDivElement>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const kind = materialKind(material?.mime_type);
  const [loading, setLoading] = useState(Boolean(material) && kind !== 'download');
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // A file no reader can page is not fetched on open — it is fetched when the
    // student asks to save it, so opening the row costs nothing.
    if (!material || kind === 'download') return;

    let cancelled = false;
    let blobUrl = '';
    let doc: pdfjs.PDFDocumentProxy | null = null;

    (async () => {
      try {
        const opened = await openMaterial(material.id);
        blobUrl = opened.url;

        if (kind === 'text') {
          if (cancelled) return;
          setText(opened.text ?? '');
          setLoading(false);
          return;
        }

        doc = await pdfjs.getDocument({ url: blobUrl }).promise;
        if (cancelled) return;

        const container = pagesRef.current;
        if (!container) return;
        container.replaceChildren();

        // Render at the device pixel ratio, capped so a 3x ratio on a large PDF
        // does not eat all the canvas memory.
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const targetWidth = container.clientWidth;

        // Drawn only near the viewport; the placeholder keeps the scrollbar honest.
        const drawPage = async (slot: HTMLElement, pageNumber: number) => {
          if (cancelled || !doc) return;
          const page = await doc.getPage(pageNumber);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: (targetWidth / base.width) * ratio });

          const canvas = document.createElement('canvas');
          canvas.className = 'material-page';
          canvas.width = viewport.width;
          canvas.height = viewport.height;

          const context = canvas.getContext('2d');
          if (!context) return;

          await page.render({ canvasContext: context, viewport }).promise;
          if (cancelled) return;
          slot.replaceChildren(canvas);
          slot.classList.add('is-drawn');
        };

        const first = await doc.getPage(1);
        const firstViewport = first.getViewport({ scale: 1 });
        const aspect = firstViewport.height / firstViewport.width;

        const slots: HTMLElement[] = [];
        for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
          const slot = document.createElement('div');
          slot.className = 'material-page-slot';
          slot.style.aspectRatio = `1 / ${aspect}`;
          slot.dataset.page = String(pageNumber);
          container.append(slot);
          slots.push(slot);
        }

        // `rootMargin` starts the render a screen early so scrolling never hits a blank page.
        observerRef.current = new IntersectionObserver(
          (entries, observer) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const slot = entry.target as HTMLElement;
              observer.unobserve(slot);
              void drawPage(slot, Number(slot.dataset.page));
            }
          },
          { root: container.parentElement, rootMargin: '150% 0px' },
        );

        slots.forEach((slot) => observerRef.current?.observe(slot));

        // The first page is drawn directly so something is on screen the moment loading ends.
        await drawPage(slots[0], 1);
        observerRef.current.unobserve(slots[0]);

        if (cancelled) return;
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        setError('Could not open this material');
        setLoading(false);
      } finally {
        // Revoked once drawn: after this the document exists only as pixels.
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      }
    })();

    return () => {
      cancelled = true;
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      doc?.destroy();
    };
  }, [material, kind]);

  const handleKey = useCallback((event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose();
  }, [onClose]);

  useEffect(() => {
    if (!material) return;
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [material, handleKey]);

  const handleDownload = async () => {
    if (!material) return;
    setSaving(true);
    try {
      await downloadMaterial(material);
    } catch (err) {
      console.error(err);
      setError('Could not download this file');
    } finally {
      setSaving(false);
    }
  };

  if (!material) return null;

  // Into <body>: position:fixed resolves against any transformed ancestor.
  return createPortal(
    <div className="material-viewer" role="dialog" aria-modal="true" aria-label={material.title}>
      <header className="material-viewer-bar">
        <img
          src={theme === 'dark' ? '/logo-dark.png' : '/logo.png'}
          alt="deboistech"
          className="material-viewer-logo"
        />
        <p className="material-viewer-title">{material.title}</p>
        <div className="material-viewer-actions">
          <button
            type="button"
            onClick={handleDownload}
            disabled={saving}
            className="material-viewer-action"
            aria-label="Download"
            title="Download"
          >
            {saving ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
          </button>
          <button type="button" onClick={onClose} className="material-viewer-action" aria-label="Close">
            <X size={18} />
          </button>
        </div>
      </header>

      <div className="material-viewer-body">
        {loading && (
          <p className="material-viewer-status">
            <Loader2 size={16} className="animate-spin" />
            Preparing your copy
          </p>
        )}
        {error && (
          <p className="material-viewer-status is-error">
            <ShieldAlert size={16} />
            {error}
          </p>
        )}

        {/* Nothing in a browser renders a spreadsheet or an archive, so the
            honest thing is to hand it over rather than fake a preview. */}
        {kind === 'download' ? (
          <div className="material-handover">
            <p className="material-handover-kind">
              {fileTypeLabel(material.mime_type, material.storage_path ?? '')}
            </p>
            <p className="material-handover-title">{material.title}</p>
            <p className="material-handover-hint">Use the download button above to save this file.</p>
          </div>
        ) : kind === 'text' ? (
          <pre className="material-text">{text}</pre>
        ) : (
          <div ref={pagesRef} className="material-pages" />
        )}

        {!loading && !error && kind === 'paged' && (
          <p className="material-viewer-note">This copy is watermarked.</p>
        )}
      </div>
    </div>,
    document.body,
  );
}

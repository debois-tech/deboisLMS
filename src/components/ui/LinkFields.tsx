import { Link2, Trash2 } from 'lucide-react';
import { parseLinks, type LinkDraft } from '@/lib/utils/links';

/** URL and optional name rows, with "Add link". */
export function LinkFields({ value, onChange, disabled }: {
  value: LinkDraft[];
  onChange: (links: LinkDraft[]) => void;
  disabled?: boolean;
}) {
  const set = (at: number, patch: Partial<LinkDraft>) =>
    onChange(value.map((link, index) => (index === at ? { ...link, ...patch } : link)));

  return (
    <div className="link-fields">
      {value.map((link, at) => (
        <div key={at} className="link-row">
          <input
            value={link.url}
            onChange={(event) => set(at, { url: event.target.value })}
            placeholder="https://"
            aria-label="Link URL"
            inputMode="url"
            spellCheck={false}
            disabled={disabled}
          />
          <input
            value={link.name}
            onChange={(event) => set(at, { name: event.target.value })}
            placeholder="Name (optional)"
            aria-label="Link name"
            disabled={disabled}
          />
          <button
            type="button"
            className="assignment-files-remove"
            onClick={() => onChange(value.filter((_, index) => index !== at))}
            aria-label="Remove link"
            disabled={disabled}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <button type="button" className="assignment-files-add link-add" onClick={() => onChange([...value, { url: '', name: '' }])} disabled={disabled}>
        <Link2 size={14} /> Add link
      </button>
      {parseLinks(value) === null && <p className="field-hint">Use full https:// links</p>}
    </div>
  );
}

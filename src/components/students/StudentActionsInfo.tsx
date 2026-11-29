import { useState } from 'react';
import { Info } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

const ACTIONS = [
  { name: 'Terminate', when: 'Student left the course', points: ['One batch only', 'Stays in the batch list as Terminated', 'Instalments already due are kept, the rest voided', 'Login deleted unless in another running batch', 'Records kept'] },
  { name: 'Remove', when: 'Wrong extra batch · batch page only', points: ['Only for students active in another batch', 'Gone from this batch list', 'Keep record or delete this batch data', 'Login kept'] },
  { name: 'Transfer', when: 'Move to another running batch · batch page only', points: ['Old batch keeps a Transferred record', 'Payments carried over or frozen', 'Login kept'] },
  { name: 'Delete', when: 'Added by mistake · profile only', points: ['Whole student, every batch', 'All payments and records erased', 'Login deleted', 'Cannot be undone'] },
];

// The "i" beside the student action buttons; same text on the profile and the batch roster.
export function StudentActionsInfo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" className="action-button-icon" onClick={() => setOpen(true)} aria-label="What these buttons do" title="What these buttons do">
        <Info size={16} />
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Student actions" size="lg">
        <div className="flex flex-col gap-4">
          {ACTIONS.map((action) => (
            <div key={action.name}>
              <p className="text-sm font-semibold text-[var(--text-primary)]">{action.name} · <span className="font-normal text-[var(--text-muted)]">{action.when}</span></p>
              <ul className="list-disc list-inside text-sm text-[var(--text-secondary)]">
                {action.points.map((point) => <li key={point}>{point}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}

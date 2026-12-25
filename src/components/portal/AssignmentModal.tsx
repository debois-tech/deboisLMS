import { useState } from 'react';
import { AlertTriangle, ExternalLink, Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { FormField } from '@/components/ui/FormField';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { PortalStatus } from '@/components/portal/PortalStatus';
import { AssignmentFiles } from '@/components/assignments/AssignmentFiles';
import type { Assignment, AssignmentCompletion } from '@/lib/types';
import { formatDate, formatDateTime } from '@/lib/utils/format';
import { cleanUrl } from '@/lib/utils/links';
import { assignmentState, formatDeadline, formatDueLabel, isOverdue } from '@/lib/utils/deadline';

export type StudentAssignment = Assignment & { completion?: AssignmentCompletion };

interface AssignmentModalProps {
  assignment: StudentAssignment | null;
  now: number;
  // The batch has ended: read only
  closed?: boolean;
  onClose: () => void;
  onSubmit: (link: string) => Promise<void>;
}

/** Any https link; a bare address gets the scheme added. The DB checks the same. */
function validateLink(value: string): { url?: string; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) return { error: 'Enter your work link' };
  const url = cleanUrl(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
  if (!url || !new URL(url).hostname.includes('.')) return { error: 'Enter a valid https:// link' };
  if (url.length > 2000) return { error: 'Link too long' };
  return { url };
}

/** Everything about one assignment — detail and submit form as two views of one dialog, so submitting never stacks a modal. */
export function AssignmentModal(props: AssignmentModalProps) {
  return <AssignmentModalBody key={props.assignment?.id ?? 'closed'} {...props} />;
}

function AssignmentModalBody({ assignment, now, closed, onClose, onSubmit }: AssignmentModalProps) {
  const [view, setView] = useState<'info' | 'submit'>('info');
  const [draftLink, setDraftLink] = useState('');
  const link = assignment?.completion?.repo_url;
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const state = assignment ? assignmentState(assignment) : 'todo';
  const submitted = state !== 'todo';
  const overdue = Boolean(assignment) && !submitted && isOverdue(assignment!, now);
  const trimmed = draftLink.trim();

  const handleSubmit = async () => {
    const { url, error: problem } = validateLink(draftLink);
    if (problem || !url) {
      setError(problem ?? 'Enter your work link');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(url);
    } catch (err) {
      console.error(err);
      setError('Could not submit, try again');
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={assignment !== null}
      onClose={submitting ? () => {} : onClose}
      title={assignment?.title ?? ''}
      size="lg"
      footer={
        view === 'info' ? (
          <>
            <Button variant="ghost" onClick={onClose}>Close</Button>
            {!submitted && !closed && (
              <Button className="action-button-compact" onClick={() => setView('submit')}>
                Submit
              </Button>
            )}
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setView('info')} disabled={submitting}>Back</Button>
            <Button
              className="action-button-compact"
              onClick={handleSubmit}
              loading={submitting}
              disabled={!confirmed || trimmed.length === 0}
            >
              Submit
            </Button>
          </>
        )
      }
    >
      {view === 'info' ? (
        <div className="assignment-detail">
          <div className="assignment-detail-meta">
            <PortalStatus
              kind="submission"
              value={state === 'todo' ? 'pending' : state === 'late' ? 'late' : state === 'reviewing' ? 'reviewing' : 'complete'}
            />
            {assignment?.assigned_date && <span>Given {formatDate(assignment.assigned_date)}</span>}
            {!submitted && <span>{formatDueLabel(assignment?.due_at, now)}</span>}
          </div>

          <p className={`assignment-detail-body ${assignment?.description ? '' : 'is-empty'}`}>
            {assignment?.description || 'No details added.'}
          </p>

          {assignment && (
            <AssignmentFiles assignmentId={assignment.id} batchId={assignment.batch_id} links={assignment.links} readOnly />
          )}

          {overdue && (
            <p className="repo-notice is-warning">
              <AlertTriangle size={14} className="shrink-0" />
              <span>
                Deadline passed{assignment?.due_at ? ` on ${formatDeadline(assignment.due_at)}` : ''} — you can still submit, it'll be marked late.
              </span>
            </p>
          )}

          {submitted && (
            <dl className="assignment-detail-facts">
              {link && (
                <div className="assignment-fact">
                  <dt>Your link</dt>
                  <dd>
                    <a href={link} target="_blank" rel="noreferrer">
                      {link}
                      <ExternalLink size={13} className="shrink-0" />
                    </a>
                  </dd>
                </div>
              )}
              {assignment?.completion?.submitted_at && (
                <div className="assignment-fact">
                  <dt>Handed in</dt>
                  <dd>{formatDateTime(assignment.completion.submitted_at)}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      ) : (
        <div className="repo-submit-row">
          {error && <InlineAlert>{error}</InlineAlert>}

          {assignment?.due_at && (
            <p className={`repo-notice ${overdue ? 'is-warning' : ''}`}>
              {overdue ? <AlertTriangle size={14} className="shrink-0" /> : <Lock size={14} className="shrink-0" />}
              <span>
                {formatDueLabel(assignment.due_at, now)}.{' '}
                {overdue ? "This will be marked as a late submission." : 'Submitting after this marks it late.'}
              </span>
            </p>
          )}

          <FormField label="Work link" required>
            <input
              value={draftLink}
              onChange={(e) => { setDraftLink(e.target.value); setError(''); }}
              placeholder="https://"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              disabled={submitting}
            />
          </FormField>

          <p className="repo-notice">
            <Lock size={14} className="shrink-0" />
            <span>Share as “Anyone with the link”</span>
          </p>

          <label className={`repo-confirm ${confirmed ? 'is-checked' : ''}`}>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              disabled={submitting}
            />
            My work is at this link
          </label>
        </div>
      )}
    </Modal>
  );
}

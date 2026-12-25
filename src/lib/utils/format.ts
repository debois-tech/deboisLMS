import type { Batch, BatchStatus } from '@/lib/types';
import { toDateValue } from './date.ts';

/** Ongoing on its start date. `completed` is set by hand and never re-opened by a date. */
export function deriveBatchStatus(batch: Pick<Partial<Batch>, 'status' | 'start_date'>): BatchStatus {
  if (batch.status === 'completed') return 'completed';
  if (!batch.start_date) return 'upcoming';
  return batch.start_date.slice(0, 10) <= toDateValue(new Date()) ? 'ongoing' : 'upcoming';
}

/** A batch as a dropdown row: name with its programme code. */
export function batchLabel(batch: { name: string; program?: string }): string {
  return batch.program ? `${batch.name} (${batch.program})` : batch.name;
}

export function formatCurrency(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

/**
 * A batch's fee less one student's discount — the one formula, used by the CSV
 * importer and by both hand-entry forms so a student costs the same however they
 * were added. A missing discount is full price; 100% is nothing, so the fee can be
 * zero without being a special case.
 */
export function feeFromDiscount(baseFee: number, discount: number | undefined): number {
  const percent = Math.min(Math.max(discount ?? 0, 0), 100);
  return Math.round(baseFee * (1 - percent / 100));
}

export function feeFromDiscountValue(baseFee: number, discount: number | undefined, type: 'percentage' | 'amount'): number {
  const value = Math.max(discount ?? 0, 0);
  return Math.round(Math.max(0, type === 'amount' ? baseFee - value : baseFee * (1 - Math.min(value, 100) / 100)));
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

/** A date as a student would say it: "Today", "Tomorrow", "Yesterday", otherwise "Tue, 4 Aug". */
export function formatDayLabel(iso: string): string {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const date = new Date(iso);
  const days = Math.round((midnight(date) - midnight(new Date())) / 86_400_000);

  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Clock time only, for a lecture's start and end. */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return 'just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function isOverdue(dueDate: string): boolean {
  return new Date(dueDate) < new Date();
}

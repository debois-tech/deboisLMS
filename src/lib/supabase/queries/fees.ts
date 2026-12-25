import { supabase } from '../client';
import { row, rows } from './result';
import type { StudentFee, StudentFeeDue, BatchFeeSummary, EarningBreakdown, FeePaymentLog, PaymentMethod } from '@/lib/types';

// Reading never writes: a student with no fee row has no fee yet
export async function getFeesByBatch(batchId: string): Promise<StudentFee[]> {
  return rows<StudentFee>(
    await supabase.from('student_fees').select('*').eq('batch_id', batchId),
    'Could not load fees for this batch',
  );
}

/** The decided fee for one active enrolment; the discount follows as base minus fee — see set_student_fee(). */
export async function setStudentFee(studentId: string, batchId: string, fee: number): Promise<StudentFee> {
  return row<StudentFee>(
    await supabase.rpc('set_student_fee', { p_student_id: studentId, p_batch_id: batchId, p_fee: fee }),
    'Could not change the fee',
  );
}

export async function getFeePaymentLogs(studentFeeId: string): Promise<FeePaymentLog[]> {
  return rows<FeePaymentLog>(
    await supabase
      .from('fee_payment_logs')
      .select('*')
      .eq('student_fee_id', studentFeeId)
      .order('payment_date', { ascending: false }),
    'Could not load the payment history',
  );
}

/** Records the payment log and balance update in one database transaction. */
export async function addFeePaymentLog(input: {
  student_fee_id: string;
  amount: number;
  payment_date: string;
  payment_method?: PaymentMethod;
  notes?: string;
}): Promise<{ log: FeePaymentLog; fee: StudentFee }> {
  return row<{ log: FeePaymentLog; fee: StudentFee }>(
    await supabase.rpc('record_fee_payment', {
      p_student_fee_id: input.student_fee_id,
      p_amount: input.amount,
      p_payment_date: input.payment_date,
      p_payment_method: input.payment_method ?? 'other',
      p_notes: input.notes ?? null,
    }),
    'Could not record the payment',
  );
}

// The log and the fee's paid total change in one database transaction.
export async function editFeePayment(
  logId: string,
  patch: { amount: number; payment_date: string; payment_method: PaymentMethod; notes: string },
): Promise<{ log: FeePaymentLog; fee: StudentFee }> {
  return row<{ log: FeePaymentLog; fee: StudentFee }>(
    await supabase.rpc('edit_fee_payment', {
      p_log_id: logId,
      p_amount: patch.amount,
      p_payment_date: patch.payment_date,
      p_payment_method: patch.payment_method,
      p_notes: patch.notes,
    }),
    'Could not update this payment',
  );
}

/** Removes a payment and hands the balance back. Pending or void, whichever it came from. */
export async function deleteFeePayment(logId: string): Promise<StudentFee> {
  return row<StudentFee>(
    await supabase.rpc('delete_fee_payment', { p_log_id: logId }),
    'Could not delete this payment',
  );
}

export async function getEarningBreakdown(): Promise<EarningBreakdown[]> {
  const [breakdown, batches] = await Promise.all([
    supabase.from('earning_breakdown').select('*').eq('is_test', false).order('batch_name'),
    supabase.from('batches').select('id, program'),
  ]);
  const programs = new Map((batches.data ?? []).map((b) => [b.id, b.program]));
  return rows<EarningBreakdown>(breakdown, 'Could not load the earning breakdown')
    .map((row) => ({ ...row, program: programs.get(row.batch_id) }));
}

export async function getBatchFeeSummary(): Promise<BatchFeeSummary[]> {
  return rows<BatchFeeSummary>(
    await supabase.from('batch_fee_summary').select('*'),
    'Could not load the fee summary',
  );
}

/** Reads `student_fee_dues`: balance only, scoped to the caller in SQL. */
export async function getMyFeeDues(): Promise<StudentFeeDue[]> {
  return rows<StudentFeeDue>(
    await supabase.from('student_fee_dues').select('*').order('updated_at', { ascending: false }),
    'Could not load your fees',
  );
}

/** Admin-side: the full picture, straight off the table. */
export async function getFeesByStudent(studentId: string): Promise<StudentFee[]> {
  return rows<StudentFee>(
    await supabase
      .from('student_fees')
      .select('*')
      .eq('student_id', studentId)
      .order('updated_at', { ascending: false }),
    'Could not load your fees',
  );
}

export async function getFeePaymentLogsByStudent(studentId: string): Promise<FeePaymentLog[]> {
  return rows<FeePaymentLog>(
    await supabase
      .from('fee_payment_logs')
      .select('*')
      .eq('student_id', studentId)
      .order('payment_date', { ascending: false }),
    'Could not load your payments',
  );
}

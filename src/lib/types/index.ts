export type Role = 'admin' | 'student' | 'tutor' | 'developer';

export type BatchStatus = 'upcoming' | 'ongoing' | 'completed';
export type SessionType = 'online' | 'offline';
/** no_appli is N/A (outside the student's dates); no_mark is a lecture nobody has marked yet. */
export type AttendanceStatus = 'present' | 'partial' | 'absent' | 'no_appli' | 'no_mark';
export type AttendanceSource = 'manual' | 'automated';
// archived = 90 days after the batch ended, account closed; terminated = left mid-batch; transferred = moved to another batch; removed = taken out of one batch while in another, record kept
export type MappingStatus = 'active' | 'archived' | 'terminated' | 'transferred' | 'removed';
/** Students only hand work in through the portal now. */
export type SubmissionChannel = 'portal';
/** Open, not a union: admins mint new codes and the valid set lives in `batch_programs`. */
export type BatchProgram = string;
export type FeeStatus = 'due' | 'paid' | 'terminated';
export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'other';
export type FeedbackKind = 'bug' | 'request';
export type FeedbackStatus = 'open' | 'resolved';
export type ClaimStatus = 'pending' | 'approved' | 'dismissed';
export type NotificationKind =
  | 'assignment_new' | 'assignment_graded' | 'material_new' | 'quiz_new' | 'quiz_result'
  | 'document_shared' | 'payment_verified' | 'feedback_resolved'
  | 'feedback_new' | 'student_transferred' | 'batch_ended'
  | 'curriculum_decided' | 'student_joined' | 'quiz_finished';

/** One stored event for one person; the triggers in schema.sql write them. */
export interface NotificationRow {
  id: string;
  kind: NotificationKind;
  batch_id: string | null;
  /** What it is about: the assignment, the student, the batch. */
  title: string;
  link: string;
  read_at: string | null;
  created_at: string;
  batch?: { name: string } | null;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  avatar_url?: string;
  created_at: string;
  /** Only set for role === 'student' — the students.id row this login belongs to. */
  student_id?: string;
  /** Only set for role === 'tutor' — the tutors.id row this login belongs to. */
  tutor_id?: string;
}

/** Abbreviation to display name, from the `batch_programs` table. */
export interface BatchProgramOption {
  code: BatchProgram;
  name: string;
  sort_order: number;
}

export interface Batch {
  id: string;
  name: string;
  /** Which programme this batch runs. Batch dropdowns show the code beside the name. */
  program?: BatchProgram;
  status: BatchStatus;
  start_date?: string;
  /** Filename prefix for this batch's material, e.g. `DBT-TEPC-2026-D`. */
  batch_code?: string;
  /** Set when the batch was ended. Starts the 30-day countdown on its logins. */
  ended_at?: string | null;
  /** The batch's full fee. Each imported student's fee is this less their discount. */
  base_fee?: number | null;
  /** The title stamped on this batch's offer letters and certificates. */
  internship_role?: InternshipRole | null;
  /** Kept out of every total, one way. Set by convert_batch_to_test(). */
  is_test?: boolean;
  created_at: string;
  student_count?: number;
}

export interface Student {
  id: string;
  /** Permanent institution-wide ID, e.g. DBT0001. Issued by the database — never sent on insert. */
  student_code?: string;
  /** In a test batch: a DBT-TEST ref, and out of every total. Set by the database. */
  is_test?: boolean;
  name: string;
  /** Phone/mobile number. Also the source of the portal password suffix. */
  phone: string;
  email?: string;
  date_of_birth?: string;
  gender?: string;
  college?: string;
  course?: string;
  branch?: string;
  /** Free text: "3rd", "Final year" and "2" all turn up in the sheets. */
  current_year?: string;
  graduation_year?: number;
  github_url?: string;
  linkedin_url?: string;
  /** Stamped on the offer letter and the certificate. */
  internship_role?: InternshipRole | null;
  /** `YYYY-MM-DD`. Today for a new student; the end date is the batch's when it is ended. Both editable. */
  created_at: string;
  /** auth.users id once a portal login has been created for this student. */
  auth_user_id?: string;
  /** True once the password was reset to a random one — the derived rule no longer applies. */
  password_rotated?: boolean;
}

export interface StudentCredentials {
  email: string;
  password: string;
  /** True when this came from a reset, so it cannot be recomputed later. */
  rotated?: boolean;
}

export interface Tutor {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  /** auth.users id once a tutor login has been created. */
  auth_user_id?: string;
  /** True once the password was reset to a random one — the derived rule no longer applies. */
  password_rotated?: boolean;
  /** Archived once the login is deleted: off every batch, work kept. */
  status: 'active' | 'archived';
  /** A developer's tutor: hidden from admins. */
  is_test: boolean;
  created_at: string;
}

export interface Lecture {
  id: string;
  batch_id: string;
  lecture_date: string;
  session_type: SessionType;
  tutor_id?: string | null;
  /** Joined name of the tutor taking it. */
  tutor?: { id: string; name: string } | null;
  note?: string;
  scheduled_duration_minutes?: number;
  start_at?: string;
  end_at?: string;
  created_at: string;
}

export interface AttendanceRecord {
  id: string;
  student_id: string;
  batch_id: string;
  lecture_id: string;
  status: AttendanceStatus;
  total_attended_minutes?: number;
  raw_upload_ids?: string[];
  source: AttendanceSource;
  /** Stamped by the database when a person marks the row. */
  marked_at?: string | null;
  /** Every person who has marked it, as login emails. */
  marked_by?: string[];
  created_at: string;
  student?: Student;
  lecture?: Lecture;
}

export interface StudentFee {
  id: string;
  student_id: string;
  batch_id: string;
  total_fee: number;
  paid_amount: number;
  /** What the fee rule said was owed the day they left. Null while enrolled. */
  expected_on_exit?: number | null;
  transferred?: boolean;
  status: FeeStatus;
  updated_at: string;
  student?: Student;
}

export interface FeePaymentLog {
  id: string;
  student_fee_id: string;
  student_id: string;
  batch_id: string;
  amount: number;
  payment_date: string;
  payment_method?: PaymentMethod;
  notes?: string;
  /** From the student's UPI claim; null on payments logged by hand. */
  transaction_id?: string | null;
  created_at: string;
}

export interface Feedback {
  id: string;
  /** Stamped by the database from the login; null on old rows whose account is gone. */
  reporter_name?: string | null;
  reporter_role?: Role | null;
  kind: FeedbackKind;
  message: string;
  page?: string;
  user_agent?: string;
  status: FeedbackStatus;
  created_at: string;
  resolved_at?: string | null;
}

export interface Assignment {
  id: string;
  batch_id: string;
  title: string;
  description?: string;
  assigned_date?: string;
  due_at?: string | null;
  links?: LinkItem[] | null;
  created_at: string;
}

export interface LinkItem {
  url: string;
  name?: string | null;
}

export interface AssignmentCompletion {
  id: string;
  assignment_id: string;
  student_id: string;
  submitted: boolean;
  submitted_via: SubmissionChannel;
  submitted_at?: string;
  mark: boolean;
  /** The repo handed in with this submission; each assignment keeps its own. */
  repo_url?: string | null;
  student?: Student;
  assignment?: Assignment;
}

/** Balance only — nothing that reveals what the student was charged. From `student_fee_dues`. */
export interface StudentFeeDue {
  id: string;
  student_id: string;
  batch_id: string;
  amount_due: number;
  status: FeeStatus;
  updated_at?: string;
  /** Milestones covered by what they have paid: 0, 1 or 2. Decided by amount in SQL. */
  paid_through?: number;
}

/** Self-reported "I paid" — a student's claim, not a confirmed payment. Admin still logs the real thing by hand. */
export interface PaymentClaim {
  id: string;
  student_id: string;
  batch_id?: string;
  transaction_id: string;
  amount: number;
  status: ClaimStatus;
  created_at: string;
}

/** One GitHub repo per student — every assignment submission points at it. */
export interface StudentRepo {
  student_id: string;
  batch_id: string;
  repo_url: string;
  created_at?: string;
  updated_at?: string;
}

export interface BatchStudentMapping {
  id: string;
  batch_id: string;
  student_id: string;
  joined_at: string;
  /** Set only once terminated. */
  left_on?: string | null;
  status: MappingStatus;
  // Off: lectures and assignments from before the join date do not count against the student
  count_earlier_work?: boolean;
  /** Made only when an admin clicks Generate on the roster; both live in the private `documents` bucket. */
  offer_letter_path?: string | null;
  cert_path?: string | null;
  /** The dates picked when the PDF was generated; the mails quote them. */
  offer_start_on?: string | null;
  cert_start_on?: string | null;
  cert_end_on?: string | null;
  /** Whether the student can see/download/be emailed the doc above. Set by the admin on /documents. */
  offer_letter_shared: boolean;
  cert_shared: boolean;
  /** Set only when the flag above flips to true — drives the portal's 7-day "ready" focus card. */
  offer_letter_shared_at?: string | null;
  cert_shared_at?: string | null;
}

export type DocumentKind = 'offer_letter' | 'cert';

// The DB enum's value is the stamped title, and the CSV import can add values, so this is no closed union.
export type InternshipRole = string;

/** Metadata only; the file lives in the private bucket and is served watermarked. */
export interface Material {
  id: string;
  /** Null means the material is for every student rather than one batch. */
  batch_id?: string | null;
  /** Set when this is an assignment's handout rather than library material. */
  assignment_id?: string | null;
  /** Decides delivery: paged and watermarked, shown as text, or downloaded. */
  mime_type?: string;
  /** Who the material came from, for the listings. Not part of the watermark. */
  tutor_id?: string | null;
  title: string;
  description?: string;
  /** Folder this came from, when uploaded as part of one. Groups listings only. */
  folder?: string | null;
  /** Set for a file; a link has `url` instead. */
  storage_path?: string | null;
  url?: string | null;
  size_bytes?: number;
  page_count?: number;
  uploaded_by?: string;
  /** Null on a PDF/image means it predates upload-time stamping and still needs a backfill. */
  watermarked_at?: string | null;
  created_at: string;
  batch?: Batch;
  tutor?: Tutor;
}

export interface MaterialView {
  id: string;
  material_id: string;
  student_id: string;
  viewed_at: string;
  student?: Student;
}

export interface TutorBatchMapping {
  id: string;
  tutor_id: string;
  batch_id: string;
  assigned_at: string;
}

export interface BatchFeeSummary {
  batch_id: string;
  batch_name: string;
  total_students: number;
  total_fees: number;
  total_collected: number;
  total_outstanding: number;
  is_test: boolean;
}

/** Per batch. `pending` is what active students owe; `void_amount` is what leavers never paid. */
export interface EarningBreakdown {
  batch_id: string;
  /** Joined client side; the view has no programme. */
  program?: string;
  batch_name: string;
  active_students: number;
  terminated_students: number;
  collected: number;
  collected_active: number;
  collected_terminated: number;
  pending: number;
  void_amount: number;
  never_due: number;
  recovered: number;
  is_test: boolean;
}

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: string;
  message: string;
  variant: ToastVariant;
  /** Set for the length of the exit animation, just before the toast is dropped. */
  leaving?: boolean;
}

export type CurriculumKind = 'module' | 'topic' | 'subtopic';
export type CurriculumStatus = 'todo' | 'done' | 'skipped';

export interface CurriculumNode {
  id: string;
  batch_id: string;
  parent_id: string | null;
  kind: CurriculumKind;
  title: string;
  position: number;
  status: CurriculumStatus;
  /** The day it was taught (YYYY-MM-DD). Set only while done. */
  done_on: string | null;
}

/** What a proposal stores per node; status and date stay on the live tree. */
export type CurriculumDraftNode = Pick<CurriculumNode, 'id' | 'parent_id' | 'kind' | 'title' | 'position'>;

/** Artwork made for one batch. `image_path` is a public file in the assets bucket. */
export interface BatchBadge {
  id: string;
  batch_id: string;
  name: string;
  description?: string | null;
  image_path: string;
  created_at?: string;
}

/** One student holding one badge. Deleting the row takes the badge away. */
export interface StudentBadge {
  id: string;
  student_id: string;
  badge_id: string;
  issued_at: string;
}

export interface CurriculumRequest {
  id: string;
  batch_id: string;
  nodes: CurriculumDraftNode[];
  status: 'pending' | 'approved' | 'denied';
  created_at: string;
  decided_at: string | null;
}

export type QuizStatus = 'draft' | 'lobby' | 'live' | 'ended';
export type QuizPhase = 'answering' | 'closed';

export interface Quiz {
  id: string;
  title: string;
  // Null means everyone; only an admin makes those.
  batch_id: string | null;
  status: QuizStatus;
  seconds_per_question: number;
  show_answer: boolean;
  live_leaderboard: boolean;
  student_review: boolean;
  current_position: number;
  furthest: number;
  phase: QuizPhase;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export type QuizFull = Quiz & { batches: { name: string } | null; quiz_questions: QuizQuestion[] };

export interface QuizOption {
  id: string;
  question_id: string;
  position: number;
  label: string;
  is_correct: boolean;
}

export interface QuizQuestion {
  id: string;
  quiz_id: string;
  position: number;
  body: string;
  image_path: string | null;
  seconds: number | null;
  opened_at: string | null;
  closes_at: string | null;
  quiz_options: QuizOption[];
}

export interface QuizAnswer {
  question_id: string;
  student_id: string;
  option_ids: string[];
  is_correct: boolean;
  points: number;
  elapsed_ms: number;
}

// The builder's working copy: `key`s are local, the database numbers everything on save.
export interface QuizDraftOption { key: string; label: string; correct: boolean }
export interface QuizDraftQuestion {
  key: string;
  body: string;
  image_path: string | null;
  seconds: number | null;
  options: QuizDraftOption[];
}
export interface QuizDraft {
  id: string;
  title: string;
  batch_id: string | null;
  seconds_per_question: number;
  show_answer: boolean;
  live_leaderboard: boolean;
  student_review: boolean;
  questions: QuizDraftQuestion[];
}

export interface QuizScoreRow {
  student_id: string;
  rank: number;
  name: string;
  code: string | null;
  points: number;
  correct: number;
  answered: number;
  time_ms: number;
  me: boolean;
}

// What a student's screen is told by quiz_state(): nothing about the key until a question closes.
export interface QuizState {
  server_now: string;
  title: string;
  status: QuizStatus;
  position: number;
  total: number;
  participants: number;
  joined: boolean;
  show_answer: boolean;
  live_leaderboard: boolean;
  closed?: boolean;
  mine?: string[] | null;
  question?: {
    id: string;
    body: string;
    image_path: string | null;
    multi: boolean;
    opened_at: string;
    closes_at: string;
    options: { id: string; label: string }[];
  };
  reveal?: {
    answered: number;
    counts: Record<string, number>;
    correct_ids?: string[];
    is_correct?: boolean | null;
    points?: number;
  };
  standing?: { rank: number | null; points: number | null; top: { rank: number; name: string; points: number; me: boolean }[] };
}

export interface QuizReviewItem {
  position: number;
  body: string;
  image_path: string | null;
  answered: number;
  mine: string[] | null;
  is_correct: boolean | null;
  points: number;
  elapsed_ms: number | null;
  options: { id: string; label: string; correct: boolean; count: number }[];
}

export interface QuizResult {
  title: string;
  ended_at: string;
  rank: number;
  points: number;
  correct: number;
  answered: number;
  time_ms: number;
  questions: number;
  participants: number;
  avg_points: number;
  avg_correct: number;
  review: QuizReviewItem[] | null;
}

export interface QuizHistoryRow {
  quiz_id: string;
  batch_id: string | null;
  title: string;
  ended_at: string;
  rank: number;
  participants: number;
  points: number;
  correct: number;
  questions: number;
}

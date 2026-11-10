export const SKILLS = ['reading', 'listening', 'writing', 'speaking', 'unknown'] as const;
export type Skill = (typeof SKILLS)[number];

export const TASK_TYPES = [
  'unknown',
  'multiple_choice_single',
  'multiple_choice_multi',
  'true_false_not_given',
  'yes_no_not_given',
  'short_answer',
  'sentence_completion',
  'matching',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const STIMULUS_KINDS = ['passage', 'transcript', 'instructions', 'other'] as const;
export type StimulusKind = (typeof STIMULUS_KINDS)[number];
export type UploadStatus = 'queued' | 'processing' | 'needs_review' | 'complete' | 'failed';
export type ReviewStatus = 'needs_review' | 'approved';

export interface SourceRef {
  page: string;
  line: string;
  excerpt: string;
}

export interface Choice {
  key: string;
  text: string;
}

export interface ExtractedQuestion {
  number: string;
  prompt: string;
  options: Choice[];
  answer_text: string;
  source_ref: SourceRef;
  answer_source_ref: SourceRef;
}

export interface ExtractedGroup {
  instructions: string;
  skill: Skill;
  task_type: TaskType;
  source_ref: SourceRef;
  questions: ExtractedQuestion[];
}

export interface ExtractedStimulus {
  kind: StimulusKind;
  title: string;
  content: string;
  source_ref: SourceRef;
  groups: ExtractedGroup[];
}

export interface Extraction {
  document_title: string;
  warnings: string[];
  stimuli: ExtractedStimulus[];
}

export interface PreviewEnvelope {
  provider: string;
  model: string;
  analysis_version: string;
  extraction: Extraction;
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  created_at?: string;
}

export interface Account extends User {
  password_hash: string;
}

export interface Session {
  token_hash: string;
  csrf_token: string;
  expires_at: number;
  user_id: string;
  email: string;
  display_name: string;
}

export interface UploadRecord {
  id: string;
  user_id: string;
  original_name: string;
  display_title: string;
  stored_path: string;
  media_type: string;
  size_bytes: number;
  sha256: string;
  status: UploadStatus;
  analysis_method: string | null;
  analysis_version: string;
  preview_pending: number;
  error_code: string | null;
  created_at: string;
  updated_at: string;
  analysis_attempt_id?: string;
  analysis_lease_until?: number | null;
  item_count?: number;
  approved_count?: number;
}

export interface StimulusRecord {
  id: string;
  upload_id: string;
  position: number;
  kind: string;
  title: string;
  content: string;
  source_ref_json: string;
}

export interface ItemSetRecord {
  id: string;
  upload_id: string;
  stimulus_id: string;
  position: number;
  instructions: string;
  source_ref_json: string;
}

export interface ItemRecord {
  id: string;
  upload_id: string;
  item_set_id: string;
  number: string;
  position: number;
  prompt: string;
  options_json: string;
  answer_text: string | null;
  skill: Skill;
  task_type: TaskType;
  review_status: ReviewStatus;
  source_ref_json: string;
  session_position?: number;
  stimulus_title?: string;
  stimulus_content?: string;
}

export interface ExamDetail {
  upload: UploadRecord;
  stimuli: StimulusRecord[];
  item_sets: ItemSetRecord[];
  items: ItemRecord[];
}

export interface PracticeSession {
  id: string;
  user_id: string;
  upload_id: string;
  skill: Skill;
  task_type: TaskType;
  current_index: number;
  status: 'in_progress' | 'complete';
  created_at: string;
  completed_at: string | null;
  exam_title: string;
}

export interface Attempt {
  id: string;
  session_id: string;
  item_id: string;
  submitted_answer: string;
  is_correct: number | null;
  created_at: string;
}

export interface PracticeData {
  session: PracticeSession;
  items: ItemRecord[];
  attempts: Attempt[];
}

export interface ReviewInput {
  number: string;
  prompt: string;
  options: Choice[];
  answer_text: string | null;
  skill: Skill;
  task_type: TaskType;
  approve: boolean;
}

export interface PracticeOutcome {
  complete: boolean;
  correct: number | null;
  total: number;
  answer_text?: string | null;
}

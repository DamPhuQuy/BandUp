export interface ReadyUpload {
  id: string;
  display_title: string;
  item_count: number;
}

export interface ReadyFilter {
  upload_id: string;
  skill: string;
  task_type: string;
}

export interface PracticeItem {
  id: string;
  number: string;
  prompt: string;
  options_json: string;
  task_type: string;
  stimulus_title?: string;
  stimulus_content?: string;
}

export interface Attempt {
  id: string;
  item_id: string;
  submitted_answer: string;
  is_correct: number | null;
  created_at: string;
}

interface PracticeSessionInfo {
  id: string;
  exam_title: string;
  skill: string;
  task_type: string;
  current_index: number;
  status: string;
}

export interface PracticeData {
  session: PracticeSessionInfo;
  items: PracticeItem[];
  attempts: Attempt[];
}

export interface HistoryRow {
  id: string;
  exam_title: string;
  skill: string;
  task_type: string;
  created_at: string;
  answered: number;
  correct: number | null;
  scored: number | null;
}

export interface ExamPart {
  id: string;
  upload_id: string;
  upload_title: string;
  title: string;
  position: number;
  item_count: number;
  skill: string;
}

export interface ComposedExam {
  id: string;
  title: string;
  parts: ExamPart[];
  ready: boolean;
}

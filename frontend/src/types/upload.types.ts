import type { Preview, ItemRecord, StimulusRecord } from './exam.types';

export interface UploadRecord {
  id: string;
  original_name: string;
  display_title: string;
  size_bytes: number;
  status: string;
  analysis_method?: string | null;
  analysis_version?: string;
  preview_pending: number;
  error_code?: string | null;
  created_at: string;
  item_count?: number;
  approved_count?: number;
}

export interface UploadSummary {
  id: string;
  original_name: string;
  display_title: string;
  created_at: string;
  status: string;
  item_count: number;
  approved_count: number;
}

export interface Detail {
  upload: UploadRecord;
  pollIntervalMs?: number;
  mode: 'preview' | 'preview_recovery' | 'review';
  preview?: Preview;
  recoveryReason?: string;
  stimuli?: StimulusRecord[];
  items?: ItemRecord[];
}

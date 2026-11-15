import type { Choice, SourceRef } from './common.types';

export interface PreviewQuestion {
  number: string;
  prompt: string;
  options: Choice[];
  answer_text: string;
  source_ref: SourceRef;
  answer_source_ref: SourceRef;
}

export interface PreviewGroup {
  instructions: string;
  skill: string;
  task_type: string;
  source_ref: SourceRef;
  questions: PreviewQuestion[];
}

export interface PreviewStimulus {
  kind: string;
  title: string;
  content: string;
  source_ref: SourceRef;
  groups: PreviewGroup[];
}

export interface PreviewExtraction {
  document_title: string;
  warnings: string[];
  stimuli: PreviewStimulus[];
}

export interface Preview {
  provider: string;
  model: string;
  extraction: PreviewExtraction;
}

export interface ItemRecord {
  id: string;
  number: string;
  position: number;
  prompt: string;
  options_json: string;
  answer_text: string | null;
  skill: string;
  task_type: string;
  review_status: string;
  source_ref_json: string;
}

export interface StimulusRecord {
  id: string;
  title: string;
  content: string;
  kind: string;
  source_ref_json: string;
}

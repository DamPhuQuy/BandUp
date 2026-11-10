import { type Extraction, SKILLS, type SourceRef, STIMULUS_KINDS, TASK_TYPES } from './types.js';

function record(value: unknown, keys: string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('invalid_shape:' + label);
  }
  const result = value as Record<string, unknown>;
  if (Object.keys(result).length !== keys.length || keys.some((key) => !(key in result))) {
    throw new Error('invalid_shape:' + label);
  }
  return result;
}

function string(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw new Error('invalid_string:' + label);
  return value;
}

function sourceRef(value: unknown): SourceRef {
  const ref = record(value, ['page', 'line', 'excerpt'], 'source_ref');
  return {
    page: string(ref.page, 'source_ref.page', 100),
    line: string(ref.line, 'source_ref.line', 100),
    excerpt: string(ref.excerpt, 'source_ref.excerpt', 500),
  };
}

export function validateExtraction(value: unknown): Extraction {
  const root = record(value, ['document_title', 'warnings', 'stimuli'], 'root');
  const documentTitle = string(root.document_title, 'document_title', 200);
  if (!Array.isArray(root.warnings) || root.warnings.length > 100) {
    throw new Error('invalid_warnings');
  }
  const warnings = root.warnings.map((warning) => string(warning, 'warning', 1000));
  if (!Array.isArray(root.stimuli) || root.stimuli.length > 300) throw new Error('invalid_stimuli');
  let itemCount = 0;
  const stimuli = root.stimuli.map((value) => {
    const stimulus = record(
      value,
      ['kind', 'title', 'content', 'source_ref', 'groups'],
      'stimulus',
    );
    const kind = string(stimulus.kind, 'stimulus.kind', 40);
    if (!(STIMULUS_KINDS as readonly string[]).includes(kind)) {
      throw new Error('invalid_stimulus_kind');
    }
    if (!Array.isArray(stimulus.groups) || stimulus.groups.length > 300) {
      throw new Error('invalid_groups');
    }
    const groups = stimulus.groups.map((value) => {
      const group = record(
        value,
        ['instructions', 'skill', 'task_type', 'source_ref', 'questions'],
        'group',
      );
      const skill = string(group.skill, 'group.skill', 40);
      const taskType = string(group.task_type, 'group.task_type', 60);
      if (
        !(SKILLS as readonly string[]).includes(skill) ||
        !(TASK_TYPES as readonly string[]).includes(taskType)
      ) {
        throw new Error('invalid_question_metadata');
      }
      if (!Array.isArray(group.questions) || group.questions.length > 500) {
        throw new Error('invalid_questions');
      }
      itemCount += group.questions.length;
      if (itemCount > 2000) throw new Error('too_many_questions');
      const questions = group.questions.map((value) => {
        const question = record(value, [
          'number',
          'prompt',
          'options',
          'answer_text',
          'source_ref',
          'answer_source_ref',
        ], 'question');
        if (!Array.isArray(question.options) || question.options.length > 12) {
          throw new Error('invalid_options');
        }
        const options = question.options.map((value) => {
          const option = record(value, ['key', 'text'], 'option');
          return {
            key: string(option.key, 'option.key', 20),
            text: string(option.text, 'option.text', 1000),
          };
        });
        return {
          number: string(question.number, 'question.number', 20),
          prompt: string(question.prompt, 'question.prompt', 4000),
          options,
          answer_text: string(question.answer_text, 'question.answer_text', 200),
          source_ref: sourceRef(question.source_ref),
          answer_source_ref: sourceRef(question.answer_source_ref),
        };
      });
      return {
        instructions: string(group.instructions, 'group.instructions', 4000),
        skill: skill as Extraction['stimuli'][number]['groups'][number]['skill'],
        task_type: taskType as Extraction['stimuli'][number]['groups'][number]['task_type'],
        source_ref: sourceRef(group.source_ref),
        questions,
      };
    });
    return {
      kind: kind as Extraction['stimuli'][number]['kind'],
      title: string(stimulus.title, 'stimulus.title', 200),
      content: string(stimulus.content, 'stimulus.content', 250_000),
      source_ref: sourceRef(stimulus.source_ref),
      groups,
    };
  });
  return { document_title: documentTitle, warnings, stimuli };
}

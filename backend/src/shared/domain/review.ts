import { type Choice, SKILLS, TASK_TYPES } from './types.js';

const MULTIPLE_CHOICE_TYPES = new Set(['multiple_choice_single', 'multiple_choice_multi']);
const ANSWER_KEYS = /^\s*([A-H](?:\s*[,/&]\s*[A-H])*)\s*$/i;

export type ApprovalIssue =
  | 'empty_prompt'
  | 'invalid_metadata'
  | 'missing_metadata'
  | 'invalid_options'
  | 'invalid_answer_key';

export function approvalIssue(
  prompt: unknown,
  options: unknown,
  answerText: unknown,
  skill: unknown,
  taskType: unknown,
): ApprovalIssue | null {
  if (typeof prompt !== 'string' || !prompt.trim()) return 'empty_prompt';
  if (
    !(SKILLS as readonly unknown[]).includes(skill) ||
    !(TASK_TYPES as readonly unknown[]).includes(taskType)
  ) {
    return 'invalid_metadata';
  }
  if (skill === 'unknown' || taskType === 'unknown') return 'missing_metadata';
  if (!MULTIPLE_CHOICE_TYPES.has(String(taskType))) return null;
  if (!Array.isArray(options)) return 'invalid_options';
  const keys: string[] = [];
  for (const option of options) {
    if (!option || typeof option !== 'object' || typeof (option as Choice).key !== 'string') {
      return 'invalid_options';
    }
    keys.push((option as Choice).key);
  }
  if (keys.length < 2 || new Set(keys).size !== keys.length) return 'invalid_options';
  const match = typeof answerText === 'string' ? ANSWER_KEYS.exec(answerText) : null;
  if (match?.[1]) {
    const answerKeys = match[1].split(/\s*[,/&]\s*/).map((value) => value.toUpperCase());
    if (answerKeys.some((key) => !keys.includes(key))) return 'invalid_answer_key';
  }
  return null;
}

export function parseOptionLines(value: string): Choice[] {
  const result: Choice[] = [];
  for (const line of value.split(/\r?\n/)) {
    const match = /^\s*([A-H])\s*[.)\]:-]\s*(.*?)\s*$/i.exec(line);
    if (match) {
      result.push({ key: (match[1] ?? '').toUpperCase(), text: (match[2] ?? '').slice(0, 1000) });
    } else if (line.trim() && result.length) {
      const last = result[result.length - 1]!;
      last.text = (last.text + ' ' + line.trim()).slice(0, 1000);
    }
  }
  return result;
}

import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { unzipSync } from 'fflate';
import { ProviderFailure } from '../../../../shared/errors.js';

const MAX_ENTRIES = 1_000;
const MAX_EXPANDED_BYTES = 40 * 1024 * 1024;
const MAX_XML_BYTES = 12 * 1024 * 1024;

interface XmlNode {
  [key: string]: unknown;
}

export function extractDocxText(payload: Uint8Array): string {
  const document = readDocumentXml(payload);
  const xml = Buffer.from(document).toString('utf8');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new ProviderFailure('docx_unsafe');
  if (XMLValidator.validate(xml) !== true) throw new ProviderFailure('docx_invalid');

  let parsed: unknown;
  try {
    parsed = new XMLParser({
      preserveOrder: true,
      ignoreAttributes: true,
      parseTagValue: false,
      trimValues: false,
      processEntities: {
        maxEntityCount: 10,
      },
      maxNestedTags: 100,
    }).parse(xml);
  } catch {
    throw new ProviderFailure('docx_invalid');
  }

  return textFromDocument(parsed);
}

function readDocumentXml(payload: Uint8Array): Uint8Array {
  let entryCount = 0;
  let expandedSize = 0;
  try {
    const files = unzipSync(payload, {
      filter(file) {
        entryCount += 1;
        expandedSize += file.originalSize;
        if (
          entryCount > MAX_ENTRIES || expandedSize > MAX_EXPANDED_BYTES ||
          file.originalSize > MAX_XML_BYTES
        ) {
          throw new ProviderFailure('docx_unsafe');
        }
        return file.name === 'word/document.xml';
      },
    });
    const document = files['word/document.xml'];
    if (!document) throw new ProviderFailure('docx_body_missing');
    if (document.byteLength > MAX_XML_BYTES) throw new ProviderFailure('docx_unsafe');
    return document;
  } catch (error) {
    if (error instanceof ProviderFailure) throw error;
    throw new ProviderFailure('docx_read_failed');
  }
}

function textFromDocument(parsed: unknown): string {
  const document = findNode(parsed, 'w:document');
  const body = document ? findNode(children(document), 'w:body') : null;
  if (!body) throw new ProviderFailure('docx_body_missing');

  const blocks: string[] = [];
  for (const block of children(body)) {
    const name = nodeName(block);
    if (name === 'w:p') {
      const text = paragraphText(block);
      if (text) blocks.push(text);
    } else if (name === 'w:tbl') {
      blocks.push(...tableRows(block));
    }
  }

  const text = blocks.join('\n');
  if (!text.trim()) throw new ProviderFailure('docx_empty');
  return text;
}

function tableRows(table: unknown): string[] {
  return children(table)
    .filter((node) => nodeName(node) === 'w:tr')
    .map((row) =>
      children(row)
        .filter((node) => nodeName(node) === 'w:tc')
        .map((cell) =>
          children(cell)
            .filter((node) => nodeName(node) === 'w:p')
            .map(paragraphText)
            .filter(Boolean)
            .join(' ')
        )
        .join(' | ')
    );
}

function nodeName(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return Object.keys(value as XmlNode).find((key) => key !== ':@' && key !== '#text') ?? null;
}

function children(value: unknown): XmlNode[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const name = nodeName(value);
  if (!name) return [];
  const content = (value as XmlNode)[name];
  return Array.isArray(content)
    ? content.filter((item): item is XmlNode =>
      Boolean(item && typeof item === 'object' && !Array.isArray(item))
    )
    : [];
}

function findNode(value: unknown, name: string): XmlNode | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (nodeName(item) === name) return item as XmlNode;
      const nested = findNode(children(item), name);
      if (nested) return nested;
    }
  } else if (value && typeof value === 'object') {
    if (nodeName(value) === name) return value as XmlNode;
    return findNode(children(value), name);
  }
  return null;
}

function paragraphText(node: unknown): string {
  const fragments: string[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') return;

    const name = nodeName(value);
    if (name === 'w:t') {
      const textNode = children(value).find((child) => '#text' in child);
      const raw = textNode?.['#text'];
      if (typeof raw === 'string') fragments.push(raw);
      else if (typeof raw === 'number') fragments.push(String(raw));
      return;
    }
    if (name === 'w:tab') {
      fragments.push('\t');
      return;
    }
    if (name === 'w:br' || name === 'w:cr') {
      fragments.push(' ');
      return;
    }
    children(value).forEach(visit);
  };
  visit(node);
  return fragments.join('').trim();
}

/**
 * Export the English fields of high-value content into plain JSON so the
 * offline translation script (scripts/translate_content.py) can process them.
 * Arabic text, transliterations and references are never translated.
 */
import fs from 'fs';
import path from 'path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'scripts/content-source');
fs.mkdirSync(outDir, { recursive: true });

function extractArray(file, marker) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`marker missing: ${marker} in ${file}`);
  const open = src.indexOf('[', start + marker.length - 1);
  let depth = 0, quote = null, escaped = false;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return new Function('return ' + src.slice(open, i + 1))();
    }
  }
  throw new Error(`unbalanced array: ${marker}`);
}

const exports = {
  'duas.json': extractArray('src/data/duas.ts', 'export const duasData: Dua[] ='),
  'quiz.json': extractArray('src/data/enhanced-quiz-data.ts', 'export const ENHANCED_QUESTIONS: QuizQuestion[] ='),
  'knowledge.json': extractArray('src/data/haidh/knowledge.ts', 'export const HAIDH_KNOWLEDGE: KnowledgeQA[] ='),
  'names.json': extractArray('src/pages/NamesOfAllah.tsx', 'const namesOfAllah: Name[] ='),
  'seerah-meta.json': JSON.parse(fs.readFileSync(path.join(root, 'public/data/seerah/sirah.json'), 'utf8')).chapters.map(c => ({ id: c.id, title: c.title, description: c.description || '' })),
  'qisas-meta.json': JSON.parse(fs.readFileSync(path.join(root, 'public/data/qisas/qisas.json'), 'utf8')).prophets.map(p => ({ id: p.id, title: p.title, description: p.description || '' })),
};
for (const [name, data] of Object.entries(exports)) {
  fs.writeFileSync(path.join(outDir, name), JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(`${name}: ${data.length} records`);
}

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseSync } from 'oxc-parser';

const TARGET_DIRS = ['src', 'worker'];
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs']);
const ALL_EXTENSIONS = new Set([...CODE_EXTENSIONS, '.css']);
const MAX_FILE_LINES = 500;
const MAX_FUNCTION_LINES = 100;

const FUNCTION_NODE_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

async function collectFiles(dirPath) {
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath)));
    } else if (entry.isFile() && ALL_EXTENSIONS.has(path.extname(entry.name))) {
      files.push(fullPath);
    }
  }
  return files;
}

function countLines(content) {
  if (content.length === 0) return 0;
  const lines = content.split(/\r?\n/);
  return lines.at(-1) === '' ? lines.length - 1 : lines.length;
}

function buildLineStarts(content) {
  const starts = [0];
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function offsetToLine(lineStarts, offset) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(0, hi);
}

function getKeyLabel(key) {
  if (!key || typeof key !== 'object') return null;
  if (key.type === 'Identifier' || key.type === 'PrivateIdentifier') {
    return key.name;
  }
  if (key.type === 'Literal' && (typeof key.value === 'string' || typeof key.value === 'number')) {
    return String(key.value);
  }
  return null;
}

function getFunctionLabel(node, parent) {
  if (node.id?.name) {
    return node.id.name;
  }
  if (
    parent &&
    (parent.type === 'MethodDefinition' ||
      parent.type === 'Property' ||
      parent.type === 'PropertyDefinition')
  ) {
    if (parent.type === 'MethodDefinition' && parent.kind === 'constructor') {
      return 'constructor';
    }
    const keyLabel = getKeyLabel(parent.key);
    if (keyLabel) return keyLabel;
  }
  if (parent?.type === 'VariableDeclarator' && parent.id?.type === 'Identifier') {
    return parent.id.name;
  }
  return '<anonymous>';
}

function walkAst(node, parent, visitor) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) {
      walkAst(item, parent, visitor);
    }
    return;
  }
  if (typeof node.type === 'string') {
    visitor(node, parent);
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'type' || key === 'start' || key === 'end' || key === 'loc') continue;
    if (value && typeof value === 'object') {
      walkAst(value, typeof node.type === 'string' ? node : parent, visitor);
    }
  }
}

function checkFunctions(filePath, content, violations) {
  const result = parseSync(filePath, content);
  if (result.errors.length > 0) {
    const first = result.errors[0];
    violations.push(`${filePath}:1 parse error: ${first.message ?? String(first)}`);
    return;
  }

  const lineStarts = buildLineStarts(content);
  walkAst(result.program, null, (node, parent) => {
    if (!FUNCTION_NODE_TYPES.has(node.type) || !node.body) return;
    const spanStart = parent?.type === 'MethodDefinition' ? parent.start : node.start;
    const spanEnd = Math.max(spanStart, node.end - 1);
    const startLine = offsetToLine(lineStarts, spanStart);
    const endLine = offsetToLine(lineStarts, spanEnd);
    const lineSpan = endLine - startLine + 1;
    if (lineSpan > MAX_FUNCTION_LINES) {
      const label = getFunctionLabel(node, parent);
      violations.push(
        `${filePath}:${startLine + 1} function "${label}" has ${lineSpan} lines (max ${MAX_FUNCTION_LINES})`,
      );
    }
  });
}

async function main() {
  const files = [];
  for (const dir of TARGET_DIRS) {
    files.push(...(await collectFiles(dir)));
  }
  files.sort();

  const violations = [];
  for (const filePath of files) {
    const content = await fs.readFile(filePath, 'utf8');
    const lineCount = countLines(content);
    if (lineCount > MAX_FILE_LINES) {
      violations.push(`${filePath}:1 file has ${lineCount} lines (max ${MAX_FILE_LINES})`);
    }
    if (CODE_EXTENSIONS.has(path.extname(filePath))) {
      checkFunctions(filePath, content, violations);
    }
  }

  if (violations.length > 0) {
    console.error(`Size check failed (${violations.length} violation(s)):`);
    for (const violation of violations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }

  console.log(`check:size passed (${files.length} file(s) checked).`);
}

await main();

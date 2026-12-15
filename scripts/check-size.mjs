import fs from 'node:fs/promises';
import path from 'node:path';

const TARGET_DIRS = ['src', 'worker'];
const STYLE_EXTENSIONS = new Set(['.css']);
const MAX_FILE_LINES = 500;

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
    } else if (entry.isFile() && STYLE_EXTENSIONS.has(path.extname(entry.name))) {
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
  }

  if (violations.length > 0) {
    console.error(`Stylesheet size check failed (${violations.length} violation(s)):`);
    for (const violation of violations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }

  console.log(`check:size passed (${files.length} stylesheet file(s) checked).`);
}

await main();

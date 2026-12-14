import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

const TARGET_DIRS = ['src', 'worker'];
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs']);
const ALL_EXTENSIONS = new Set([...CODE_EXTENSIONS, '.css']);
const MAX_FILE_LINES = 500;
const MAX_FUNCTION_LINES = 100;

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

function isFunctionWithBody(node) {
  return (
    (ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isConstructorDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node)) &&
    node.body !== undefined
  );
}

function getFunctionLabel(node, sourceFile) {
  if ('name' in node && node.name) {
    return node.name.getText(sourceFile);
  }
  if (ts.isConstructorDeclaration(node)) {
    return 'constructor';
  }
  if (ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
    return node.parent.name.text;
  }
  if (ts.isPropertyAssignment(node.parent)) {
    return node.parent.name.getText(sourceFile);
  }
  return '<anonymous>';
}

function checkFunctions(filePath, content, violations) {
  const ext = path.extname(filePath);
  const scriptKind =
    ext === '.tsx' ? ts.ScriptKind.TSX : ext === '.ts' ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );

  function visit(node) {
    if (isFunctionWithBody(node)) {
      const start = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd());
      const lineSpan = end.line - start.line + 1;
      if (lineSpan > MAX_FUNCTION_LINES) {
        const label = getFunctionLabel(node, sourceFile);
        violations.push(
          `${filePath}:${start.line + 1} function "${label}" has ${lineSpan} lines (max ${MAX_FUNCTION_LINES})`,
        );
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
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

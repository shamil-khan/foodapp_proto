import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolve workspace root one level above this script's directory
const ROOT_DIR = (() => {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  return path.resolve(__dirname, '..');
})();

const CONFIG = {
  allowedExtensions: [
    '.ts',
    '.tsx',
    '.css',
    '.json',
    '.yaml',
    '.yml',
    '.jsonc',
    '.toml',
    '.sql',
  ],
  ignoredDirs: [
    'node_modules',
    'dist',
    'build',
    '.next',
    'coverage',
    'ios',
    'android',
    'generated',
    'logs',
    '.vscode',
    '.turbo',
    '.git',
    '.wrangler',
  ],
  ignoredFiles: [
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'bun.lock',
    'bun.lockb',
    'tsconfig.tsbuildinfo',
    'ai-context.txt',
    'readme.md',
  ],
  // Skip files larger than 250 KB to prevent huge JSON fixtures/dumps from exhausting context
  maxFileSizeBytes: 250 * 1024,
};

// Parse --path and --files CLI flags
function parseArgs() {
  const args = process.argv.slice(2);
  const result = {
    basePath: null,
    files: [],
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--path') {
      result.basePath = args[++i];
    } else if (args[i] === '--files') {
      while (args[i + 1] && !args[i + 1].startsWith('--')) {
        result.files.push(args[++i]);
      }
    }
  }
  return result;
}

// Build deterministic output file path under ai-dist/
function getOutputFile(basePath) {
  const outputDir = path.join(ROOT_DIR, 'ai-dist');
  const normalizedBase = basePath.replace(/^[./\\]+/, '').replace(/[\\/]+/g, '.');
  const fileSuffix = normalizedBase ? `-${normalizedBase}` : '';
  const outputFile = path.join(outputDir, `ai-context${fileSuffix}.txt`);

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, {
      recursive: true,
    });
  }
  return outputFile;
}

// Check if a file or any parent segment is excluded
function shouldIgnore(filePath) {
  const fileName = path.basename(filePath);
  const lowerName = fileName.toLowerCase();

  if (CONFIG.ignoredFiles.includes(lowerName)) return true;
  if (lowerName.endsWith('.d.ts') || lowerName.endsWith('.map') || lowerName.endsWith('.min.js')) {
    return true;
  }

  const relativeFromRoot = path.relative(ROOT_DIR, filePath);
  const pathParts = relativeFromRoot.split(path.sep);
  return pathParts.some((part) => CONFIG.ignoredDirs.includes(part));
}

// Recursively collect matching source/config files
function getAllFiles(dirPath, arrayOfFiles = []) {
  if (!fs.existsSync(dirPath)) {
    console.error(`Error: Path does not exist: ${dirPath}`);
    return arrayOfFiles;
  }

  const entries = fs.readdirSync(dirPath);
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry);
    if (shouldIgnore(fullPath)) continue;

    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      getAllFiles(fullPath, arrayOfFiles);
    } else {
      const ext = path.extname(fullPath).toLowerCase();
      const fileName = path.basename(fullPath);

      if (CONFIG.allowedExtensions.includes(ext) || fileName.startsWith('.env')) {
        arrayOfFiles.push(fullPath);
      }
    }
  }
  return arrayOfFiles;
}

// Mask secret values in .env* files while keeping variable names visible
function sanitizeEnvContent(content) {
  return content
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return line;
      const eqIndex = line.indexOf('=');
      if (eqIndex === -1) return line;
      const key = line.slice(0, eqIndex);
      return `${key}=<REDACTED>`;
    })
    .join('\n');
}

// Normalize line endings and trim excessive trailing whitespace without removing comments
function normalizeContent(rawCode, fileName) {
  const unifiedNewlines = rawCode.replace(/\r\n/g, '\n');
  if (fileName.startsWith('.env')) {
    return sanitizeEnvContent(unifiedNewlines).trimEnd();
  }
  return unifiedNewlines.trimEnd();
}

function main() {
  const { basePath, files } = parseArgs();
  if (!basePath) {
    console.error('Error: --path is required.');
    process.exit(1);
  }

  const searchPath = path.resolve(ROOT_DIR, basePath);
  console.log(`Target Path: ${searchPath}`);
  const outputFile = getOutputFile(basePath);

  // Resolve explicit --files relative to searchPath, or scan directory
  const allFiles =
    files.length > 0
      ? files.map((f) => path.resolve(searchPath, f)).filter((f) => !shouldIgnore(f))
      : getAllFiles(searchPath);

  // Sort deterministically so diffs across runs stay clean
  allFiles.sort((a, b) => a.localeCompare(b));

  const sections = [];
  let includedCount = 0;

  for (const file of allFiles) {
    if (!fs.existsSync(file)) {
      console.warn(`Skipping missing file: ${file}`);
      continue;
    }

    const stat = fs.statSync(file);
    if (stat.size > CONFIG.maxFileSizeBytes) {
      console.warn(`Skipping oversized file (${stat.size} bytes): ${file}`);
      continue;
    }

    const rawCode = fs.readFileSync(file, 'utf8');
    // Skip accidental binary files containing null bytes
    if (rawCode.includes('\0')) {
      console.warn(`Skipping binary file: ${file}`);
      continue;
    }

    const relativePath = path.relative(ROOT_DIR, file).replace(/\\/g, '/');
    const fileName = path.basename(file);
    const cleaned = normalizeContent(rawCode, fileName);

    // Use an XML-like boundary tag so JSON, CSS, YAML, and TS delimiters never collide
    sections.push(`<file path="${relativePath}">\n${cleaned}\n</file>`);
    includedCount++;
  }

  fs.writeFileSync(outputFile, `${sections.join('\n\n')}\n`, 'utf8');
  console.log(`Generated ${outputFile} (${includedCount} files)`);
}

main();

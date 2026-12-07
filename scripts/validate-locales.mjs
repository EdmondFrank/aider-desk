import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const localesDir = join(process.cwd(), 'packages', 'common', 'src', 'locales');

const collectKeys = (obj, prefix = '') => {
  const keys = [];
  for (const key of Object.keys(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (obj[key] && typeof obj[key] === 'object' && !Array.isArray(obj[key])) {
      keys.push(...collectKeys(obj[key], path));
    } else {
      keys.push(path);
    }
  }
  return keys;
};

const files = readdirSync(localesDir).filter((file) => file.endsWith('.json'));

let hasErrors = false;

const parsed = {};
for (const file of files) {
  const filePath = join(localesDir, file);
  try {
    parsed[file] = JSON.parse(readFileSync(filePath, 'utf-8'));
    console.log(`✔ ${file} is valid`);
  } catch (error) {
    hasErrors = true;
    console.error(`✖ ${file}: ${error.message}`);
  }
}

const referenceFile = 'en.json';
if (parsed[referenceFile]) {
  const referenceKeys = collectKeys(parsed[referenceFile]);
  for (const file of files) {
    if (file === referenceFile || !parsed[file]) {
      continue;
    }
    const localeKeys = new Set(collectKeys(parsed[file]));
    const missing = referenceKeys.filter((key) => !localeKeys.has(key));
    const extra = collectKeys(parsed[file]).filter((key) => !referenceKeys.includes(key));
    if (missing.length > 0) {
      hasErrors = true;
      console.error(`✖ ${file} is missing ${missing.length} key(s): ${missing.join(', ')}`);
    }
    if (extra.length > 0) {
      console.warn(`⚠ ${file} has ${extra.length} key(s) not present in ${referenceFile}: ${extra.join(', ')}`);
    }
  }
} else {
  hasErrors = true;
  console.error(`✖ ${referenceFile} is missing or invalid, cannot validate translation keys.`);
}

if (hasErrors) {
  process.exit(1);
}

console.log(`All ${files.length} locale files are valid.`);

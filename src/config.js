import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CONFIG_PATH = path.resolve(__dirname, '../config/sources.json');

export async function loadSourceConfigs() {
  const content = await readFile(CONFIG_PATH, 'utf-8');
  const parsed = JSON.parse(content);
  if (!parsed || !Array.isArray(parsed.sources)) {
    throw new Error('书源配置格式不正确');
  }
  return parsed.sources;
}

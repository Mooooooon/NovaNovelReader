import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

export class SourceManager {
  constructor(configs) {
    this.configs = configs;
    this.instances = new Map();
  }

  listSources() {
    return this.configs.map(({ id, name }) => ({ id, name }));
  }

  async getSource(id) {
    if (this.instances.has(id)) {
      return this.instances.get(id);
    }

    const config = this.configs.find((item) => item.id === id);
    if (!config) {
      throw new Error(`未找到编号为${id}的书源`);
    }

    const modulePath = path.resolve(PROJECT_ROOT, config.module);
    const imported = await import(pathToFileURL(modulePath).href);
    const SourceCtor = imported?.default ?? imported?.Source;
    if (!SourceCtor) {
      throw new Error(`书源${config.name}未导出默认类`);
    }

    const instance = new SourceCtor(config);
    this.instances.set(id, instance);
    return instance;
  }
}

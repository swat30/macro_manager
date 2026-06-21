import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as path from 'path';
import Ajv2020, { ValidateFunction } from 'ajv/dist/2020';
import chokidar, { FSWatcher } from 'chokidar';
import { MacroConfig, Macro } from '../shared/types';

const SCHEMA_PATH = path.join(__dirname, '..', '..', 'macro-config.schema.json');

export interface MacroStoreEvents {
  loaded: (macros: Macro[]) => void;
  error: (err: Error) => void;
}

/** Loads macros.json, validates against the schema, and hot-reloads on external edits. */
export class MacroStore extends EventEmitter {
  private readonly configPath: string;
  private validate: ValidateFunction<MacroConfig>;
  private watcher: FSWatcher | null = null;
  private current: Macro[] = [];

  constructor(configDir: string) {
    super();
    this.configPath = path.join(configDir, 'macros.json');
    const ajv = new Ajv2020({ allErrors: true });
    const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf-8'));
    this.validate = ajv.compile<MacroConfig>(schema);
  }

  get macros(): Macro[] {
    return this.current;
  }

  /** Loads the file if present, otherwise writes a fresh empty config. */
  async init(): Promise<void> {
    if (!fs.existsSync(this.configPath)) {
      const empty: MacroConfig = { version: 1, macros: [] };
      fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
      fs.writeFileSync(this.configPath, JSON.stringify(empty, null, 2));
    }
    this.reload();
    this.watcher = chokidar.watch(this.configPath, { ignoreInitial: true });
    this.watcher.on('change', () => this.reload());
  }

  reload(): void {
    let raw: string;
    try {
      raw = fs.readFileSync(this.configPath, 'utf-8');
    } catch (err) {
      this.emit('error', err as Error);
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      this.emit('error', new Error(`macros.json is not valid JSON: ${(err as Error).message}`));
      return;
    }

    if (!this.validate(parsed)) {
      const detail = this.validate.errors?.map((e) => `${e.instancePath} ${e.message}`).join('; ');
      this.emit('error', new Error(`macros.json failed schema validation: ${detail}`));
      return;
    }

    this.current = (parsed as MacroConfig).macros;
    this.emit('loaded', this.current);
  }

  /** Persists macros to disk. Triggers the watcher's own reload (harmless, idempotent). */
  save(macros: Macro[]): void {
    const config: MacroConfig = { version: 1, macros };
    fs.writeFileSync(this.configPath, JSON.stringify(config, null, 2));
    this.current = macros;
    this.emit('loaded', this.current);
  }

  dispose(): void {
    this.watcher?.close();
  }
}

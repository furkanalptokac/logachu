import { appendFile, mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { limits, template, type FileOptions } from './file-options';
import type { Rotation } from './rotation';

const MAX_PENDING_BYTES = 4 * 1024 * 1024;

// Chain batches, not individual lines. Each flush captures the current tail.
export class FileWriter {
  #tail = Promise.resolve();
  #batch = '';
  #bytes = 0;
  #failure?: Error;
  #flushing?: Promise<Error | undefined>;

  #rotation?: Rotation;
  #rotating?: FileOptions;
  #dir: string;
  #path: string;
  constructor(
    file: FileOptions,
    name: string,
    private onError?: (error: Error) => void
  ) {
    const { dir, pattern } = template(file, name);
    this.#dir = dir;
    this.#path = join(dir, pattern);
    if (file.rotation) this.#rotating = file;
  }

  write(line: string) {
    this.#flushing = undefined;
    if (this.#rotating) line = line.replace(/\r/g, '\\r').replace(/\n/g, '\\n');
    const size = Buffer.byteLength(line) + 1;
    if (this.#bytes + size > MAX_PENDING_BYTES) {
      if (!this.#failure)
        this.#fail(new Error(`Log queue full: ${this.#path}`));
      return;
    }
    this.#bytes += size;
    if (!this.#batch) {
      this.#tail = this.#tail.then(async () => {
        const data = this.#batch;
        this.#batch = '';
        try {
          await mkdir(this.#dir, { recursive: true });
          if (this.#rotating) {
            if (!this.#rotation) {
              const { Rotation } = await import('./rotation');
              this.#rotation = new Rotation(
                this.#dir,
                basename(this.#path),
                limits(this.#rotating),
                this.#rotating.retention
              );
            }
            await this.#rotation.append(data, (error) => this.#fail(error));
          } else await appendFile(this.#path, data);
        } catch (error) {
          this.#fail(error as Error);
        } finally {
          this.#bytes -= Buffer.byteLength(data);
        }
      });
    }
    this.#batch += line + '\n';
  }

  #fail(error: Error) {
    if (!this.#failure) {
      this.#failure = error;
      if (!this.onError) return process.emitWarning(error);
      // A broken monitoring hook must not poison the queue or hide the write failure.
      try {
        Promise.resolve(this.onError(error)).catch(() =>
          process.emitWarning(error)
        );
      } catch {
        process.emitWarning(error);
      }
    }
  }

  flush() {
    // Concurrent callers waiting on the same batch must see the same failure.
    if (!this.#flushing) {
      const pending = this.#tail.then(() => {
        if (this.#flushing === pending) this.#flushing = undefined;
        const error = this.#failure;
        this.#failure = undefined;
        return error;
      });
      this.#flushing = pending;
    }
    return this.#flushing;
  }
}

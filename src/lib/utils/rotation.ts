import { createReadStream, createWriteStream } from 'node:fs';
import {
  appendFile,
  link,
  open,
  readdir,
  stat,
  unlink,
  utimes,
} from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import type { limits } from './file-options';
import type { RetentionConfig } from '../../types';

type Entry = {
  path: string;
  period: string;
  index: number;
  compressed: boolean;
  expires?: number;
};

function matcher(pattern: string) {
  const escaped = pattern
    .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace('{date}', '(?<date>\\d{4}-\\d{2}-\\d{2})')
    .replace('{hour}', '(?<hour>\\d{2})')
    .replace('{index}', '(?<index>[1-9]\\d*)');
  return new RegExp('^' + escaped + '(?<gzip>\\.gz)?$');
}

// Publish a complete archive without overwriting an existing destination.
async function compress(path: string) {
  const tmp = path + '.' + randomUUID() + '.tmp';
  const target = path + '.gz';
  try {
    const { mtime } = await stat(path);
    await pipeline(
      createReadStream(path),
      createGzip(),
      createWriteStream(tmp, { flags: 'wx' })
    );
    await utimes(tmp, mtime, mtime);
    await link(tmp, target);
    await unlink(path);
  } finally {
    await unlink(tmp).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

export class Rotation {
  #active?: Entry;
  #history: Entry[] = [];
  #lines = 0;
  #bytes = 0;
  #initialized = false;
  #fresh = false;
  #nextExpiry = Infinity;
  #pendingCompression = new Set<Entry>();
  #periodLength: number;

  constructor(
    private dir: string,
    private pattern: string,
    private bounds: ReturnType<typeof limits>,
    private retention?: RetentionConfig
  ) {
    this.#periodLength = pattern.includes('{hour}')
      ? 13
      : pattern.includes('{date}')
        ? 10
        : 0;
  }

  async #resume() {
    this.#lines = this.#bytes = 0;
    this.#fresh = false;
    this.#history = [];
    this.#pendingCompression.clear();
    const match = matcher(this.pattern);
    const entries: Entry[] = [];
    for (const item of await readdir(this.dir, { withFileTypes: true })) {
      if (!item.isFile()) continue;
      const groups = match.exec(item.name)?.groups;
      if (!groups || !Number.isSafeInteger(Number(groups.index))) continue;
      const period =
        (groups.date ?? '') + (groups.hour ? 'T' + groups.hour : '');
      entries.push({
        path: join(this.dir, item.name),
        period,
        index: Number(groups.index),
        compressed: !!groups.gzip,
      });
    }
    entries.sort(
      (a, b) =>
        a.period.localeCompare(b.period) ||
        a.index - b.index ||
        Number(a.compressed) - Number(b.compressed)
    );
    const last = entries.pop();
    this.#active = last;
    for (const entry of entries) this.#closed(entry);
    if (last && !last.compressed) {
      // Count only once on restart, streaming the last file with bounded memory.
      let end = 10;
      if (this.bounds.lines === Infinity) {
        const handle = await open(last.path, 'r');
        try {
          this.#bytes = (await handle.stat()).size;
          if (this.#bytes)
            end = (await handle.read(Buffer.alloc(1), 0, 1, this.#bytes - 1))
              .buffer[0];
        } finally {
          await handle.close();
        }
      } else {
        for await (const chunk of createReadStream(last.path)) {
          this.#bytes += chunk.length;
          for (
            let pos = chunk.indexOf(10);
            pos !== -1;
            pos = chunk.indexOf(10, pos + 1)
          )
            this.#lines++;
          end = chunk[chunk.length - 1];
        }
      }
      if (end !== 10) {
        await appendFile(last.path, '\n');
        this.#bytes++;
        this.#lines++;
      }
    }
    this.#initialized = true;
  }

  #next(period: string) {
    const index = this.#active?.period === period ? this.#active.index + 1 : 1;
    const filename = this.pattern
      .replace('{date}', period.slice(0, 10))
      .replace('{hour}', period.slice(11))
      .replace('{index}', String(index));
    this.#fresh = true;
    this.#active = {
      path: join(this.dir, filename),
      period,
      index,
      compressed: false,
    };
    this.#bytes = this.#lines = 0;
  }

  #closed(item: Entry) {
    if (this.bounds.files !== Infinity || this.bounds.age !== Infinity)
      this.#history.push(item);
    if (this.retention?.compress && !item.compressed)
      this.#pendingCompression.add(item);
  }

  async #maintain(report: (error: Error) => void) {
    const now = Date.now();
    this.#nextExpiry = Infinity;
    // The active file takes one slot. Check age independently of index order.
    const excess = this.#history.length - this.bounds.files + 1;
    const kept: Entry[] = [];
    for (const [index, item] of this.#history.entries()) {
      try {
        if (this.bounds.age !== Infinity && index >= excess) {
          item.expires ??= (await stat(item.path)).mtimeMs + this.bounds.age;
        }
        if (index < excess || (item.expires ?? Infinity) <= now) {
          await unlink(item.path);
          this.#pendingCompression.delete(item);
          continue;
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          this.#pendingCompression.delete(item);
          continue;
        }
        report(error as Error);
      }
      this.#nextExpiry = Math.min(this.#nextExpiry, item.expires ?? Infinity);
      kept.push(item);
    }
    this.#history = kept;
    for (const item of this.#pendingCompression) {
      try {
        await compress(item.path);
        item.path += '.gz';
        item.compressed = true;
      } catch (error) {
        // Keep the source intact and let later archives proceed.
        report(error as Error);
      }
      this.#pendingCompression.delete(item);
    }
  }

  async append(data: string, report: (error: Error) => void) {
    const startup = !this.#initialized;
    if (startup) await this.#resume();
    let start = 0;
    let changed = startup || Date.now() >= this.#nextExpiry;
    const commit = async (end: number) => {
      if (end === start || !this.#active) return;
      const text = data.slice(start, end);
      try {
        await appendFile(this.#active.path, text, {
          flag: this.#fresh ? 'wx' : 'a',
        });
        this.#fresh = false;
      } catch (error) {
        // A failed append can be partial. Recover the counters from disk.
        this.#initialized = false;
        throw error;
      }
      start = end;
      if (changed && this.retention) await this.#maintain(report);
      changed = false;
    };
    // A single queued batch may span several files. Split only between records.
    for (let pos = 0; pos < data.length; ) {
      const end = data.indexOf('\n', pos) + 1;
      // Records start with either [<ISO> or {"timestamp":"<ISO>.
      const offset = pos + (data[pos] === '[' ? 1 : '{"timestamp":"'.length);
      const period = data.slice(offset, offset + this.#periodLength);
      const bytes = Buffer.byteLength(data.slice(pos, end));
      const active = this.#active;
      if (
        !active ||
        active.compressed ||
        active.period !== period ||
        this.#lines >= this.bounds.lines ||
        (this.#bytes > 0 && this.#bytes + bytes > this.bounds.bytes)
      ) {
        await commit(pos);
        if (active) this.#closed(active);
        this.#next(period);
        changed = true;
      }
      this.#bytes += bytes;
      this.#lines++;
      pos = end;
    }
    await commit(data.length);
  }
}

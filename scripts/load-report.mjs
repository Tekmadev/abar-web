// What the load test (scripts/load.mjs) keeps of each call, and how it tells it.

/** The value under which `share` of the sorted numbers fall (nearest rank), or 0 for none. */
export function percentile(sorted, share) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length, Math.max(1, Math.ceil(sorted.length * share))) - 1];
}

/** Collects how long each kind of call took, and what went wrong. */
export class Calls {
  #times = new Map();
  #errors = new Map();

  took(name, ms) {
    const times = this.#times.get(name);
    if (times === undefined) this.#times.set(name, [ms]);
    else times.push(ms);
  }

  failed(name, reason) {
    const known = this.#errors.get(name) ?? { count: 0, first: reason };
    this.#errors.set(name, { ...known, count: known.count + 1 });
  }

  /** One row per kind of call, the slowest first. */
  rows() {
    const names = new Set([...this.#times.keys(), ...this.#errors.keys()]);
    return [...names]
      .map((name) => {
        const sorted = [...(this.#times.get(name) ?? [])].sort((a, b) => a - b);
        const errors = this.#errors.get(name) ?? { count: 0, first: '' };
        return {
          name,
          count: sorted.length + errors.count,
          p50: percentile(sorted, 0.5),
          p95: percentile(sorted, 0.95),
          p99: percentile(sorted, 0.99),
          max: sorted.at(-1) ?? 0,
          errors: errors.count,
          firstError: errors.first,
        };
      })
      .sort((a, b) => b.p95 - a.p95);
  }
}

/** What keeps a stage from passing, in words; empty when it passes. */
export function problems(stage, rows, limits) {
  const found = [];
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const errors = rows.reduce((sum, row) => sum + row.errors, 0);
  if (total === 0) found.push(`${stage.name}: nothing was asked`);
  if (errors > total * stage.errorShare) {
    const first = rows.find((row) => row.errors > 0);
    found.push(
      `${stage.name}: ${errors} of ${total} calls failed, ${first.name}: ${first.firstError}`,
    );
  }
  if (stage.timed) {
    for (const row of rows) {
      const limit = limits[row.name] ?? limits.default;
      if (row.p95 > limit) {
        found.push(
          `${stage.name}: ${row.name} took ${Math.round(row.p95)} ms (p95), over ${limit}`,
        );
      }
    }
  }
  return found;
}

/** A Markdown table. Numbers are right aligned. */
export function table(head, rows) {
  const align = head.map((_, index) => (index === 0 ? '---' : '---:'));
  return [head, align, ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n');
}

export function callsTable(rows) {
  const ms = (value) => Math.round(value).toLocaleString('en-CA');
  return table(
    [
      'Call',
      'Count',
      'Half under (ms)',
      '95% under (ms)',
      '99% under (ms)',
      'Slowest (ms)',
      'Failed',
    ],
    rows.map((row) => [
      `\`${row.name}\``,
      row.count.toLocaleString('en-CA'),
      ms(row.p50),
      ms(row.p95),
      ms(row.p99),
      ms(row.max),
      row.errors,
    ]),
  );
}

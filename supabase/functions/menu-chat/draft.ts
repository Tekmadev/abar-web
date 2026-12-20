/** Reads Claude's answer, a JSON object, while it is still being written. */

export interface Draft {
  topic?: string;
  about?: string;
  needs?: string[];
  dishes?: string[];
  /** As much of the text as there is. */
  text: string;
}

/** Where the JSON string that starts at `from` ends, or -1 while it is unfinished. */
function endOfString(json: string, from: number): number {
  for (let at = from + 1; at < json.length; at++) {
    if (json[at] === '\\') at++;
    else if (json[at] === '"') return at;
  }
  return -1;
}

/** Where the flat array that starts at `from` ends, or -1 while it is unfinished. */
function endOfArray(json: string, from: number): number {
  for (let at = from + 1; at < json.length; at++) {
    if (json[at] === '"') {
      at = endOfString(json, at);
      if (at === -1) return -1;
    } else if (json[at] === ']') return at;
  }
  return -1;
}

/** The readable part of an unfinished string, without a half-written escape at its end. */
function unfinished(json: string): string {
  const whole = json.replace(/\\(?:u[0-9a-fA-F]{0,3})?$/, (end, offset: number) => {
    const slashes = /\\*$/.exec(json.slice(0, offset))![0].length;
    return slashes % 2 === 0 ? '' : end;
  });
  try {
    return String(JSON.parse(`${whole}"`));
  } catch {
    return '';
  }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];

/**
 * The fields of `{"topic": "", "about": "", "needs": [], "dishes": [], "text": ""}` that are
 * complete, and the text so far. Returns null if it is not such an object.
 */
export function readDraft(json: string): Draft | null {
  const draft: Draft = { text: '' };
  let at = json.search(/\S/);
  if (at === -1) return draft;
  if (json[at] !== '{') return null;
  for (;;) {
    const key = /^[\s,{]*"(\w+)"\s*:\s*/.exec(json.slice(at));
    if (key === null) return draft;
    at += key[0].length;
    if (at >= json.length) return draft;
    const isText = json[at] === '"';
    if (!isText && json[at] !== '[') return null;
    const end = isText ? endOfString(json, at) : endOfArray(json, at);
    if (end === -1) {
      if (key[1] === 'text' && isText) draft.text = unfinished(json.slice(at));
      return draft;
    }
    let value: unknown;
    try {
      value = JSON.parse(json.slice(at, end + 1));
    } catch {
      return null;
    }
    if (key[1] === 'topic' && isText) draft.topic = String(value).toLowerCase();
    if (key[1] === 'about' && isText) draft.about = String(value).toLowerCase();
    if (key[1] === 'needs') draft.needs = strings(value).map((code) => code.toLowerCase());
    if (key[1] === 'dishes') draft.dishes = strings(value);
    if (key[1] === 'text' && isText) draft.text = String(value);
    at = end + 1;
  }
}

/** The sentences that are finished, so each can be checked whole before a guest sees it. */
export function finishedSentences(text: string): string {
  const ends = [...text.matchAll(/[.!?]["')]*(?=\s)/g)];
  const last = ends.at(-1);
  return last === undefined ? '' : text.slice(0, last.index + last[0].length);
}

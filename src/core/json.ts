// JSON.parse supplies grammar/number decoding; this lexical pass retains duplicate
// keys and integer-token spelling that JSON.parse alone would silently discard.
export interface JsonSource { value: unknown; numbers: Map<string, string> }
export function readJson(text: string): JsonSource {
  const value: unknown = JSON.parse(text);
  const numbers = new Map<string, string>();
  let i = 0;
  const whitespace = () => { while (/\s/.test(text[i] || '') && i < text.length) i++; };
  const string = (): string => {
    const start = i++;
    while (text[i] !== '"') { if (text[i] === '\\') i++; i++; }
    i++; return JSON.parse(text.slice(start, i)) as string;
  };
  const visit = (path: string, depth: number) => {
    if (depth > 64) throw new SyntaxError('JSONの入れ子が深すぎます。');
    whitespace();
    if (text[i] === '{') {
      i++; whitespace(); const keys = new Set<string>();
      if (text[i] !== '}') for (;;) {
        const key = string();
        if (keys.has(key)) throw new SyntaxError('JSONキーが重複しています: ' + path + '.' + key);
        keys.add(key); whitespace(); i++; visit(path + '.' + key, depth + 1); whitespace();
        if (text[i] !== ',') break;
        i++; whitespace();
      }
      i++; return;
    }
    if (text[i] === '[') {
      i++; whitespace(); let index = 0;
      if (text[i] !== ']') for (;;) {
        visit(path + '[' + index++ + ']', depth + 1); whitespace();
        if (text[i] !== ',') break;
        i++;
      }
      i++; return;
    }
    if (text[i] === '"') { string(); return; }
    const start = i;
    while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    const token = text.slice(start, i);
    if (/^-?\d/.test(token)) numbers.set(path, token);
  };
  visit('$', 0);
  return { value, numbers };
}
export function integerTokenIssues(source: JsonSource): string[] {
  return [...source.numbers].filter(([path, token]) =>
    (/^\$\.(version|resolution|laneCount)$/.test(path)
      || /^\$\.(bpms|scrolls)\[\d+\]\.(tick|endTick)$/.test(path)
      || /^\$\.notes\[\d+\]\.(id|tick|lane|endTick)$/.test(path))
    && !/^-?(0|[1-9]\d*)$/.test(token)).map(([path]) => path);
}

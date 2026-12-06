// Maps JSON pointers ("/content/0/elements/2") to line and column numbers,
// so reports and GitHub annotations can point at the right line.
// Only call this on text that JSON.parse has already accepted.

export function buildLocator(text) {
  const positions = new Map();
  let i = 0;

  const ws = () => {
    while (i < text.length) {
      const c = text.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) i++;
      else break;
    }
  };

  const readString = () => {
    const start = i;
    i++; // opening quote
    while (i < text.length) {
      const c = text[i];
      if (c === '\\') i += 2;
      else if (c === '"') {
        i++;
        break;
      } else i++;
    }
    return JSON.parse(text.slice(start, i));
  };

  const value = (pointer) => {
    ws();
    positions.set(pointer, i);
    const c = text[i];
    if (c === '{') {
      i++;
      ws();
      if (text[i] === '}') {
        i++;
        return;
      }
      for (;;) {
        ws();
        const key = readString();
        ws();
        i++; // colon
        value(`${pointer}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`);
        ws();
        if (text[i] === ',') i++;
        else {
          i++; // closing brace
          return;
        }
      }
    } else if (c === '[') {
      i++;
      ws();
      if (text[i] === ']') {
        i++;
        return;
      }
      for (let index = 0; ; index++) {
        value(`${pointer}/${index}`);
        ws();
        if (text[i] === ',') i++;
        else {
          i++; // closing bracket
          return;
        }
      }
    } else if (c === '"') {
      readString();
    } else {
      while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    }
  };

  try {
    value('');
  } catch {
    // Fall back to no positions rather than failing the whole run.
  }

  let lineStarts = null;
  return (pointer) => {
    // Use the closest ancestor that has a recorded position.
    let p = pointer ?? '';
    while (!positions.has(p) && p !== '') p = p.slice(0, p.lastIndexOf('/'));
    const offset = positions.get(p);
    if (offset === undefined) return null;
    lineStarts ??= computeLineStarts(text);
    return offsetToLineColumn(lineStarts, offset);
  };
}

export function offsetToPosition(text, offset) {
  return offsetToLineColumn(computeLineStarts(text), offset);
}

function computeLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

function offsetToLineColumn(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: offset - starts[lo] + 1 };
}

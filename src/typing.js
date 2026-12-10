import { isCjk, nextFenceState } from './engine.js';

export const PAIRS = { '(': ')', '[': ']', '{': '}', '《': '》', '（': '）', '「': '」', '『': '』', '“': '”', '‘': '’' };
export const CLOSERS = new Set(Object.values(PAIRS));
export const FULLWIDTH = { ',': '，', '.': '。', ':': '：', ';': '；', '?': '？', '!': '！', '(': '（', ')': '）' };
export const HALFWIDTH = { '。': '.', '！': '!', '？': '?', '；': ';', '，': ',', '：': ':', '》': '>', '《': '<' };

// Typing-time digit<->letter spacing. Returns true when a space should be inserted before key.
export function needDigitLetterSpace(before, key, exceptions) {
  const prev = before.slice(-1);
  const pair = (/\d/.test(prev) && /[A-Za-z]/.test(key)) || (/[A-Za-z]/.test(prev) && /\d/.test(key));
  if (!pair) return false;
  const token = (before.match(/\S*$/) || [''])[0];
  // Protected regions: URLs, emails, tags, paths, templates, HTML, callouts, links, inline code/math.
  if (/[\/@#:<>{}\[\]`$=_\\.-]/.test(token)) return false;
  const word = token + key;
  for (const raw of String(exceptions || '').split(/[,\n]/)) {
    const ex = raw.trim();
    if (!ex) continue;
    const rx = ex.match(/^\/(.+)\/([a-z]*)$/);
    if (rx) {
      try {
        const r = new RegExp(`(?:${rx[1]})$`, rx[2].replace(/g/g, ''));
        if (r.test(word)) return false;
      } catch (e) { /* ignore bad pattern */ }
    } else if (ex.startsWith(word) || word.startsWith(ex)) return false;
  }
  return true;
}

export function insideCode(previousLines, before) {
  let fence = null;
  for (const line of previousLines) fence = nextFenceState(fence, line);
  if (fence) return true;
  return ((before || '').match(/`/g) || []).length % 2 === 1;
}

// Returns { deleteBefore, deleteAfter, insert, cursor } relative to the caret, or null.
export function computeTypingEdit(before, after, key, settings = {}) {
  const autopair = settings.easyTypingAutopair !== false;
  const punctuation = settings.easyTypingPunctuation !== false;
  const prev = before.slice(-1);
  let k = key;
  if (punctuation && isCjk(prev) && FULLWIDTH[key]) k = FULLWIDTH[key];
  if (autopair && CLOSERS.has(k) && after.startsWith(k)) {
    return { deleteBefore: 0, deleteAfter: 1, insert: k, cursor: 1 };
  }
  if (autopair && PAIRS[k]) {
    return { deleteBefore: 0, deleteAfter: 0, insert: k + PAIRS[k], cursor: 1 };
  }
  if (k !== key) return { deleteBefore: 0, deleteAfter: 0, insert: k, cursor: 1 };
  if (key === '·' && prev === '·') return { deleteBefore: 1, deleteAfter: 0, insert: '``', cursor: 1 };
  if (key === '￥' && prev === '￥') return { deleteBefore: 1, deleteAfter: 0, insert: '$$', cursor: 1 };
  if (!before.trim() && (key === '》' || key === '、')) {
    return { deleteBefore: 0, deleteAfter: 0, insert: key === '》' ? '>' : '/', cursor: 1 };
  }
  if (HALFWIDTH[key] && prev === key) return { deleteBefore: 1, deleteAfter: 0, insert: HALFWIDTH[key], cursor: 1 };
  return null;
}

// Picks the right Korean particle for a word (을/를, 이/가, 은/는, 이에요/예요).
function hasFinalConsonant(word: string): boolean {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return false;
  return code % 28 !== 0;
}

export const eulReul = (w: string) => `${w}${hasFinalConsonant(w) ? '을' : '를'}`;
export const iGa = (w: string) => `${w}${hasFinalConsonant(w) ? '이' : '가'}`;
export const ieyo = (w: string) => `${w}${hasFinalConsonant(w) ? '이에요' : '예요'}`;

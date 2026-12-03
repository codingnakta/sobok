// Santa's reply to a wish: pick a topic by keywords, then one of its replies (the same one every
// time for the same wish). The text comes from config/santa.json, passed in.

export interface SantaBook {
  maxWishes: number;
  maxLength: number;
  sign: string;
  topics: { key: string; keywords: string[]; replies: string[] }[];
  general: string[];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function santaReply(book: SantaBook, wish: { id: string; content: string }): { topic: string; text: string } {
  const text = wish.content.replace(/\s+/g, ' ');
  const topic = book.topics.find((t) => t.keywords.some((k) => text.includes(k)));
  const pool = topic?.replies ?? book.general;
  return { topic: topic?.key ?? 'general', text: pool[hash(wish.id) % pool.length] };
}

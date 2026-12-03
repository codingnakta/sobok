// The game's lines, ready to use.
import config from '@/config/lines.json';
import { pickLine, type LineBook, type LineContext } from './lines';

const BOOK = config as unknown as LineBook;
export const say = (itemKey: string, c: LineContext): string => pickLine(BOOK, itemKey, c);

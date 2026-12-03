// Background for link previews (KakaoTalk, SNS): the sample village at night, 1200x630.
// Text is added at request time by src/app/**/opengraph-image.tsx.
//   node tools/art/og.ts
import { scaleNearest } from '../pixel/image.ts';
import { renderScene } from './preview.ts';

const img = renderScene('night', [400, 210], [262, 44]);
scaleNearest(img, 3).save('public/og/scene.png');
console.log('wrote public/og/scene.png');

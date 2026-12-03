import { createClient } from '@supabase/supabase-js';
import { OG_SIZE, ogImage } from '@/lib/og';
import { SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from '@/lib/supabase/config';

export const alt = '소복소복 마을';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let name = '소복소복 마을';
  let owner = '';
  let count = 0;
  if (isSupabaseConfigured()) {
    try {
      const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
      const { data } = await sb.rpc('get_village', { p_slug: slug.toLowerCase() });
      if (data) {
        name = data.name;
        owner = data.ownerNickname ?? '';
        count = data.messageCount ?? 0;
      }
    } catch {
      // generic card
    }
  }
  return ogImage({
    title: name,
    badge: owner ? `${owner}의 작은 마을 · 받은 마음 ${count}개` : `받은 마음 ${count}개`,
    lines: ['제 작은 마을에 크리스마스를', '선물해주세요!'],
  });
}

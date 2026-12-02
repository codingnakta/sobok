import type { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';
import VillageRouteClient from '@/components/VillageRouteClient';
import { SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from '@/lib/supabase/config';

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  let name = '소복소복 마을';
  if (isSupabaseConfigured()) {
    try {
      const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
      const { data } = await sb.rpc('get_village', { p_slug: slug });
      if (data?.name) name = data.name as string;
    } catch {
      // fall back to the generic title
    }
  }
  const description = '제 작은 마을에 크리스마스를 선물해주세요! 편지를 남기면 소원 트리에 장식이 걸려요.';
  return {
    title: `${name} | 소복소복`,
    description,
    openGraph: { title: name, description, siteName: '소복소복' },
  };
}

export default async function VillagePage({ params }: Params) {
  const { slug } = await params;
  return <VillageRouteClient slug={slug.toLowerCase()} />;
}

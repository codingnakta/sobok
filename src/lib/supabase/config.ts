// Public Supabase settings. Both values are safe to ship to the browser:
// every rule is enforced inside the database functions.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** Without these the app runs as an offline demo (local village, no letters). */
export const isSupabaseConfigured = (): boolean => !!SUPABASE_URL && !!SUPABASE_KEY;

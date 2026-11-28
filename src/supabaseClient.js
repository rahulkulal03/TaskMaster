import { createClient } from '@supabase/supabase-js';

// Replace these two values with your own Supabase project URL and publishable key
const SUPABASE_URL = 'https://klyibmekytuwaxvwlyfl.supabase.co/rest/v1/';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_uGasgNFZ1xUk5gMRsrRjSQ_eBlZxPIx';

// @supabase/supabase-js expects the base project URL (without /rest/v1/)
const normalizedSupabaseUrl = SUPABASE_URL.replace(/\/rest\/v1\/?$/, '');

export const supabase = createClient(normalizedSupabaseUrl, SUPABASE_PUBLIC_KEY);

export { SUPABASE_URL, SUPABASE_PUBLIC_KEY };
export default supabase;

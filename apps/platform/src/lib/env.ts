function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name}. Copy .env.example to .env.local, or set it in wrangler.jsonc "vars".`);
  return value;
}

// Read at request time (getters), so the same build works on Vercel, Node, and Cloudflare Workers,
// where the values come from wrangler.jsonc "vars" at runtime.
export const env = {
  get supabaseUrl() { return required('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL); },
  get supabaseKey() { return required('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY); },
  get siteUrl() { return process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'; },
};

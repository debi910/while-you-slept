/**
 * The browser needs the Supabase address and PUBLISHABLE key. A secret key would
 * bypass every database rule, so one of those is never put in the page.
 */
const { SUPABASE_URL, SUPABASE_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_KEY } = process.env;
const url = (VITE_SUPABASE_URL || SUPABASE_URL || '').trim().replace(/\/(rest\/v1\/?)?$/, '');
let key = (VITE_SUPABASE_KEY || SUPABASE_KEY || '').trim();

export function isPublic(k) {
  if (k.startsWith('sb_publishable_')) return true;
  try { return JSON.parse(Buffer.from(k.split('.')[1], 'base64url').toString()).role === 'anon'; } catch { return false; }
}
let problem = '';
if (!url || !key) problem = 'missing';
else if (!isPublic(key)) { problem = 'not-publishable'; key = ''; }
if (problem) console.warn(`Shared map is off: Supabase settings ${problem}.`);

export default {
  base: './',
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url),
    'import.meta.env.VITE_SUPABASE_KEY': JSON.stringify(key),
    'import.meta.env.VITE_MAP_PROBLEM': JSON.stringify(problem),
  },
};

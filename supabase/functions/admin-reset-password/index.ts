// Yonetici sifre sifirlama. Cagiran kullanici Authorization basligindaki JWT ile dogrulanir,
// members.is_admin degilse 403. service_role anahtari yalniz bu fonksiyonun ortamindadir.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// js/util.js normalizeName ile ayni: kirp, bosluklari tekle, tr kucuk harf, i harfi sadelestir.
const normalizeName = (s: string) =>
  s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr').replace(/ı/g, 'i');

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'invalid' });

  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'auth' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: caller, error: callerErr } = await admin.auth.getUser(token);
  if (callerErr || !caller?.user) return reply(401, { error: 'auth' });

  const { data: me, error: meErr } = await admin
    .from('members').select('is_admin').eq('user_id', caller.user.id).maybeSingle();
  if (meErr) return reply(500, { error: 'server' });
  if (!me?.is_admin) return reply(403, { error: 'forbidden' });

  let body: { username?: unknown; newPassword?: unknown };
  try { body = await req.json(); } catch { return reply(400, { error: 'invalid' }); }
  const { username, newPassword } = body;
  if (typeof username !== 'string' || !username.trim() ||
      typeof newPassword !== 'string' || newPassword.length < 6) {
    return reply(400, { error: 'invalid' });
  }

  const { data: target, error: tErr } = await admin
    .from('members').select('user_id').eq('username_key', normalizeName(username)).maybeSingle();
  if (tErr) return reply(500, { error: 'server' });
  if (!target) return reply(404, { error: 'not_found' });

  const { error: upErr } = await admin.auth.admin.updateUserById(target.user_id, { password: newPassword });
  if (upErr) return reply(400, { error: 'invalid' });
  return reply(200, { ok: true });
});

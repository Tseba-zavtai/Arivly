import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info', 'Content-Type': 'application/json' };
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers });
const hash = async (value: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(x => x.toString(16).padStart(2, '0')).join('');
function normalize(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '');
  const local = digits.length === 11 && digits.startsWith('976') ? digits.slice(3) : digits;
  return /^\d{8}$/.test(local) ? `+976${local}` : null;
}
serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  const apiKey = Deno.env.get('PHONE_OTP_EASYCALL_KEY');
  const pepper = Deno.env.get('PHONE_OTP_PEPPER');
  if (!apiKey || !pepper || pepper.length < 32) return reply({ error: 'sms_unavailable' }, 503);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === 'request') {
      const phone = normalize(body.phone);
      if (!phone || !['signup', 'recovery'].includes(body.purpose)) return reply({ error: 'invalid_phone' }, 400);
      if (body.purpose === 'signup' && body.termsAccepted !== true) return reply({ error: 'terms_required' }, 400);
      const id = crypto.randomUUID();
      const values = new Uint32Array(1);
      do { crypto.getRandomValues(values); } while (values[0] >= 4294000000);
      const code = String(values[0] % 1000000).padStart(6, '0');
      const codeHash = await hash(`${id}:${code}:${pepper}`);
      const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown';
      const { data, error } = await db.rpc('reserve_phone_otp', { p_id: id, p_phone: phone, p_purpose: body.purpose, p_hash: codeHash, p_ip_hash: await hash(ip + pepper), p_terms: body.termsAccepted === true });
      if (error) throw error;
      if (data?.error) return reply({ error: data.error, retryAfter: 60 }, ['cooldown', 'rate_limited'].includes(data.error) ? 429 : 409);
      if (data?.ok !== true) throw new Error('reservation_failed');
      let response: Response;
      try { response = await fetch('https://api.easycall.mn/api_v1/send_sms_api', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ api_key: apiKey, phone: phone.slice(4), message: `Arivly batalgaajuulah code: ${code}. 5 minut huchintei. Busdad buu damjuulaarai.` }),
      });
      } catch {
        await db.from('phone_otp_challenges').update({ failed: true }).eq('id', id);
        console.error('phone_otp_sms_failure', { reason: 'provider_unreachable' });
        return reply({ error: 'sms_send_failed' }, 502);
      }
      const sms = await response.json().catch(() => null);
      if (!response.ok || sms?.success !== true) {
        // Log only a fixed category; provider text may echo credentials or phone numbers.
        const reason = [401, 403].includes(response.status) ? 'provider_credentials_rejected'
          : typeof sms?.message === 'string' && /balance|үлдэгдэл|хүрэлцэх/i.test(sms.message) ? 'provider_balance'
          : 'provider_rejected';
        console.error('phone_otp_sms_failure', { reason, status: response.status });
        await db.from('phone_otp_challenges').update({ failed: true }).eq('id', id);
        return reply({ error: 'sms_send_failed' }, 502);
      }
      return reply({ challengeId: id, retryAfter: 60, expiresIn: 300 });
    }
    if (body.action !== 'complete' || !/^[0-9a-f-]{36}$/i.test(body.challengeId ?? '') || !/^\d{6}$/.test(body.code ?? '')) return reply({ error: 'invalid_code' }, 400);
    if (typeof body.password !== 'string' || body.password.trim().length < 6 || body.password.length > 128) return reply({ error: 'weak_password' }, 400);
    const id = body.challengeId;
    const { data: challenge, error } = await db.rpc('claim_phone_otp', { p_id: id, p_hash: await hash(`${id}:${body.code}:${pepper}`) });
    if (error) throw error;
    if (challenge?.error) return reply({ error: challenge.error }, 400);
    if (challenge?.ok !== true) throw new Error('verification_failed');
    try {
      let userId = challenge.user_id;
      const email = `u${challenge.phone.replace('+', '')}@example.com`;
      if (challenge.purpose === 'signup') {
        if (!userId) {
          const result = await db.auth.admin.createUser({ email, password: body.password, email_confirm: true, phone: challenge.phone, phone_confirm: true,
            user_metadata: { phone: challenge.phone, phone_number: challenge.phone, auth_provider: 'phone_otp', phone_otp_challenge: id } });
          if (result.error || !result.data.user?.id) throw new Error('signup_failed');
          userId = result.data.user.id;
        }
        const saved = await db.rpc('finish_phone_signup', { p_id: id, p_user_id: userId });
        if (saved.error) throw saved.error;
      } else if (!challenge.completed) {
        const existing = await db.auth.admin.getUserById(userId);
        if (existing.error || existing.data.user?.email?.toLowerCase() !== email) throw new Error('account_changed');
        const updated = await db.auth.admin.updateUserById(userId, { password: body.password });
        if (updated.error) throw updated.error;
        const saved = await db.from('phone_otp_challenges').update({ completed_at: new Date().toISOString() }).eq('id', id);
        if (saved.error) throw saved.error;
      }
      return reply({ ok: true });
    } finally {
      await db.from('phone_otp_challenges').update({ leased_until: null }).eq('id', id);
    }
  } catch {
    // Never log a request body: it contains codes/passwords/provider credentials.
    return reply({ error: 'phone_auth_unavailable' }, 503);
  }
});

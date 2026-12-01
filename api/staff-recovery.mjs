import { SUPABASE_KEY, SUPABASE_URL, STORE_URL } from '../admin-src/src/config.js';

const staffEmails = new Set((process.env.CAMICAT_STAFF_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean));
const headers = { 'Cache-Control': 'no-store' };

function result(status, code) {
  return Response.json(code ? { code } : { accepted: true }, { status, headers });
}

export async function requestStaffRecovery(request, fetcher = fetch) {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
  }

  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return result(403, 'invalid_origin');
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return result(415, 'invalid_request');

  let payload;
  try {
    const body = await request.text();
    if (body.length > 512) return result(413, 'invalid_request');
    payload = JSON.parse(body);
  } catch {
    return result(400, 'invalid_request');
  }

  const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!staffEmails.has(email)) return result(200);

  const recover = new URL('/auth/v1/recover', SUPABASE_URL);
  recover.searchParams.set('redirect_to', STORE_URL + '/admin');
  try {
    const response = await fetcher(recover, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(8500),
    });
    if (!response.ok) console.warn('staff_recovery_provider_status', response.status);
  } catch {
    console.warn('staff_recovery_provider_unavailable');
  }
  return result(200);
}

export default { fetch: request => requestStaffRecovery(request) };

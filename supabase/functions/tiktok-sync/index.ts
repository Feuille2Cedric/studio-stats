import { collect, exchange, getProfile } from './collector.mjs';

const env = (name: string) => Deno.env.get(name) || '';
const project = env('SUPABASE_URL');
const service = env('SUPABASE_SERVICE_ROLE_KEY');
const app = new URL(env('STUDIO_APP_URL') || 'https://feuille2cedric.github.io/studio-stats/');
const callback = project + '/functions/v1/tiktok-sync/callback';
const credentials = { key:env('TIKTOK_CLIENT_KEY'), secret:env('TIKTOK_CLIENT_SECRET') };
const secret = env('STUDIO_SYNC_KEY');
const scopes = ['user.info.basic','user.info.profile','user.info.stats','video.list'];
const accountTable = 'studio_tiktok_accounts';
const snapshotTable = 'studio_tiktok_snapshots';
const statesTable = 'studio_tiktok_states';
const sharedAccountTable = 'studio_shared_account';
const sharedAuthUrl = 'https://kzdvpbbjvjbxnsamdnao.supabase.co/auth/v1/user';
const sharedAuthKey = env('STUDIO_SHARED_AUTH_KEY');
const inviteMarker = '@mes-apps-invite';
const accessHeaders = {
  'Access-Control-Allow-Origin': app.origin,
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Cache-Control': 'no-store',
  Vary:'Origin',
};
const json = (data: unknown, status = 200) => Response.json(data, { status, headers:accessHeaders });
const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();
const calendar = new Intl.DateTimeFormat('fr-CA', { timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit' });

async function digest(value: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

async function equal(left: string, right: string) {
  const [a,b] = await Promise.all([digest(left),digest(right)]);
  return a.reduce((difference, byte, i) => difference | (byte ^ b[i]), 0) === 0;
}

function deviceSignature(payload: string) {
  const encoder = new TextEncoder();
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name:'HMAC', hash:'SHA-256' }, false, ['sign'])
    .then(key => crypto.subtle.sign('HMAC', key, encoder.encode(payload)))
    .then(signature => Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2,'0')).join(''));
}

async function newDeviceToken() {
  const expiresAt = Math.floor(Date.now() / 1000) + 365 * 86400;
  const payload = 'studio-read-v1.' + expiresAt + '.' + crypto.randomUUID();
  return { token:payload + '.' + await deviceSignature(payload), expiresAt };
}

async function validDeviceToken(header: string) {
  const match = /^Bearer (studio-read-v1\.(\d{10})\.[a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(header);
  return match && Number(match[2]) > Date.now() / 1000 && await equal(match[3], await deviceSignature(match[1]));
}

async function sharedUserId(token: unknown) {
  if (!sharedAuthKey || typeof token !== 'string' || token.length > 8192 ||
    !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  const response = await fetch(sharedAuthUrl, {
    headers:{ apikey:sharedAuthKey, Authorization:'Bearer ' + token },
    signal:AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const user = await response.json();
  return typeof user.id === 'string' && !user.is_anonymous && user.email_confirmed_at ? user.id : null;
}

async function canReadSharedAccount(authorization: string) {
  const id = await sharedUserId(authorization.slice(7));
  if (!id) return false;
  const [owner] = await db(sharedAccountTable, { select:'user_id', slot:'eq.true' });
  return owner?.user_id === id;
}

async function bindSharedAccount(user_id: string) {
  await db(sharedAccountTable, { on_conflict:'slot' }, 'POST', { user_id }, 'resolution=ignore-duplicates,return=minimal');
  const [owner] = await db(sharedAccountTable, { select:'user_id', slot:'eq.true' });
  return owner?.user_id === user_id ? json({ linked:true }) : json({ error:'Studio Stats est déjà associé à un autre compte.' },409);
}

async function createInvite() {
  await db(statesTable, { username:'eq.' + inviteMarker }, 'DELETE');
  const token = crypto.randomUUID() + crypto.randomUUID();
  await db(statesTable, {}, 'POST', { digest:await stateId('mes-apps:' + token), username:inviteMarker, expires_at:inSeconds(1800) });
  const link = new URL(app);
  link.hash = new URLSearchParams({ association:token }).toString();
  return json({ link:link.href });
}

async function claimInvite(request: Request, authorization: string) {
  const user_id = authorization.startsWith('Bearer ') && await sharedUserId(authorization.slice(7));
  if (!user_id) return json({ error:'Connecte-toi à ton compte Mes Apps.' },403);
  const { invitation } = await request.json();
  if (typeof invitation !== 'string' || !/^[a-f0-9-]{72}$/.test(invitation)) return json({ error:'Lien d’association invalide.' },400);
  const [state] = await db(statesTable, {
    digest:'eq.' + await stateId('mes-apps:' + invitation), username:'eq.' + inviteMarker, expires_at:'gt.' + new Date().toISOString(),
  }, 'DELETE');
  if (!state) return json({ error:'Ce lien a expiré ou a déjà été utilisé.' },410);
  return bindSharedAccount(user_id);
}

async function db(table: string, query: Record<string,string> = {}, method = 'GET', body?: unknown, prefer = 'return=representation') {
  const url = project + '/rest/v1/' + table + '?' + new URLSearchParams(query);
  const response = await fetch(url, {
    method,
    headers:{ apikey:service, Authorization:'Bearer ' + service, 'Content-Type':'application/json', Prefer:prefer },
    body:body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Stockage des relevés indisponible.');
  return response.status === 204 || prefer.includes('return=minimal') ? [] : await response.json();
}

function tokenFields(token: { access_token:string, refresh_token:string, expires_in:number }) {
  return { access_token:token.access_token, refresh_token:token.refresh_token, expires_at:inSeconds(token.expires_in) };
}

async function start(username: string) {
  if (!/^[a-z0-9_][a-z0-9._]{0,23}$/i.test(username) || username.endsWith('.')) return json({ error:'Compte TikTok invalide.' },400);
  const state = crypto.randomUUID() + crypto.randomUUID();
  await db(statesTable, { expires_at:'lt.' + new Date().toISOString() }, 'DELETE');
  await db(statesTable, {}, 'POST', { digest:await stateId(state), username, expires_at:inSeconds(1800) });
  const query = new URLSearchParams({
    client_key:credentials.key, response_type:'code', scope:scopes.join(','), redirect_uri:callback, state,
  });
  return json({ authorize:'https://www.tiktok.com/v2/auth/authorize/?' + query });
}

async function stateId(state: string) {
  return Array.from(await digest(state), byte => byte.toString(16).padStart(2,'0')).join('');
}

async function complete(url: URL) {
  const result = new URL(app);
  result.searchParams.set('tiktok','refuse');
  let step = 'etat';
  try {
    const state = url.searchParams.get('state') || '';
    const code = url.searchParams.get('code');
    const [session] = await db(statesTable, { digest:'eq.' + await stateId(state), expires_at:'gt.' + new Date().toISOString() }, 'DELETE');
    if (!session) {
      result.searchParams.set('tiktok','expire');
      return Response.redirect(result,303);
    }
    if (!code) {
      result.searchParams.set('tiktok',url.searchParams.get('error') === 'access_denied' ? 'refuse' : 'retour');
      return Response.redirect(result,303);
    }
    step = 'jeton';
    const token = await exchange(credentials, { grant_type:'authorization_code', redirect_uri:callback, code });
    const granted = new Set(String(token.scope || url.searchParams.get('scopes') || '').split(',').map(scope => scope.trim()));
    if (!scopes.every(scope => granted.has(scope))) {
      result.searchParams.set('tiktok','droits');
      return Response.redirect(result,303);
    }
    step = 'profil';
    const profile = await getProfile(token.access_token);
    if (profile.username.toLowerCase() !== session.username.toLowerCase()) {
      result.searchParams.set('tiktok','autre-compte');
      return Response.redirect(result,303);
    }
    step = 'stockage';
    const filter = { open_id:'eq.' + profile.open_id };
    const [existing] = await db(accountTable, { ...filter, select:'open_id' });
    const fields = { username:session.username, ...tokenFields(token), last_error:null };
    if (existing) {
      const patched = await db(accountTable, { ...filter, locked_until:'lt.' + new Date().toISOString() }, 'PATCH', fields);
      if (!patched.length) {
        result.searchParams.set('tiktok','en-cours');
        return Response.redirect(result,303);
      }
    } else await db(accountTable, {}, 'POST', { open_id:profile.open_id, ...fields }, 'return=minimal');
    result.searchParams.set('tiktok','ok');
  } catch (error) {
    const category = step === 'jeton' && error instanceof Error ? error.cause : undefined;
    const code = category === 'invalid_client' || category === 'unauthorized_client' ? 'identifiants' :
      category === 'invalid_grant' ? 'expire' : category === 'invalid_scope' ? 'droits' : step;
    console.warn('TikTok authorization step failed', code);
    result.searchParams.set('tiktok',code);
  }
  return Response.redirect(result,303);
}

async function sync(force: boolean) {
  const date = calendar.format(new Date());
  const yesterday = new Date(Date.parse(date) - 86400000).toISOString().slice(0,10);
  const accounts = await db(accountTable, { select:'open_id' });
  let success = 0;
  for (const {open_id} of accounts) {
    const filter = { open_id:'eq.' + open_id };
    if (!force && (await db(snapshotTable, { ...filter, day:'eq.'+date, select:'day' })).length) continue;
    const lease = inSeconds(180);
    const locked = { ...filter, locked_until:'eq.'+lease };
    const [account] = await db(accountTable, { ...filter, locked_until:'lt.' + new Date().toISOString() }, 'PATCH', { locked_until:lease });
    if (!account) continue;
    try {
      let access = account.access_token;
      if (Date.parse(account.expires_at) <= Date.now() + 120000) {
        const next = await exchange(credentials, { grant_type:'refresh_token', refresh_token:account.refresh_token });
        await db(accountTable, locked, 'PATCH', tokenFields(next));
        access = next.access_token;
      }
      const profile = await getProfile(access);
      if (profile.open_id !== open_id) throw new Error('Identifiant TikTok inattendu.');
      const [previous] = await db(snapshotTable, { ...filter, day:'eq.'+yesterday, select:'records' });
      const records = await collect(profile, account.username, access, date, previous?.records || []);
      await db(snapshotTable, { on_conflict:'open_id,day' }, 'POST', { open_id, day:date, records }, 'resolution=merge-duplicates,return=minimal');
      await db(accountTable, locked, 'PATCH', { last_error:null, locked_until:'-infinity' });
      success++;
    } catch (error) {
      const message = error instanceof Error && !('cause' in error) && !['TypeError','SyntaxError'].includes(error.name) ? error.message : 'Relevé TikTok indisponible.';
      await db(accountTable, locked, 'PATCH', { last_error:message, locked_until:'-infinity' });
    }
  }
  return { success };
}

Deno.serve(async request => {
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') return new Response(null,{ status:204, headers:accessHeaders });
  if (!project || !service || !credentials.key || !credentials.secret || secret.length < 32) return json({ error:'Serveur de synchronisation non configuré.' },503);
  if (request.method === 'GET' && url.pathname.endsWith('/callback')) return complete(url);
  const authorization = request.headers.get('Authorization') || '';
  const admin = await equal(authorization, 'Bearer ' + secret);
  const read = request.method === 'GET' && url.pathname.endsWith('/records');
  try {
    if (request.method === 'POST' && url.pathname.endsWith('/sso/claim')) return await claimInvite(request, authorization);
    if (!admin && !(read && (await validDeviceToken(authorization) ||
      authorization.startsWith('Bearer ') && await canReadSharedAccount(authorization)))) {
      return json({ error:'Accès de synchronisation invalide ou expiré.' },401);
    }
    if (request.method === 'POST' && url.pathname.endsWith('/sso/invite')) return await createInvite();
    if (request.method === 'POST' && url.pathname.endsWith('/sso')) {
      const { accessToken } = await request.json();
      const user_id = await sharedUserId(accessToken);
      if (!user_id) return json({ error:'Connecte-toi à ton compte Mes Apps.' },403);
      return await bindSharedAccount(user_id);
    }
    if (request.method === 'POST' && url.pathname.endsWith('/device')) return json(await newDeviceToken());
    if (request.method === 'POST' && url.pathname.endsWith('/connect')) {
      const data = await request.json();
      return await start(typeof data.username === 'string' ? data.username : '');
    }
    if (request.method === 'POST' && url.pathname.endsWith('/run')) return json(await sync(url.searchParams.get('force') === '1'));
    if (read) {
      const since = calendar.format(new Date(Date.now() - 34 * 86400000));
      const [accounts, sets] = await Promise.all([
        db(accountTable, { select:'username,last_error' }),
        db(snapshotTable, { select:'records', day:'gte.' + since, order:'day.asc' }),
      ]);
      return json({ accounts, rows:sets.flatMap((set: { records:unknown[] }) => set.records) });
    }
    return json({ error:'Route inconnue.' },404);
  } catch {
    return json({ error:'Service de synchronisation indisponible.' },502);
  }
});

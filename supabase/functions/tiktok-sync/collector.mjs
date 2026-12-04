const tiktok = 'https://open.tiktokapis.com';
const videoFields = ['id','title','video_description','create_time','view_count','like_count','comment_count','share_count'];
const accountFields = ['open_id','username','follower_count','likes_count','video_count'];

export async function exchange(credentials, parameters, request = fetch) {
  const response = await request(tiktok + '/v2/oauth/token/', {
    method:'POST',
    headers:{ 'Content-Type':'application/x-www-form-urlencoded', 'Cache-Control':'no-cache' },
    body:new URLSearchParams({ client_key:credentials.key, client_secret:credentials.secret, ...parameters }),
  });
  const value = await response.json();
  if (!response.ok || value.error || !value.access_token || !value.refresh_token || !value.expires_in) {
    const category = ['invalid_client','invalid_grant','invalid_scope','invalid_request','access_denied','unauthorized_client'].includes(value.error) ?
      value.error : 'token_error';
    throw new Error(category === 'invalid_grant' ? 'Autorisation TikTok à renouveler.' : 'Échange du jeton TikTok refusé.', { cause:category });
  }
  return value;
}

async function api(path, fields, access, body, request) {
  const url = tiktok + path + '?fields=' + fields.join(',');
  const headers = { Authorization:'Bearer ' + access };
  const options = { headers };
  if (body) {
    options.method = 'POST';
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await request(url, options);
  const value = await response.json();
  if (!response.ok || value.error?.code !== 'ok' || !value.data) throw new Error('Lecture TikTok indisponible ou autorisation à vérifier.');
  return value.data;
}

export async function getProfile(access, request = fetch) {
  const { user } = await api('/v2/user/info/', accountFields, access, null, request);
  if (!user?.open_id || !user.username) throw new Error('TikTok ne renvoie pas le nom du compte. Vérifie la permission user.info.profile.');
  return user;
}

export async function collect(user, name, access, date, previousRows, request = fetch) {
  const previous = new Map(previousRows.map(row => [row.id_video || '', row]));
  const byId = new Map();
  let cursor;
  for (;;) {
    const data = await api('/v2/video/list/', videoFields, access, { max_count:20, cursor }, request);
    for (const video of data.videos || []) {
      if (typeof video.id !== 'string') throw new Error('Identifiant vidéo TikTok manquant.');
      byId.set(video.id, video);
    }
    if (!data.has_more) break;
    if (!Number.isSafeInteger(data.cursor) || (cursor != null && data.cursor >= cursor)) throw new Error('Pagination TikTok interrompue.');
    cursor = data.cursor;
  }
  const metrics = (source, mapping) => Object.fromEntries(Object.entries(mapping).flatMap(([target, key]) =>
    Number.isSafeInteger(source[key]) && source[key] >= 0 ? [[target,source[key]]] : []
  ));
  const difference = (current, older) => Number.isSafeInteger(current) && Number.isSafeInteger(older) && current >= older ?
    { gain24h:current - older } : {};
  const videos = [...byId.values()].map(video => {
    const numbers = metrics(video, { vues:'view_count', jaime:'like_count', commentaires:'comment_count', partages:'share_count' });
    return { type:'video', compte:name, date, id_video:video.id, titre:(video.title?.trim() || video.video_description?.trim() || ('Vidéo ' + video.id)).slice(0,160),
      ...metrics(video, { publie_le:'create_time' }), ...numbers, ...difference(numbers.vues, previous.get(video.id)?.vues) };
  });
  const sum = field => videos.every(video => video[field] != null) ?
    { [field]:videos.reduce((total, video) => total + video[field], 0) } : {};
  const overview = {
    type:'compte', compte:name, date,
    ...metrics(user, { abonnes:'follower_count', jaime:'likes_count', videos:'video_count' }),
    ...sum('vues'), ...sum('partages'),
  };
  Object.assign(overview, difference(overview.vues, previous.get('')?.vues));
  return [overview, ...videos];
}

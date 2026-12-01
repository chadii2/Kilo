// Thin wrapper around fetch for the Kilo API.
export async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (e) {
    const err = new Error('You are offline. Check your connection and try again.');
    err.offline = true;
    throw err;
  }
  let json = null;
  try { json = await res.json(); } catch (e) { /* empty or non-JSON body */ }
  if (!res.ok) {
    const err = new Error((json && json.error) || 'Something went wrong (' + res.status + '). Try again.');
    err.status = res.status;
    // A sleeping free server answers with a gateway error while it wakes up.
    if (res.status === 502 || res.status === 503 || res.status === 504) err.offline = true;
    throw err;
  }
  return json;
}

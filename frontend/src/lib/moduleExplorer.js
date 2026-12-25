export const SEARCH_MODES = [
  { value: 'hybrid', label: 'Hybrid', description: 'Words + meaning' },
  { value: 'keyword', label: 'Keyword', description: 'Exact terminology' },
  { value: 'semantic', label: 'Semantic', description: 'Related meaning' }
];

export class ModuleRequestError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request(api, path, options, fetcher) {
  let response;
  try {
    response = await fetcher(api.replace(/\/+$/, '') + path, options);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ModuleRequestError('Unable to connect to Module Explorer. Check that the local backend is running.', 'NETWORK_ERROR', 0);
  }
  let data;
  try {
    data = await response.json();
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ModuleRequestError('The server did not return a valid response.', 'INVALID_RESPONSE', response.status);
  }
  if (!response.ok) {
    throw new ModuleRequestError(
      typeof data?.error === 'string' ? data.error : 'Unable to retrieve modules.',
      data?.code || 'REQUEST_FAILED', response.status
    );
  }
  return data;
}

function checkItems(data) {
  if (!data || !Array.isArray(data.items) || data.count !== data.items.length ||
    data.items.some(item => !item || typeof item.module_id !== 'string' || typeof item.title !== 'string')) {
    throw new ModuleRequestError('The catalogue response was incomplete.', 'INVALID_RESPONSE', 200);
  }
  return data;
}

export function validateSearch(query, mode, limit) {
  const q = typeof query === 'string' ? query.trim() : '';
  if (!q || Array.from(q).length > 300 || q.includes('\x00')) {
    throw new ModuleRequestError('Enter a search query of 1–300 characters.', 'INVALID_SEARCH', 400);
  }
  if (!SEARCH_MODES.some(item => item.value === mode) || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new ModuleRequestError('Select a valid search mode and result limit.', 'INVALID_SEARCH', 400);
  }
  return { query: q, mode, limit };
}

export async function fetchCatalogue(api, signal, fetcher = fetch) {
  return checkItems(await request(api, '/modules?limit=50', { signal }, fetcher));
}

export async function fetchSearch(api, query, mode, limit, signal, fetcher = fetch) {
  const input = validateSearch(query, mode, limit);
  const data = checkItems(await request(api, '/modules/search', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input), signal
  }, fetcher));
  if (data.mode !== mode) {
    throw new ModuleRequestError('The server returned a different search mode.', 'INVALID_RESPONSE', 200);
  }
  return data;
}

export async function fetchDetail(api, id, signal, fetcher = fetch) {
  const data = await request(api, '/modules/' + encodeURIComponent(id), { signal }, fetcher);
  if (!data || data.module_id !== id || !Array.isArray(data.documents)) {
    throw new ModuleRequestError('The module detail response was incomplete.', 'INVALID_RESPONSE', 200);
  }
  return data;
}

export function filterRankedItems(items, difficulty) {
  return items.map((item, index) => ({ item, rank: index + 1 }))
    .filter(({ item }) => difficulty === 'all' || item.difficulty === difficulty);
}

export function formatScore(value, digits = 4) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'Not matched';
}

export function formatDuration(minutes) {
  if (!Number.isInteger(minutes) || minutes < 0) return 'Duration not specified';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? hours + 'h' + (rest ? ' ' + rest + 'm' : '') : rest + ' min';
}

export function safeSourceUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function sourceLabel(source) {
  return source === 'canvas_mock' ? 'Mock Canvas' : source === 'synthetic' ? 'Synthetic catalogue' : 'Learning catalogue';
}

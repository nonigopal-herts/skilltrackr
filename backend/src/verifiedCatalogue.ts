/** Source-checked learning resources; keep the historical catalogue and feedback IDs. */
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { getClient } from './sql/db';

const distribution: Record<string, number> = {
  Udemy: 35, Coursera: 35, YouTube: 30, freeCodeCamp: 10,
  'Microsoft Learn': 15, AWS: 15, edX: 10,
};
const hosts: Record<string, string> = {
  Udemy: 'www.udemy.com', Coursera: 'www.coursera.org', YouTube: 'www.youtube.com',
  freeCodeCamp: 'www.freecodecamp.org', 'Microsoft Learn': 'learn.microsoft.com',
  AWS: 'docs.aws.amazon.com', edX: 'www.edx.org',
};
type Resource = {
  title: string; provider: string; url: string; source_url: string; source_checked_on: string;
  resource_type: string; skills: string[]; description: string; language: string | null;
  level: string | null; level_basis: string | null; price: string | null;
  access_note: string; access_source_url: string; duration_minutes: number | null;
  duration_hours: number | null; duration_note: string | null; duration_source_url: string | null;
  rating: number | null; num_ratings: number | null;
};

export function validateCatalogue(manifest: any): Resource[] {
  if (manifest.version !== 'skilltrackr-real-catalogue-v1' || manifest.checked_on !== '2026-12-29'
      || !Array.isArray(manifest.entries) || manifest.entries.length !== 150) {
    throw new Error('Unexpected resource catalogue version or count');
  }
  const seen = new Set<string>();
  const counts: Record<string, number> = {};
  for (const row of manifest.entries as Resource[]) {
    const bad = () => { throw new Error('Invalid resource metadata: ' + row?.title); };
    if (!row || !Object.prototype.hasOwnProperty.call(hosts, row.provider)) bad();
    const parsed = new URL(row.url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== hosts[row.provider] || parsed.port ||
        parsed.username || parsed.password || parsed.hash || seen.has(row.url) ||
        row.source_url !== row.url || row.source_checked_on !== manifest.checked_on) bad();
    if (row.provider === 'YouTube' && (parsed.pathname !== '/watch' || !/^[A-Za-z0-9_-]{11}$/.test(parsed.searchParams.get('v') || '') ||
        [...parsed.searchParams.keys()].length !== 1)) bad();
    if (row.provider !== 'YouTube' && parsed.search) bad();
    if (!row.title?.trim() || !row.description?.trim() || !Array.isArray(row.skills) || !row.skills.length ||
        row.skills.some(s => typeof s !== 'string' || !s.trim()) ||
        new Set(row.skills).size !== row.skills.length ||
        !['course','video','curriculum','module','learning_path','tutorial'].includes(row.resource_type) ||
        ![null,'free','paid'].includes(row.price) ||
        ![null,'beginner','intermediate','advanced'].includes(row.level) ||
        !row.access_note?.trim() || !row.access_source_url?.startsWith('https://')) bad();
    if (row.duration_minutes === null) {
      if (row.duration_hours !== null || row.duration_note !== null || row.duration_source_url !== null) bad();
    } else if (!Number.isInteger(row.duration_minutes) || row.duration_minutes <= 0 ||
        row.duration_hours !== Math.ceil(row.duration_minutes / 60) || !row.duration_note ||
        !row.duration_source_url?.startsWith('https://')) bad();
    if (row.rating !== null && (!Number.isFinite(row.rating) || row.rating < 0 || row.rating > 5)) bad();
    if (row.num_ratings !== null && (!Number.isInteger(row.num_ratings) || row.num_ratings < 0)) bad();
    if ((row.rating === null) !== (row.num_ratings === null)) bad();
    seen.add(row.url);
    counts[row.provider] = (counts[row.provider] || 0) + 1;
  }
  for (const [key, count] of Object.entries(distribution)) {
    if (counts[key] !== count) throw new Error('Unexpected provider count: ' + key);
  }
  return manifest.entries;
}

const fingerprint = (r: Resource) => createHash('sha256').update(JSON.stringify(r)).digest('hex');
const embedText = (r: Resource) => `${r.title} ${r.description} Skills: ${r.skills.join(' ')}`;

async function embed(rows: Resource[]): Promise<number[][]> {
  const vectors: number[][] = [];
  const base = process.env.PARSING_URL || 'http://127.0.0.1:8002';
  for (let i = 0; i < rows.length; i += 16) {
    const batch = rows.slice(i, i + 16);
    const res = await fetch(base + '/embed', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({texts: batch.map(embedText)}), signal: AbortSignal.timeout(120_000)
    });
    if (!res.ok) throw new Error('Resource embedding unavailable: HTTP ' + res.status);
    const data = await res.json();
    if (!Array.isArray(data.vectors) || data.vectors.length !== batch.length) throw new Error('Wrong embedding count');
    for (const v of data.vectors) {
      if (!Array.isArray(v) || v.length !== 384 || !v.every(n => typeof n === 'number' && Number.isFinite(n)) ||
          v.every(n => n === 0)) throw new Error('Invalid resource embedding');
      vectors.push(v);
    }
  }
  return vectors;
}

export async function seedVerifiedCatalogue() {
  const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'seeds', 'courses_verified_v1.json'), 'utf8'));
  const rows = validateCatalogue(manifest);
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(8310202)');
    const previous = await client.query(`SELECT c.url, c.catalogue_fingerprint, e.course_id IS NOT NULL AS embedded
      FROM courses c LEFT JOIN course_embeddings e ON e.course_id=c.id WHERE c.catalogue_origin='verified'`);
    const existing = new Map(previous.rows.map(r => [r.url, r]));
    const changed = rows.filter(r => {
      const old = existing.get(r.url);
      return !old || old.catalogue_fingerprint !== fingerprint(r) || !old.embedded;
    });
    // Generate outside public catalogue visibility; any failure rolls back every write.
    const vectors = await embed(changed);
    for (let i = 0; i < changed.length; i++) {
      const r = changed[i];
      const metadata = {
        source_url: r.source_url, resource_type: r.resource_type, source_checked_on: r.source_checked_on,
        level_basis: r.level_basis, skills_basis: 'curated topic tags, not credential verification',
        access_note: r.access_note, access_source_url: r.access_source_url,
        duration_minutes: r.duration_minutes, duration_note: r.duration_note, duration_source_url: r.duration_source_url,
        catalogue_version: manifest.version,
      };
      const {rows: [{id}]} = await client.query(
        `INSERT INTO courses(provider,title,url,price,level,rating,num_ratings,duration_hours,language,description,skills,
            catalogue_origin,catalogue_active,verified_on,catalogue_meta,catalogue_fingerprint)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'verified',false,$12,$13::jsonb,$14)
         ON CONFLICT(url) WHERE catalogue_origin='verified' DO UPDATE SET
           provider=EXCLUDED.provider,title=EXCLUDED.title,price=EXCLUDED.price,level=EXCLUDED.level,
           rating=EXCLUDED.rating,num_ratings=EXCLUDED.num_ratings,duration_hours=EXCLUDED.duration_hours,
           language=EXCLUDED.language,description=EXCLUDED.description,skills=EXCLUDED.skills,
           verified_on=EXCLUDED.verified_on,catalogue_meta=EXCLUDED.catalogue_meta,
           catalogue_fingerprint=EXCLUDED.catalogue_fingerprint,last_synced_at=now()
         RETURNING id`,
        [r.provider,r.title,r.url,r.price,r.level,r.rating,r.num_ratings,r.duration_hours,r.language,
          r.description,r.skills,r.source_checked_on,JSON.stringify(metadata),fingerprint(r)]
      );
      await client.query(`INSERT INTO course_embeddings(course_id,embedding) VALUES($1,$2::vector)
        ON CONFLICT(course_id) DO UPDATE SET embedding=EXCLUDED.embedding`, [id, '[' + vectors[i].join(',') + ']']);
    }
    const urls = rows.map(r => r.url);
    const complete = await client.query(`SELECT count(*)::int AS count FROM courses c
      JOIN course_embeddings e ON e.course_id=c.id WHERE c.catalogue_origin='verified' AND c.url=ANY($1::text[])`, [urls]);
    if (complete.rows[0].count !== rows.length) throw new Error('Incomplete resource embeddings');
    // Activate atomically; never delete historical course rows, vectors or user actions.
    await client.query(`UPDATE courses SET catalogue_active=false WHERE catalogue_active
      AND NOT (catalogue_origin='verified' AND url=ANY($1::text[]))`, [urls]);
    await client.query(`UPDATE courses SET catalogue_active=true WHERE NOT catalogue_active
      AND catalogue_origin='verified' AND url=ANY($1::text[])`, [urls]);
    const counts = await client.query(`SELECT count(*) FILTER (WHERE catalogue_active)::int AS active,
      count(*) FILTER (WHERE catalogue_origin='legacy')::int AS legacy FROM courses`);
    if (counts.rows[0].active !== rows.length) throw new Error('Wrong active catalogue count');
    await client.query('COMMIT');
    console.log(`Source-checked catalogue: ${counts.rows[0].active} active resources; ${changed.length} embeddings generated; ${counts.rows[0].legacy} historical courses retained.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

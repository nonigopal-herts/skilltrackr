/**
 * Seed script: loads skills.csv and courses.csv, inserts into DB,
 * requests embeddings from parsing service and stores in course_embeddings.
 * Includes a small CSV parser that supports quoted fields.
 */
import fs from 'fs';
import path from 'path';
//import fetch from 'node-fetch';
import { query } from './sql/db';
import { seedVerifiedCatalogue } from './verifiedCatalogue';

// Add these helpers near the top of seed.ts
function toFloatOrNull(v: any): number | null {
  const n = parseFloat(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}


function toIntOrNull(v: any): number | null {
  const n = parseInt(String(v ?? '').replace(/,/g, '').trim(), 10);
  return Number.isFinite(n) ? n : null;
}


function parseCSV(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { cur += ch; }
    } else {
      if (ch === '"') { inQuotes = true; }
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (ch === '\r') { /* ignore */ }
      else { cur += ch; }
    }
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.length > 0 && r.some(c => c.trim().length));
}

async function seedSkills() {
  const csvPath = path.join(process.cwd(), 'seeds', 'skills.csv');
  const content = fs.readFileSync(csvPath, 'utf-8');
  const rows = parseCSV(content);
  const header = rows[0];
  const nameIdx = header.indexOf('name');
  const synIdx = header.indexOf('synonyms');
  for (const cols of rows.slice(1)) {
    const name = (cols[nameIdx] || '').trim();
    const synonymsStr = cols[synIdx] || '';
    const synonyms = synonymsStr.split('|').map(s => s.trim()).filter(Boolean);
    if (!name) continue;
    await query(`INSERT INTO skills(name, synonyms) VALUES ($1,$2) ON CONFLICT (name) DO NOTHING`, [name, synonyms]);
  }
  console.log('Checked skill catalogue');
}

async function seedCourses() {
  const count = await query(`SELECT COUNT(*) FROM courses`);
  if (Number(count.rows[0].count) > 0) { console.log('Courses already present'); return; }
  const csvPath = path.join(process.cwd(), 'seeds', 'courses_old.csv');
  const content = fs.readFileSync(csvPath, 'utf-8');
  const rows = parseCSV(content);
  const header = rows[0].map(h => h.trim());
  const idx = (k: string) => header.indexOf(k);
  for (const cols of rows.slice(1)) {
    const skills = (cols[idx('skills')] || '').split('|').map((s: string) => s.trim()).filter(Boolean);
    await query(
      `INSERT INTO courses(
      provider,title,url,price,level,rating,num_ratings,duration_hours,language,description,skills
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        cols[idx('provider')],
        cols[idx('title')],
        cols[idx('url')],
        cols[idx('price')],
        cols[idx('level')],
        toFloatOrNull(cols[idx('rating')]),         // was Number(...)
        toIntOrNull(cols[idx('num_ratings')]),      // was Number(...)
        toIntOrNull(cols[idx('duration_hours')]),   // was Number(...)
        cols[idx('language')] || 'English',
        cols[idx('description')] || cols[idx('title')],
        (cols[idx('skills')] || '')
          .split('|')
          .map((s: string) => s.trim())
          .filter(Boolean),
      ]
    );
  }
  console.log('Seeded courses');
}

async function embedCourses() {
  const r = await query(`SELECT c.id, c.title, c.description, c.skills FROM courses c
    LEFT JOIN course_embeddings e ON e.course_id=c.id
    WHERE e.course_id IS NULL`);
  if (r.rows.length === 0) return console.log('No courses to embed');
  const parsingUrl = process.env.PARSING_URL || 'http://parsing:8001';
  for (let offset = 0; offset < r.rows.length; offset += 16) {
    const batch = r.rows.slice(offset, offset + 16);
    const texts = batch.map((c: any) => `${c.title} ${c.description || ''} Skills: ${(c.skills || []).join(' ')}`);
    const resp = await fetch(`${parsingUrl}/embed`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts }), signal: AbortSignal.timeout(120_000)
    });
    if (!resp.ok) throw new Error('Course embedding unavailable: HTTP ' + resp.status);
    const data = await resp.json();
    if (!Array.isArray(data.vectors) || data.vectors.length !== batch.length)
      throw new Error('Incorrect course embedding count');
    for (let i = 0; i < batch.length; i++) {
      const vec = data.vectors[i];
      if (!Array.isArray(vec) || vec.length !== 384 || !vec.every((v: any) => typeof v === 'number' && Number.isFinite(v)))
        throw new Error('Invalid course vector');
      const vecStr = '[' + vec.join(',') + ']';
      await query(`INSERT INTO course_embeddings(course_id, embedding) VALUES ($1, $2::vector)
        ON CONFLICT (course_id) DO NOTHING`, [batch[i].id, vecStr]);
    }
  }
  console.log('Embedded courses:', r.rows.length);
}

(async () => {
  await seedSkills();
  if (process.env.VERIFIED_CATALOGUE === '1') {
    await seedVerifiedCatalogue();
  } else {
    await seedCourses();
    await embedCourses();
  }
  console.log('Seeding done.');
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});

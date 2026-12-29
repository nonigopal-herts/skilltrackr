/**
 * Seed script: loads skills.csv and the source-checked resource manifest,
 * requests embeddings from the local service and stores in course_embeddings.
 * Includes a small CSV parser that supports quoted fields.
 */
import fs from 'fs';
import path from 'path';
import { query } from './sql/db';
import { seedVerifiedCatalogue } from './verifiedCatalogue';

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

(async () => {
  await seedSkills();
  await seedVerifiedCatalogue();
  console.log('Seeding done.');
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});

/** Read-only local synthetic Canvas staging API. No publication or sync writes. */
export type StageDb = (sql: string, params?: any[]) => Promise<{rows: any[]}>;
export class CanvasStageError extends Error {
  constructor(public status: number, public code: string, message: string) {super(message);}
}
const FIELDS = 'module_id, source_external_id, module_code, title, is_published, course_id, canvas_module_id, course_name, is_present, current_document_count, revision_count';
const scope = 'NOT s.is_published';
export function parseStageSearch(rawQuery: unknown, rawStatus: unknown) {
  const q = rawQuery === undefined ? '' : rawQuery;
  const status = rawStatus === undefined ? 'present' : rawStatus;
  if (typeof q !== 'string' || q.length > 150 || q.includes('\x00') ||
      typeof status !== 'string' || !['present','retired','all'].includes(status)) {
    throw new CanvasStageError(400,'INVALID_CANVAS_FILTER','Use a query of at most 150 characters and a valid staging status.');
  }
  return {query:q.trim(),status};
}
export function createCanvasStage(db: StageDb) {
  async function overview() {
    const {rows} = await db(`SELECT count(DISTINCT course_id) FILTER (WHERE is_present)::integer AS courses,
      count(*) FILTER (WHERE is_present)::integer AS staged_modules,
      count(*) FILTER (WHERE NOT is_present)::integer AS retired_modules,
      COALESCE(sum(current_document_count),0)::integer AS current_documents,
      COALESCE(sum(revision_count),0)::integer AS total_revisions
      FROM canvas_mock_stage s WHERE ${scope}`);
    const runs = await db(`SELECT id AS run_id,content_sha256,source_stats,modules_created,modules_updated,
      modules_retired,documents_created,documents_revised,documents_retired,completed_at
      FROM canvas_mock_sync_runs ORDER BY completed_at DESC,id DESC LIMIT 20`);
    return {source_system:'canvas_mock',publication_policy:'unpublished_staging',summary:rows[0],runs:runs.rows};
  }
  async function list(rawQuery: unknown, rawStatus: unknown) {
    const {query,status}=parseStageSearch(rawQuery,rawStatus);
    const {rows}=await db(`SELECT ${FIELDS} FROM canvas_mock_stage s WHERE ${scope}
      AND ($2::text='all' OR ($2='present' AND s.is_present) OR ($2='retired' AND NOT s.is_present))
      AND ($1::text='' OR strpos(lower(s.title),lower($1))>0 OR strpos(lower(s.module_code),lower($1))>0
        OR strpos(lower(s.course_name),lower($1))>0 OR EXISTS (
          SELECT 1 FROM module_documents d WHERE d.module_id=s.module_id AND (d.is_current OR NOT s.is_present)
          AND (strpos(lower(d.title),lower($1))>0 OR strpos(lower(d.body_text),lower($1))>0)))
      ORDER BY s.course_name,s.module_code,s.module_id LIMIT 50`,[query,status]);
    return {items:rows,limit:50,query,status};
  }
  async function detail(id: unknown) {
    if(typeof id!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      throw new CanvasStageError(400,'INVALID_CANVAS_MODULE_ID','Use a valid staged module identifier.');
    }
    const {rows}=await db(`SELECT s.*, COALESCE((
      SELECT jsonb_agg(to_jsonb(d) ORDER BY d.source_key,d.revision DESC)
      FROM (SELECT id AS document_id,source_key,revision,title,body_text,content_sha256,
            source_url AS source_path,is_current,created_at FROM module_documents
            WHERE module_id=s.module_id ORDER BY source_key,revision DESC LIMIT 100) d
      ),'[]'::jsonb) AS documents
      FROM canvas_mock_stage s WHERE ${scope} AND s.module_id=$1::uuid`,[id]);
    if(!rows.length) throw new CanvasStageError(404,'CANVAS_MODULE_NOT_FOUND','Staged module not found.');
    return rows[0];
  }
  return {overview,list,detail};
}

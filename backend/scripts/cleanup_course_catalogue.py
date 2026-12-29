#!/usr/bin/env python3
"""Explicit, backup-first removal of the retired career resource catalogue."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
HELPER = Path(__file__).with_name("course_catalogue_cleanup.sql").read_text()
COMPOSE = ["docker", "compose", "exec", "-T", "db"]


def compose(command, *, stdin=None, stdout=subprocess.PIPE):
    # Do not print DB connection settings or raw record data.
    return subprocess.run(COMPOSE + command, cwd=ROOT, input=stdin,
                          stdout=stdout, check=True)


def psql(sql, expected=None):
    command = ['sh', '-c',
               'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"',
               'sh']
    if expected is not None:
        command += ['-v', 'expected_state=' + json.dumps(expected, separators=(',', ':'))]
    return json.loads(compose(command, stdin=(HELPER + '\n' + sql).encode()).stdout)


def state():
    return psql('SELECT pg_temp.course_cleanup_state();')


def validate(snapshot, *, clean=False, expected_legacy=255):
    required = {'verified_courses': 150, 'verified_vectors': 150, 'active_courses': 150,
                'active_verified': 150, 'active_legacy': 0, 'other_courses': 0}
    for key, value in required.items():
        if snapshot.get(key) != value:
            raise RuntimeError(f'Unexpected {key}: {snapshot.get(key)} (expected {value})')
    allowed = {0} if clean else {0, expected_legacy}
    if snapshot['legacy_courses'] not in allowed:
        raise RuntimeError(f"Unexpected historic row count: {snapshot['legacy_courses']}; no deletion performed")
    if snapshot['legacy_courses'] == 0 and (snapshot['legacy_vectors'] or snapshot['legacy_actions']):
        raise RuntimeError('Unexpected legacy dependent records')
    if not snapshot.get('preserved'):
        raise RuntimeError('Required protected-record snapshot missing')


def print_counts(snapshot):
    print(f"Active verified resources: {snapshot['active_verified']}; vectors: {snapshot['verified_vectors']}")
    print(f"Inactive legacy courses: {snapshot['legacy_courses']}; vectors: {snapshot['legacy_vectors']}; associated user actions: {snapshot['legacy_actions']}")


def require_stopped_application():
    # Normal launcher uses these local ports; the database itself stays running.
    for port in (4000, 5173):
        with socket.socket() as sock:
            sock.settimeout(1)
            if sock.connect_ex(('127.0.0.1', port)) == 0:
                raise RuntimeError(f'Port {port} is in use. Stop the application before cleanup.')


def sha256_file(file):
    h = hashlib.sha256()
    with file.open('rb') as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def create_backup(before):
    # Backup DB outside the Git checkout, on the persistent workspace mount.
    backup_root = ROOT.parent / '.skilltrackr-backups'
    backup_root.mkdir(mode=0o700, exist_ok=True)
    if backup_root.is_symlink() or not backup_root.is_dir():
        raise RuntimeError('Unsafe backup directory')
    os.chmod(backup_root, 0o700)
    directory = Path(tempfile.mkdtemp(prefix='ST-010-03-', dir=backup_root))
    archive = directory / 'database.dump'
    with archive.open('xb') as handle:
        os.chmod(archive, 0o600)
        compose(['sh', '-c', 'pg_dump -Fc --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
                stdout=handle)
        handle.flush()
        os.fsync(handle.fileno())
    if not archive.stat().st_size:
        raise RuntimeError('Empty backup; no deletion performed')
    # pg_restore listing checks table data inventory. A second pass reads and
    # decodes the full archive to /dev/null, without restoring over the live DB.
    with archive.open('rb') as handle:
        listing = subprocess.run(COMPOSE + ['pg_restore', '--list'], cwd=ROOT,
                                 stdin=handle, stdout=subprocess.PIPE, check=True).stdout
    for table in ('courses', 'course_embeddings', 'user_course_actions', 'users', 'learning_modules'):
        if f' TABLE DATA public {table} '.encode() not in listing:
            raise RuntimeError(f'Backup inventory missing {table}; no deletion performed')
    with archive.open('rb') as handle:
        subprocess.run(COMPOSE + ['pg_restore', '--file=/dev/null'], cwd=ROOT, stdin=handle,
                       stdout=subprocess.DEVNULL, check=True)
    info = {'archive': archive.name, 'sha256': sha256_file(archive),
            'bytes': archive.stat().st_size, 'snapshot': before}
    (directory / 'backup.json').write_text(json.dumps(info, indent=2) + '\n')
    print(f"Verified private backup: {archive}")
    print(f"Backup SHA-256: {info['sha256']}")
    return directory


# psql receives the expected JSON as a bound psql literal. The SQL compares
# the entire preflight snapshot after acquiring locks, and aborts if different.
DELETE_SQL = """
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='120s';
DO $$ BEGIN PERFORM pg_advisory_xact_lock(8310202); END $$;
LOCK TABLE courses, course_embeddings, user_course_actions IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE cleanup_expected ON COMMIT DROP AS SELECT :'expected_state'::jsonb AS state;
CREATE TEMP TABLE cleanup_result (state jsonb) ON COMMIT DROP;
DO $$
DECLARE before_state jsonb; after_state jsonb; expected jsonb; removed bigint;
BEGIN
  SELECT state INTO expected FROM cleanup_expected;
  before_state := pg_temp.course_cleanup_state();
  IF before_state IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'Database changed since backup; cleanup refused';
  END IF;
  IF (before_state->>'legacy_courses')::int <> 255
     OR (before_state->>'active_legacy')::int <> 0
     OR (before_state->>'verified_courses')::int <> 150
     OR (before_state->>'active_verified')::int <> 150
     OR (before_state->>'active_courses')::int <> 150
     OR (before_state->>'verified_vectors')::int <> 150
     OR (before_state->>'other_courses')::int <> 0 THEN
    RAISE EXCEPTION 'Unexpected catalogue; cleanup refused';
  END IF;
  -- Only this explicit subset; foreign keys cascade its vectors and actions.
  DELETE FROM courses WHERE catalogue_origin='legacy' AND NOT catalogue_active;
  GET DIAGNOSTICS removed = ROW_COUNT;
  after_state := pg_temp.course_cleanup_state();
  IF removed <> 255
     OR (after_state->>'legacy_courses')::int <> 0
     OR (after_state->>'legacy_vectors')::int <> 0
     OR (after_state->>'legacy_actions')::int <> 0
     OR (after_state->>'verified_courses')::int <> 150
     OR (after_state->>'active_verified')::int <> 150
     OR (after_state->>'active_courses')::int <> 150
     OR (after_state->>'verified_vectors')::int <> 150
     OR after_state->'preserved' IS DISTINCT FROM before_state->'preserved' THEN
    RAISE EXCEPTION 'Post-delete integrity check failed; rolling back';
  END IF;
  INSERT INTO cleanup_result VALUES (after_state);
END $$;
SELECT state FROM cleanup_result;
COMMIT;
"""


def run(mode, *, allow_legacy_actions=False):
    if mode == 'apply':
        require_stopped_application()
    before = state()
    validate(before, clean=mode == 'verify')
    print_counts(before)
    if mode == 'check':
        print('ST-010-03 preflight: PASS (no changes)')
        return
    if before['legacy_courses'] == 0:
        print('ST-010-03: clean catalogue verified; no legacy data to remove')
        return
    if mode != 'apply':
        raise RuntimeError('Explicit --apply required')
    if before['legacy_actions'] and not allow_legacy_actions:
        raise RuntimeError('Legacy course actions exist. Review their count and use --allow-legacy-actions only if you agree to remove them.')
    directory = create_backup(before)
    # Stop and investigate rather than delete if anything changed during backup.
    after = psql(DELETE_SQL, expected=before)
    validate(after, clean=True)
    if after['preserved'] != before['preserved']:
        raise RuntimeError('Unexpected protected-record difference')
    # The SQL already checked this before COMMIT; independently reread.
    live = state()
    validate(live, clean=True)
    if live != after:
        raise RuntimeError('Database changed after cleanup; inspect before proceeding')
    (directory / 'cleanup-result.json').write_text(json.dumps({
        'removed_courses': before['legacy_courses'], 'removed_vectors': before['legacy_vectors'],
        'removed_legacy_actions': before['legacy_actions'], 'after': live
    }, indent=2) + '\n')
    print_counts(live)
    print('Verified courses, embeddings, current course actions and all other public tables unchanged: PASS')
    print('ST-010-03: backup-first legacy catalogue cleanup passed')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--check', dest='mode', action='store_const', const='check')
    group.add_argument('--apply', dest='mode', action='store_const', const='apply')
    group.add_argument('--verify', dest='mode', action='store_const', const='verify')
    parser.add_argument('--allow-legacy-actions', action='store_true', help='Explicitly permit removing saved/hidden/completed actions linked only to old courses')
    os.umask(0o077)
    args = parser.parse_args()
    try:
        if args.allow_legacy_actions and args.mode != 'apply':
            parser.error('--allow-legacy-actions requires --apply')
        run(args.mode, allow_legacy_actions=args.allow_legacy_actions)
    except (RuntimeError, subprocess.CalledProcessError, OSError, ValueError) as exc:
        parser.exit(1, f'Cleanup stopped: {exc}\n')


if __name__ == '__main__':
    main()

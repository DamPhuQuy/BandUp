#!/usr/bin/env python3
"""Create a read-only SQLite-to-D1/R2 migration package."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Any

TABLES = (
    "users",
    "sessions",
    "refresh_tokens",
    "uploads",
    "stimuli",
    "item_sets",
    "items",
    "practice_sessions",
    "practice_session_items",
    "attempts",
)
MAX_SQL_PART_BYTES = 96 * 1024
UPLOAD_PATH = re.compile(
    r"^uploads/([0-9a-f-]{36})/([0-9a-f-]{36})\.(pdf|docx|png|jpg|jpeg)$",
    re.IGNORECASE,
)
PREVIEW_ID = re.compile(r"^[0-9a-f-]{36}$", re.IGNORECASE)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--uploads-bucket")
    parser.add_argument("--previews-bucket")
    parser.add_argument("--copy-objects", action="store_true")
    parser.add_argument("--apply-d1")
    parser.add_argument("--verify-d1", action="store_true")
    parser.add_argument("--wrangler", default="wrangler")
    return parser.parse_args()


def protect_file(path: Path, content: str) -> None:
    descriptor = os.open(
        path,
        os.O_WRONLY | os.O_CREAT | os.O_EXCL,
        0o600,
    )
    with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as file:
        file.write(content)


def sql_value(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bytes):
        return "X'" + value.hex() + "'"
    if isinstance(value, (int, float)):
        return repr(value)
    return "'" + str(value).replace("'", "''") + "'"


def canonical_value(value: Any) -> Any:
    if isinstance(value, bytes):
        return {"base64": base64.b64encode(value).decode("ascii")}
    return value


def row_digest_update(digest: Any, row: dict[str, Any]) -> None:
    encoded = json.dumps(
        {key: canonical_value(value) for key, value in row.items()},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    digest.update(len(encoded).to_bytes(8, "big"))
    digest.update(encoded)


def validate_source_file(data_dir: Path, relative_path: str) -> Path:
    resolved_root = (data_dir / "uploads").resolve()
    resolved_file = (data_dir / relative_path).resolve()
    try:
        resolved_file.relative_to(resolved_root)
    except ValueError as error:
        raise ValueError(f"upload path escapes uploads directory: {relative_path}") from error
    return resolved_file


def source_key(user_id: str, upload_id: str, extension: str) -> str:
    return f"users/{user_id}/uploads/{upload_id}/source.{extension}"


def checksum_file(path: Path) -> tuple[int, str]:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
            size += len(chunk)
    return size, digest.hexdigest()


def append_statement(
    output_dir: Path,
    statements: list[str],
    state: dict[str, Any],
    statement: str,
) -> None:
    encoded = (statement + "\n").encode("utf-8")
    if len(encoded) > MAX_SQL_PART_BYTES:
        raise ValueError("one exported row exceeds D1's SQL statement-size limit")
    if state["bytes"] + len(encoded) > MAX_SQL_PART_BYTES and statements:
        flush_sql_part(output_dir, statements, state)
    statements.append(statement)
    state["bytes"] += len(encoded)


def flush_sql_part(
    output_dir: Path,
    statements: list[str],
    state: dict[str, Any],
) -> None:
    if not statements:
        return
    part_number = state["part"]
    path = output_dir / f"data-{part_number:04d}.sql"
    protect_file(path, "\n".join(statements) + "\n")
    state["part"] += 1
    state["bytes"] = 0
    statements.clear()


def put_objects(
    wrangler: str,
    objects: list[dict[str, Any]],
    upload_bucket: str,
    preview_bucket: str,
) -> None:
    for entry in objects:
        bucket = upload_bucket if entry["kind"] == "upload" else preview_bucket
        remote_path = f"{bucket}/{entry['key']}"
        subprocess.run(
            [
                wrangler,
                "r2",
                "object",
                "put",
                remote_path,
                "--file",
                entry["local_path"],
                "--remote",
            ],
            check=True,
        )

        with tempfile.TemporaryDirectory(prefix="studywell-r2-verify-") as temp_dir:
            downloaded = Path(temp_dir) / "object"
            subprocess.run(
                [
                    wrangler,
                    "r2",
                    "object",
                    "get",
                    remote_path,
                    "--file",
                    str(downloaded),
                    "--remote",
                ],
                check=True,
            )
            size, checksum = checksum_file(downloaded)

        if size != entry["size_bytes"] or checksum != entry["sha256"]:
            raise RuntimeError(f"R2 checksum mismatch: {entry['key']}")


def apply_sql(
    wrangler: str,
    database_name: str,
    output_dir: Path,
) -> None:
    sql_parts = sorted(output_dir.glob("data-*.sql"))
    if not sql_parts:
        return

    for sql_file in sql_parts:
        subprocess.run(
            [
                wrangler,
                "d1",
                "execute",
                database_name,
                "--remote",
                "--file",
                str(sql_file),
            ],
            check=True,
        )


def verify_d1_export(
    wrangler: str,
    database_name: str,
    expected: dict[str, dict[str, Any]],
) -> None:
    repository_root = Path(__file__).resolve().parents[2]
    migration_files = sorted(
        (repository_root / "backend" / "migrations").glob("*.sql"),
    )

    with tempfile.TemporaryDirectory(prefix="studywell-d1-verify-") as temp_dir:
        dump_path = Path(temp_dir) / "remote-data.sql"
        subprocess.run(
            [
                wrangler,
                "d1",
                "export",
                database_name,
                "--remote",
                "--no-schema",
                "--output",
                str(dump_path),
            ],
            check=True,
        )

        target = sqlite3.connect(":memory:")
        try:
            for migration in migration_files:
                target.executescript(migration.read_text(encoding="utf-8"))
            target.executescript(dump_path.read_text(encoding="utf-8"))

            for table in TABLES:
                columns = [
                    str(row["name"])
                    for row in target.execute(f'PRAGMA table_info("{table}")')
                ]
                order_by = ", ".join(f'"{column}"' for column in columns)
                rows = target.execute(
                    f'SELECT * FROM "{table}" ORDER BY {order_by}',
                )
                digest = hashlib.sha256()
                row_count = 0

                for row in rows:
                    row_digest_update(digest, dict(zip(columns, row)))
                    row_count += 1

                actual = {
                    "row_count": row_count,
                    "rows_sha256": digest.hexdigest(),
                }
                if actual != expected[table]:
                    raise RuntimeError(
                        f"D1 verification mismatch for {table}: "
                        f"expected {expected[table]}, received {actual}",
                    )
        finally:
            target.close()


def main() -> int:
    args = parse_args()
    database_path = args.database.expanduser().resolve(strict=True)
    data_dir = args.data_dir.expanduser().resolve(strict=True)
    output_dir = args.output_dir.expanduser().resolve()

    if args.copy_objects and not (args.uploads_bucket and args.previews_bucket):
        raise ValueError(
            "--copy-objects requires --uploads-bucket and --previews-bucket",
        )
    if args.apply_d1 and not args.copy_objects:
        raise ValueError(
            "copy and verify R2 objects before importing D1 rows that reference them",
        )
    if args.verify_d1 and not args.apply_d1:
        raise ValueError("--verify-d1 requires --apply-d1")

    output_dir.mkdir(parents=True, mode=0o700, exist_ok=False)
    os.chmod(output_dir, 0o700)

    connection = sqlite3.connect(
        f"{database_path.as_uri()}?mode=ro",
        uri=True,
    )
    connection.row_factory = sqlite3.Row
    connection.execute("BEGIN")

    counts: dict[str, dict[str, Any]] = {}
    objects: list[dict[str, Any]] = []
    statements: list[str] = []
    sql_state = {"part": 1, "bytes": 0}

    try:
        for table in TABLES:
            columns = [
                str(row["name"])
                for row in connection.execute(f'PRAGMA table_info("{table}")')
            ]
            if not columns:
                if table == "refresh_tokens":
                    counts[table] = {
                        "row_count": 0,
                        "rows_sha256": hashlib.sha256().hexdigest(),
                    }
                    continue
                raise RuntimeError(f"database is missing table: {table}")

            order_by = ", ".join(f'"{column}"' for column in columns)
            rows = connection.execute(
                f'SELECT * FROM "{table}" ORDER BY {order_by}',
            )
            digest = hashlib.sha256()
            row_count = 0

            for source_row in rows:
                row = dict(source_row)

                if table == "uploads":
                    row = adapt_upload_row(row, data_dir, objects)

                if table == "uploads" and "analysis_attempt_id" not in row:
                    row["analysis_attempt_id"] = ""
                if table == "uploads" and "analysis_lease_until" not in row:
                    row["analysis_lease_until"] = None
                if table == "item_sets" and "source_ref_json" not in row:
                    row["source_ref_json"] = "{}"
                if table == "uploads":
                    row.setdefault("display_title", "")
                    row.setdefault("analysis_method", None)
                    row.setdefault("analysis_version", "")
                    row.setdefault("preview_pending", 0)
                    row.setdefault("error_code", None)

                if (
                    table == "uploads"
                    and row.get("status") in {"queued", "processing"}
                    and not row.get("analysis_attempt_id")
                ):
                    row["analysis_attempt_id"] = str(uuid.uuid4())

                row_digest_update(digest, row)
                row_count += 1
                quoted_columns = ", ".join(
                    f'"{column}"' for column in row
                )
                values = ", ".join(sql_value(value) for value in row.values())
                statement = (
                    f'INSERT INTO "{table}" ({quoted_columns}) '
                    f"VALUES ({values});"
                )
                append_statement(output_dir, statements, sql_state, statement)

            counts[table] = {
                "row_count": row_count,
                "rows_sha256": digest.hexdigest(),
            }

        adapt_pending_previews(data_dir, connection, objects)
        flush_sql_part(output_dir, statements, sql_state)
    finally:
        connection.rollback()
        connection.close()

    objects_path = output_dir / "objects.jsonl"
    protect_file(
        objects_path,
        "".join(json.dumps(entry, ensure_ascii=False) + "\n" for entry in objects),
    )

    if args.copy_objects:
        put_objects(
            args.wrangler,
            objects,
            args.uploads_bucket,
            args.previews_bucket,
        )

    if args.apply_d1:
        apply_sql(args.wrangler, args.apply_d1, output_dir)

    if args.verify_d1:
        verify_d1_export(args.wrangler, args.apply_d1, counts)

    manifest = {
        "source_database": str(database_path),
        "source_data_dir": str(data_dir),
        "table_counts_and_checksums": counts,
        "object_count": len(objects),
        "object_checksums": [
            {
                "kind": entry["kind"],
                "key": entry["key"],
                "size_bytes": entry["size_bytes"],
                "sha256": entry["sha256"],
            }
            for entry in objects
        ],
        "r2_copied_and_verified": bool(args.copy_objects),
        "d1_import_requested": bool(args.apply_d1),
        "d1_export_verified": bool(args.verify_d1),
    }
    protect_file(
        output_dir / "manifest.json",
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
    )

    print(f"Migration package created at {output_dir}")
    print(f"Rows exported: {sum(row['row_count'] for row in counts.values())}")
    print(f"R2 objects listed: {len(objects)}")
    return 0


def adapt_upload_row(
    row: dict[str, Any],
    data_dir: Path,
    objects: list[dict[str, Any]],
) -> dict[str, Any]:
    match = UPLOAD_PATH.fullmatch(str(row["stored_path"]))
    if not match:
        raise ValueError(f"unexpected local upload path: {row['stored_path']}")

    user_id, upload_id, extension = match.groups()
    if user_id != str(row["user_id"]) or upload_id != str(row["id"]):
        raise ValueError(f"upload owner/path mismatch for upload {row['id']}")

    local_path = validate_source_file(data_dir, str(row["stored_path"]))
    size, checksum = checksum_file(local_path)
    if size != int(row["size_bytes"]) or checksum != str(row["sha256"]):
        raise ValueError(f"local upload integrity mismatch for upload {row['id']}")

    key = source_key(user_id, upload_id, extension)
    objects.append({
        "kind": "upload",
        "local_path": str(local_path),
        "key": key,
        "size_bytes": size,
        "sha256": checksum,
    })
    adapted = dict(row)
    adapted["stored_path"] = key
    return adapted


def adapt_pending_previews(
    data_dir: Path,
    connection: sqlite3.Connection,
    objects: list[dict[str, Any]],
) -> None:
    columns = {
        str(row["name"])
        for row in connection.execute('PRAGMA table_info("uploads")')
    }
    if "preview_pending" not in columns:
        return

    rows = connection.execute(
        "SELECT id,user_id FROM uploads WHERE preview_pending=1 ORDER BY id",
    )
    for row in rows:
        user_id = str(row["user_id"])
        upload_id = str(row["id"])
        if not PREVIEW_ID.fullmatch(user_id) or not PREVIEW_ID.fullmatch(upload_id):
            raise ValueError(f"invalid preview owner or upload id: {upload_id}")

        relative_path = Path("previews") / user_id / f"{upload_id}.json"
        local_path = (data_dir / relative_path).resolve()
        try:
            local_path.relative_to((data_dir / "previews").resolve())
        except ValueError as error:
            raise ValueError(f"preview path escapes preview directory: {local_path}") from error

        size, checksum = checksum_file(local_path)
        if size > 8 * 1024 * 1024:
            raise ValueError(f"preview exceeds the application limit: {upload_id}")

        objects.append({
            "kind": "preview",
            "local_path": str(local_path),
            "key": f"users/{user_id}/previews/{upload_id}.json",
            "size_bytes": size,
            "sha256": checksum,
        })


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (
        OSError,
        RuntimeError,
        sqlite3.Error,
        ValueError,
        subprocess.CalledProcessError,
    ) as error:
        print(f"migration export failed: {error}", file=sys.stderr)
        raise SystemExit(1)

"""External & Persistent Media Storage abstraction for TOON TAMASHA.

Supports three zero-lock-in storage backends configured via environment variables:
1. "s3"   - S3-compatible object storage (Cloudflare R2, Backblaze B2, AWS S3) for Render Free/ephemeral containers.
2. "disk" - Render Persistent Disk mounted directory (PERSISTENT_STORAGE_DIR, e.g. /var/data/toon_tamasha).
3. "local"- Local filesystem directory (default dev fallback inside backend/tmp/storage).

Never logs or exposes access keys / secrets in API responses.
"""

from __future__ import annotations

import mimetypes
import os
import re
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_LOCAL_STORAGE_DIR = PROJECT_ROOT / "backend" / "tmp" / "storage"
SAFE_KEY_RE = re.compile(r"^[a-zA-Z0-9._/\-]+$")


class StorageError(ValueError):
    """Raised when storage configuration, key validation, or upload/read fails."""


def normalize_storage_key(key: str) -> str:
    cleaned = str(key or "").strip().lstrip("/")
    if not cleaned or ".." in cleaned or "\\" in cleaned or not SAFE_KEY_RE.match(cleaned):
        raise StorageError("Invalid storage key path.")
    return cleaned


def _guess_mime(key: str) -> str:
    mime, _ = mimetypes.guess_type(key)
    if key.lower().endswith(".wav"):
        return "audio/wav"
    if key.lower().endswith(".webm"):
        return "video/webm"
    return mime or "application/octet-stream"


class StorageService:
    """Unified byte-object persistence adapter across local disk, Render disk, and S3/R2."""

    def get_backend_name(self) -> str:
        raw = os.environ.get("STORAGE_BACKEND", "").strip().lower()
        if raw in ("s3", "r2", "object"):
            return "s3"
        if raw == "disk":
            return "disk"
        if os.environ.get("PERSISTENT_STORAGE_DIR", "").strip() and raw != "local":
            return "disk"
        return "local"

    def is_persistent_configured(self) -> bool:
        return self.get_backend_name() in ("s3", "disk")

    def _get_disk_root(self) -> Path:
        backend = self.get_backend_name()
        if backend == "disk":
            custom = os.environ.get("PERSISTENT_STORAGE_DIR", "").strip() or "/var/data/toon_tamasha"
            return Path(custom).resolve()
        return DEFAULT_LOCAL_STORAGE_DIR.resolve()

    def _build_s3_client(self) -> tuple[Any, str]:
        try:
            import boto3  # type: ignore[import-untyped]
        except ImportError as exc:
            raise StorageError("boto3 is required when STORAGE_BACKEND=s3.") from exc

        bucket = os.environ.get("S3_BUCKET", "").strip()
        access_key = os.environ.get("S3_ACCESS_KEY_ID", "").strip()
        secret_key = os.environ.get("S3_SECRET_ACCESS_KEY", "").strip()
        if not bucket or not access_key or not secret_key:
            raise StorageError("Missing S3_BUCKET, S3_ACCESS_KEY_ID, or S3_SECRET_ACCESS_KEY.")

        endpoint = os.environ.get("S3_ENDPOINT_URL", "").strip() or None
        region = os.environ.get("S3_REGION", "auto").strip() or "auto"
        client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            region_name=region,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
        )
        return client, bucket

    def get_url_for_key(self, key: str) -> str:
        safe_key = normalize_storage_key(key)
        if self.get_backend_name() == "s3":
            pub_base = os.environ.get("S3_PUBLIC_BASE_URL", "").strip().rstrip("/")
            if pub_base:
                return f"{pub_base}/{safe_key}"
        return f"/api/media/{safe_key}"

    def put_bytes(self, key: str, data: bytes, *, content_type: str | None = None) -> dict[str, Any]:
        safe_key = normalize_storage_key(key)
        mime = content_type or _guess_mime(safe_key)
        backend = self.get_backend_name()

        if backend == "s3":
            client, bucket = self._build_s3_client()
            client.put_object(Bucket=bucket, Key=safe_key, Body=data, ContentType=mime)
        else:
            root = self._get_disk_root()
            target = (root / safe_key).resolve()
            if not str(target).startswith(str(root)):
                raise StorageError("Storage path escapes root directory.")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)

        return {
            "key": safe_key,
            "url": self.get_url_for_key(safe_key),
            "storage_backend": backend,
            "content_type": mime,
            "size_bytes": len(data),
        }

    def get_bytes(self, key: str) -> tuple[bytes, str] | None:
        safe_key = normalize_storage_key(key)
        mime = _guess_mime(safe_key)
        backend = self.get_backend_name()

        if backend == "s3":
            client, bucket = self._build_s3_client()
            try:
                obj = client.get_object(Bucket=bucket, Key=safe_key)
                return obj["Body"].read(), obj.get("ContentType") or mime
            except Exception:
                return None

        root = self._get_disk_root()
        target = (root / safe_key).resolve()
        if not target.exists() or not target.is_file() or not str(target).startswith(str(root)):
            return None
        return target.read_bytes(), mime

    def delete_key(self, key: str) -> bool:
        safe_key = normalize_storage_key(key)
        backend = self.get_backend_name()
        if backend == "s3":
            try:
                client, bucket = self._build_s3_client()
                client.delete_object(Bucket=bucket, Key=safe_key)
                return True
            except Exception:
                return False

        root = self._get_disk_root()
        target = (root / safe_key).resolve()
        if target.exists() and target.is_file() and str(target).startswith(str(root)):
            target.unlink(missing_ok=True)
            return True
        return False

    def status_summary(self) -> dict[str, Any]:
        backend = self.get_backend_name()
        return {
            "backend": backend,
            "persistent": self.is_persistent_configured(),
            "s3_configured": bool(
                os.environ.get("S3_BUCKET", "").strip()
                and os.environ.get("S3_ACCESS_KEY_ID", "").strip()
                and os.environ.get("S3_SECRET_ACCESS_KEY", "").strip()
            ),
            "public_cdn_configured": bool(os.environ.get("S3_PUBLIC_BASE_URL", "").strip()),
        }


storage_service = StorageService()

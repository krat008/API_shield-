import re
from pathlib import Path
from typing import Any, Dict

SENSITIVE_HEADER_KEYS = {
    "authorization",
    "cookie",
    "set-cookie",
    "x-api-key",
    "x-auth-token",
    "proxy-authorization",
    "x-csrf-token",
    "x-xsrf-token",
    "password",
    "secret",
    "token",
}


def redact_headers(headers: Dict[str, Any] | None) -> Dict[str, str]:
    """Redact sensitive header values before persistence or API response."""
    if not headers:
        return {}
    redacted: Dict[str, str] = {}
    for k, v in headers.items():
        key_str = str(k)
        lower_key = key_str.lower().strip()
        if any(sensitive in lower_key for sensitive in SENSITIVE_HEADER_KEYS):
            redacted[key_str] = "[REDACTED]"
        else:
            redacted[key_str] = str(v)[:500]
    return redacted


def sanitize_filename(filename: str) -> str:
    """Prevent path traversal and unsafe filenames."""
    base = Path(filename).name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base)
    return cleaned[:120] or "dataset.csv"


def safe_preview(text: str | None, max_len: int = 1000) -> str:
    """Safely truncate text previews without executing anything."""
    if not text:
        return ""
    return text[:max_len]

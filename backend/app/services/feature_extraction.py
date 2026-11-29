import math
import re
from typing import Any, Dict, List
from urllib.parse import unquote

FEATURE_VERSION = "v1.0"

FEATURE_NAMES: List[str] = [
    "method_encoded",
    "endpoint_length",
    "endpoint_depth",
    "query_length",
    "query_param_count",
    "body_length",
    "header_count",
    "request_size",
    "requests_per_minute",
    "failed_auth_count",
    "endpoint_diversity",
    "user_agent_length",
    "sql_indicator_count",
    "xss_indicator_count",
    "path_traversal_indicator_count",
    "cmd_indicator_count",
    "auth_endpoint_indicator",
    "special_char_ratio",
    "encoding_indicator_count",
    "payload_entropy",
]

FEATURE_DESCRIPTIONS: Dict[str, str] = {
    "method_encoded": "Numeric encoding of HTTP method (GET=0 .. OPTIONS=6)",
    "endpoint_length": "Character length of the request endpoint path",
    "endpoint_depth": "Number of slash-delimited segments in endpoint",
    "query_length": "Character length of query string",
    "query_param_count": "Number of query parameters",
    "body_length": "Character length of request body",
    "header_count": "Number of HTTP headers provided",
    "request_size": "Total request byte size estimate",
    "requests_per_minute": "Observed requests per minute from source IP",
    "failed_auth_count": "Recent failed authentication attempts from source",
    "endpoint_diversity": "Count of distinct endpoints accessed by source",
    "user_agent_length": "Character length of User-Agent header",
    "sql_indicator_count": "Count of SQL-like token patterns (non-executing)",
    "xss_indicator_count": "Count of script/HTML injection token patterns",
    "path_traversal_indicator_count": "Count of directory traversal token patterns",
    "cmd_indicator_count": "Count of shell/command separator token patterns",
    "auth_endpoint_indicator": "Binary flag indicating authentication-related endpoint",
    "special_char_ratio": "Proportion of special delimiter characters in input",
    "encoding_indicator_count": "Count of URL/hex/unicode encoded sequences",
    "payload_entropy": "Shannon entropy of query string and body payload",
}

METHOD_MAP = {
    "GET": 0.0,
    "POST": 1.0,
    "PUT": 2.0,
    "PATCH": 3.0,
    "DELETE": 4.0,
    "HEAD": 5.0,
    "OPTIONS": 6.0,
}

SQL_PATTERNS = [
    r"\bunion\s+select\b",
    r"\bselect\b.+\bfrom\b",
    r"\bdrop\s+table\b",
    r"\binsert\s+into\b",
    r"\bdelete\s+from\b",
    r"(?:'|\"|\s)or\s+1\s*=\s*1",
    r"(?:'|\")\s*or\s*(?:'|\")[a-z0-9]+(?:'|\")\s*=\s*(?:'|\")[a-z0-9]+",
    r"--\s*$",
    r"/\*.*\*/",
    r"\binformation_schema\b",
    r"\bsleep\s*\(",
    r"\bbenchmark\s*\(",
    r";\s*shutdown\b",
]

XSS_PATTERNS = [
    r"<\s*script\b",
    r"</\s*script\s*>",
    r"\bonerror\s*=",
    r"\bonload\s*=",
    r"\bonmouseover\s*=",
    r"javascript\s*:",
    r"\balert\s*\(",
    r"\bdocument\.cookie\b",
    r"<\s*svg\b",
    r"<\s*iframe\b",
    r"<\s*img\b[^>]*onerror",
]

PATH_TRAVERSAL_PATTERNS = [
    r"\.\./",
    r"\.\.\\",
    r"%2e%2e",
    r"/etc/passwd",
    r"/etc/shadow",
    r"windows[/\\]win\.ini",
    r"boot\.ini",
    r"\.\.%2f",
    r"\.\.%5c",
]

CMD_PATTERNS = [
    r";\s*(?:cat|ls|id|whoami|uname|pwd|wget|curl|nc|bash|sh)\b",
    r"\|\s*(?:cat|ls|id|whoami|grep|awk|bash|sh)\b",
    r"&&\s*(?:cat|ls|id|whoami|rm|curl|wget)\b",
    r"\$\([^)]+\)",
    r"`[^`]+`",
    r"/bin/(?:sh|bash)",
    r"cmd\.exe",
]

AUTH_ENDPOINT_KEYWORDS = ("/auth", "/login", "/signin", "/token", "/oauth", "/password", "/session")
SPECIAL_CHARS = set("'\"`;<>(){}$|&\\%=")


def shannon_entropy(text: str) -> float:
    if not text:
        return 0.0
    length = len(text)
    counts: Dict[str, int] = {}
    for ch in text:
        counts[ch] = counts.get(ch, 0) + 1
    entropy = 0.0
    for count in counts.values():
        p = count / length
        entropy -= p * math.log2(p)
    return round(entropy, 4)


def _count_matches(patterns: List[str], text: str) -> int:
    total = 0
    for pat in patterns:
        total += len(re.findall(pat, text, flags=re.IGNORECASE))
    return total


def extract_features(
    method: str = "GET",
    endpoint: str = "/",
    query_string: str = "",
    headers: Dict[str, Any] | None = None,
    body: str = "",
    user_agent: str = "",
    request_size: int | None = None,
    requests_per_minute: float = 10.0,
    failed_auth_count: int = 0,
    endpoint_diversity: int = 1,
) -> Dict[str, float]:
    """
    Safely extract numerical ML features from an API request representation.
    Never executes any request strings, queries, or payloads.
    """
    headers = headers or {}
    method_upper = (method or "GET").strip().upper()
    endpoint_str = (endpoint or "/").strip()
    query_str = (query_string or "").strip()
    body_str = body or ""
    ua_str = user_agent or str(headers.get("User-Agent") or headers.get("user-agent") or "")

    # Decode one pass safely for pattern inspection without executing
    decoded_query = unquote(query_str)
    decoded_endpoint = unquote(endpoint_str)
    decoded_body = unquote(body_str)
    combined_raw = f"{endpoint_str} {query_str} {body_str}"
    combined_decoded = f"{decoded_endpoint} {decoded_query} {decoded_body}".lower()

    endpoint_segments = [seg for seg in endpoint_str.split("/") if seg]
    query_params = [p for p in query_str.lstrip("?").split("&") if p] if query_str else []

    computed_size = (
        int(request_size)
        if request_size is not None
        else len(endpoint_str.encode("utf-8", errors="ignore"))
        + len(query_str.encode("utf-8", errors="ignore"))
        + len(body_str.encode("utf-8", errors="ignore"))
        + sum(len(str(k)) + len(str(v)) for k, v in headers.items())
    )

    sql_hits = _count_matches(SQL_PATTERNS, combined_decoded)
    xss_hits = _count_matches(XSS_PATTERNS, combined_decoded)
    traversal_hits = _count_matches(PATH_TRAVERSAL_PATTERNS, combined_raw.lower()) + _count_matches(
        PATH_TRAVERSAL_PATTERNS, combined_decoded
    )
    # Deduplicate overlapping raw vs decoded traversal hits gently by capping to max or half-sum
    traversal_hits = max(
        _count_matches(PATH_TRAVERSAL_PATTERNS, combined_raw.lower()),
        _count_matches(PATH_TRAVERSAL_PATTERNS, combined_decoded),
    )
    cmd_hits = _count_matches(CMD_PATTERNS, combined_decoded)

    auth_flag = 1.0 if any(kw in endpoint_str.lower() for kw in AUTH_ENDPOINT_KEYWORDS) else 0.0

    inspected_payload = f"{endpoint_str}{query_str}{body_str}"
    special_count = sum(1 for ch in inspected_payload if ch in SPECIAL_CHARS)
    special_ratio = round(special_count / max(len(inspected_payload), 1), 4)

    encoding_hits = len(re.findall(r"(?:%[0-9a-fA-F]{2}|\\x[0-9a-fA-F]{2}|\\u[0-9a-fA-F]{4})", combined_raw))
    entropy = shannon_entropy(f"{query_str}{body_str}")

    return {
        "method_encoded": METHOD_MAP.get(method_upper, 0.0),
        "endpoint_length": float(len(endpoint_str)),
        "endpoint_depth": float(len(endpoint_segments)),
        "query_length": float(len(query_str)),
        "query_param_count": float(len(query_params)),
        "body_length": float(len(body_str)),
        "header_count": float(len(headers)),
        "request_size": float(max(computed_size, 0)),
        "requests_per_minute": float(max(requests_per_minute, 0.0)),
        "failed_auth_count": float(max(failed_auth_count, 0)),
        "endpoint_diversity": float(max(endpoint_diversity, 1)),
        "user_agent_length": float(len(ua_str)),
        "sql_indicator_count": float(sql_hits),
        "xss_indicator_count": float(xss_hits),
        "path_traversal_indicator_count": float(traversal_hits),
        "cmd_indicator_count": float(cmd_hits),
        "auth_endpoint_indicator": auth_flag,
        "special_char_ratio": float(special_ratio),
        "encoding_indicator_count": float(encoding_hits),
        "payload_entropy": float(entropy),
    }


def features_dict_to_vector(features: Dict[str, float]) -> List[float]:
    return [float(features.get(name, 0.0)) for name in FEATURE_NAMES]

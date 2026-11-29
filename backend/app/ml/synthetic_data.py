import csv
from pathlib import Path
from typing import Dict, List, Tuple
import numpy as np

from app.services.feature_extraction import FEATURE_NAMES, extract_features

THREAT_CLASSES: List[str] = [
    "Normal",
    "SQL Injection",
    "XSS",
    "Path Traversal",
    "Command Injection",
    "Suspicious Authentication",
    "Other Suspicious Activity",
]

NORMAL_ENDPOINTS = [
    "/api/v1/users/profile",
    "/api/v1/products",
    "/api/v1/orders",
    "/api/v1/orders/history",
    "/api/v1/catalog/search",
    "/api/v1/health",
    "/api/v1/notifications",
    "/api/v1/dashboard/summary",
    "/api/v1/auth/session",
]

AUTH_ENDPOINTS = [
    "/api/v1/auth/login",
    "/api/v1/auth/token",
    "/api/v1/oauth/authorize",
    "/api/v1/auth/password-reset",
]

USER_AGENTS = [
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/126.0",
    "APIShield-DemoClient/1.0",
    "curl/8.4.0",
    "python-httpx/0.27.0",
]


def generate_synthetic_dataset(
    output_path: Path,
    n_samples: int = 1800,
    seed: int = 42,
) -> Tuple[Path, Dict[str, int]]:
    """
    Generate a reproducible synthetic API traffic dataset for demonstration training.
    Includes normal traffic, multiple threat categories, and realistic feature noise.
    This dataset is synthetic and does not represent validated real-world production traffic.
    """
    rng = np.random.default_rng(seed)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # Realistic class balance with normal majority (~55%) and 6 threat categories
    class_weights = {
        "Normal": 0.52,
        "SQL Injection": 0.10,
        "XSS": 0.09,
        "Path Traversal": 0.08,
        "Command Injection": 0.07,
        "Suspicious Authentication": 0.08,
        "Other Suspicious Activity": 0.06,
    }

    counts = {cls: int(round(n_samples * w)) for cls, w in class_weights.items()}
    diff = n_samples - sum(counts.values())
    counts["Normal"] += diff

    rows: List[Dict[str, object]] = []

    for label, count in counts.items():
        for _ in range(count):
            sample = _synthesize_request_for_class(label, rng)
            features = extract_features(**sample["extract_kwargs"])
            # Add small realistic numerical noise to continuous behavioral metrics
            features["requests_per_minute"] = round(max(0.5, features["requests_per_minute"] + float(rng.normal(0, 1.5))), 2)
            row: Dict[str, object] = {name: features[name] for name in FEATURE_NAMES}
            row["label"] = label
            row["synthetic"] = True
            rows.append(row)

    # Shuffle reproducibly
    indices = rng.permutation(len(rows))
    shuffled_rows = [rows[int(i)] for i in indices]

    fieldnames = FEATURE_NAMES + ["label", "synthetic"]
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(shuffled_rows)

    return output_path, counts


def _synthesize_request_for_class(label: str, rng: np.random.Generator) -> Dict[str, object]:
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "User-Agent": str(rng.choice(USER_AGENTS[:3])),
    }
    if rng.random() < 0.4:
        headers["X-Request-ID"] = f"req-{int(rng.integers(1000, 99999))}"

    if label == "Normal":
        method = str(rng.choice(["GET", "GET", "GET", "POST", "PUT"], p=[0.45, 0.15, 0.10, 0.22, 0.08]))
        endpoint = str(rng.choice(NORMAL_ENDPOINTS))
        query = str(rng.choice(["", "page=1&limit=20", "category=electronics&sort=asc", "status=active", "q=wireless+mouse"]))
        # Include occasional benign special characters (noise)
        if rng.random() < 0.06:
            query = "q=O'Reilly+Books&filter=1"
        body = '{"item_id": 42, "quantity": 2}' if method in ("POST", "PUT") else ""
        rpm = float(rng.uniform(2, 42))
        failed_auth = int(rng.choice([0, 0, 0, 1], p=[0.88, 0.05, 0.04, 0.03]))
        diversity = int(rng.integers(1, 7))
        ua = headers["User-Agent"]

    elif label == "SQL Injection":
        method = str(rng.choice(["GET", "POST"]))
        endpoint = str(rng.choice(["/api/v1/products", "/api/v1/users", "/api/v1/orders/search", "/api/v1/auth/login"]))
        sqli_queries = [
            "id=1' OR '1'='1",
            "q=test' UNION SELECT username,password FROM users--",
            "order_id=10; DROP TABLE sessions--",
            "user=admin' AND SLEEP(5)--",
            "filter=1 OR 1=1 UNION SELECT table_name FROM information_schema.tables",
        ]
        if method == "GET":
            query = str(rng.choice(sqli_queries))
            body = ""
        else:
            query = "source=web"
            body = f'{{"query": "{rng.choice(sqli_queries)}"}}'
        rpm = float(rng.uniform(10, 85))
        failed_auth = int(rng.integers(0, 3))
        diversity = int(rng.integers(2, 10))
        ua = str(rng.choice(USER_AGENTS))

    elif label == "XSS":
        method = str(rng.choice(["GET", "POST", "PUT"]))
        endpoint = str(rng.choice(["/api/v1/comments", "/api/v1/profile/bio", "/api/v1/catalog/search", "/api/v1/feedback"]))
        xss_payloads = [
            "<script>alert(1)</script>",
            "<img src=x onerror=alert(document.cookie)>",
            "<svg onload=alert('xss')>",
            "javascript:alert(1)",
            "<iframe src='javascript:alert(1)'></iframe>",
        ]
        chosen = str(rng.choice(xss_payloads))
        if method == "GET":
            query = f"q={chosen}"
            body = ""
        else:
            query = ""
            body = f'{{"comment": "{chosen}"}}'
        rpm = float(rng.uniform(8, 65))
        failed_auth = 0
        diversity = int(rng.integers(1, 8))
        ua = str(rng.choice(USER_AGENTS))

    elif label == "Path Traversal":
        method = "GET"
        traversal_paths = [
            "/api/v1/files/../../../../etc/passwd",
            "/api/v1/download?file=../../../etc/shadow",
            "/api/v1/assets/%2e%2e/%2e%2e/etc/passwd",
            "/api/v1/templates/..\\..\\windows\\win.ini",
            "/api/v1/export?path=../../../../boot.ini",
        ]
        chosen = str(rng.choice(traversal_paths))
        if "?" in chosen:
            endpoint, query = chosen.split("?", 1)
        else:
            endpoint, query = chosen, ""
        body = ""
        rpm = float(rng.uniform(12, 75))
        failed_auth = 0
        diversity = int(rng.integers(3, 14))
        ua = str(rng.choice(USER_AGENTS[2:]))

    elif label == "Command Injection":
        method = str(rng.choice(["POST", "GET"]))
        endpoint = str(rng.choice(["/api/v1/diagnostics/ping", "/api/v1/tools/convert", "/api/v1/webhooks/test"]))
        cmd_payloads = [
            "127.0.0.1; cat /etc/passwd",
            "host=localhost && whoami",
            "report.pdf | ls -la /var/www",
            "$(cat /etc/passwd)",
            "`uname -a`",
        ]
        chosen = str(rng.choice(cmd_payloads))
        if method == "GET":
            query = f"target={chosen}"
            body = ""
        else:
            query = ""
            body = f'{{"target": "{chosen}"}}'
        rpm = float(rng.uniform(5, 55))
        failed_auth = int(rng.integers(0, 2))
        diversity = int(rng.integers(1, 7))
        ua = str(rng.choice(USER_AGENTS[2:]))

    elif label == "Suspicious Authentication":
        method = "POST"
        endpoint = str(rng.choice(AUTH_ENDPOINTS))
        query = ""
        body = '{"username": "admin", "password": "attempted_credential"}'
        rpm = float(rng.uniform(45, 220))
        failed_auth = int(rng.integers(5, 45))
        diversity = int(rng.integers(1, 4))
        ua = str(rng.choice(["python-httpx/0.27.0", "curl/8.4.0", "Go-http-client/1.1"]))

    else:  # Other Suspicious Activity (scraping, scanning, oversized requests, rate abuse)
        method = str(rng.choice(["GET", "POST", "DELETE", "OPTIONS"]))
        endpoint = str(rng.choice(["/api/v1/admin/users", "/api/v1/internal/config", "/api/v1/export/all", "/api/v1/keys"]))
        query = "limit=10000&include=all&format=raw&offset=0&debug=true&token_check=1"
        body = ("X" * int(rng.integers(1500, 5000))) if method == "POST" else ""
        rpm = float(rng.uniform(95, 360))
        failed_auth = int(rng.integers(1, 6))
        diversity = int(rng.integers(14, 48))
        ua = str(rng.choice(["masscan-probe/0.1", "python-requests/2.31", ""] ))

    return {
        "extract_kwargs": {
            "method": method,
            "endpoint": endpoint,
            "query_string": query,
            "headers": headers,
            "body": body,
            "user_agent": ua,
            "requests_per_minute": rpm,
            "failed_auth_count": failed_auth,
            "endpoint_diversity": diversity,
        }
    }

from app.services.feature_extraction import FEATURE_NAMES, extract_features


def test_feature_extraction_safe_and_complete():
    feats = extract_features(
        method="GET",
        endpoint="/api/v1/products",
        query_string="id=1' UNION SELECT username,password FROM users--",
        headers={"User-Agent": "pytest-client", "Authorization": "Bearer secret"},
        requests_per_minute=25.0,
        failed_auth_count=0,
        endpoint_diversity=2,
    )
    for fname in FEATURE_NAMES:
        assert fname in feats
    assert feats["sql_indicator_count"] >= 1.0
    assert feats["query_length"] > 0


def test_analyze_normal_request_and_persistence(client):
    payload = {
        "method": "GET",
        "endpoint": "/api/v1/users/profile",
        "query_string": "tab=overview",
        "headers": {"Accept": "application/json", "Authorization": "Bearer super-secret-token"},
        "body": "",
        "source_ip": "10.0.0.15",
        "requests_per_minute": 12.0,
        "failed_auth_count": 0,
        "endpoint_diversity": 2,
        "user_agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X)",
    }
    res = client.post("/api/analyze", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["classification"] == "Normal"
    assert data["risk_score"] < 30.0
    assert data["severity"] == "LOW"
    assert data["alert_created"] is False

    # Verify persistence and header redaction
    detail_res = client.get(f"/api/requests/{data['request_id']}")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["request_headers_json"]["Authorization"] == "[REDACTED]"


def test_analyze_suspicious_sqli_and_xss_and_traversal(client):
    sqli = client.post(
        "/api/analyze",
        json={
            "method": "GET",
            "endpoint": "/api/v1/products/search",
            "query_string": "id=1' OR '1'='1 UNION SELECT password FROM users--",
            "source_ip": "203.0.113.99",
            "requests_per_minute": 65.0,
            "failed_auth_count": 1,
            "endpoint_diversity": 6,
            "user_agent": "sqlmap/1.7",
        },
    )
    assert sqli.status_code == 200
    sqli_data = sqli.json()
    assert sqli_data["classification"] == "SQL Injection"
    assert sqli_data["risk_score"] >= 50.0
    assert sqli_data["severity"] in {"HIGH", "CRITICAL"}
    assert len(sqli_data["rule_hits"]) >= 1
    assert sqli_data["alert_created"] is True

    xss = client.post(
        "/api/analyze",
        json={
            "method": "POST",
            "endpoint": "/api/v1/comments",
            "body": '{"comment": "<script>alert(document.cookie)</script>"}',
            "source_ip": "198.51.100.44",
            "requests_per_minute": 40.0,
            "endpoint_diversity": 3,
        },
    )
    assert xss.status_code == 200
    assert xss.json()["classification"] == "XSS"
    assert xss.json()["risk_score"] >= 45.0

    traversal = client.post(
        "/api/analyze",
        json={
            "method": "GET",
            "endpoint": "/api/v1/files/../../../../etc/passwd",
            "source_ip": "198.51.100.45",
            "requests_per_minute": 35.0,
            "endpoint_diversity": 8,
        },
    )
    assert traversal.status_code == 200
    assert traversal.json()["classification"] == "Path Traversal"
    assert traversal.json()["risk_score"] >= 45.0


def test_behavioral_anomaly_detection(client):
    res = client.post(
        "/api/analyze",
        json={
            "method": "GET",
            "endpoint": "/api/v1/catalog/export",
            "query_string": "limit=10000&offset=0",
            "source_ip": "192.0.2.88",
            "requests_per_minute": 340.0,
            "failed_auth_count": 4,
            "endpoint_diversity": 42,
            "user_agent": "Go-http-client/1.1",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["anomaly_detected"] is True
    assert data["anomaly_score"] >= 0.5
    assert data["risk_score"] >= 45.0


def test_request_filtering_pagination_export_and_feedback(client):
    res = client.get("/api/requests?page=1&page_size=10&severity=HIGH")
    assert res.status_code == 200
    body = res.json()
    assert body["page"] == 1
    assert body["page_size"] == 10
    assert isinstance(body["items"], list)

    csv_res = client.get("/api/requests/export")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "event_uuid" in csv_res.text

    # Submit feedback on latest request
    all_res = client.get("/api/requests?page=1&page_size=1").json()
    req_id = all_res["items"][0]["id"]
    fb_res = client.post(
        "/api/feedback",
        json={
            "request_event_id": req_id,
            "feedback_type": "CONFIRMED_THREAT",
            "analyst_comment": "Verified during pytest integration check.",
        },
    )
    assert fb_res.status_code == 200
    assert fb_res.json()["feedback_type"] == "CONFIRMED_THREAT"

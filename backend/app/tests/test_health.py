def test_health_endpoint(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["database_status"] == "healthy"
    assert data["ml_model_status"] == "ready"
    assert data["synthetic_trained"] is True


def test_readiness_and_liveness(client):
    r1 = client.get("/api/health/ready")
    assert r1.status_code == 200
    assert r1.json()["ready"] is True

    r2 = client.get("/api/health/live")
    assert r2.status_code == 200
    assert r2.json()["live"] is True

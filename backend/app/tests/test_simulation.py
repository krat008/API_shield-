def test_simulation_batch_start_stop_and_clear(client):
    gen_res = client.post(
        "/api/simulation/generate",
        json={"profile": "one_per_category", "count": 9, "attack_percentage": 50.0},
    )
    assert gen_res.status_code == 200
    assert gen_res.json()["generated_count"] == 9
    assert gen_res.json()["simulation_flag"] is True

    # Start and stop async simulation
    start_res = client.post(
        "/api/simulation/start",
        json={"profile": "mixed", "rate_per_second": 2.0, "attack_percentage": 25.0, "duration_seconds": 10},
    )
    assert start_res.status_code == 200
    assert start_res.json()["active"] is True

    stop_res = client.post("/api/simulation/stop")
    assert stop_res.status_code == 200
    assert stop_res.json()["active"] is False

    # Dashboard & Monitoring endpoints should reflect real data
    dash = client.get("/api/dashboard/overview?window=24h")
    assert dash.status_code == 200
    assert dash.json()["metrics"]["total_requests"] >= 9

    mon = client.get("/api/monitoring/overview")
    assert mon.status_code == 200
    assert mon.json()["database_healthy"] is True

    drift = client.get("/api/monitoring/drift")
    assert drift.status_code == 200
    assert "status" in drift.json()

    prom = client.get("/api/monitoring/metrics")
    assert prom.status_code == 200
    assert "apishield_requests_total" in prom.text

    # Clear simulated events and verify datasets/models are preserved
    clear_res = client.delete("/api/simulation/events")
    assert clear_res.status_code == 200
    assert clear_res.json()["deleted_events"] >= 9
    assert len(client.get("/api/datasets").json()) >= 1
    assert len(client.get("/api/models").json()) >= 2


def test_settings_update_and_reset(client):
    patch_res = client.patch(
        "/api/settings",
        json={"risk_weights": {"classifier": 0.5, "anomaly": 0.3, "rules": 0.2}},
    )
    assert patch_res.status_code == 200
    assert abs(patch_res.json()["risk_weights"]["classifier"] - 0.5) < 0.01

    reset_res = client.post("/api/settings/reset")
    assert reset_res.status_code == 200
    assert abs(reset_res.json()["risk_weights"]["classifier"] - 0.45) < 0.01

def test_alerts_listing_filtering_and_status_update(client):
    # Ensure at least one alert exists via suspicious request
    analysis_res = client.post(
        "/api/analyze",
        json={
            "method": "POST",
            "endpoint": "/api/v1/diagnostics/ping",
            "body": '{"target": "127.0.0.1; cat /etc/passwd && whoami"}',
            "source_ip": "198.51.100.200",
            "requests_per_minute": 55.0,
            "endpoint_diversity": 5,
        },
    ).json()
    assert analysis_res["alert_created"] is True
    alert_id = analysis_res["alert_id"]

    list_res = client.get("/api/alerts?page=1&page_size=25")
    assert list_res.status_code == 200
    assert list_res.json()["total"] >= 1

    # Update alert status
    patch_res = client.patch(
        f"/api/alerts/{alert_id}",
        json={
            "status": "INVESTIGATING",
            "assigned_to": "analyst_demo",
            "notes": "Investigating command injection pattern.",
        },
    )
    assert patch_res.status_code == 200
    updated = patch_res.json()
    assert updated["status"] == "INVESTIGATING"
    assert updated["assigned_to"] == "analyst_demo"

    # Resolve
    res2 = client.patch(f"/api/alerts/{alert_id}", json={"status": "RESOLVED"})
    assert res2.status_code == 200
    assert res2.json()["resolved_at"] is not None

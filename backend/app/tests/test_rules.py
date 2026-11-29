def test_rules_crud_and_toggling(client):
    res = client.get("/api/rules")
    assert res.status_code == 200
    rules = res.json()
    assert len(rules) >= 5

    # Create a custom rule
    create_res = client.post(
        "/api/rules",
        json={
            "name": "Test Custom Burst Rule",
            "category": "Rate Anomaly",
            "description": "Triggers on >500 rpm",
            "severity": "HIGH",
            "enabled": True,
            "score_contribution": 35.0,
            "configuration_json": {
                "type": "feature_threshold",
                "field": "requests_per_minute",
                "operator": ">=",
                "threshold": 500,
            },
        },
    )
    assert create_res.status_code == 200
    rule_id = create_res.json()["id"]

    # Disable it
    patch_res = client.patch(f"/api/rules/{rule_id}", json={"enabled": False})
    assert patch_res.status_code == 200
    assert patch_res.json()["enabled"] is False

    # Delete it
    del_res = client.delete(f"/api/rules/{rule_id}")
    assert del_res.status_code == 200

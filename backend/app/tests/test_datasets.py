def test_dataset_upload_preview_prepare_and_model_training(client):
    # Invalid file extension
    bad = client.post(
        "/api/datasets/upload",
        files={"file": ("malware.exe", b"not a csv", "application/octet-stream")},
        data={"name": "Bad Upload"},
    )
    assert bad.status_code == 400

    # Valid CSV upload using raw-request adapter schema
    csv_content = (
        "method,endpoint,query_string,body,requests_per_minute,failed_auth_count,endpoint_diversity,label\n"
        + "\n".join(
            [
                "GET,/api/v1/users,page=1,,10,0,2,Normal" for _ in range(15)
            ]
            + [
                "GET,/api/v1/products,id=1' OR '1'='1,,45,1,4,SQL Injection" for _ in range(10)
            ]
            + [
                "POST,/api/v1/comments,,<script>alert(1)</script>,30,0,3,XSS" for _ in range(10)
            ]
        )
    ).encode("utf-8")

    up = client.post(
        "/api/datasets/upload",
        files={"file": ("custom_api.csv", csv_content, "text/csv")},
        data={"name": "Custom Uploaded CSV", "description": "Unit test upload"},
    )
    assert up.status_code == 200
    ds = up.json()
    assert ds["row_count"] == 35
    assert ds["synthetic_flag"] is False
    ds_id = ds["id"]

    # Preview
    prev = client.get(f"/api/datasets/{ds_id}/preview")
    assert prev.status_code == 200
    assert prev.json()["preview_count"] == 35

    # Prepare
    prep = client.post(
        f"/api/datasets/{ds_id}/prepare",
        json={"label_column": "label", "drop_duplicates": False, "missing_strategy": "zero"},
    )
    assert prep.status_code == 200
    assert prep.json()["status"] == "READY"

    # Train RandomForest synchronously on synthetic demo dataset (larger sample size)
    all_ds = client.get("/api/datasets").json()
    synth_ds = [d for d in all_ds if d["synthetic_flag"]][0]

    train_res = client.post(
        "/api/models/train?sync=true",
        json={
            "model_type": "random_forest",
            "dataset_id": synth_ds["id"],
            "experiment_name": "pytest-exp",
            "parameters": {"n_estimators": 40, "max_depth": 8, "test_size": 0.2, "random_state": 42},
            "notes": "Pytest training run",
        },
    )
    assert train_res.status_code == 200
    run_data = train_res.json()
    assert run_data["status"] == "COMPLETED"
    assert run_data["metrics"]["accuracy"] > 0.7

    # Activate newly trained model
    models = client.get("/api/models").json()
    matching = [m for m in models if m["training_run_id"] == run_data["id"]][0]
    act_res = client.post(f"/api/models/{matching['id']}/activate")
    assert act_res.status_code == 200
    assert act_res.json()["is_active"] is True

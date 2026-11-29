# APIShield Datasets Guide

## Synthetic Demonstration Dataset
On first startup, APIShield generates a reproducible 1,800-row synthetic CSV dataset (`seed=42`) in `data/demo/`.
- All rows are labeled `synthetic=True`.
- Synthetic datasets are useful for demonstrating pipeline training, evaluation, and simulation, **not** for claiming real-world production detection accuracy.

## Uploading Custom Datasets
You can upload `.csv` files up to `10 MB` on the **Datasets** page (`/datasets`).
APIShield supports two CSV schemas automatically:
1. **Pre-extracted Feature CSVs:** Containing the 20 APIShield numeric features plus a `label` column.
2. **Raw Request CSVs (Schema Adapter):** Containing at minimum `method` and `endpoint` (and optionally `query_string`, `body`, `user_agent`, `requests_per_minute`, `failed_auth_count`, `endpoint_diversity`, `label`). The preparation pipeline safely runs `extract_features()` across rows without executing any payload.

## Compatible Public Research Datasets
External datasets are **not** bundled or automatically downloaded by APIShield. If desired for academic evaluation, you can download datasets manually and adapt them to CSV:
- **CSIC 2010 HTTP Dataset** (normal and anomalous HTTP requests for e-commerce web applications)
- **CICIDS / Web Attack Subsets** (after extracting HTTP method, URI, query, and rate features into CSV)

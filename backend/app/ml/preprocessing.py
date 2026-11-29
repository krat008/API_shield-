from pathlib import Path
from typing import Dict, List, Optional, Tuple
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from app.services.feature_extraction import FEATURE_NAMES, extract_features


DEFAULT_LABEL_COLUMN = "label"


def load_csv_dataframe(file_path: Path, max_rows: Optional[int] = None) -> pd.DataFrame:
    """Safely load a CSV file into a pandas DataFrame without executing anything."""
    return pd.read_csv(
        file_path,
        nrows=max_rows,
        low_memory=False,
        on_bad_lines="skip",
    )


def build_feature_matrix_from_df(
    df: pd.DataFrame,
    feature_columns: Optional[List[str]] = None,
    label_column: Optional[str] = DEFAULT_LABEL_COLUMN,
    label_mapping: Optional[Dict[str, str]] = None,
    missing_strategy: str = "zero",
    drop_duplicates: bool = True,
) -> Tuple[np.ndarray, Optional[np.ndarray], List[str]]:
    """
    Prepare numerical feature matrix X and optional target labels y from a DataFrame.
    Supports standard APIShield feature columns or raw request columns via adapter.
    """
    work_df = df.copy()
    if drop_duplicates:
        work_df = work_df.drop_duplicates().reset_index(drop=True)

    # Check if dataset has raw HTTP request columns instead of pre-extracted features
    has_apishield_features = all(col in work_df.columns for col in FEATURE_NAMES)
    if feature_columns:
        selected_cols = [c for c in feature_columns if c in work_df.columns]
    elif has_apishield_features:
        selected_cols = list(FEATURE_NAMES)
    elif {"method", "endpoint"}.issubset(set(c.lower() for c in work_df.columns)):
        # Adapter: extract APIShield features from raw CSV columns safely
        col_map = {c.lower(): c for c in work_df.columns}
        extracted_rows: List[Dict[str, float]] = []
        for _, row in work_df.iterrows():
            feats = extract_features(
                method=str(row.get(col_map.get("method", "method"), "GET") or "GET"),
                endpoint=str(row.get(col_map.get("endpoint", "endpoint"), "/") or "/"),
                query_string=str(row.get(col_map.get("query_string", ""), "") or ""),
                body=str(row.get(col_map.get("body", ""), "") or ""),
                user_agent=str(row.get(col_map.get("user_agent", ""), "") or ""),
                requests_per_minute=float(row.get(col_map.get("requests_per_minute", ""), 10.0) or 10.0),
                failed_auth_count=int(row.get(col_map.get("failed_auth_count", ""), 0) or 0),
                endpoint_diversity=int(row.get(col_map.get("endpoint_diversity", ""), 1) or 1),
            )
            extracted_rows.append(feats)
        feat_df = pd.DataFrame(extracted_rows)
        for col in FEATURE_NAMES:
            work_df[col] = feat_df[col]
        selected_cols = list(FEATURE_NAMES)
    else:
        # Fallback: select all numeric columns except label
        numeric_cols = work_df.select_dtypes(include=[np.number]).columns.tolist()
        selected_cols = [c for c in numeric_cols if c != label_column and c != "synthetic"]

    if not selected_cols:
        raise ValueError("No valid numeric or adaptable feature columns found in dataset.")

    X_df = work_df[selected_cols].apply(pd.to_numeric, errors="coerce")

    y_series: Optional[pd.Series] = None
    if label_column and label_column in work_df.columns:
        y_series = work_df[label_column].astype(str).str.strip()
        if label_mapping:
            y_series = y_series.map(lambda v: label_mapping.get(v, v))

    if missing_strategy == "drop":
        valid_mask = ~X_df.isna().any(axis=1)
        if y_series is not None:
            valid_mask = valid_mask & y_series.notna() & (y_series != "") & (y_series != "nan")
        X_df = X_df.loc[valid_mask]
        if y_series is not None:
            y_series = y_series.loc[valid_mask]
    elif missing_strategy == "median":
        medians = X_df.median(numeric_only=True).fillna(0.0)
        X_df = X_df.fillna(medians)
    else:
        X_df = X_df.fillna(0.0)

    X = X_df.to_numpy(dtype=np.float64)
    y = y_series.to_numpy() if y_series is not None else None
    return X, y, selected_cols


def split_and_scale(
    X: np.ndarray,
    y: np.ndarray,
    test_size: float = 0.2,
    seed: int = 42,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, StandardScaler]:
    """Split before fitting scaler to prevent data leakage."""
    unique_classes, counts = np.unique(y, return_counts=True)
    can_stratify = len(unique_classes) > 1 and np.all(counts >= 2)
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        random_state=seed,
        stratify=y if can_stratify else None,
    )
    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    X_test_scaled = scaler.transform(X_test)
    return X_train_scaled, X_test_scaled, y_train, y_test, scaler

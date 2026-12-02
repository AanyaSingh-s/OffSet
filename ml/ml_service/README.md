# OffSet ML service: behavioural fraud detection for offline payments

Adds a behavioural risk layer on top of the deterministic checks in the OffSet Spring Boot backend.
It never replaces them: the backend stays the decision authority and the ML call is fail-open.

```
Offline payment -> deterministic checks (Java) -> risk assessment (this service) -> ACCEPT / FLAG / REJECT -> settlement
```

## Setup

```powershell
cd ml\ml_service
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
pip install -e .
```

Python 3.10+. The checked-in inference bundles use scikit-learn 1.8.0; keep that version when loading them.

## Run order

| Step | Command | Output |
|---|---|---|
| 1 | `python scripts/01_generate_data.py` | `data/raw.csv.gz`, `data/users.csv` |
| 2 | `python scripts/02_build_features.py` | `data/features.csv.gz` (features, rule flags, user-level split) |
| 3 | `python scripts/03_validate_data.py` | `reports/dataset_report.md`; exits non-zero if a check fails |
| 4 | `python scripts/04_train.py --rf-trees 60 --skip-all-models` | `models/` (compact deploy bundles, thresholds) |
| 5 | `python scripts/05_evaluate.py` | `reports/*.csv`, `evaluation_summary.json` |
| 6 | `python scripts/06_make_figures.py` | `figures/*.pdf` and `*.png` |
| 7 | `python scripts/07_results_tables.py` | `reports/results.md` |

`python scripts/run_all.py` runs all seven. Step 5 includes the unseen-scenario experiment, which retrains every
model once per scenario (about 20 to 30 minutes in total). Use `--skip-loso` to skip it, or
`--loso-only --tiers extended --loso-scenarios rollback,combined` to run part of it; results are cached in `reports/loso_parts/`.

Settings are in `configs/default.yaml` (any field in `offset_ml/config.py` can be overridden). Seeds are fixed
for the generator (42), the user split (7) and the models (13).

## Tests

```bash
pytest
```

26 tests cover state/feature formulas, leakage (features unchanged by later events), rules, generator invariants and
determinism, threshold selection against brute force, and the API (including online/batch feature parity).

## Serving

```powershell
uvicorn --factory offset_ml.service.app:create_app --port 8000
```

Run a single worker: per-user behavioural state is held in memory and is lost on restart.
Environment variables: `OFFSET_ML_MODEL_DIR`, `OFFSET_ML_MEDIUM_THRESHOLD`, `OFFSET_ML_HIGH_THRESHOLD`, `OFFSET_ML_CONFIG`.
Models are loaded once and never retrained at inference.

`POST /v1/assess` (the `device` block is optional; without it the native-feature model is used):

```json
{"sender_vpa": "alice@demo", "receiver_vpa": "shop@demo", "amount": 120, "signed_at_ms": 1760000000000,
 "server_balance": 3000, "server_version": 4, "packet_hash": "h1", "nonce": "n1",
 "device": {"device_id": "d", "local_seq": 1, "local_pre_balance": 3000, "snapshot_version": 4, "last_sync_at_ms": 1759999000000}}
```
```json
{"risk_score": 0.009, "risk_level": "LOW", "action": "ACCEPT", "model_version": "offset-extended-random_forest-b13ecc7f",
 "feature_tier": "extended", "policy_violations": []}
```

`action` is REJECT if a deterministic rule fired, FLAG if the level is MEDIUM or HIGH (configurable), otherwise ACCEPT.

## Spring Boot integration

The local Spring profile enables scoring with `offset.ml.enabled=true` and
`offset.ml.base-url=http://localhost:8000`. Both encrypted bridge ingestion and authenticated offline transaction
sync call `POST /v1/assess`. ACCEPT continues through settlement; FLAG and REJECT are stored as non-settled
transaction records with the score and decision. Timeouts, a stopped ML process, or an invalid ML response fail open
after backend validation. `GET /api/health` reports whether the backend can reach a loaded model.

The compact `deploy_native.joblib` and `deploy_extended.joblib` bundles are included for local startup. Regenerate them
with the commands above when changing features, policy, training data, or scikit-learn version.

## Layout

```
offset_ml/  config, events, state, rules, features, pipeline, split, models, thresholds, metrics,
            training, evaluate, figures, persistence, results; data/ (generator, scenarios, ledger, validate); service/ (app, scoring)
scripts/    numbered entry points     tests/    pytest suite     docs/METHODOLOGY.md   paper-oriented method notes
```

See `docs/METHODOLOGY.md` for the method, formulas, results summary and limitations.

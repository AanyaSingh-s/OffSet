# OffSet — Offline-First UPI Payment & Fraud-Resilient Settlement Platform

<p align="left">
  <img src="frontend/public/offset-logo.png" alt="OffSet Logo" width="64" height="64" />
</p>

**OffSet** is an offline-first payment infrastructure prototype combining QR-based offline transactions, local IndexedDB persistence (`offsetDB`), deferred idempotent synchronization, Razorpay wallet funding, ML-assisted behavioral fraud scoring, and hybrid RSA-2048 / AES-256-GCM cryptography across a **Spring Boot** backend, a **React + Capacitor (Android)** client, and a **Python ML Risk Service**.

---

## Key Capabilities

* **Offline-First QR Payments (`Scan.tsx`, `QRScanner.tsx`, `offlinePaymentService.ts`)**
  * Supports camera QR scanning (`html5-qrcode`), QR image upload, and manual UPI VPA entry (`upi://pay?...`, JSON payloads, or plain VPAs).
  * Enforces 6 local validations when offline: active user session, valid recipient, positive amount, per-transaction limit, remaining daily allowance, and sufficient offline wallet balance.
  * Records offline payments locally in `offsetDB` (`PENDING_SYNC`) with an immutable `transactionId`, unique `nonce`, and timestamp without calling the backend until connectivity returns.
* **Local Persistence (`indexedDb.ts`)**
  * Uses IndexedDB (`offsetDB`) with dedicated `wallet` and `transactions` object stores supporting `PENDING_SYNC`, `SYNCING`, `SUCCESS`, `FAILED`, and `FRAUD_FLAGGED` states.
* **Automatic & Bidirectional Synchronization (`syncService.ts`, `SyncController.java`)**
  * Automatically syncs queued transactions chronologically on startup, network restoration, or manual **Sync Now** trigger.
  * Recovers stranded `SYNCING` records on restart, handles `DUPLICATE`, `FAILED`, and `FRAUD_FLAGGED` responses idempotently, and retries on network outage while incrementing `syncAttempts`.
  * Bidirectional pull (`GET /api/sync/pull`) ensures both sender and receiver see directional `Debit` / `Credit` entries and updated balances.
  * Includes an interactive **Account Transfer Simulation** (`POST /api/sync/manual-request`) for testing two-party bank account and wallet settlement between Alice and Bob.
* **Razorpay Wallet Funding (`Wallet.tsx`, `WalletService.java`, `RazorpayGatewayService.java`)**
  * Funds the offline wallet and core account using the exact user-selected INR amount via Razorpay Orders (`POST /api/wallet/razorpay/order`), Checkout (`window.Razorpay`), and HMAC-SHA256 signature verification (`POST /api/wallet/razorpay/confirm`).
  * Displays a live 4-step pipeline (`1. Order API` → `2. Checkout` → `3. Verify Sign` → `4. Credited`), verified receipt details, and an interactive **Razorpay Checkout • Test Sandbox** fallback modal when external `api.razorpay.com` order creation is unreachable.
* **Security & ML Behavioral Risk Assessment (`Security.tsx`, `HybridCryptoService.java`, `MlRiskClient.java`)**
  * Stateless JWT authentication (`Bearer` token), RSA-2048 OAEP-SHA256 + AES-256-GCM hybrid encryption (`GET /api/server-key`), and atomic nonce + SHA-256 packet hash replay protection.
  * Integrates with the Python ML risk scoring service (`offset_ml`) with fail-open fallback to deterministic wallet/limit rules if the ML sidecar is offline.
* **Enterprise Fintech UI (`index.css`, `ThemeContext.tsx`)**
  * Solid-color Light and Dark themes persisted in `localStorage` (`offset_theme`), fixed desktop sidebar (`240px`), responsive mobile drawer + bottom navigation, tabular numerals, and Capacitor Android packaging.

---

## Repository Structure

```text
Offline_UPI-main/
├── frontend/                          # React + TypeScript + Vite + Capacitor Android app
│   ├── public/
│   │   ├── offset-logo.png            # OffSet brand logo & icon
│   │   └── favicon.ico                # Multi-size favicon (16–64px)
│   ├── android/                       # Capacitor Android Studio project
│   └── src/
│       ├── components/                # MobileLayout (sidebar/topbar), BottomNav, QRScanner, ProtectedRoute
│       ├── context/                   # AuthContext, NetworkContext, ThemeContext
│       ├── pages/                     # Home, Scan, Receive, Wallet, Transactions, Security, Profile, Login
│       ├── services/                  # api.ts, indexedDb.ts, offlinePaymentService.ts, syncService.ts, qrParser.ts
│       └── tests/                     # Day 5–7, bidirectional sync, and Razorpay simulation tests
├── Offline_UPI-main/                  # Spring Boot 3.3.5 (Java 17) backend
│   └── src/
│       ├── main/java/com/demo/upimesh/
│       │   ├── config/                # AppConfig, LocalDemoSeeder
│       │   ├── controller/            # AuthController, WalletController, SyncController, ApiController, HealthController
│       │   ├── crypto/                # HybridCryptoService, ServerKeyHolder
│       │   ├── model/                 # User, Account, OfflineWallet, Transaction, WalletFundingOrder, ConsumedNonce
│       │   ├── security/              # SecurityConfig, JwtAuthenticationFilter, JwtUtil
│       │   └── service/               # WalletService, RazorpayGatewayService, BridgeIngestionService, MlRiskClient, SettlementService
│       ├── main/resources/            # application.properties, application-local.properties, static/, templates/
│       └── test/java/com/demo/upimesh/# AuthAndWalletIntegrationTest, IdempotencyConcurrencyTest, TestDemoSeeder
└── ml/
    └── ml_service/                    # Python FastAPI & Scikit-learn ML fraud risk scoring service
```

---

## Tech Stack

* **Backend**: Java 17, Spring Boot 3.3.5 (Web, Security, Data JPA, Validation, Thymeleaf), H2 Database, `jjwt` 0.12.6, `razorpay-java` 1.4.10
* **Frontend & Mobile**: React 18, TypeScript, Vite 5, React Router 6, Lucide React, `html5-qrcode`, IndexedDB (`offsetDB`), Capacitor 8 (Android)
* **ML Service**: Python, FastAPI/Uvicorn, Scikit-learn, Pandas, NumPy

---

## Getting Started

### Prerequisites
* **JDK 17+**
* **Node.js 18+** & **npm**
* **Python 3.10+** *(optional, for ML fraud scoring)*

### 1. Start the Spring Boot Backend
> **Note on ports**: [`application.properties`](Offline_UPI-main/src/main/resources/application.properties) defaults `server.port` to `8888`, while [`frontend/vite.config.ts`](frontend/vite.config.ts) proxies `/api` to `http://localhost:8080`. Pass `--server.port=8080` below so the frontend proxy connects cleanly.

From `Offline_UPI-main/`:

```powershell
# Stop any previously running Java process holding the H2 file lock (Windows)
Get-Process java -ErrorAction SilentlyContinue | Stop-Process -Force

# Optional: override Razorpay test credentials via environment variables
$env:OFFSET_RAZORPAY_ENABLED = "true"
$env:OFFSET_RAZORPAY_KEY_ID = "rzp_test_U6Tnk6xCaOfkSq"
$env:OFFSET_RAZORPAY_KEY_SECRET = "0vPN9OVQWmA058BYodFdpiWd"

# Start backend with the persistent local demo profile on port 8080
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local" "-Dspring-boot.run.arguments=--server.port=8080"
```

### 2. Start the Python ML Risk Service *(Optional)*
If unavailable, the backend fails open after running deterministic wallet, limit, and replay checks.

```powershell
cd ml\ml_service
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
pip install -e .
py -m uvicorn --factory offset_ml.service.app:create_app --port 8081
```

### 3. Start the Frontend Web App
In a new terminal from `frontend/`:

```powershell
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.

### 4. Build & Sync Capacitor Android Project
From `frontend/`:

```powershell
npm run build
npx cap sync
npx cap open android   # Opens the synced project in Android Studio
```

---

## Local Demo Credentials

Seeded automatically by [`LocalDemoSeeder`](Offline_UPI-main/src/main/java/com/demo/upimesh/config/LocalDemoSeeder.java) when running with `--spring.profiles.active=local`:

| User | Username | Password | VPA | Starting Balance |
| --- | --- | --- | --- | ---: |
| Alice | `alice` | `alice-demo-only` | `alice@demo` | ₹2,000.00 |
| Bob | `bob` | `bob-demo-only` | `bob@demo` | ₹500.00 |

Default per-transaction limit: **₹2,000.00** · Default daily limit: **₹10,000.00** (resets at 00:00 IST).

---

## Core API Endpoints

| Domain | Method & Path | Description |
| --- | --- | --- |
| **Auth** | `POST /api/auth/login`, `POST /api/auth/register` | Issues JWT token & initializes account + offline wallet |
| **Wallet & Razorpay** | `GET /api/wallet`, `GET /api/wallet/limits` | Returns offline wallet balance, version, and daily/tx limits |
| **Wallet & Razorpay** | `GET /api/wallet/funding-config` | Returns Razorpay mode (`RAZORPAY` / `MOCK`), key ID, and currency |
| **Wallet & Razorpay** | `POST /api/wallet/razorpay/order` | Creates a Razorpay funding order for the selected INR amount |
| **Wallet & Razorpay** | `POST /api/wallet/razorpay/confirm` | Verifies Razorpay signature and credits wallet, bank account, and ledger |
| **Sync & Ledger** | `POST /api/sync/transaction`, `POST /api/sync/batch` | Idempotent settlement of queued offline transactions |
| **Sync & Ledger** | `GET /api/sync/pull`, `GET /api/transactions` | Fetches settled sender/receiver transactions for activity sync |
| **Sync & Ledger** | `POST /api/sync/manual-request` | Simulates two-party settlement between sender and receiver accounts |
| **Accounts & Security** | `GET /api/accounts`, `GET /api/server-key`, `GET /api/health` | Bank account balance, RSA-2048 public key, and health status |

---

## Verification & Test Suites

### Frontend Tests (`frontend/`)
All 5 TypeScript verification suites use `fake-indexeddb` and can be executed via `esbuild` + `node`:

```powershell
cd frontend
.\node_modules\.bin\esbuild.cmd src/tests/test_day5_day6.ts --bundle --platform=node | node
.\node_modules\.bin\esbuild.cmd src/tests/test_day7.ts --bundle --platform=node | node
.\node_modules\.bin\esbuild.cmd src/tests/test_day7_e2e.ts --bundle --platform=node | node
.\node_modules\.bin\esbuild.cmd src/tests/test_bidirectional_sync.ts --bundle --platform=node | node
.\node_modules\.bin\esbuild.cmd src/tests/test_razorpay_and_simulation.ts --bundle --platform=node | node
```

### Backend Tests (`Offline_UPI-main/`)
```powershell
cd Offline_UPI-main
.\mvnw.cmd test
```

### ML Service Tests (`ml/ml_service/`)
```powershell
cd ml\ml_service
pytest
```

# RelayWA Windows Deployment

This folder is for running RelayWA on a Windows Server with one public domain.

Recommended production shape:

- Public URL: `https://your-domain.com`
- Frontend: static files from `Frontend/dist`
- Backend and frontend: Node service on `127.0.0.1:5002`
- API URL used by browser: `https://your-domain.com/api/v1/...`
- Reverse proxy:
  - `/api/v1/*` -> `http://127.0.0.1:5002/api/v1/*`
  - `/health` -> `http://127.0.0.1:5002/health`
  - everything else -> `http://127.0.0.1:5002`

## Build

From the repository root:

```powershell
.\deployment\scripts\build-release.ps1
```

The script builds:

- `Backend/dist`
- `Frontend/dist`
- a deployable bundle in `deployment\release`

## Backend Environment

Create `deployment\release\backend\.env` from `deployment\env.production.example`.

Important values:

```env
NODE_ENV=production
PORT=5002
CORS_ORIGIN=https://your-domain.com
DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/relaywa
JWT_SECRET=replace-with-a-long-random-secret
WA_AUTH_DIR=D:\RelayWA\data\auth_sessions
```

Because the frontend and API are on the same public origin, the frontend uses relative API calls like `/api/v1/sessions`.

## Run Backend

Manual test:

```powershell
cd deployment\release\backend
npm ci --omit=dev
npm run db:migrate
npm start
```

For a Windows service, use NSSM or PM2. Example with NSSM:

```powershell
nssm install RelayWA-Backend "C:\Program Files\nodejs\node.exe" "D:\RelayWA\backend\dist\server.js"
nssm set RelayWA-Backend AppDirectory "D:\RelayWA\backend"
nssm set RelayWA-Backend AppEnvironmentExtra NODE_ENV=production
nssm start RelayWA-Backend
```

## Reverse Proxy (optional)

Choose one:

- IIS: use `deployment\iis\web.config` if HTTPS termination is handled by IIS.
- Nginx for Windows: use `deployment\nginx\relaywa.conf` if HTTPS termination is handled by Nginx.

The Node process serves both the API and the built frontend on port `5002`, so no separate frontend server is required.

After proxy setup, test:

```powershell
Invoke-RestMethod https://your-domain.com/health
Invoke-RestMethod https://your-domain.com/api/v1/auth/me
```

The second command should return unauthorized unless a token is sent. That means routing is working.

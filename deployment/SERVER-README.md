# RelayWA Copy-Paste Server Bundle

Copy this whole folder to the Windows Server, for example:

```text
D:\RelayWA
```

Expected folder after copy:

```text
D:\RelayWA\backend
D:\RelayWA\frontend
D:\RelayWA\scripts
D:\RelayWA\iis
D:\RelayWA\nginx
D:\RelayWA\env.production.example
```

## 1. Configure Backend

Edit:

```text
D:\RelayWA\backend\.env
```

If `.env` does not exist, run install once and it will create it.

Required values:

```env
NODE_ENV=production
PORT=5004
DATABASE_URL=postgres://USER:PASSWORD@127.0.0.1:5432/relaywa
JWT_SECRET=replace-with-a-long-random-secret
CORS_ORIGIN=https://your-domain.com
WA_AUTH_DIR=D:\RelayWA\data\auth_sessions
```

## 2. Install Dependencies And Database

Run PowerShell as Administrator:

```powershell
cd D:\RelayWA
.\scripts\server-install.ps1
```

This installs backend production packages and runs database migrations.

## 3. Test Backend

```powershell
.\scripts\server-start.ps1
```

In another PowerShell:

```powershell
Invoke-RestMethod http://localhost:5004/health
```

Expected:

```json
{ "ok": true }
```

## 4. Run As Windows Service

Install NSSM, then run:

```powershell
cd D:\RelayWA
.\scripts\install-nssm-service.ps1
```

## 5. Serve Frontend

Point IIS site physical path to:

```text
D:\RelayWA\frontend
```

Use the included:

```text
D:\RelayWA\frontend\web.config
```

It serves the React frontend and proxies:

```text
/api/v1/* -> http://127.0.0.1:5004/api/v1/*
/health   -> http://127.0.0.1:5004/health
```

Final test:

```powershell
Invoke-RestMethod https://your-domain.com/health
```

Then open:

```text
https://your-domain.com
```

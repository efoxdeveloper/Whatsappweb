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
PORT=5002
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
Invoke-RestMethod http://localhost:5002/health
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

## 5. Frontend And Backend On One Port

The Node backend serves the built frontend and API together on port `5002`. No separate frontend process is required.

For direct access, open:

```text
http://your-server:5002
```

If IIS or Nginx handles HTTPS, proxy the public site to the Node process on `127.0.0.1:5002`.

Final test:

```powershell
Invoke-RestMethod https://your-domain.com/health
```

Then open:

```text
https://your-domain.com
```

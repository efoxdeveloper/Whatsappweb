import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { asyncHandler, HttpError } from '../lib/http.js';
import { requireJwtAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireJwtAuth);

const updateSettingsSchema = z.object({
  syncContactsEnabled: z.boolean(),
});

router.get('/', asyncHandler(async (req, res) => {
  const result = await query<{ sync_contacts_enabled: boolean }>(
    `select sync_contacts_enabled
     from tenants
     where id = $1`,
    [req.user?.tenantId],
  );
  const settings = result.rows[0];
  if (!settings) throw new HttpError(404, 'tenant_not_found');
  return res.json({ syncContactsEnabled: settings.sync_contacts_enabled });
}));

router.patch('/', asyncHandler(async (req, res) => {
  const body = updateSettingsSchema.parse(req.body);
  const result = await query<{ sync_contacts_enabled: boolean }>(
    `update tenants
     set sync_contacts_enabled = $1, updated_at = now()
     where id = $2
     returning sync_contacts_enabled`,
    [body.syncContactsEnabled, req.user?.tenantId],
  );
  const settings = result.rows[0];
  if (!settings) throw new HttpError(404, 'tenant_not_found');
  return res.json({ syncContactsEnabled: settings.sync_contacts_enabled });
}));

export default router;

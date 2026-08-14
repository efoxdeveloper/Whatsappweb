import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Dropdown, InlineNotification, ProgressIndicator, ProgressStep, TextArea, TextInput, Toggle } from '@carbon/react';
import { ArrowLeft, ArrowRight, CheckmarkFilled } from '../../components/common/icons';
import { useNavigate } from 'react-router-dom';
import { PageHeader, QrConnectionPanel } from '../../components/common';
import { tenants } from '../../mocks/data';
import { sessionService } from '../../services/mockApi';
import { useTenantStore } from '../../store/appStore';

const schema = z.object({
  name: z.string().min(3, 'Enter at least 3 characters'),
  tenantId: z.string().min(1, 'Select a tenant'),
  description: z.string().max(160, 'Use 160 characters or fewer').optional(),
  webhookUrl: z.union([z.literal(''), z.url('Enter a valid HTTPS URL')]),
  apiAccess: z.boolean(),
});
type SessionForm = z.infer<typeof schema>;

export default function ConnectSessionPage() {
  const tenant = useTenantStore((state) => state.currentTenant);
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [seconds, setSeconds] = useState(60);
  const [qrStatus, setQrStatus] = useState<'ready' | 'scanning' | 'connected'>('ready');
  const { register, control, trigger, getValues, formState: { errors, isSubmitting } } = useForm<SessionForm>({ resolver: zodResolver(schema), defaultValues: { name: '', tenantId: tenant.id, description: '', webhookUrl: '', apiAccess: true } });

  useEffect(() => {
    if (step !== 1 || qrStatus === 'connected') return;
    const timer = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    const scanning = window.setTimeout(() => setQrStatus('scanning'), 3500);
    const connected = window.setTimeout(() => setQrStatus('connected'), 7500);
    return () => { window.clearInterval(timer); window.clearTimeout(scanning); window.clearTimeout(connected); };
  }, [step, qrStatus]);

  const continueToQr = async () => { if (await trigger()) { await sessionService.generateQrCode('pending'); setStep(1); } };
  const complete = async () => {
    const values = getValues();
    await sessionService.createSession({ ...values, description: values.description, tenantId: values.tenantId, phoneNumber: '+91 99887 65102', status: 'connected', apiAccess: values.apiAccess });
    setStep(2);
  };
  const refresh = () => { setSeconds(60); setQrStatus('ready'); };

  return (
    <>
      <PageHeader title="Connect WhatsApp Session" />
      <div className="page-content connect-page">
        <ProgressIndicator currentIndex={step} spaceEqually>
          <ProgressStep label="Session Details" description="Name and access" />
          <ProgressStep label="Scan QR Code" description="Link WhatsApp" />
          <ProgressStep label="Confirmation" description="Ready to use" />
        </ProgressIndicator>
        <section className="surface connect-card">
          {step === 0 && <div className="connect-form"><div className="section-heading"><div><h2>Session details</h2><p>Use a clear name so agents can choose the right number.</p></div></div><form className="form-stack" onSubmit={(event) => { event.preventDefault(); void continueToQr(); }}>
            <TextInput id="session-name" labelText="Session name" placeholder="e.g. Main Support" invalid={Boolean(errors.name)} invalidText={errors.name?.message} {...register('name')} />
            <Controller name="tenantId" control={control} render={({ field }) => <Dropdown id="connect-tenant" titleText="Tenant" label="Select a tenant" items={tenants} itemToString={(item) => item?.name ?? ''} selectedItem={tenants.find((item) => item.id === field.value)} onChange={({ selectedItem }) => field.onChange(selectedItem?.id)} />} />
            <TextArea id="session-description" labelText="Description" placeholder="How this number will be used" invalid={Boolean(errors.description)} invalidText={errors.description?.message} {...register('description')} />
            <TextInput id="webhook-url" labelText="Webhook URL (optional)" placeholder="https://api.example.com/whatsapp/events" invalid={Boolean(errors.webhookUrl)} invalidText={errors.webhookUrl?.message} {...register('webhookUrl')} />
            <Controller name="apiAccess" control={control} render={({ field }) => <Toggle id="api-access" labelText="API access" labelA="Disabled" labelB="Enabled" toggled={field.value} onToggle={field.onChange} />} />
            <div className="form-actions"><Button kind="secondary" type="button" renderIcon={ArrowLeft} onClick={() => navigate('/sessions')}>Cancel</Button><Button type="submit" renderIcon={ArrowRight} disabled={isSubmitting}>Continue to QR</Button></div>
          </form></div>}
          {step === 1 && <div className="qr-step"><div><h2>Scan with WhatsApp</h2><ol><li>Open WhatsApp on your phone.</li><li>Go to <strong>Linked devices</strong> in Settings.</li><li>Tap <strong>Link a device</strong> and scan this code.</li></ol><InlineNotification lowContrast hideCloseButton kind={qrStatus === 'connected' ? 'success' : 'info'} title={qrStatus === 'connected' ? 'Connection confirmed' : qrStatus === 'scanning' ? 'Device detected' : 'Waiting for scan'} subtitle={qrStatus === 'connected' ? 'Your session is authenticated and ready.' : 'Keep this page open until the connection is complete.'} /><div className="form-actions"><Button kind="secondary" onClick={() => navigate('/sessions')}>Cancel</Button><Button disabled={qrStatus !== 'connected'} onClick={() => void complete()}>Continue</Button></div></div><QrConnectionPanel seconds={seconds} status={qrStatus} onRefresh={refresh} /></div>}
          {step === 2 && <div className="connect-success"><span><CheckmarkFilled size={48} /></span><h2>Session connected</h2><p><strong>{getValues('name')}</strong> is online and ready to send and receive WhatsApp messages.</p><div className="form-actions"><Button kind="secondary" onClick={() => navigate('/sessions')}>View all sessions</Button><Button onClick={() => navigate('/inbox')}>Open inbox</Button></div></div>}
        </section>
      </div>
    </>
  );
}

import type { ComponentType, ReactNode } from 'react';
import {
  Button,
  ComposedModal,
  InlineLoading,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Search,
  SkeletonText,
  Tag,
} from '@carbon/react';
import {
  Add,
  ArrowLeft,
  CheckmarkFilled,
  CloseFilled,
  Document,
  ErrorFilled,
  InformationFilled,
  Renew,
  Search as SearchIcon,
  WarningFilled,
} from './icons';
import type { Message, SessionStatus } from '../../types';

export function PageHeader({ title, description, actions, breadcrumbs }: { title: string; description?: string; actions?: ReactNode; breadcrumbs?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-header__copy">{breadcrumbs}<h1>{title}</h1>{description && <p>{description}</p>}</div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}

const statusLabels: Record<string, string> = {
  connected: 'Connected', connecting: 'Connecting', qr_required: 'QR required', disconnected: 'Disconnected', failed: 'Failed',
  active: 'Active', inactive: 'Inactive', expired: 'Expired', draft: 'Draft', archived: 'Archived', scheduled: 'Scheduled', processing: 'Processing', sent: 'Sent', delivered: 'Delivered', read: 'Read', cancelled: 'Cancelled',
};

export function StatusTag({ status }: { status: string }) {
  const tagType = ['connected', 'active', 'delivered', 'read'].includes(status) ? 'green' :
    ['connecting', 'qr_required', 'scheduled', 'processing', 'draft'].includes(status) ? 'warm-gray' :
      ['failed', 'expired'].includes(status) ? 'red' : 'gray';
  return <Tag size="sm" type={tagType}>{statusLabels[status] ?? status}</Tag>;
}

export function ConnectionStatus({ status, compact = false }: { status: SessionStatus; compact?: boolean }) {
  return <span className={`connection-status connection-status--${status}`}><span aria-hidden="true" />{!compact && statusLabels[status]}</span>;
}

export function MetricCard({ label, value, caption, icon: Icon, tone = 'purple' }: { label: string; value: string; caption: string; icon: ComponentType<{ size?: number }>; tone?: 'purple' | 'green' | 'pink' | 'red' | 'blue' }) {
  return (
    <article className="metric-card">
      <div className={`metric-card__icon metric-card__icon--${tone}`}><Icon size={20} /></div>
      <div className="metric-card__value">{value}</div>
      <h2>{label}</h2>
      <p>{caption}</p>
    </article>
  );
}

export function DataTableToolbar({ value, onChange, placeholder = 'Search', children }: { value: string; onChange: (value: string) => void; placeholder?: string; children?: ReactNode }) {
  return (
    <div className="data-toolbar">
      <Search id="table-search" size="lg" labelText={placeholder} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
      <div className="data-toolbar__actions">{children}</div>
    </div>
  );
}

export function ContactAvatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = name.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  const palette = ['violet', 'teal', 'pink', 'blue'];
  const index = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % palette.length;
  return <span className={`contact-avatar contact-avatar--${size} contact-avatar--${palette[index]}`} aria-label={name}>{initials}</span>;
}

export function EmptyState({ title, description, actionLabel, onAction }: { title: string; description: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon"><SearchIcon size={24} /></span>
      <h2>{title}</h2><p>{description}</p>
      {actionLabel && <Button kind="tertiary" size="sm" renderIcon={Add} onClick={onAction}>{actionLabel}</Button>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return <div className="loading-skeleton" aria-label="Loading content">{Array.from({ length: rows }, (_, index) => <SkeletonText key={index} heading={index === 0} width={index === 0 ? '35%' : `${82 - index * 4}%`} />)}</div>;
}

export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  return <div className="error-state"><ErrorFilled size={24} /><h2>We couldn't load this view</h2><p>Check your connection and try again.</p>{onRetry && <Button size="sm" kind="tertiary" renderIcon={Renew} onClick={onRetry}>Retry</Button>}</div>;
}

export function ConfirmModal({ open, title, message, confirmLabel = 'Confirm', danger = false, onConfirm, onClose }: { open: boolean; title: string; message: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <ComposedModal open={open} onClose={onClose} size="sm">
      <ModalHeader title={title} closeModal={onClose} />
      <ModalBody><p className="modal-copy">{message}</p></ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={onClose}>Cancel</Button>
        <Button kind={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
      </ModalFooter>
    </ComposedModal>
  );
}

export function SidePanelForm({ open, title, description, children, submitLabel = 'Save', busy = false, hideFooter = false, onClose, onSubmit }: { open: boolean; title: string; description?: string; children: ReactNode; submitLabel?: string; busy?: boolean; hideFooter?: boolean; onClose: () => void; onSubmit: () => void }) {
  return (
    <ComposedModal open={open} onClose={onClose} size="sm" className="side-panel-modal">
      <ModalHeader title={title} label={description} closeModal={onClose} />
      <ModalBody><div className="form-stack">{children}</div></ModalBody>
      {!hideFooter && <ModalFooter>
        <Button kind="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={onSubmit} disabled={busy}>{busy ? <InlineLoading description="Saving" /> : submitLabel}</Button>
      </ModalFooter>}
    </ComposedModal>
  );
}

export function MessageBubble({ message }: { message: Message }) {
  return (
    <div className={`message-row message-row--${message.direction}`}>
      <article className={`message-bubble message-bubble--${message.direction}`}>
        {message.attachmentName && <div className="message-attachment"><Document size={18} /><span>{message.attachmentName}</span></div>}
        <p>{message.content}</p>
        <footer><time>{new Date(message.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>{message.direction === 'outgoing' && <span className={`message-status message-status--${message.status}`} aria-label={message.status}>✓✓</span>}</footer>
      </article>
    </div>
  );
}

function renderWhatsAppMarkup(content: string) {
  if (!content) return 'Your message preview will appear here.';
  const parts = content.split(/(\*[^*\n]+\*|_[^_\n]+_)/g);
  return parts.map((part, index) => {
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <strong key={index}>{part.slice(1, -1)}</strong>;
    }
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

export function WhatsAppPreview({ recipient = 'Priya Sharma', content, time = '10:42 AM', attachmentName, attachmentPreviewUrl }: { recipient?: string; content: string; time?: string; attachmentName?: string; attachmentPreviewUrl?: string | null }) {
  const hasContent = Boolean(content.trim());
  return (
    <section className="wa-preview" aria-label="WhatsApp message preview">
      <header><ArrowLeft size={18} /><ContactAvatar name={recipient} size="sm" /><div><strong>{recipient}</strong><span>online</span></div></header>
      <div className="wa-preview__body">
        <div className="wa-preview__bubble">
          {attachmentPreviewUrl && <img className="wa-preview__image" src={attachmentPreviewUrl} alt={attachmentName ?? 'Attachment preview'} />}
          {attachmentName && !attachmentPreviewUrl && <div className="wa-preview__attachment"><Document size={16} /><span>{attachmentName}</span></div>}
          {(hasContent || !attachmentName) && <p>{renderWhatsAppMarkup(content)}</p>}
          <footer>{time} <span>✓✓</span></footer>
        </div>
      </div>
    </section>
  );
}

export function QrConnectionPanel({ seconds, status, imageSrc, onRefresh }: { seconds: number; status: 'ready' | 'scanning' | 'connected'; imageSrc?: string | null; onRefresh: () => void }) {
  return (
    <section className="qr-panel">
      <div className="qr-code" aria-label="Mock QR code">
        {imageSrc ? <img src={imageSrc} alt="WhatsApp connection QR code" /> : Array.from({ length: 121 }, (_, index) => <i key={index} className={(index * 7 + Math.floor(index / 11) * 3) % 5 < 2 ? 'filled' : ''} />)}
        {status === 'connected' && <div className="qr-code__success"><CheckmarkFilled size={48} /></div>}
      </div>
      <div className="qr-panel__status">
        {status === 'connected' ? <><CheckmarkFilled size={18} /> Session connected</> : seconds > 0 ? <><InformationFilled size={18} /> QR expires in 00:{String(seconds).padStart(2, '0')}</> : <><WarningFilled size={18} /> QR code expired</>}
      </div>
      {seconds === 0 && status !== 'connected' && <Button kind="tertiary" size="sm" renderIcon={Renew} onClick={onRefresh}>Refresh QR code</Button>}
    </section>
  );
}

export function PermissionGuard({ allowed, children, fallback = null }: { allowed: boolean; children: ReactNode; fallback?: ReactNode }) {
  return allowed ? children : fallback;
}

export const ActivityIcon = ({ category }: { category: string }) => {
  if (category === 'message') return <CheckmarkFilled size={16} />;
  if (category === 'security') return <WarningFilled size={16} />;
  if (category === 'session') return <InformationFilled size={16} />;
  return <CloseFilled size={16} />;
};

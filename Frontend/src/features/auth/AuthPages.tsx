import { FormEvent, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, InlineNotification, TextInput } from '@carbon/react';
import { CheckmarkFilled, Send } from '../../components/common/icons';
import { useAuthStore } from '../../store/appStore';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AuthShell({ mode }: { mode: 'signin' | 'signup' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useAuthStore((state) => state.currentUser);
  const signIn = useAuthStore((state) => state.signIn);
  const signUp = useAuthStore((state) => state.signUp);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const redirectTo = typeof location.state === 'object' && location.state && 'from' in location.state ? String(location.state.from) : '/dashboard';

  if (currentUser) return <Navigate to="/dashboard" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    if (!emailPattern.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (mode === 'signup' && cleanName.length < 2) {
      setError('Enter your name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    const ok = mode === 'signin' ? await signIn(cleanEmail, password) : await signUp({ name: cleanName, email: cleanEmail, password });
    setBusy(false);
    if (!ok) {
      setError(mode === 'signin' ? 'Email or password is incorrect.' : 'An account with this email already exists.');
      return;
    }
    navigate(redirectTo, { replace: true });
  };

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-brand"><span className="brand-mark">R</span><strong>RelayWA</strong></div>
        <div className="auth-copy">
          <h1>{mode === 'signin' ? 'Sign in' : 'Create account'}</h1>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {error && <InlineNotification lowContrast hideCloseButton kind="error" title={error} />}
          {mode === 'signup' && <TextInput id="signup-name" labelText="Name" placeholder="Aarav Mehta" value={name} onChange={(event) => { setName(event.target.value); setError(''); }} />}
          <TextInput id={`${mode}-email`} type="email" labelText="Email" placeholder="you@company.com" value={email} onChange={(event) => { setEmail(event.target.value); setError(''); }} />
          <TextInput id={`${mode}-password`} type="password" labelText="Password" placeholder="Minimum 8 characters" value={password} onChange={(event) => { setPassword(event.target.value); setError(''); }} />
          {mode === 'signup' && <TextInput id="signup-confirm-password" type="password" labelText="Confirm password" placeholder="Re-enter password" value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setError(''); }} />}
          <Button type="submit" disabled={busy} renderIcon={mode === 'signin' ? Send : CheckmarkFilled}>{busy ? 'Please wait' : mode === 'signin' ? 'Sign in' : 'Create account'}</Button>
        </form>
        <p className="auth-switch">
          {mode === 'signin' ? 'New to RelayWA?' : 'Already have an account?'}{' '}
          <Link to={mode === 'signin' ? '/signup' : '/signin'}>{mode === 'signin' ? 'Create account' : 'Sign in'}</Link>
        </p>
      </section>
    </main>
  );
}

export function SignInPage() {
  return <AuthShell mode="signin" />;
}

export function SignUpPage() {
  return <AuthShell mode="signup" />;
}

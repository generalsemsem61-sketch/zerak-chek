import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogIn, UserPlus, Sparkles, User } from 'lucide-react';
import supabase from '../lib/supabase';
import { signInWithGoogle } from '../lib/googleAuth';
import Logo from '../components/Logo';
import Spinner from '../components/Spinner';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';

const DEMO_EMAIL = 'demo@zerak.app';
const DEMO_PASSWORD = 'zerak-demo-2026';

export default function LoginPage() {
  const { t } = usePrefs();
  const { push } = useToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const validate = () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6) {
      setError(t('auth.invalid'));
      return false;
    }
    setError('');
    return true;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setInfo('');
    try {
      if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        if (data.session) navigate('/');
        else setInfo(t('auth.checkEmail'));
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
        navigate('/');
      }
    } catch (err) {
      const message = (err as Error).message || 'Authentication failed';
      setError(message);
      push(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const demo = async () => {
    setBusy(true);
    setError('');
    try {
      const { error: err } = await supabase.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
      if (err) throw err;
      navigate('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="royal-bg flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo />
          <h1 className="mt-5 font-display text-2xl font-bold">{t('auth.welcome')}</h1>
          <p className="mt-1 text-sm text-muted">{t('auth.subtitle')}</p>
        </div>

        <div className="card p-5">
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-2/60 p-1">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`rounded-lg py-2 text-sm font-medium transition ${mode === 'signin' ? 'bg-surface text-fg' : 'text-muted'}`}
            >
              {t('auth.signIn')}
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`rounded-lg py-2 text-sm font-medium transition ${mode === 'signup' ? 'bg-surface text-fg' : 'text-muted'}`}
            >
              {t('auth.signUp')}
            </button>
          </div>

          <form onSubmit={submit} className="space-y-3" noValidate>
            <div>
              <label className="mb-1 block text-xs text-muted" htmlFor="email">
                {t('auth.email')}
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
                placeholder="you@example.com"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted" htmlFor="password">
                {t('auth.password')}
              </label>
              <input
                id="password"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input"
                placeholder="••••••••"
                minLength={6}
                required
              />
            </div>

            {error && <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
            {info && <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs text-success">{info}</p>}

            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              {busy ? <Spinner /> : mode === 'signup' ? <UserPlus className="size-4" /> : <LogIn className="size-4" />}
              {mode === 'signup' ? t('auth.signUp') : t('auth.signIn')}
            </button>
          </form>

          <div className="my-3 flex items-center gap-3 text-xs text-muted">
            <div className="h-px flex-1 bg-line" />
            {t('auth.or')}
            <div className="h-px flex-1 bg-line" />
          </div>

          <div className="space-y-2">
            <button type="button" onClick={() => signInWithGoogle('ZERAK GPT')} className="btn btn-ghost w-full">
              <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z" />
              </svg>
              {t('auth.google')}
            </button>
            <button type="button" onClick={demo} className="btn btn-gold w-full" disabled={busy}>
              <Sparkles className="size-4" />
              {t('auth.demo')}
            </button>
            <button type="button" onClick={() => navigate('/')} className="btn btn-ghost w-full">
              <User className="size-4" />
              {t('auth.guest')}
            </button>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-muted">{t('status.freeBadge')}</p>
      </div>
    </div>
  );
}

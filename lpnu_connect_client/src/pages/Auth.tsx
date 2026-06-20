import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const isSafeReturnPath = (path: string | null | undefined): path is string =>
  !!path && path.startsWith('/') && !path.startsWith('//') && path !== '/login';

const Auth: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as { register?: boolean; from?: string } | null;
  const { loginWithEmail, registerWithEmail, bootstrapEmptyDatabase, loading } = useAuth();
  const toast = useToast();

  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>(
    routeState?.register ? 'register' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [faculty, setFaculty] = useState('IKTA');
  const [group, setGroup] = useState('KI-21');
  const [course, setCourse] = useState(2);
  const [msg, setMsg] = useState<string | null>(null);
  const [forgotSent, setForgotSent] = useState(false);

  const isLogin = authMode === 'login';
  const isRegister = authMode === 'register';
  const isForgot = authMode === 'forgot';

  const goNext = () => {
    const queryFrom = new URLSearchParams(location.search).get('from');
    const next = isSafeReturnPath(routeState?.from)
      ? routeState.from
      : isSafeReturnPath(queryFrom)
        ? queryFrom
        : '/feed';
    navigate(next, { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setForgotSent(false);

    if (isForgot) {
      setForgotSent(true);
      toast.success('Password reset placeholder submitted.');
      return;
    }

    try {
      if (isLogin) {
        await loginWithEmail(email, password);
        toast.success('Signed in.');
      } else {
        await registerWithEmail(email, password, {
          name: name || email.split('@')[0],
          faculty,
          dept: null,
          course,
          group,
          bio: null,
        });
        toast.success('Account created.');
      }
      goNext();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setMsg(message);
      toast.error({ title: isLogin ? 'Could not sign in.' : 'Could not create account.', message });
    }
  };

  const switchMode = (mode: 'login' | 'register' | 'forgot') => {
    setAuthMode(mode);
    setMsg(null);
    setForgotSent(false);
  };

  const field =
    'w-full rounded border border-black/20 px-3 py-2.5 text-sm text-[#191919] placeholder:text-[#666666] focus:border-[#0a66c2] focus:outline-none focus:ring-1 focus:ring-[#0a66c2]';

  return (
    <div className="min-h-screen bg-[#f3f2ef]">
      <header className="border-b border-black/10 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="text-xl font-semibold text-[#0a66c2]">
            LPNU Connect
          </Link>
          <Link to="/" className="text-sm font-semibold text-[#404040] hover:text-[#0a66c2]">
            Back to home
          </Link>
        </div>
      </header>

      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-6xl flex-col items-center justify-center px-4 py-10 sm:px-6">
        <div className="mb-6 w-full max-w-md text-center">
          <h1 className="text-3xl font-semibold text-[#191919] sm:text-4xl">
            {isForgot ? 'Reset password' : isLogin ? 'Sign in' : 'Join LPNU Connect'}
          </h1>
          <p className="mt-2 text-sm text-[#404040]">
            {isForgot
              ? 'Enter your account email. Password reset delivery will be connected when the backend endpoint is ready.'
              : 'Email and password stored securely. Same account works across devices.'}
          </p>
        </div>

        <div className="w-full max-w-md rounded-lg border border-black/10 bg-white p-8 shadow-md">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {isRegister ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#191919]" htmlFor="name">
                    Full name
                  </label>
                  <input
                    id="name"
                    className={field}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="faculty">
                      Faculty
                    </label>
                    <input
                      id="faculty"
                      className={field}
                      value={faculty}
                      onChange={(e) => setFaculty(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="group">
                      Group
                    </label>
                    <input
                      id="group"
                      className={field}
                      value={group}
                      onChange={(e) => setGroup(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold" htmlFor="course">
                    Course (1-6)
                  </label>
                  <input
                    id="course"
                    className={field}
                    type="number"
                    min={1}
                    max={6}
                    value={course}
                    onChange={(e) => setCourse(Number(e.target.value))}
                    required
                  />
                </div>
              </>
            ) : null}

            <div>
              <label className="mb-1 block text-xs font-semibold" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                className={field}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            {!isForgot ? (
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="password">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  className={field}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={isRegister ? 8 : undefined}
                />
                {isRegister ? (
                  <p className="mt-1 text-xs text-[#666666]">
                    8+ chars · uppercase · lowercase · digit · special character (e.g.{' '}
                    <code className="rounded bg-black/5 px-1">Lpnu2026!</code>)
                  </p>
                ) : null}
              </div>
            ) : null}

            {msg ? (
              <pre className="whitespace-pre-wrap text-sm text-red-600 font-sans">{msg}</pre>
            ) : null}
            {forgotSent ? (
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
                Placeholder: if this email exists, a reset link will be sent once password recovery is enabled.
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 w-full rounded-full bg-[#0a66c2] py-3 text-sm font-semibold text-white hover:bg-[#004182] disabled:opacity-60"
            >
              {loading ? 'Please wait...' : isForgot ? 'Continue' : isLogin ? 'Sign in' : 'Create account'}
            </button>
          </form>

          {isLogin ? (
            <div className="mt-4 text-center">
              <button
                type="button"
                className="text-sm font-semibold text-[#0a66c2] hover:underline"
                onClick={() => switchMode('forgot')}
              >
                Forgot password?
              </button>
            </div>
          ) : null}

          <div className="mt-6 border-t border-black/10 pt-6 text-center text-sm text-[#404040]">
            {isForgot
              ? 'Remembered your password? '
              : isLogin
                ? "Don't have an account? "
                : 'Already registered? '}
            <button
              type="button"
              className="font-semibold text-[#0a66c2] hover:underline"
              onClick={() => switchMode(isLogin ? 'register' : 'login')}
            >
              {isLogin ? 'Join now' : 'Sign in'}
            </button>
          </div>
        </div>

        {import.meta.env.VITE_DEV_AUTH_SECRET ? (
          <div className="mt-10 w-full max-w-md rounded-lg border border-dashed border-black/20 bg-white/80 p-4 text-left text-sm">
            <p className="font-semibold text-[#191919]">Developer</p>
            <button
              type="button"
              className="mt-3 text-xs font-semibold text-[#0a66c2] hover:underline"
              onClick={() =>
                void bootstrapEmptyDatabase()
                  .then((r) => setMsg(r.message))
                  .catch((e) => setMsg(String(e)))
              }
            >
              Bootstrap empty Postgres (if no users)
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default Auth;

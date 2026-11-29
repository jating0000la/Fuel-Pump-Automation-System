import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-brand-700 via-brand-600 to-brand-800 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex h-16 w-16 rounded-2xl bg-white/20 backdrop-blur items-center justify-center font-bold text-3xl text-white mb-3 shadow-lg">
            P
          </div>
          <h1 className="text-2xl font-bold text-white">Pump System Cloud</h1>
          <p className="text-sm text-brand-100 mt-1">Sign in to continue</p>
        </div>
        <form onSubmit={submit} className="card">
          <div className="space-y-4">
            <Input label="Username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
            <Input label="Password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
            {error && <p className="text-sm text-accent-red">{error}</p>}
            <Button type="submit" loading={loading} className="w-full">Sign In</Button>
          </div>
        </form>
        <p className="text-center text-xs text-brand-200 mt-4">© Pump System Cloud Edition</p>
      </div>
    </main>
  );
}

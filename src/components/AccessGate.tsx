import { useState, useEffect, type FormEvent, type ReactNode } from 'react';
import { Lock, Mountain } from 'lucide-react';

// パスワード保護のON/OFF（解除したいときは false に変更）
const ACCESS_GATE_ENABLED = true;

// 閲覧用パスワードの SHA-256 ハッシュ（平文はソースに含めない）
const EXPECTED_HASH =
  (import.meta.env.VITE_ACCESS_GATE_HASH as string | undefined) ||
  '6a06daca4e776b21f44fe8f9e8f7b7349f809fd84bd969c338c36c5a677a50c9';

const STORAGE_KEY = 'tozan_logger_access_gate_v1';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24時間

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readStoredAuthorization(): boolean {
  try {
    if (window.location.search.includes('logout=1')) {
      localStorage.removeItem(STORAGE_KEY);
      return false;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { hash?: string; expiresAt?: number };
    if (
      parsed.hash === EXPECTED_HASH &&
      typeof parsed.expiresAt === 'number' &&
      parsed.expiresAt > Date.now()
    ) {
      return true;
    }
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  return false;
}

export function AccessGate({ children }: { children: ReactNode }) {
  const [authorized, setAuthorized] = useState<boolean>(() =>
    ACCESS_GATE_ENABLED ? readStoredAuthorization() : true,
  );
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (window.location.search.includes('logout=1')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('logout');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  if (!ACCESS_GATE_ENABLED || authorized) {
    return <>{children}</>;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const hash = await sha256Hex(password.trim());
      if (hash === EXPECTED_HASH) {
        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ hash, expiresAt: Date.now() + SESSION_TTL_MS }),
          );
        } catch {
          // ignore storage errors
        }
        setAuthorized(true);
      } else {
        setError('パスワードが正しくありません。もう一度ご確認ください。');
        setPassword('');
      }
    } catch {
      setError('認証処理に失敗しました。HTTPS環境で再度お試しください。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        fontFamily:
          '"BIZ UDPGothic", "Yu Gothic UI", "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif',
      }}
    >
      <main
        style={{
          width: '100%',
          maxWidth: '400px',
          background: '#ffffff',
          borderRadius: '14px',
          padding: '28px 24px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.35)',
          color: '#0f172a',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '11.5px',
            fontWeight: 700,
            color: '#0369a1',
            background: '#e0f2fe',
            padding: '4px 10px',
            borderRadius: '999px',
            marginBottom: '12px',
          }}
        >
          <Mountain size={14} />
          <span>関係者確認用</span>
        </div>

        <h1
          style={{
            fontSize: '18px',
            fontWeight: 800,
            lineHeight: 1.4,
            margin: '0 0 8px',
          }}
        >
          利尻山 登山者カウンター解析システム
        </h1>

        <p
          style={{
            fontSize: '13px',
            color: '#475569',
            lineHeight: 1.6,
            margin: '0 0 18px',
          }}
        >
          閲覧用パスワードを入力して「開く」を押してください。
        </p>

        {error && (
          <div
            role="alert"
            style={{
              marginBottom: '14px',
              padding: '9px 11px',
              borderRadius: '8px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              fontSize: '12.5px',
              fontWeight: 700,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label
            htmlFor="tozan-access-pw"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '12.5px',
              fontWeight: 700,
              marginBottom: '6px',
              color: '#1e293b',
            }}
          >
            <Lock size={13} />
            <span>パスワード</span>
          </label>
          <input
            id="tozan-access-pw"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            autoFocus
            required
            placeholder="パスワードを入力"
            style={{
              width: '100%',
              fontSize: '16px',
              padding: '12px 13px',
              border: '1.5px solid #cbd5e1',
              borderRadius: '9px',
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
          <button
            type="submit"
            disabled={submitting}
            style={{
              width: '100%',
              marginTop: '14px',
              padding: '12px',
              border: 'none',
              borderRadius: '9px',
              background: submitting ? '#64748b' : '#0284c7',
              color: '#ffffff',
              fontSize: '15px',
              fontWeight: 800,
              cursor: submitting ? 'wait' : 'pointer',
            }}
          >
            {submitting ? '確認中...' : '開く'}
          </button>
        </form>
      </main>
    </div>
  );
}

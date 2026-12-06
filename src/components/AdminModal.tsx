import React, { useState, useEffect } from 'react';
import { Lock, Unlock, CheckCircle, X, AlertCircle, LogOut, ShieldCheck } from 'lucide-react';
import { signInAdmin, signOutAdmin } from '../utils/firebaseAuth';
import { isFirebaseConfigured } from '../config/firebaseConfig';

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAdmin: boolean;
  adminEmail?: string | null;
  adminUid?: string | null;
  onSignedOut?: () => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  isOpen,
  onClose,
  isAdmin,
  adminEmail,
  adminUid,
  onSignedOut,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fbReady = isFirebaseConfigured();

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setError('');
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      await signInAdmin(email, password);
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ログインに失敗しました。');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setError('');
    setIsSubmitting(true);
    try {
      await signOutAdmin();
      onSignedOut?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ログアウトに失敗しました。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '1rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: '440px',
          padding: '1.75rem',
          borderRadius: '16px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)',
          position: 'relative',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="閉じる"
          style={{
            position: 'absolute',
            top: '1.25rem',
            right: '1.25rem',
            background: 'none',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            padding: '0.25rem',
          }}
        >
          <X size={20} />
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: '1.25rem',
          }}
        >
          <div
            style={{
              padding: '0.65rem',
              borderRadius: '12px',
              backgroundColor: isAdmin ? 'rgba(16, 185, 129, 0.15)' : 'rgba(59, 130, 246, 0.15)',
              color: isAdmin ? '#10b981' : '#3b82f6',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isAdmin ? <Unlock size={22} /> : <Lock size={22} />}
          </div>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              {isAdmin ? '管理者認証済み (Firebase Auth)' : '管理者ログイン (Firebase Auth)'}
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0.15rem 0 0' }}>
              {isAdmin
                ? 'ログ追加・削除・クラウド同期が許可されています。'
                : '登録済みの管理者アカウントでサインインしてください。'}
            </p>
          </div>
        </div>

        {isAdmin ? (
          <div>
            <div
              style={{
                padding: '1rem',
                borderRadius: '10px',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                color: '#10b981',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
                marginBottom: '1.25rem',
                fontSize: '0.88rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                <CheckCircle size={18} />
                <span>管理者モードが有効です</span>
              </div>
              {adminEmail && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                  ログイン中: <strong>{adminEmail}</strong>
                </div>
              )}
              {adminUid && (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                  UID: <code>{adminUid}</code>
                </div>
              )}
            </div>

            {error && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  color: '#ef4444',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  marginBottom: '0.9rem',
                }}
              >
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              disabled={isSubmitting}
              className="button button-secondary"
              style={{
                width: '100%',
                padding: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                color: '#ef4444',
                borderColor: '#ef4444',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
              }}
            >
              <LogOut size={16} />
              <span>{isSubmitting ? 'ログアウト中...' : 'ログアウト（閲覧専用モードへ戻す）'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {!fbReady && (
              <div
                style={{
                  padding: '0.75rem',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                  color: '#b45309',
                  fontSize: '0.82rem',
                }}
              >
                Firebase 接続設定が未構成のためログインできません。
              </div>
            )}

            <div>
              <label
                htmlFor="admin-email"
                style={{
                  display: 'block',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  marginBottom: '0.35rem',
                }}
              >
                管理者メールアドレス
              </label>
              <input
                id="admin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                autoComplete="username"
                autoFocus
                required
                disabled={isSubmitting || !fbReady}
                className="input"
                style={{
                  width: '100%',
                  padding: '0.7rem 0.95rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                style={{
                  display: 'block',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  marginBottom: '0.35rem',
                }}
              >
                パスワード
              </label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="パスワードを入力..."
                autoComplete="current-password"
                required
                disabled={isSubmitting || !fbReady}
                className="input"
                style={{
                  width: '100%',
                  padding: '0.7rem 0.95rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                }}
              />
            </div>

            {error && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.45rem',
                  color: '#ef4444',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  lineHeight: 1.45,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || !fbReady}
              className="button button-primary"
              style={{
                width: '100%',
                padding: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                fontWeight: 700,
                fontSize: '0.95rem',
                cursor: isSubmitting || !fbReady ? 'not-allowed' : 'pointer',
                opacity: isSubmitting || !fbReady ? 0.7 : 1,
              }}
            >
              <ShieldCheck size={18} />
              <span>{isSubmitting ? '認証中...' : '管理者としてサインイン'}</span>
            </button>

            <p style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
              ※ Firestore の書き込みはサーバー側のセキュリティルールで許可済み管理者アカウントのみに制限されます。
            </p>
          </form>
        )}
      </div>
    </div>
  );
};

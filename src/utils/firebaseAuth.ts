import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirebaseApp } from './firebaseStorage';

const LEGACY_ADMIN_STORAGE_KEYS = [
  'tozan_admin_unlocked',
  'tozan_admin_passcode_v1',
];

function clearLegacyAdminStorage(): void {
  try {
    for (const key of LEGACY_ADMIN_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // localStorage unavailable
  }
}

function getAllowedAdminUids(): string[] {
  const raw = (import.meta.env.VITE_FIREBASE_ADMIN_UIDS || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);
}

export function isAuthorizedAdminUser(user: User | null): boolean {
  if (!user) return false;
  const allowedUids = getAllowedAdminUids();
  if (allowedUids.length === 0) return true;
  return allowedUids.includes(user.uid);
}

function getFirebaseAuthInstance(): Auth | null {
  const app = getFirebaseApp();
  if (!app) return null;
  try {
    return getAuth(app);
  } catch (error) {
    console.error('Firebase Auth initialization failed:', error);
    return null;
  }
}

export function subscribeAdminAuth(callback: (user: User | null) => void): () => void {
  clearLegacyAdminStorage();
  const auth = getFirebaseAuthInstance();
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    callback(isAuthorizedAdminUser(user) ? user : null);
  });
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'メールアドレスまたはパスワードが正しくありません。';
    case 'auth/invalid-email':
      return 'メールアドレスの形式が正しくありません。';
    case 'auth/too-many-requests':
      return 'ログイン試行回数が上限に達しました。しばらく時間をおいてから再試行してください。';
    case 'auth/operation-not-allowed':
      return 'Firebase Console で「メール / パスワード」ログインが有効化されていません。';
    case 'auth/user-disabled':
      return 'この管理者アカウントは無効化されています。';
    case 'auth/network-request-failed':
      return 'ネットワークエラーが発生しました。接続を確認して再試行してください。';
    default:
      return error instanceof Error
        ? error.message
        : '認証に失敗しました。Firebase 設定とアカウント情報を確認してください。';
  }
}

export async function signInAdmin(email: string, password: string): Promise<User> {
  const auth = getFirebaseAuthInstance();
  if (!auth) {
    throw new Error('Firebase が設定されていないためログインできません。');
  }
  const trimmedEmail = email.trim();
  if (!trimmedEmail || !password) {
    throw new Error('メールアドレスとパスワードを入力してください。');
  }

  try {
    const credential = await signInWithEmailAndPassword(auth, trimmedEmail, password);
    if (!isAuthorizedAdminUser(credential.user)) {
      await signOut(auth);
      throw new Error('このアカウントには管理者権限が付与されていません。');
    }
    return credential.user;
  } catch (error) {
    if (error instanceof Error && error.message.includes('管理者権限')) {
      throw error;
    }
    throw new Error(formatFirebaseAuthError(error));
  }
}

export async function signOutAdmin(): Promise<void> {
  clearLegacyAdminStorage();
  const auth = getFirebaseAuthInstance();
  if (!auth) return;
  await signOut(auth);
}

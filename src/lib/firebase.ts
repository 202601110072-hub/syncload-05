import { initializeApp, getApps } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = '202601110072@mitaoe.ac.in';

export const isFirebaseConfigured = Boolean(
  firebaseConfig.projectId &&
    firebaseConfig.projectId !== 'remixed-project-id' &&
    firebaseConfig.apiKey &&
    firebaseConfig.firestoreDatabaseId,
);

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const firebaseProjectMeta = {
  projectId: firebaseConfig.projectId,
  databaseId: firebaseConfig.firestoreDatabaseId,
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFriendlyDbError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  let inner = raw;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (typeof parsed.error === 'string') inner = parsed.error;
  } catch {
    // plain message
  }
  const lower = inner.toLowerCase();
  if (lower.includes('the client is offline') || lower.includes('unavailable')) {
    return 'Database unreachable (client offline). Simulation Mode remains fully available.';
  }
  if (lower.includes('quota exceeded')) {
    return 'Daily free-tier Firestore quota exceeded. Quota resets at midnight Pacific.';
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Permission denied by database security rules. Verify your assigned role or linked faculty/student code.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing authentication.';
  }
  if (lower.includes('popup-blocked')) {
    return 'Browser blocked the sign-in popup. Please allow popups for this site and try again.';
  }
  return inner.length > 220 ? `${inner.slice(0, 217)}...` : inner;
}

export type ConnectivityState = 'checking' | 'online' | 'offline';

let cachedProbe: Promise<ConnectivityState> | null = null;

/**
 * Startup connectivity check against Firestore server.
 * Permission denial on test/connection confirms the server was reached online.
 */
export function testConnection(force = false): Promise<ConnectivityState> {
  if (!isFirebaseConfigured) return Promise.resolve('offline');
  if (!force && cachedProbe) return cachedProbe;
  cachedProbe = (async () => {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return 'online' as const;
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('the client is offline') ||
          error.message.includes('Failed to get document because the client is offline'))
      ) {
        console.error('Please check your Firebase configuration.');
        return 'offline' as const;
      }
      // Reached Firestore server (e.g. permission-denied on default-deny test doc)
      return 'online' as const;
    }
  })();
  return cachedProbe;
}

if (typeof window !== 'undefined' && isFirebaseConfigured) {
  void testConnection();
}

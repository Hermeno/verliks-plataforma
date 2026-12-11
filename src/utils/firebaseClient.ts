import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { clearGoogleCalendarAccessToken } from './calendarTokenStore';

export const AUTHORIZED_USER_EMAILS = [
  'wagnergoisoficial@gmail.com',
  'danycleanenpro@gmail.com',
  'hmacamo@estudantes.unisced.edu.mz',
] as const;

export const firebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// `npm run local`: base de dados e login no emulador da máquina, nunca na base real.
const USE_EMULATOR = import.meta.env.VITE_FIREBASE_EMULATOR === 'true';

export const db =
  !USE_EMULATOR && // o emulador só guarda a base (default) entre arranques
  firebaseConfig.firestoreDatabaseId &&
  firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId)
    : getFirestore(firebaseApp);

function createResilientAuth(): Auth {
  try {
    return initializeAuth(firebaseApp, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(firebaseApp);
  }
}

export const auth = createResilientAuth();
// E-mails de confirmação e de nova senha saem em português.
auth.languageCode = 'pt-BR';

if (USE_EMULATOR) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

function createPrimaryGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: 'select_account',
  });
  return provider;
}

export function isAuthorizedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (AUTHORIZED_USER_EMAILS as readonly string[]).includes(normalized);
}

export function isAuthorizedFirebaseUser(user: User | null): boolean {
  return Boolean(
    user && user.email && user.emailVerified && isAuthorizedEmail(user.email)
  );
}

async function keepAuthorizedOnly(user: User): Promise<User> {
  if (isAuthorizedFirebaseUser(user)) return user;
  clearGoogleCalendarAccessToken();
  await auth.signOut().catch(() => undefined);
  throw new Error(
    `A conta ${user?.email || 'conta desconhecida'} não está autorizada a acessar o Dany Clean Pro.`
  );
}

export async function signInPrimaryWithGoogle(): Promise<User> {
  const provider = createPrimaryGoogleProvider();
  const result = await signInWithPopup(auth, provider);
  return keepAuthorizedOnly(result.user);
}

export async function signInPrimaryWithEmail(
  email: string,
  password: string
): Promise<User> {
  const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
  if (!user.emailVerified) {
    // Sem e-mail confirmado ninguém entra; reenvia o link para a pessoa não ficar presa.
    await sendEmailVerification(user).catch(() => undefined);
    await auth.signOut().catch(() => undefined);
    throw new Error(
      `Confirme seu e-mail antes de entrar: abra o link que enviamos para ${user.email} (veja também o spam).`
    );
  }
  return keepAuthorizedOnly(user);
}

/** Cria a conta, manda o link de confirmação e sai: só entra depois de confirmar. */
export async function signUpPrimaryWithEmail(
  name: string,
  email: string,
  password: string
): Promise<string> {
  const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    await updateProfile(user, { displayName: name.trim() });
    await sendEmailVerification(user);
  } finally {
    await auth.signOut().catch(() => undefined);
  }
  return user.email || email.trim();
}

export function sendPrimaryPasswordReset(email: string): Promise<void> {
  return sendPasswordResetEmail(auth, email.trim());
}

export async function signOutPrimarySession(): Promise<void> {
  clearGoogleCalendarAccessToken();
  await auth.signOut();
}

export function subscribePrimaryAuth(
  callback: (user: User | null, authorized: boolean) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearGoogleCalendarAccessToken();
    }
    callback(user, isAuthorizedFirebaseUser(user));
  });
}

export async function getCurrentFirebaseIdToken(
  forceRefresh = false
): Promise<string | null> {
  const user = auth.currentUser;
  if (!user || !isAuthorizedFirebaseUser(user)) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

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
  path: string | null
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
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

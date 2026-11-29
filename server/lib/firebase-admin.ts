import type { DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

let initPromise: Promise<import('firebase-admin/auth').Auth> | null = null;

async function getLazyFirebaseAuth(): Promise<import('firebase-admin/auth').Auth> {
  if (!initPromise) {
    initPromise = (async () => {
      const [{ getApp, getApps, initializeApp }, { getAuth }] = await Promise.all([
        import('firebase-admin/app'),
        import('firebase-admin/auth'),
      ]);
      const app = getApps().length
        ? getApp()
        : initializeApp({
            projectId: firebaseConfig.projectId,
          });
      return getAuth(app);
    })();
  }
  return initPromise;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const auth = await getLazyFirebaseAuth();
  return auth.verifyIdToken(idToken);
}

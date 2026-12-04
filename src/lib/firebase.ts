import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Incident, Project, UserAccount } from '../types/incidentpilot';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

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

export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function syncFirebaseUserProfile(user: UserAccount) {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const uid = auth.currentUser.uid;
  const publicPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    const existing = await getDocFromServer(doc(db, 'users', uid));
    if (!existing.exists()) {
      await setDoc(doc(db, 'users', uid), {
        uid,
        name: user.name.slice(0, 120),
        role: user.role,
        title: (user.title || 'Engineer').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'users', uid, 'private', 'info'), {
        uid,
        email: (auth.currentUser.email || user.email).slice(0, 254),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${publicPath} | ${privatePath}`);
  }
}

export async function syncProjectToFirestore(project: Project) {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const uid = auth.currentUser.uid;
  const projectPath = `projects/${project.projectId}`;
  try {
    const snap = await getDocFromServer(doc(db, 'projects', project.projectId));
    if (!snap.exists()) {
      await setDoc(doc(db, 'projects', project.projectId), {
        projectId: project.projectId.slice(0, 128),
        projectName: project.projectName.slice(0, 120),
        description: (project.description || '').slice(0, 2000),
        ownerId: uid,
        status: project.status,
        isSampleData: project.isSampleData,
        environments: project.environments.slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, projectPath);
  }
}

export async function syncIncidentToFirestore(incident: Incident) {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const uid = auth.currentUser.uid;
  const incidentPath = `projects/${incident.projectId}/incidents/${incident.incidentId}`;
  try {
    const snap = await getDocFromServer(
      doc(db, 'projects', incident.projectId, 'incidents', incident.incidentId)
    );
    if (!snap.exists()) {
      await setDoc(doc(db, 'projects', incident.projectId, 'incidents', incident.incidentId), {
        incidentId: incident.incidentId.slice(0, 128),
        projectId: incident.projectId.slice(0, 128),
        serviceId: incident.serviceId.slice(0, 128),
        title: incident.title.slice(0, 200),
        description: (incident.description || '').slice(0, 5000),
        severity: incident.severity,
        status: incident.status,
        source: (incident.source || 'Manual').slice(0, 100),
        assignedUserId: (incident.assignedUserId || uid).slice(0, 128),
        environment: incident.environment,
        isSampleData: incident.isSampleData,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, incidentPath);
  }
}

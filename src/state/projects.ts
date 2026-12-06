/** Projects live in the browser's IndexedDB: nothing leaves the computer. */
import { APP_SLUG } from '../config';

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  summary: string;
}
export interface ProjectRecord extends ProjectMeta {
  data: unknown;
}

const DB = `${APP_SLUG}-projects`;
const STORE = 'projects';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function listProjects(): Promise<ProjectMeta[]> {
  const all = await tx<ProjectRecord[]>('readonly', (s) => s.getAll() as IDBRequest<ProjectRecord[]>);
  return all.map(({ data: _d, ...m }) => m).sort((a, b) => b.updatedAt - a.updatedAt);
}
export const getProject = (id: string) => tx<ProjectRecord | undefined>('readonly', (s) => s.get(id) as IDBRequest<ProjectRecord | undefined>);
export const putProject = (rec: ProjectRecord) => tx('readwrite', (s) => s.put(rec));
export const deleteProject = (id: string) => tx('readwrite', (s) => s.delete(id));

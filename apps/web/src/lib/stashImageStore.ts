import { readStoredPromptStashEntries, usePromptStashStore } from "../promptStashStore";

// Stashed images live in IndexedDB rather than localStorage so large or numerous
// screenshots are stored losslessly without hitting localStorage's ~5MB origin cap.
const DATABASE_NAME = "t3code:stash-images";
const STORE_NAME = "images";
// Another tab may have written an image whose stash entry has not finalized yet.
const PRUNE_MIN_AGE_MS = 60 * 60 * 1000;

interface StoredStashImage {
  readonly file: File;
  readonly savedAt: number;
}

let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.addEventListener("upgradeneeded", () => {
      request.result.createObjectStore(STORE_NAME);
    });
    request.addEventListener("success", () => {
      const db = request.result;
      const forget = () => {
        database = undefined;
        db.close();
      };
      db.addEventListener("close", forget);
      db.addEventListener("versionchange", forget);
      resolve(db);
    });
    request.addEventListener("error", () => {
      database = undefined;
      reject(request.error);
    });
  }));
}

async function withStore<A>(
  mode: IDBTransactionMode,
  use: (store: IDBObjectStore) => IDBRequest<A> | void,
): Promise<A | undefined> {
  const transaction = (await openDatabase()).transaction(STORE_NAME, mode);
  const request = use(transaction.objectStore(STORE_NAME));
  await new Promise<void>((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("abort", () => reject(transaction.error));
    transaction.addEventListener("error", () => reject(transaction.error));
  });
  return request?.result;
}

export function isStashImageStoreAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

export function stashImageStorageKey(entryId: string, imageId: string): string {
  return `${entryId}:${imageId}`;
}

export async function saveStashImage(storageKey: string, file: File): Promise<boolean> {
  if (!isStashImageStoreAvailable()) return false;
  try {
    const entry: StoredStashImage = { file, savedAt: Date.now() };
    await withStore("readwrite", (store) => store.put(entry, storageKey));
    return true;
  } catch {
    return false;
  }
}

export async function readStashImage(storageKey: string): Promise<File | null> {
  if (!isStashImageStoreAvailable()) return null;
  try {
    const entry = (await withStore("readonly", (store) => store.get(storageKey))) as
      | StoredStashImage
      | undefined;
    return entry?.file instanceof File ? entry.file : null;
  } catch {
    return null;
  }
}

export function deleteStashImages(storageKeys: ReadonlyArray<string>): void {
  if (!isStashImageStoreAvailable() || storageKeys.length === 0) return;
  void withStore("readwrite", (store) => {
    for (const key of storageKeys) store.delete(key);
  }).catch(() => undefined);
}

function referencedStashImageKeys(): Set<string> {
  const keys = new Set<string>();
  for (const entry of usePromptStashStore.getState().entries) {
    for (const attachment of entry.attachments) {
      if (attachment.storageKey !== undefined) keys.add(attachment.storageKey);
    }
  }
  // Other tabs' stashes reach this tab only through storage.
  for (const entry of readStoredPromptStashEntries() ?? []) {
    for (const attachment of entry.attachments) {
      if (attachment.storageKey !== undefined) keys.add(attachment.storageKey);
    }
  }
  return keys;
}

export function pruneOrphanedStashImages(now = Date.now()): void {
  if (!isStashImageStoreAvailable()) return;
  const keep = referencedStashImageKeys();
  void withStore("readwrite", (store) => {
    const request = store.openCursor();
    request.addEventListener("success", () => {
      const cursor = request.result;
      if (!cursor) return;
      const entry = cursor.value as StoredStashImage;
      if (!keep.has(String(cursor.key)) && now - entry.savedAt > PRUNE_MIN_AGE_MS) {
        cursor.delete();
      }
      cursor.continue();
    });
  }).catch(() => undefined);
}

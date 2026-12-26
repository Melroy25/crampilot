// Local-first persistence: IndexedDB for page text (can be hundreds of MB of PDFs → only text is kept),
// localStorage for small metadata. Works with zero configuration.
"use client";
import type { PdfPage } from "@/types/workspace";

const DB_NAME = "knowflow";
const STORE = "pages";
const IMAGES = "images"; // page images waiting for AI re-reading (handwriting / weak scans)
const FILES = "files"; // the original PDF, so a source page can be shown with its sentence highlighted

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 3);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES);
        if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES);
      };
      req.onsuccess = () => {
        req.result.onversionchange = () => {
          req.result.close();
          dbPromise = null;
        };
        resolve(req.result);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/* ---- original PDF files (stay on this device) ---- */
export async function saveFile(docId: string, file: Blob) {
  await tx("readwrite", (s) => s.put(file, docId), FILES);
}
export async function loadFile(docId: string): Promise<Blob | null> {
  try {
    return ((await tx("readonly", (s) => s.get(docId), FILES)) as Blob | undefined) ?? null;
  } catch {
    return null;
  }
}
export async function deleteFile(docId: string) {
  await tx("readwrite", (s) => s.delete(docId), FILES);
}

/* ---- queued page images ---- */
const imgKey = (docId: string, page: number) => `${docId}:${String(page).padStart(5, "0")}`;

export async function saveImage(docId: string, page: number, image: Blob) {
  await tx("readwrite", (s) => s.put(image, imgKey(docId, page)), IMAGES);
}
export async function loadImage(docId: string, page: number): Promise<Blob | null> {
  try {
    return ((await tx("readonly", (s) => s.get(imgKey(docId, page)), IMAGES)) as Blob | undefined) ?? null;
  } catch {
    return null;
  }
}
export async function deleteImage(docId: string, page: number) {
  await tx("readwrite", (s) => s.delete(imgKey(docId, page)), IMAGES).catch(() => {});
}
/** Page numbers still waiting for AI re-reading, in order. */
export async function pendingImagePages(docId: string): Promise<number[]> {
  try {
    const keys = (await tx("readonly", (s) => s.getAllKeys(IDBKeyRange.bound(`${docId}:`, `${docId}:\uffff`)), IMAGES)) as string[];
    return keys.map((k) => Number(k.split(":").pop())).filter(Number.isFinite).sort((a, b) => a - b);
  } catch {
    return [];
  }
}
export async function deleteImages(docId: string) {
  await tx("readwrite", (s) => s.delete(IDBKeyRange.bound(`${docId}:`, `${docId}:\uffff`)), IMAGES).catch(() => {});
}

export async function savePages(docId: string, pages: PdfPage[]) {
  const existing = (await loadPages(docId)) ?? [];
  const byPage = new Map(existing.map((p) => [p.page, p]));
  for (const p of pages) byPage.set(p.page, p);
  const merged = [...byPage.values()].sort((a, b) => a.page - b.page);
  await tx("readwrite", (s) => s.put(merged, docId));
}

export async function loadPages(docId: string): Promise<PdfPage[] | null> {
  try {
    return ((await tx("readonly", (s) => s.get(docId))) as PdfPage[] | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deletePages(docId: string) {
  await tx("readwrite", (s) => s.delete(docId));
  await deleteImages(docId);
}

export async function estimateUsage() {
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    const e = await navigator.storage.estimate();
    return e.usage ?? 0;
  }
  return 0;
}

export function readLS<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLS(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or private mode — ignore */
  }
}

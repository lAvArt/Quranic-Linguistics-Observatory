/**
 * IndexedDB store for ayah records fetched from Quran.com.
 *
 * The corpus tokens are not kept here: they come from one immutable file that
 * the browser cache and the service worker already hold.
 */

const DB_NAME = 'quran-corpus-cache';
const DB_VERSION = 3; // 3: the token store is gone
const OLD_STORE_TOKENS = 'tokens';
const STORE_VERSES = 'verses';
const STORE_METADATA = 'metadata';
const CACHE_POLICY_METADATA_KEY = 'cache-policy';

export const CORPUS_CACHE_POLICY_VERSION = 1;

export interface CacheMetadata {
    key: string;
    lastUpdated: number;
    cachePolicyVersion?: number;
    migrationAppliedAt?: number;
}

class CorpusCache {
    private db: IDBDatabase | null = null;
    private initPromise: Promise<IDBDatabase> | null = null;

    private isBrowser(): boolean {
        return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
    }

    async init(): Promise<IDBDatabase> {
        if (!this.isBrowser()) {
            throw new Error('IndexedDB is not available in this environment');
        }

        if (this.db) return this.db;
        if (this.initPromise) return this.initPromise;

        this.initPromise = new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onerror = () => {
                console.error('[CorpusCache] Failed to open database:', request.error);
                this.initPromise = null;
                reject(request.error);
            };

            // A tab still running the previous release holds the old version
            // open, and the upgrade waits until it closes. Callers must not
            // wait with it: they can fetch the ayah instead. The rejected
            // promise stays, because a second open would queue behind this one
            // and fire no event at all until that tab closes. When it does,
            // onsuccess below still runs and later calls use the database.
            request.onblocked = () => {
                reject(new Error('IndexedDB upgrade is blocked by another tab'));
            };

            request.onsuccess = () => {
                const db = request.result;
                // Let a newer release upgrade while this tab stays open.
                db.onversionchange = () => {
                    db.close();
                    if (this.db === db) {
                        this.db = null;
                        this.initPromise = null;
                    }
                };
                this.db = db;
                resolve(db);
            };

            request.onupgradeneeded = (event) => {
                const db = (event.target as IDBOpenDBRequest).result;

                // Gives a returning visitor back the space the corpus took.
                if (db.objectStoreNames.contains(OLD_STORE_TOKENS)) {
                    db.deleteObjectStore(OLD_STORE_TOKENS);
                }

                // Store for full verses (keyed by surah:ayah)
                if (!db.objectStoreNames.contains(STORE_VERSES)) {
                    const verseStore = db.createObjectStore(STORE_VERSES, { keyPath: 'id' });
                    verseStore.createIndex('by_sura', 'suraId', { unique: false });
                }

                // Store for metadata
                if (!db.objectStoreNames.contains(STORE_METADATA)) {
                    db.createObjectStore(STORE_METADATA, { keyPath: 'key' });
                }
            };
        });

        return this.initPromise;
    }

    async storeVerses(verses: unknown[]): Promise<void> {
        const db = await this.init();
        const tx = db.transaction(STORE_VERSES, 'readwrite');
        const store = tx.objectStore(STORE_VERSES);

        for (const verse of verses) {
            store.put(verse);
        }

        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async getVerse(verseId: string): Promise<unknown | null> {
        const db = await this.init();
        const tx = db.transaction(STORE_VERSES, 'readonly');
        const store = tx.objectStore(STORE_VERSES);

        return new Promise((resolve, reject) => {
            const request = store.get(verseId);
            request.onsuccess = () => resolve(request.result ?? null);
            request.onerror = () => reject(request.error);
        });
    }

    async getVersesBySura(suraId: number): Promise<unknown[]> {
        const db = await this.init();
        const tx = db.transaction(STORE_VERSES, 'readonly');
        const store = tx.objectStore(STORE_VERSES);
        const index = store.index('by_sura');

        return new Promise((resolve, reject) => {
            const request = index.getAll(suraId);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async setMetadata(key: string, data: Partial<CacheMetadata>): Promise<void> {
        const db = await this.init();
        const tx = db.transaction(STORE_METADATA, 'readwrite');
        const store = tx.objectStore(STORE_METADATA);

        store.put({ key, ...data, lastUpdated: Date.now() });

        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async getMetadata(key: string): Promise<CacheMetadata | null> {
        const db = await this.init();
        const tx = db.transaction(STORE_METADATA, 'readonly');
        const store = tx.objectStore(STORE_METADATA);

        return new Promise((resolve, reject) => {
            const request = store.get(key);
            request.onsuccess = () => resolve(request.result ?? null);
            request.onerror = () => reject(request.error);
        });
    }

    async clearCorpusData(): Promise<void> {
        const db = await this.init();
        const tx = db.transaction(STORE_VERSES, 'readwrite');
        tx.objectStore(STORE_VERSES).clear();

        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async ensureCachePolicyVersion(): Promise<boolean> {
        const policy = await this.getMetadata(CACHE_POLICY_METADATA_KEY);
        const currentVersion = typeof policy?.cachePolicyVersion === 'number' ? policy.cachePolicyVersion : 0;

        if (currentVersion >= CORPUS_CACHE_POLICY_VERSION) {
            return false;
        }

        await this.clearCorpusData();
        await this.setMetadata(CACHE_POLICY_METADATA_KEY, {
            cachePolicyVersion: CORPUS_CACHE_POLICY_VERSION,
            migrationAppliedAt: Date.now(),
        });

        return true;
    }

    async clearAll(): Promise<void> {
        const db = await this.init();
        const tx = db.transaction([STORE_VERSES, STORE_METADATA], 'readwrite');
        tx.objectStore(STORE_VERSES).clear();
        tx.objectStore(STORE_METADATA).clear();

        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }
}

export const corpusCache = new CorpusCache();

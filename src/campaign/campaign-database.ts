import {
  failure,
  type CampaignDocumentMutation,
  type CampaignDocumentStore,
  type CampaignRepositoryResult,
} from "./repository-contract";

export const CAMPAIGN_DATABASE = "one-line-per-death:campaign";
const DATABASE_VERSION = 1;
const STORE = "campaign";
const ROOT_KEY = "root";

export function browserIndexedDB(): IDBFactory | null {
  try {
    return typeof indexedDB === "undefined" ? null : indexedDB;
  } catch {
    return null;
  }
}

/**
 * One root record keeps progression and active runs in one IndexedDB commit.
 * Promises settle once, so the first reported cause wins over the abort that follows it.
 */
export class CampaignDatabase implements CampaignDocumentStore {
  constructor(private readonly factory: IDBFactory | null) {}

  private open(): Promise<CampaignRepositoryResult<IDBDatabase>> {
    const { factory } = this;
    return new Promise((resolve) => {
      if (!factory) {
        resolve(failure("unavailable", "이 브라우저에서는 캠페인을 저장할 수 없습니다."));
        return;
      }
      let request: IDBOpenDBRequest;
      try {
        request = factory.open(CAMPAIGN_DATABASE, DATABASE_VERSION);
      } catch (cause) {
        resolve(failure("unavailable", "캠페인 저장소를 열지 못했습니다.", cause));
        return;
      }
      let abandoned = false;
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onblocked = () => {
        abandoned = true;
        resolve(failure("blocked", "다른 창의 캠페인 저장소를 닫고 다시 시도해 주세요."));
      };
      request.onerror = () => {
        resolve(failure("unavailable", "캠페인 저장소를 열지 못했습니다.", request.error));
      };
      request.onsuccess = () => {
        if (abandoned) request.result.close();
        else resolve({ ok: true, value: request.result });
      };
    });
  }

  private async withDatabase<T>(
    use: (db: IDBDatabase, resolve: (result: CampaignRepositoryResult<T>) => void) => void,
  ): Promise<CampaignRepositoryResult<T>> {
    const opened = await this.open();
    if (!opened.ok) return opened;
    try {
      return await new Promise((resolve) => use(opened.value, resolve));
    } finally {
      opened.value.close();
    }
  }

  read(): Promise<CampaignRepositoryResult<unknown | null>> {
    return this.withDatabase((db, resolve) => {
      let transaction: IDBTransaction;
      try {
        transaction = db.transaction(STORE, "readonly");
      } catch (cause) {
        resolve(failure("read", "캠페인 저장 상태를 읽지 못했습니다.", cause));
        return;
      }
      const request = transaction.objectStore(STORE).get(ROOT_KEY);
      request.onsuccess = () => resolve({ ok: true, value: request.result ?? null });
      request.onerror = () =>
        resolve(failure("read", "캠페인 저장 상태를 읽지 못했습니다.", request.error));
      transaction.onabort = () =>
        resolve(failure("read", "캠페인 저장 상태를 읽는 작업이 중단되었습니다.", transaction.error));
    });
  }

  mutate<Result>(
    transform: (current: unknown | null) => CampaignRepositoryResult<CampaignDocumentMutation<Result>>,
  ): Promise<CampaignRepositoryResult<Result>> {
    return this.withDatabase<Result>((db, resolve) => {
      let transaction: IDBTransaction;
      try {
        transaction = db.transaction(STORE, "readwrite");
      } catch (cause) {
        resolve(failure("write", "캠페인 저장 작업을 시작하지 못했습니다.", cause));
        return;
      }
      const cancel = (reason: CampaignRepositoryResult<never>) => {
        resolve(reason);
        transaction.abort();
      };
      const store = transaction.objectStore(STORE);
      const request = store.get(ROOT_KEY);
      request.onerror = () =>
        cancel(failure("read", "기존 캠페인 상태를 읽지 못했습니다.", request.error));
      request.onsuccess = () => {
        let mutation: CampaignRepositoryResult<CampaignDocumentMutation<Result>>;
        try {
          mutation = transform(request.result ?? null);
        } catch (cause) {
          cancel(failure("write", "캠페인 저장 작업을 만들지 못했습니다.", cause));
          return;
        }
        if (!mutation.ok) {
          cancel(mutation);
          return;
        }
        const { document, result } = mutation.value;
        try {
          store.put(document, ROOT_KEY);
        } catch (cause) {
          cancel(failure("write", "캠페인 상태를 저장하지 못했습니다.", cause));
          return;
        }
        transaction.oncomplete = () => resolve({ ok: true, value: result });
      };
      transaction.onerror = () =>
        resolve(failure("write", "캠페인 상태를 저장하지 못했습니다.", transaction.error));
      transaction.onabort = () =>
        resolve(failure("write", "캠페인 저장 작업이 중단되었습니다.", transaction.error));
    });
  }
}

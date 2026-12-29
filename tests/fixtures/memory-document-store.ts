import type {
  CampaignDocumentMutation,
  CampaignDocumentStore,
  CampaignRepositoryResult,
} from "../../src/campaign/repository-contract";

/** IndexedDB 대신 쓰는 저장소. 실제 저장처럼 읽고 쓸 때마다 값을 복사한다. */
export class MemoryDocumentStore implements CampaignDocumentStore {
  current: unknown = null;
  failNextWrite = false;

  async read(): Promise<CampaignRepositoryResult<unknown | null>> {
    return { ok: true, value: structuredClone(this.current) };
  }

  async mutate<Result>(
    transform: (
      current: unknown | null,
    ) => CampaignRepositoryResult<CampaignDocumentMutation<Result>>,
  ): Promise<CampaignRepositoryResult<Result>> {
    const mutation = transform(structuredClone(this.current));
    if (!mutation.ok) return mutation;
    if (this.failNextWrite) {
      this.failNextWrite = false;
      return {
        ok: false,
        error: { code: "write", message: "injected write failure" },
      };
    }
    this.current = structuredClone(mutation.value.document);
    return { ok: true, value: mutation.value.result };
  }
}

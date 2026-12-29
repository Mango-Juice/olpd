import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";

/** 빈 포트에 서버를 열고 `run`이 끝나면 남은 연결까지 닫는다. */
export async function withServer<Result>(
  handler: RequestListener,
  run: (url: string) => Promise<Result>,
): Promise<Result> {
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  try {
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

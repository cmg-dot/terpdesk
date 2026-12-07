import { describe, it } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import tls from "node:tls";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeSelfSignedCert, startTlsProxy } from "../../scripts/marketing/tlsProxy";

/** The loopback TLS proxy that lets the production-mode capture server reach a local Postgres that has no TLS. */

const hasOpenssl = ((): boolean => {
  try {
    execFileSync("openssl", ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const listen = (server: net.Server): Promise<number> => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as net.AddressInfo).port)));

describe("the TLS proxy", { skip: !hasOpenssl && "openssl is not available" }, () => {
  it("answers the Postgres SSL request with S, then carries TLS traffic to the plain backend and back", async () => {
    const dir = mkdtempSync(join(tmpdir(), "shots-tls-"));
    const cert = makeSelfSignedCert(dir);
    const received: Buffer[] = [];
    const backend = net.createServer((s) => s.on("data", (d) => { received.push(d); s.write(Buffer.concat([Buffer.from("echo:"), d])); }));
    const backendPort = await listen(backend);
    const proxy = await startTlsProxy({ listenPort: 0, targetPort: backendPort, keyPem: readFileSync(cert.keyPath), certPem: readFileSync(cert.certPath) });

    const plain = net.connect(proxy.port, "127.0.0.1");
    await new Promise((r) => plain.once("connect", r));
    plain.write(Buffer.from([0, 0, 0, 8, 4, 210, 22, 47])); // the SSLRequest
    const answer: Buffer = await new Promise((r) => plain.once("data", r));
    assert.equal(answer.toString("latin1"), "S");
    const secure = tls.connect({ socket: plain, ca: readFileSync(cert.certPath), servername: "localhost" });
    await new Promise((r) => secure.once("secureConnect", r));
    secure.write("ping");
    const reply: Buffer = await new Promise((r) => secure.once("data", r));
    assert.equal(reply.toString(), "echo:ping");
    assert.equal(Buffer.concat(received).toString(), "ping");

    secure.destroy();
    await proxy.close();
    backend.close();
  });
  it("only ever listens on the loopback address", async () => {
    const dir = mkdtempSync(join(tmpdir(), "shots-tls-"));
    const cert = makeSelfSignedCert(dir);
    const proxy = await startTlsProxy({ listenPort: 0, targetPort: 1, keyPem: readFileSync(cert.keyPath), certPem: readFileSync(cert.certPath) });
    assert.equal(proxy.address, "127.0.0.1");
    await proxy.close();
  });
});

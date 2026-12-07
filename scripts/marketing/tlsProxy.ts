import { execFileSync } from "node:child_process";
import net from "node:net";
import { join } from "node:path";
import tls from "node:tls";

/**
 * A small TLS front for a local Postgres that has no TLS. The app refuses an unencrypted database connection in production mode (src/db/ssl.ts)
 * and the capture server runs in production mode, so it connects here instead: this proxy speaks the Postgres SSL handshake (the client sends
 * an SSLRequest, the server answers "S", then TLS starts), then passes the decrypted bytes to the real database on the same machine. It
 * listens on 127.0.0.1 only, and the certificate is a throwaway made for the run (the app trusts it through DATABASE_CA_CERT).
 */

/** Makes a self-signed certificate for localhost and 127.0.0.1 with openssl, valid for a day. */
export function makeSelfSignedCert(dir: string): { keyPath: string; certPath: string } {
  const keyPath = join(dir, "key.pem");
  const certPath = join(dir, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPath, "-out", certPath, "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], { stdio: "ignore" });
  return { keyPath, certPath };
}

const SSL_REQUEST = Buffer.from([0, 0, 0, 8, 4, 210, 22, 47]);
const HOST = "127.0.0.1";

export interface TlsProxy {
  port: number;
  address: string;
  close: () => Promise<void>;
}

export async function startTlsProxy(opts: { listenPort: number; targetPort: number; keyPem: Buffer; certPem: Buffer }): Promise<TlsProxy> {
  const context = tls.createSecureContext({ key: opts.keyPem, cert: opts.certPem });
  const sockets = new Set<net.Socket>();
  const server = net.createServer((client) => {
    sockets.add(client);
    client.on("close", () => sockets.delete(client));
    client.on("error", () => client.destroy());
    client.once("data", (first) => {
      if (first.length < 8 || !first.subarray(0, 8).equals(SSL_REQUEST)) return client.destroy();
      client.write("S");
      const secure = new tls.TLSSocket(client, { isServer: true, secureContext: context });
      const backend = net.connect(opts.targetPort, HOST);
      sockets.add(backend);
      backend.on("close", () => sockets.delete(backend));
      secure.on("error", () => backend.destroy());
      backend.on("error", () => secure.destroy());
      secure.pipe(backend);
      backend.pipe(secure);
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.listenPort, HOST, resolve);
  });
  return {
    port: (server.address() as net.AddressInfo).port,
    address: HOST,
    close: () => new Promise<void>((resolve) => {
      sockets.forEach((s) => s.destroy());
      server.close(() => resolve());
    }),
  };
}

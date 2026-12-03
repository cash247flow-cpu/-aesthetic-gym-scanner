// A throwaway self-signed certificate for the fake Upstash server (the app only talks to an
// https store). Generated per machine into e2e/.cache (git-ignored); never committed.
//
// It is valid for 2 days and reused between runs, so it is made again when it is missing,
// unreadable, or expires within the next hour (a full run takes a few minutes). Otherwise a stale
// copy makes the server tests that use the store fail locally, while CI, which starts clean, passes.
import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MARGIN_MS = 60 * 60 * 1000;

/** True when the certificate file is readable and still valid for at least `marginMs`. */
export function certUsable(certFile: string, now = Date.now(), marginMs = MARGIN_MS): boolean {
  try {
    const cert = new X509Certificate(fs.readFileSync(certFile));
    const from = Date.parse(cert.validFrom);
    const to = Date.parse(cert.validTo);
    return Number.isFinite(from) && Number.isFinite(to) && from <= now && to - now >= marginMs;
  } catch {
    return false;
  }
}

export function ensureCert(dir = path.resolve(__dirname, "../.cache"), now = Date.now()) {
  const certFile = path.join(dir, "cert.pem");
  const keyFile = path.join(dir, "key.pem");
  if (!fs.existsSync(keyFile) || !certUsable(certFile, now)) {
    fs.mkdirSync(dir, { recursive: true });
    execFileSync(
      "openssl",
      ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1", "-keyout", keyFile, "-out", certFile],
      { stdio: "ignore" },
    );
  }
  return { dir, certFile, keyFile };
}

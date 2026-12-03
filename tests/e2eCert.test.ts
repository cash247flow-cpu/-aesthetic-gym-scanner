// The e2e helper's throwaway certificate is made again when it is missing, unreadable or expiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { certUsable, ensureCert } from "../e2e/support/cert";

const HOUR = 60 * 60 * 1000;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "e2e-cert-"));

test("a missing certificate is made, then reused while it is valid", () => {
  const dir = tmp();
  try {
    const { certFile, keyFile } = ensureCert(dir);
    assert.ok(fs.existsSync(certFile) && fs.existsSync(keyFile));
    assert.ok(certUsable(certFile));
    const before = fs.readFileSync(certFile, "utf8");
    ensureCert(dir);
    assert.equal(fs.readFileSync(certFile, "utf8"), before, "still valid: kept");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an expired, nearly expired or unreadable certificate is replaced", () => {
  const dir = tmp();
  try {
    const { certFile } = ensureCert(dir);
    const first = fs.readFileSync(certFile, "utf8");
    // Three days on, the 2-day certificate has expired; 30 minutes before expiry is too close.
    assert.equal(certUsable(certFile, Date.now() + 3 * 24 * HOUR), false);
    assert.equal(certUsable(certFile, Date.now() + 48 * HOUR - 30 * 60 * 1000), false);
    ensureCert(dir, Date.now() + 3 * 24 * HOUR);
    assert.notEqual(fs.readFileSync(certFile, "utf8"), first, "expired: made again");

    fs.writeFileSync(certFile, "not a certificate");
    assert.equal(certUsable(certFile), false);
    ensureCert(dir);
    assert.ok(certUsable(certFile), "unreadable: made again");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

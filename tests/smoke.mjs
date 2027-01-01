// LanDrop smoke test: chunked upload, SHA-256 verify, download, abort, delete, errors.
// Run from the landrop directory:
//   node tests/smoke.mjs
//   LANDROP_MODE=interpreter node tests/smoke.mjs
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.env.LANDROP_MODE || "cbe";
const exe = process.env.APP_EXE || path.join(root, process.platform === "win32" ? "landrop.exe" : "landrop");
const chpp = process.env.CHPP || path.resolve(root, "../../chronos/chpp.exe");
const port = Number(process.env.LANDROP_PORT || (mode === "interpreter" ? 18789 : 18788));
let base = `http://127.0.0.1:${port}`;
const tmpRoot = path.join(root, "tests", "tmp-" + mode);
const dataDir = path.join(tmpRoot, "received");
const CODE = "TEST42";

if (mode === "cbe" && !fs.existsSync(exe)) {
  console.error(`missing executable: ${exe} (run: chpp cbe landrop.chpp -o landrop.exe)`);
  process.exit(2);
}
if (mode === "interpreter" && !fs.existsSync(chpp)) {
  console.error(`missing chpp: ${chpp}`);
  process.exit(2);
}
fs.rmSync(tmpRoot, { recursive: true, force: true });
fs.mkdirSync(dataDir, { recursive: true });

const env = {
  ...process.env,
  LANDROP_PORT: String(port),
  LANDROP_UI: "ui",
  LANDROP_DIR: dataDir,
  LANDROP_NAME: "Smoke LanDrop",
  LANDROP_CODE: CODE,
  LANDROP_HOST: "192.168.1.20",
};
let serverLog = "";
function spawnServer() {
  const child = mode === "interpreter"
    ? spawn(chpp, ["run", path.join(root, "landrop.chpp")], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] })
    : spawn(exe, [], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (b) => { serverLog += b.toString(); });
  child.stderr.on("data", (b) => { serverLog += b.toString(); });
  return child;
}
let server = spawnServer();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(base + "/api/health");
      if (r.ok) return await r.json();
    } catch {}
    await sleep(100);
  }
  throw new Error("server did not start\n" + serverLog);
}
async function getJson(route) {
  const sep = route.includes("?") ? "&" : "?";
  const r = await fetch(base + route + sep + "code=" + encodeURIComponent(CODE));
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`GET ${route} returned HTTP ${r.status} with non-JSON body: ${text.slice(0, 300)}`);
  }
}
async function post(route, payload) {
  const r = await fetch(base + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`POST ${route} returned HTTP ${r.status} with non-JSON body: ${text.slice(0, 300)}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function initUpload(name, bytes, chunkSize, hashOverride) {
  return await post("/api/upload/init", {
    name,
    size: bytes.length,
    sha256: hashOverride || sha256(bytes),
    chunk_size: chunkSize,
    code: CODE,
  });
}
async function sendChunk(id, index, bytes, chunkSize) {
  const start = index * chunkSize;
  const slice = bytes.subarray(start, Math.min(bytes.length, start + chunkSize));
  return await post("/api/upload/chunk", { id, index, data: slice.toString("base64"), code: CODE });
}
const dlUrl = (name) => `${base}/api/download/${encodeURIComponent(name)}?code=${encodeURIComponent(CODE)}`;
async function uploadAll(name, bytes, chunkSize) {
  const init = await initUpload(name, bytes, chunkSize);
  assert(init.ok, "init failed: " + JSON.stringify(init));
  let last = null;
  for (let i = 0; i < init.total_chunks; i++) {
    last = await sendChunk(init.id, i, bytes, chunkSize);
    if (i < init.total_chunks - 1) {
      assert(last.ok && last.next_index === i + 1, "chunk ack mismatch: " + JSON.stringify(last));
    }
  }
  return { init, last };
}

try {
  const health0 = await waitForServer();
  assert(health0.ok && health0.app === "landrop", "health failed: " + JSON.stringify(health0));
  assert(health0.version === "0.9.0", "version mismatch: " + health0.version);
  assert(health0.upload_ttl_seconds === 3600 && health0.expired_uploads === 0, "default upload TTL mismatch: " + JSON.stringify(health0));
  assert(health0.name === "Smoke LanDrop", "name mismatch: " + health0.name);
  assert(health0.files === 0 && health0.total_bytes === 0, "fresh server should have no files");
  assert(health0.history_count === 0, "fresh server should have no history: " + JSON.stringify(health0));
  assert(health0.max_file_size === 2147483648 && health0.max_chunk_size === 1048576 && health0.max_chunks === 32768,
    "upload limits in health mismatch: " + JSON.stringify(health0));
  assert(health0.share_code === CODE && health0.code_required === true, "share code health mismatch: " + JSON.stringify(health0));
  assert(health0.lan_ip === "192.168.1.20", "LAN IP override mismatch: " + JSON.stringify(health0));
  assert(health0.share_url === `http://192.168.1.20:${port}/?code=${CODE}`, "share URL mismatch: " + JSON.stringify(health0));

  const page = await (await fetch(base + "/")).text();
  assert(page.includes("<title>LanDrop"), "UI page not served");
  assert(page.includes("LAN FILE DROP"), "UI marker missing");
  assert(page.includes("shareCode") && page.includes("qrBox") && page.includes("qrcode.js"), "share UI markers missing");
  assert(page.includes("historyList") && page.includes("上传历史"), "history UI markers missing");
  assert(page.includes("concurrencySelect") && page.includes("同时上传") && page.includes("queue-progress"), "concurrency UI markers missing");
  assert(page.includes("HASH_STREAM_CHUNK") && page.includes("sha256File") && page.includes("createSha256"), "streaming hash UI markers missing");
  assert(page.includes("单文件上限 2 GB") && page.includes("const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024") &&
    page.includes("const CHUNK_SIZE = 1024 * 1024"), "2 GB upload UI markers missing");
  const qrlib = await (await fetch(base + "/qrcode.js")).text();
  assert(qrlib.includes("QR Code Generator for JavaScript"), "QR library not served");
  const files0 = await getJson("/api/files");
  assert(files0.ok && files0.count === 0 && files0.files.length === 0, "initial files list should be empty");
  const history0 = await getJson("/api/history");
  assert(history0.ok && history0.count === 0 && history0.history.length === 0, "initial history should be empty: " + JSON.stringify(history0));

  const noCodeInit = await post("/api/upload/init", { name: "x.txt", size: 1, sha256: "a".repeat(64), chunk_size: 8 });
  assert(noCodeInit.ok === false && /确认码/.test(noCodeInit.error || ""), "init without code should fail: " + JSON.stringify(noCodeInit));
  const wrongCodeInit = await post("/api/upload/init", { name: "x.txt", size: 1, sha256: "a".repeat(64), chunk_size: 8, code: "WRONG" });
  assert(wrongCodeInit.ok === false && /确认码/.test(wrongCodeInit.error || ""), "init with wrong code should fail: " + JSON.stringify(wrongCodeInit));
  const noCodeDl = await fetch(base + "/api/download/no-such-file.bin");
  assert(noCodeDl.status === 403, "download without code should be 403, got " + noCodeDl.status);
  const noCodeStatus = await fetch(base + "/api/upload/status/not-a-session");
  assert(noCodeStatus.status === 403, "status without code should be 403, got " + noCodeStatus.status);

  const badName = await post("/api/upload/init", { name: "", size: 1, sha256: "a".repeat(64), chunk_size: 8, code: CODE });
  assert(badName.ok === false && /文件名/.test(badName.error || ""), "empty name should fail");
  const badSha = await post("/api/upload/init", { name: "x.txt", size: 1, sha256: "abc", chunk_size: 8, code: CODE });
  assert(badSha.ok === false && /sha256/.test(badSha.error || ""), "bad sha should fail");
  const badSize = await post("/api/upload/init", { name: "x.txt", size: -1, sha256: "a".repeat(64), chunk_size: 8, code: CODE });
  assert(badSize.ok === false && /size/.test(badSize.error || ""), "negative size should fail");
  const badChunk = await post("/api/upload/init", { name: "x.txt", size: 1, sha256: "a".repeat(64), chunk_size: 0, code: CODE });
  assert(badChunk.ok === false && /chunk_size/.test(badChunk.error || ""), "bad chunk_size should fail");
  const badJson = await fetch(base + "/api/upload/init", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert(badJson.status === 400, "malformed JSON should return 400");

  // Binary file with NUL/0xFF/newlines, multiple chunks, name sanitized.
  const payload = Buffer.concat([
    Buffer.from("LanDrop binary \x00\x01\x02\x03\n", "utf8"),
    Buffer.from([0, 255, 254, 128, 127, 10, 13, 0, 42, 99, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
    Buffer.from("结尾数据\n", "utf8"),
  ]);
  const chunkSize = 16;
  const first = await uploadAll("report 2026.bin", payload, chunkSize);
  assert(first.init.stored_name === "report_2026.bin", "stored name sanitize mismatch: " + first.init.stored_name);
  assert(first.init.total_chunks === Math.ceil(payload.length / chunkSize), "total chunks mismatch");
  assert(first.last.ok && first.last.verified === true && first.last.file && first.last.file.size === payload.length, "final chunk should verify: " + JSON.stringify(first.last));
  assert(first.last.file.sha256 === sha256(payload), "metadata sha mismatch");
  assert(first.last.file.chunks === first.init.total_chunks && first.last.file.chunk_size === chunkSize, "metadata chunk mismatch");
  assert(first.last.file.name === "report 2026.bin", "original name should be preserved");
  const onDisk = fs.readFileSync(path.join(dataDir, "report_2026.bin"));
  assert(onDisk.equals(payload), "stored bytes differ from uploaded payload");
  assert(!fs.existsSync(path.join(dataDir, ".parts", first.init.id + ".part")), "part file should be removed after finalize");
  const hist1 = await getJson("/api/history");
  assert(hist1.ok && hist1.count === 1 && hist1.history[0].status === "completed" && hist1.history[0].name === "report 2026.bin" && hist1.history[0].stored_name === "report_2026.bin" && hist1.history[0].size === payload.length && hist1.history[0].sha256 === sha256(payload) && hist1.history[0].verified === true && hist1.history[0].error === "", "completed upload history mismatch: " + JSON.stringify(hist1));

  const dl = await fetch(dlUrl("report_2026.bin"));
  assert(dl.status === 200, "download status mismatch: " + dl.status);
  assert((dl.headers.get("content-type") || "").includes("application/octet-stream"), "download content-type mismatch");
  const dlBytes = Buffer.from(await dl.arrayBuffer());
  assert(dlBytes.equals(payload), "download bytes differ from upload");
  const dlMissing = await fetch(dlUrl("no-such-file.bin"));
  assert(dlMissing.status === 404, "missing download should be 404");

  // Ordering, wrong index, wrong chunk length, abort, unknown session.
  const secondInit = await initUpload("report 2026.bin", payload, chunkSize);
  assert(secondInit.ok && secondInit.stored_name === "report_2026-2.bin", "duplicate name should be suffixed: " + JSON.stringify(secondInit));
  const wrongOrder = await sendChunk(secondInit.id, 1, payload, chunkSize);
  assert(wrongOrder.ok === false && /顺序/.test(wrongOrder.error || ""), "out-of-order chunk should fail");
  const wrongLen = await post("/api/upload/chunk", { id: secondInit.id, index: 0, data: Buffer.from("short").toString("base64"), code: CODE });
  assert(wrongLen.ok === false && /长度/.test(wrongLen.error || ""), "wrong chunk length should fail");
  const wrongChunkCode = await post("/api/upload/chunk", { id: secondInit.id, index: 0, data: Buffer.from("short").toString("base64"), code: "WRONG" });
  assert(wrongChunkCode.ok === false && /确认码/.test(wrongChunkCode.error || ""), "chunk with wrong code should fail");
  const abort = await post("/api/upload/abort", { id: secondInit.id, code: CODE });
  assert(abort.ok, "abort should succeed");
  assert(!fs.existsSync(path.join(dataDir, ".parts", secondInit.id + ".part")), "aborted part should be removed");
  const afterAbort = await sendChunk(secondInit.id, 0, payload, chunkSize);
  assert(afterAbort.ok === false && /不存在/.test(afterAbort.error || ""), "chunk after abort should fail");
  const histAbort = await getJson("/api/history");
  assert(histAbort.ok && histAbort.count === 2 && histAbort.history[0].status === "aborted" && histAbort.history[0].stored_name === "report_2026-2.bin" && histAbort.history[0].verified === false && histAbort.history[1].status === "completed", "abort history mismatch: " + JSON.stringify(histAbort));

  // Zero-byte file.
  const zero = await uploadAll("empty.txt", Buffer.alloc(0), 8);
  assert(zero.init.total_chunks === 1 && zero.last.ok && zero.last.file.size === 0, "zero-byte upload failed: " + JSON.stringify(zero));
  assert(fs.existsSync(path.join(dataDir, "empty.txt")) && fs.statSync(path.join(dataDir, "empty.txt")).size === 0, "zero-byte file missing");
  const zeroDl = await fetch(dlUrl("empty.txt"));
  assert(zeroDl.status === 200 && (await zeroDl.arrayBuffer()).byteLength === 0, "zero-byte download mismatch");
  const histZero = await getJson("/api/history");
  assert(histZero.ok && histZero.count === 3 && histZero.history[0].status === "completed" && histZero.history[0].stored_name === "empty.txt", "zero-byte history mismatch: " + JSON.stringify(histZero));

  // SHA-256 mismatch must reject and leave no file/metadata.
  const badHashInit = await initUpload("corrupt.bin", payload, chunkSize, "0".repeat(64));
  assert(badHashInit.ok, "bad-hash init should be allowed");
  let badLast = null;
  for (let i = 0; i < badHashInit.total_chunks; i++) {
    badLast = await sendChunk(badHashInit.id, i, payload, chunkSize);
  }
  assert(badLast.ok === false && /SHA-256 校验失败/.test(badLast.error || ""), "hash mismatch should fail: " + JSON.stringify(badLast));
  assert(!fs.existsSync(path.join(dataDir, "corrupt.bin")), "hash-mismatch file must not be stored");
  const afterBad = await getJson("/api/files");
  assert(afterBad.ok && afterBad.count === 2, "files count after bad hash mismatch: " + JSON.stringify(afterBad));
  assert(!fs.existsSync(path.join(dataDir, ".parts", badHashInit.id + ".part")), "bad-hash part should be removed");
  const histBad = await getJson("/api/history");
  assert(histBad.ok && histBad.count === 4 && histBad.history[0].status === "failed" && histBad.history[0].stored_name === "corrupt.bin" && histBad.history[0].verified === false && /SHA-256 校验失败/.test(histBad.history[0].error || ""), "failed upload history mismatch: " + JSON.stringify(histBad));

  // List, newest first, delete.
  assert(afterBad.files[0].stored_name === "empty.txt" && afterBad.files[1].stored_name === "report_2026.bin", "files list ordering mismatch");
  const noCodeDelete = await post("/api/delete", { file: "empty.txt" });
  assert(noCodeDelete.ok === false && /确认码/.test(noCodeDelete.error || ""), "delete without code should fail: " + JSON.stringify(noCodeDelete));
  const del = await post("/api/delete", { file: "report_2026.bin", code: CODE });
  assert(del.ok && del.removed === "report_2026.bin", "delete failed: " + JSON.stringify(del));
  assert(!fs.existsSync(path.join(dataDir, "report_2026.bin")), "deleted file still exists");
  const delMissing = await post("/api/delete", { file: "report_2026.bin", code: CODE });
  assert(delMissing.ok === false && /不存在/.test(delMissing.error || ""), "deleting missing file should fail");
  const afterDel = await getJson("/api/files");
  assert(afterDel.ok && afterDel.count === 1 && afterDel.files[0].stored_name === "empty.txt", "files list after delete mismatch");

  const health1 = await getJson("/api/health");
  assert(health1.ok && health1.files === 1 && health1.total_bytes === 0, "health after operations mismatch: " + JSON.stringify(health1));
  const downloadAfterDelete = await fetch(dlUrl("report_2026.bin"));
  assert(downloadAfterDelete.status === 404, "deleted file download should be 404");

  // Restart persistence: metadata and files survive a process restart.
  server.kill();
  await sleep(300);
  server = spawnServer();
  const health2 = await waitForServer();
  const persisted = await getJson("/api/files");
  assert(health2.ok && persisted.ok && persisted.count === 1 && persisted.files[0].stored_name === "empty.txt", "persisted files mismatch after restart: " + JSON.stringify(persisted));
  const persistedHistory = await getJson("/api/history");
  assert(persistedHistory.ok && persistedHistory.count === 4 && persistedHistory.history[0].status === "failed" && persistedHistory.history[3].status === "completed" && persistedHistory.history[3].stored_name === "report_2026.bin", "persisted history mismatch after restart: " + JSON.stringify(persistedHistory));
  const persistedDownload = await fetch(dlUrl("empty.txt"));
  assert(persistedDownload.status === 200, "persisted download should work after restart");

  // Upload session status + resume after a server restart.
  const missingStatus = await getJson("/api/upload/status/not-a-session");
  assert(missingStatus.ok === false && /不存在/.test(missingStatus.error || ""), "missing status should fail");
  const resumePayload = Buffer.from("resume-chunk-test-payload");
  const rInit = await initUpload("resume.bin", resumePayload, 8);
  assert(rInit.ok && rInit.total_chunks > 1, "resume init failed: " + JSON.stringify(rInit));
  const r0 = await sendChunk(rInit.id, 0, resumePayload, 8);
  assert(r0.ok && r0.next_index === 1 && r0.received_bytes === 8, "resume first chunk ack mismatch: " + JSON.stringify(r0));
  const rs1 = await getJson("/api/upload/status/" + encodeURIComponent(rInit.id));
  assert(rs1.ok && rs1.id === rInit.id && rs1.name === "resume.bin" && rs1.size === resumePayload.length && rs1.sha256 === sha256(resumePayload) && rs1.chunk_size === 8 && rs1.total_chunks === rInit.total_chunks && rs1.next_index === 1 && rs1.received_bytes === 8, "status before restart mismatch: " + JSON.stringify(rs1));
  server.kill();
  await sleep(300);
  server = spawnServer();
  const healthResume = await waitForServer();
  assert(healthResume.active_uploads === 1, "active uploads should survive restart: " + JSON.stringify(healthResume));
  const rs2 = await getJson("/api/upload/status/" + encodeURIComponent(rInit.id));
  assert(rs2.ok && rs2.next_index === 1 && rs2.received_bytes === 8 && rs2.name === "resume.bin" && rs2.total_chunks === rInit.total_chunks, "status after restart mismatch: " + JSON.stringify(rs2));
  let rLast = null;
  for (let i = 1; i < rInit.total_chunks; i++) {
    rLast = await sendChunk(rInit.id, i, resumePayload, 8);
    if (i < rInit.total_chunks - 1) {
      assert(rLast.ok && rLast.next_index === i + 1, "resume chunk ack mismatch: " + JSON.stringify(rLast));
    }
  }
  assert(rLast && rLast.ok && rLast.verified === true && rLast.file.size === resumePayload.length && rLast.file.sha256 === sha256(resumePayload), "resume final verify mismatch: " + JSON.stringify(rLast));
  const resumeDl = await fetch(dlUrl(rInit.stored_name));
  assert(resumeDl.status === 200 && Buffer.from(await resumeDl.arrayBuffer()).equals(resumePayload), "resumed download mismatch");
  const statusDone = await getJson("/api/upload/status/" + encodeURIComponent(rInit.id));
  assert(statusDone.ok === false && /不存在/.test(statusDone.error || ""), "completed upload status should be gone: " + JSON.stringify(statusDone));
  const finalHealth = await getJson("/api/health");
  assert(finalHealth.ok && finalHealth.files === 2 && finalHealth.active_uploads === 0, "health after resume mismatch: " + JSON.stringify(finalHealth));

  // 2 GB upload boundary: 2 GB init is accepted; 2 GB + 1 and oversized chunk/count are rejected.
  const maxInit = await post("/api/upload/init", { name: "max-2gb.bin", size: 2147483648, sha256: "a".repeat(64), chunk_size: 1048576, code: CODE });
  assert(maxInit.ok && maxInit.total_chunks === 2048 && maxInit.size === 2147483648 && maxInit.chunk_size === 1048576,
    "2 GB init mismatch: " + JSON.stringify(maxInit));
  const overSize = await post("/api/upload/init", { name: "over-2gb.bin", size: 2147483649, sha256: "a".repeat(64), chunk_size: 1048576, code: CODE });
  assert(overSize.ok === false && /2 GB/.test(overSize.error || ""), "2 GB + 1 should be rejected: " + JSON.stringify(overSize));
  const overChunk = await post("/api/upload/init", { name: "over-chunk.bin", size: 1, sha256: "a".repeat(64), chunk_size: 1048577, code: CODE });
  assert(overChunk.ok === false && /chunk_size/.test(overChunk.error || ""), "1 MB + 1 chunk should be rejected: " + JSON.stringify(overChunk));
  const tooManyChunks = await post("/api/upload/init", { name: "too-many.bin", size: 2147483648, sha256: "a".repeat(64), chunk_size: 65535, code: CODE });
  assert(tooManyChunks.ok === false && /分片数量/.test(tooManyChunks.error || ""), "too many chunks should be rejected: " + JSON.stringify(tooManyChunks));
  const maxAbort = await post("/api/upload/abort", { id: maxInit.id, code: CODE });
  assert(maxAbort.ok, "2 GB init session should abort cleanly: " + JSON.stringify(maxAbort));

  // One 1 MB chunk plus a tail chunk exercises the default 1 MB request path and streaming server hash.
  const chunk1mb = Buffer.alloc(1024 * 1024 + 37);
  for (let i = 0; i < chunk1mb.length; i++) chunk1mb[i] = (i * 31 + 7) & 0xff;
  const oneMb = await uploadAll("chunk-1mb.bin", chunk1mb, 1024 * 1024);
  assert(oneMb.init.total_chunks === 2 && oneMb.last.ok && oneMb.last.verified === true && oneMb.last.file.size === chunk1mb.length &&
    oneMb.last.file.sha256 === sha256(chunk1mb), "1 MB chunk upload mismatch: " + JSON.stringify(oneMb.last));
  assert(fs.readFileSync(path.join(dataDir, "chunk-1mb.bin")).equals(chunk1mb), "1 MB chunk stored bytes differ");

  // Upload session TTL cleanup: idle sessions expire, chunks extend the deadline, restart also cleans up.
  // TTL 设成 1 秒，sleep 都是硬等，机器很慢的时候别把断言放宽成 0。
  server.kill();
  await sleep(300);
  const ttlPort = port + 100;
  const ttlDataDir = path.join(tmpRoot, "ttl-received");
  const ttlEnv = { ...env, LANDROP_PORT: String(ttlPort), LANDROP_DIR: ttlDataDir, LANDROP_UPLOAD_TTL: "1" };
  const spawnTtlServer = () => {
    const child = mode === "interpreter"
      ? spawn(chpp, ["run", path.join(root, "landrop.chpp")], { cwd: root, env: ttlEnv, stdio: ["ignore", "pipe", "pipe"] })
      : spawn(exe, [], { cwd: root, env: ttlEnv, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (b) => { serverLog += b.toString(); });
    child.stderr.on("data", (b) => { serverLog += b.toString(); });
    return child;
  };
  base = `http://127.0.0.1:${ttlPort}`;
  server = spawnTtlServer();
  const ttlHealth = await waitForServer();
  assert(ttlHealth.ok && ttlHealth.upload_ttl_seconds === 1, "TTL server health mismatch: " + JSON.stringify(ttlHealth));
  const ttlPayload = Buffer.from("ttl-session-payload-0123456789");
  const tInit = await initUpload("ttl.bin", ttlPayload, 8);
  assert(tInit.ok && tInit.total_chunks === 4 && tInit.ttl_seconds === 1, "TTL init mismatch: " + JSON.stringify(tInit));
  const ttlPart = path.join(ttlDataDir, ".parts", tInit.id + ".part");
  assert(fs.existsSync(ttlPart), "TTL upload part missing");
  const tChunk0 = await sendChunk(tInit.id, 0, ttlPayload, 8);
  assert(tChunk0.ok, "TTL first chunk failed: " + JSON.stringify(tChunk0));
  await sleep(600);
  const tChunk1 = await sendChunk(tInit.id, 1, ttlPayload, 8);
  assert(tChunk1.ok, "TTL second chunk failed: " + JSON.stringify(tChunk1));
  await sleep(600);
  let ttlHealth2 = await getJson("/api/health");
  assert(ttlHealth2.active_uploads === 1 && ttlHealth2.expired_uploads === 0, "active upload expired too early: " + JSON.stringify(ttlHealth2));
  await sleep(1200);
  ttlHealth2 = await getJson("/api/health");
  assert(ttlHealth2.active_uploads === 0 && ttlHealth2.expired_uploads === 1, "expired upload was not cleaned: " + JSON.stringify(ttlHealth2));
  assert(!fs.existsSync(ttlPart), "expired upload part was not removed");
  const ttlHistory = await getJson("/api/history");
  assert(ttlHistory.ok && ttlHistory.count === 1 && ttlHistory.history[0].status === "expired" && ttlHistory.history[0].name === "ttl.bin" && ttlHistory.history[0].verified === false && /过期/.test(ttlHistory.history[0].error || ""), "expired upload history mismatch: " + JSON.stringify(ttlHistory));
  const ttlStatus = await getJson("/api/upload/status/" + encodeURIComponent(tInit.id));
  assert(ttlStatus.ok === false && /不存在/.test(ttlStatus.error || ""), "expired upload status should fail: " + JSON.stringify(ttlStatus));
  const ttlIndex = JSON.parse(fs.readFileSync(path.join(ttlDataDir, ".landrop-uploads.json"), "utf8"));
  assert(Array.isArray(ttlIndex.uploads) && ttlIndex.uploads.length === 0, "expired upload remained in uploads index");
  const tRestart = await initUpload("ttl-restart.bin", ttlPayload, 8);
  assert(tRestart.ok, "TTL restart init failed: " + JSON.stringify(tRestart));
  server.kill();
  await sleep(1300);
  server = spawnTtlServer();
  const ttlRestartHealth = await waitForServer();
  assert(ttlRestartHealth.ok && ttlRestartHealth.active_uploads === 0 && ttlRestartHealth.expired_uploads === 1, "TTL cleanup on restart mismatch: " + JSON.stringify(ttlRestartHealth));
  assert(!fs.existsSync(path.join(ttlDataDir, ".parts", tRestart.id + ".part")), "restart should remove expired part");
  const ttlHistory2 = await getJson("/api/history");
  assert(ttlHistory2.ok && ttlHistory2.count === 2 && ttlHistory2.history[0].status === "expired" && ttlHistory2.history[0].name === "ttl-restart.bin" && ttlHistory2.history[1].name === "ttl.bin", "expired restart history mismatch: " + JSON.stringify(ttlHistory2));

  console.log(`PASS landrop smoke [${mode}]: health/share-code-qr/history/init-validation/chunked-binary/sha-verify/download/order-abort/zero-byte/mismatch/list/delete/restart/resume-status/2gb-limit/1mb-chunk/ttl/errors`);
  console.log("dir=" + dataDir);
} catch (err) {
  console.error("FAIL landrop smoke [" + mode + "]: " + err.message);
  if (err.stack) console.error(err.stack);
  console.error("--- server log ---\n" + serverLog);
  process.exitCode = 1;
} finally {
  server.kill();
  await sleep(200);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
}

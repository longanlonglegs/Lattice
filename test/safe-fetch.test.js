const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { Readable } = require("node:stream");
const { isPublicAddress, validateUrl, fetchWithLimits } = require("../server/safe-fetch");

test("source fetching rejects private, special-use, mapped and transition addresses", () => {
  for (const address of ["0.1.2.3", "100.100.100.200", "169.254.169.254", "198.18.0.1", "192.0.2.1", "224.0.0.1", "255.255.255.255", "::", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "fe80::1", "64:ff9b::a00:1", "2002:7f00:1::", "2001::1", "2001:db8::1", "3fff::1"]) assert.equal(isPublicAddress(address), false, address);
  for (const address of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) assert.equal(isPublicAddress(address), true, address);
  for (const url of ["file:///etc/passwd", "ftp://example.org", "https://user:pass@example.org", "http://example.org:8080", "http://localhost./", "http://metadata.google.internal", "http://2130706433", "http://0x7f000001", "http://127.1"]) assert.throws(() => validateUrl(url), /can't be fetched/, url);
});

function transport(replies, seen = []) {
  return (url, options, callback) => {
    const req = new EventEmitter();
    req.end = () => {
      seen.push({ url, options });
      const reply = replies.shift();
      const stream = Readable.from((reply.chunks || ["document"]).map(value => Buffer.from(value)));
      stream.statusCode = reply.status || 200;
      stream.headers = reply.headers || {};
      options.signal.addEventListener("abort", () => stream.destroy(new Error("aborted")), { once: true });
      callback(stream);
    };
    return req;
  };
}
const publicLookup = async () => [{ address: "8.8.8.8", family: 4 }];
test("DNS private or mixed answers are refused before a connection is made", async () => {
  for (const answers of [[{ address: "10.0.0.1" }], [{ address: "8.8.8.8" }, { address: "::1" }]]) {
    await assert.rejects(fetchWithLimits("https://example.org", { lookup: async () => answers, request: () => assert.fail("must not connect") }), /can't be fetched/);
  }
});
test("the connection uses the verified address with the original TLS hostname", async () => {
  const seen = []; let resolutions = 0;
  const result = await fetchWithLimits("https://example.org/paper", { lookup: async () => { resolutions++; return publicLookup(); }, request: transport([{}], seen) });
  assert.equal(result.bytes.toString(), "document"); assert.equal(resolutions, 1);
  assert.equal(seen[0].url.hostname, "example.org"); assert.equal(seen[0].options.agent, false);
  seen[0].options.lookup("example.org", {}, (error, address, family) => { assert.equal(error, null); assert.equal(address, "8.8.8.8"); assert.equal(family, 4); });
  seen[0].options.lookup("example.org", { all: true }, (error, addresses) => { assert.equal(error, null); assert.deepEqual(addresses, [{ address: "8.8.8.8", family: 4 }]); });
});
test("redirects revalidate both the URL and DNS, including same-host rebinding", async () => {
  for (const location of ["http://169.254.169.254", "file:///etc/passwd", "https://a:b@example.org", "http://example.org:9000"]) {
    const seen = [];
    await assert.rejects(fetchWithLimits("https://example.org", { lookup: publicLookup, request: transport([{ status: 302, headers: { location } }], seen) }), /can't be fetched/);
    assert.equal(seen.length, 1);
  }
  let lookups = 0;
  await assert.rejects(fetchWithLimits("https://example.org", { lookup: async () => ++lookups === 1 ? publicLookup() : [{ address: "127.0.0.1", family: 4 }], request: transport([{ status: 302, headers: { location: "/next" } }]) }), /can't be fetched/);
});
test("chunked downloads stop at the byte limit and compressed bodies are refused", async () => {
  await assert.rejects(fetchWithLimits("https://example.org", { lookup: publicLookup, maxBytes: 4, request: transport([{ chunks: ["abc", "def", "ghi"] }]) }), /too large/);
  await assert.rejects(fetchWithLimits("https://example.org", { lookup: publicLookup, request: transport([{ headers: { "content-encoding": "gzip" } }]) }), /compression/);
  await assert.rejects(fetchWithLimits("https://example.org", { lookup: publicLookup, maxBytes: 4, request: transport([{ headers: { "content-length": "999" } }]) }), /too large/);
});
test("DNS and redirect chains have a total deadline", async () => {
  await assert.rejects(fetchWithLimits("https://example.org", { lookup: () => new Promise(() => {}), timeoutMs: 10 }), /too long/);
  await assert.rejects(fetchWithLimits("https://example.org", { lookup: publicLookup, request: transport(Array.from({ length: 6 }, () => ({ status: 302, headers: { location: "/next" } }))) }), /too many/);
});

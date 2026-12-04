const http = require("node:http");
const https = require("node:https");
const dns = require("node:dns/promises");
const { isIP, BlockList } = require("node:net");
const { MAX_DOWNLOAD_BYTES } = require("./config");

// Conservative public-address policy: reject special-use and transition ranges.
const blocked = new BlockList();
for (const [address, prefix] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]]) blocked.addSubnet(address, prefix, "ipv4");
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
for (const [address, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]]) blocked.addSubnet(address, prefix, "ipv6");
const hostName = value => value.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
function isPublicAddress(address) {
  const family = isIP(address);
  return family === 4 ? !blocked.check(address, "ipv4") : family === 6 && publicV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}
function isPrivateHost(value) {
  const host = hostName(value);
  return isIP(host) ? !isPublicAddress(host) : host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "metadata.google.internal" || !host.includes(".");
}
function validateUrl(value) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port || isPrivateHost(url.hostname)) throw new Error("That link can't be fetched");
  return url;
}

// Resolve once, validate every answer, then pin the actual connection to that
// address. Keeping the URL hostname preserves Host and TLS certificate checks.
async function fetchWithLimits(startUrl, { lookup = dns.lookup, request = (url, options, callback) => (url.protocol === "https:" ? https : http).request(url, options, callback), maxBytes = MAX_DOWNLOAD_BYTES, timeoutMs = 25000 } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const timedOut = new Promise((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("The site took too long to respond")), { once: true }));
  async function run() {
    let url = validateUrl(startUrl);
    for (let hop = 0; hop < 6; hop++) {
      url = validateUrl(url);
      const host = hostName(url.hostname);
      const answers = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true, verbatim: true });
      if (controller.signal.aborted) throw new Error("The site took too long to respond");
      if (!answers.length || answers.some(item => !isPublicAddress(item.address))) throw new Error("That link can't be fetched");
      const pinned = answers[0];
      const result = await new Promise((resolve, reject) => {
        const req = request(url, {
          agent: false, signal: controller.signal,
          lookup: (_hostname, options, callback) => options.all ? callback(null, [pinned]) : callback(null, pinned.address, pinned.family),
          headers: { "User-Agent": "Lattice research assistant", Accept: "text/html,application/pdf;q=0.9,text/plain;q=0.5", "Accept-Encoding": "identity" }
        }, response => {
          response.on("error", reject);
          const status = response.statusCode;
          if (status >= 300 && status < 400 && response.headers.location) {
            resolve({ redirect: response.headers.location }); response.destroy(); return;
          }
          if (status < 200 || status >= 300) { reject(new Error("The site could not provide this document")); response.destroy(); return; }
          if ((response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") || Number(response.headers["content-length"]) > maxBytes) {
            reject(new Error("That file is too large or uses unsupported compression")); response.destroy(); return;
          }
          const chunks = [];
          let size = 0;
          response.on("data", chunk => {
            size += chunk.length;
            if (size > maxBytes) { reject(new Error("That file is too large to read")); response.destroy(); return; }
            chunks.push(chunk);
          });
          response.on("aborted", () => reject(new Error("The document download was interrupted")));
          response.on("end", () => resolve({ url, bytes: Buffer.concat(chunks), contentType: response.headers["content-type"] || "" }));
        });
        req.on("error", reject);
        req.end();
      });
      if (!result.redirect) return result;
      url = new URL(result.redirect, url);
    }
    throw new Error("That link redirects too many times");
  }
  try { return await Promise.race([run(), timedOut]); }
  finally { clearTimeout(timeout); }
}
module.exports = { isPrivateHost, isPublicAddress, validateUrl, fetchWithLimits };

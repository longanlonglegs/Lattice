const test = require("node:test");
const assert = require("node:assert/strict");

test("readable map excerpts and formatted connections share the same claim", async () => {
  const { ideaText } = await import("../src/web/idea-text.js");
  const claim = "## Trial A\r\n- **Height** increased\n- *n* = 12, `p_value` < 0.05";
  assert.equal(ideaText(claim), "Trial A • Height increased • n = 12, p_value < 0.05");
  assert.equal(ideaText(claim, true), "<strong>Trial A</strong><br>• <strong>Height</strong> increased<br>• <em>n</em> = 12, <code>p_value</code> &lt; 0.05");
});

test("scientific notation and variable names survive Markdown rendering", async () => {
  const { ideaText } = await import("../src/web/idea-text.js");
  const claim = "t_0 + mean_growth_rate = 2 * 3 * 4. R² ≥ 0.90.";
  assert.equal(ideaText(claim, true), claim);
  assert.equal(ideaText("**Incomplete"), "**Incomplete");
});

test("untrusted claim markup is inert in the map editor", async () => {
  const { ideaText } = await import("../src/web/idea-text.js");
  const content = ideaText('**<img src=x onerror="bad()">** [study](https://example.org/paper) [x](javascript:alert(1))', true);
  assert.match(content, /<strong>&lt;img/);
  assert.match(content, /study \(https:\/\/example.org\/paper\)/);
  assert.doesNotMatch(content, /<(?:a|img|script)\b/);
});

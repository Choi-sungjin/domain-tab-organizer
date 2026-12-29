const assert = require("assert");
const g = require("../grouper.js");

function tab( partial ) {
  return Object.assign(
    { pinned: false, groupId: -1, active: false, index: 0 },
    partial
  );
}

assert.strictEqual(g.extractDomain("https://www.example.com/a"), "example.com");
assert.strictEqual(g.extractDomain("https://docs.google.com/x"), "docs.google.com");
assert.strictEqual(g.extractDomain("https://mail.google.com/y"), "mail.google.com");
assert.strictEqual(g.extractDomain("chrome://settings"), null);
assert.strictEqual(g.extractDomain("file:///tmp/a.html"), null);
assert.strictEqual(g.pickColor("example.com"), g.pickColor("example.com"));

const tabs = [
  tab({ id: 1, index: 0, url: "https://www.example.com/a" }),
  tab({ id: 2, index: 1, url: "https://example.com/b", active: true }),
  tab({ id: 3, index: 2, url: "https://docs.google.com/x" }),
  tab({ id: 4, index: 3, url: "https://www.naver.com" }),
  tab({ id: 5, index: 4, url: "chrome://settings" }),
  tab({ id: 6, index: 5, url: "https://github.com/a", pinned: true }),
  tab({ id: 7, index: 6, url: "https://github.com/b", groupId: 12 }),
  tab({ id: 8, index: 7, url: "https://news.naver.com" }),
  tab({ id: 9, index: 8, url: "https://news.naver.com/2" }),
];

const plan = g.planTabGrouping(tabs, {
  includeSingleTabs: false,
  collapseGroups: true,
  keepActiveExpanded: true,
});

assert.strictEqual(plan.summary.groupCount, 2);
assert.deepStrictEqual(plan.groups.map((item) => item.domain), ["example.com", "news.naver.com"]);
assert.strictEqual(plan.groups[0].shouldCollapse, false);
assert.strictEqual(plan.groups[1].shouldCollapse, true);
assert.deepStrictEqual(plan.summary.skipped, {
  pinned: 1,
  existingGroup: 1,
  special: 1,
  singleTab: 2,
});

const withSingles = g.planTabGrouping(tabs, { includeSingleTabs: true });
assert.ok(withSingles.groups.some((item) => item.domain === "naver.com"));
assert.ok(withSingles.groups.some((item) => item.domain === "docs.google.com"));

console.log("grouper tests passed");

import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import { authorAvatarSrc, authorBannerSrc } from "../js/core/author-avatar.js";

test("approved defaults when missing, real wins", () => {
  assert.equal(authorAvatarSrc({}), "./assets/author-default-avatar.svg");
  assert.equal(authorBannerSrc({}), "./assets/author-default-banner.svg");
  assert.equal(authorAvatarSrc({avatarUrl:"https://x.test/a.jpg"}), "https://x.test/a.jpg");
  assert.match(fs.readFileSync("js/core/ui.js","utf8"), /author-default-banner/);
  for (const f of ["assets/author-default-avatar.svg","assets/author-default-banner.svg"]) assert.ok(fs.statSync(f).size > 10000, f);
});

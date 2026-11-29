import { test as base } from "@playwright/test";

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("**/*.{png,jpg,jpeg,gif,webp,mp4,woff,woff2}", (route) => {
      if (route.request().method() === "GET") {
        route.abort();
      } else {
        route.continue();
      }
    });
    await use(page);
  },
});

export { expect } from "@playwright/test";

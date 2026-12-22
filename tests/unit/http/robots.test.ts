import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/listing/sitemap", () => ({
  listingSitemapCount: async () => 1,
  listingSitemapPath: (id: number) => `/sitemap-${id}.xml`,
}));

const { NextRequest } = await import("next/server");
const { GET } = await import("@/app/robots.txt/route");

const groups = async () => {
  const response = await GET(new NextRequest("https://contcave.com/robots.txt", { headers: { host: "contcave.com" } }));
  return (await response.text()).split("\n\n");
};

const groupFor = async (agent: string) =>
  (await groups()).filter((group) => group.split("\n").includes(`User-agent: ${agent}`));

describe("robots.txt", () => {
  it.each(["GPTBot", "ClaudeBot", "Applebot-Extended", "CCBot"])("shuts out the training crawler %s", async (agent) => {
    const [group, ...others] = await groupFor(agent);
    expect(others).toEqual([]);
    expect(group.split("\n").filter((line) => !line.startsWith("User-agent"))).toEqual(["Disallow: /"]);
  });

  it.each(["Googlebot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "PerplexityBot"])("lets %s in", async (agent) => {
    const [group, ...others] = await groupFor(agent);
    expect(others).toEqual([]);
    expect(group).toContain("\nAllow: /\n");
    expect(group).toContain("Disallow: /dashboard");
  });
});

import { resolve } from "node:path";
import ts from "typescript";
import { afterEach, expect, it, vi } from "vitest";
import { OilPriceAPI } from "../src/index.js";

afterEach(() => vi.restoreAllMocks());

it("marks the retired method, with a migration path, in TypeScript declarations", () => {
  const file = resolve("src/resources/alerts.ts");
  const program = ts.createProgram([file], {
    declaration: true,
    emitDeclarationOnly: true,
    noResolve: true,
    noLib: true,
  });
  let declaration = "";
  program.emit(undefined, (_, text) => { declaration = text; });
  const api = ts.createSourceFile("alerts.d.ts", declaration, ts.ScriptTarget.Latest, true);
  const resource = api.statements.find(ts.isClassDeclaration)!;
  const method = (name: string) => resource.members.find(m => m.name?.getText(api) === name)!;
  const migration = ts.getJSDocDeprecatedTag(method("triggers"))?.comment;
  expect(migration).toContain("list()");
  expect(migration).toContain("trigger_count");
  expect(migration).toContain("last_triggered_at");
  expect(ts.getJSDocDeprecatedTag(method("list"))).toBeUndefined();
});

it("keeps the 410 visible without retrying and lets the caller read alert summaries", async () => {
  const client = new OilPriceAPI({ apiKey: "fixture_key_not_a_real_credential" });
  const message = "Trigger history endpoint deprecated. Use trigger_count and last_triggered_at fields on price alerts instead.";
  const alert = { id: "a1", trigger_count: 3, last_triggered_at: "2026-12-30T15:00:00Z" };
  const fetch = vi.spyOn(global, "fetch")
    .mockResolvedValueOnce(Response.json({ message }, { status: 410 }))
    .mockResolvedValueOnce(Response.json({ status: "success", data: { alerts: [alert] } }));

  await expect(client.alerts.triggers()).rejects.toMatchObject({ statusCode: 410 });
  expect(fetch).toHaveBeenCalledTimes(1);
  await expect(client.alerts.list()).resolves.toEqual([alert]);
  expect(new URL(String(fetch.mock.calls[1][0])).pathname).toBe("/v1/alerts");
});

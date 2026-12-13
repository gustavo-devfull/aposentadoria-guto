import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { defaultPlan } from "@/lib/plan";

const client = new PGlite();
const db = drizzle(client, { schema });
vi.mock("@/db", () => ({ getDb: () => db }));

const plan = await import("@/db/queries/plan");
const scen = await import("@/db/queries/scenarios");

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "db/migrations" });
  await db.insert(schema.users).values([{ id: "u1", email: "u1@x.com" }, { id: "u2", email: "u2@x.com" }]);
});

describe("plano no banco", () => {
  it("dinheiro é gravado em centavos (meio para o par) e taxas com precisão", async () => {
    await plan.savePlan("u1", { ...defaultPlan(), invested: 1000.125, monthly: 0.135, annualRate: 0.0617, inflation: 0.045 });
    const p = (await plan.loadPlan("u1"))!;
    expect(p.invested).toBe(1000.12);
    expect(p.monthly).toBe(0.14);
    expect(p.annualRate).toBe(0.0617);
    expect(p.inflation).toBe(0.045);
  });
  it("um único plano por usuário (salvar de novo substitui)", async () => {
    await plan.savePlan("u1", { ...defaultPlan(), monthly: 1 });
    await plan.savePlan("u1", { ...defaultPlan(), monthly: 2 });
    const [{ count }] = (await client.query<{ count: number }>("select count(*)::int as count from plans where user_id = 'u1'")).rows as [{ count: number }];
    expect(count).toBe(1);
    expect((await plan.loadPlan("u1"))!.monthly).toBe(2);
  });
  it("dados inválidos não chegam ao banco", async () => {
    await expect(plan.savePlan("u2", { ...defaultPlan(), horizonAge: 200 })).rejects.toThrow();
    expect(await plan.loadPlan("u2")).toBeNull();
  });
});

describe("cenários no banco", () => {
  it("nome: espaços removidos, máximo 120 caracteres, vazio vira 'Cenário'", async () => {
    await scen.saveScenario("u2", "x".repeat(200), defaultPlan());
    await scen.saveScenario("u2", "   ", defaultPlan());
    const nomes = (await scen.listScenarios("u2")).map((s) => s.nome);
    expect(nomes).toContain("x".repeat(120));
    expect(nomes).toContain("Cenário");
  });
  it("lista do mais recente para o mais antigo", async () => {
    await client.exec("delete from scenarios where user_id = 'u1'");
    await scen.saveScenario("u1", "primeiro", defaultPlan());
    await new Promise((r) => setTimeout(r, 5));
    await scen.saveScenario("u1", "segundo", defaultPlan());
    expect((await scen.listScenarios("u1")).map((s) => s.nome)).toEqual(["segundo", "primeiro"]);
  });
  it("cenário com JSON inválido gravado no banco é ignorado na listagem, sem quebrar", async () => {
    await client.query("insert into scenarios (user_id, nome, input) values ('u1', 'corrompido', $1)", [JSON.stringify({ foo: 1 })]);
    const nomes = (await scen.listScenarios("u1")).map((s) => s.nome);
    expect(nomes).not.toContain("corrompido");
    expect(nomes).toHaveLength(2);
  });
  it("createdAt sai em ISO 8601", async () => {
    const [s] = await scen.listScenarios("u1");
    expect(s!.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });
});

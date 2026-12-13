import { describe, expect, it } from "vitest";
import { z } from "zod";
import { guarded } from "@/lib/action-result";
import { defaultPlan, planInputSchema } from "@/lib/plan";

describe("guarded: erros viram mensagens seguras", () => {
  it("sucesso → { ok: true }", async () => {
    expect(await guarded(async () => {})).toEqual({ ok: true });
  });

  it("erro de validação → mensagem do primeiro problema, em português e com o nome do campo da tela", async () => {
    const r = await guarded(async () => { planInputSchema.parse({ ...defaultPlan(), invested: -1, monthly: -1 }); });
    expect(r).toEqual({ ok: false, error: "Investido hoje não pode ser negativo" });
  });

  it("erro de validação na data → mensagem customizada em português", async () => {
    const r = await guarded(async () => { planInputSchema.parse({ ...defaultPlan(), birthDate: "x" }); });
    expect(r).toEqual({ ok: false, error: "Informe a data de nascimento" });
  });

  it("erro de validação sem caminho não deixa espaço sobrando", async () => {
    const r = await guarded(async () => { z.number().parse("a"); });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe(r.error.trim());
  });

  it("erro de negócio comum mostra a própria mensagem", async () => {
    expect(await guarded(async () => { throw new Error("Limite de cenários atingido"); }))
      .toEqual({ ok: false, error: "Limite de cenários atingido" });
  });

  it.each([
    "DATABASE_URL não configurada (veja .env.example)",
    "connect ECONNREFUSED 127.0.0.1:5432",
    "Connection terminated unexpectedly",
    "read ECONNRESET",
  ])("erro de infraestrutura não vaza detalhes: %s", async (msg) => {
    expect(await guarded(async () => { throw new Error(msg); }))
      .toEqual({ ok: false, error: "Não foi possível salvar. Tente novamente." });
  });

  it("valor lançado que não é Error → mensagem genérica", async () => {
    expect(await guarded(async () => { throw "falhou"; }))
      .toEqual({ ok: false, error: "Não foi possível salvar. Tente novamente." });
  });

  it.each([
    [{ monthly: 2e9 }, "Aporte mensal: valor acima do limite"],
    [{ annualRate: 3 }, "Taxa de juros: máximo 200% a.a."],
    [{ inflation: -0.2 }, "Inflação: mínimo -10% a.a."],
    [{ invested: "abc" }, "Investido hoje: informe um número"],
    [{ horizonAge: 90.5 }, "A renda deve durar até: informe uma idade em anos inteiros"],
  ])("mensagens em português: %o → %s", async (patch, msg) => {
    expect(await guarded(async () => { planInputSchema.parse({ ...defaultPlan(), ...patch }); })).toEqual({ ok: false, error: msg });
  });

  it("erro de validação fora do plano também sai em português", async () => {
    const r = await guarded(async () => { z.object({ x: z.number() }).parse({}); });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/inválid/i);
  });

  it("mensagem genérica pode ser trocada pela ação (ex.: excluir)", async () => {
    expect(await guarded(async () => { throw new Error("connect ETIMEDOUT"); }, "Não foi possível excluir. Tente novamente."))
      .toEqual({ ok: false, error: "Não foi possível excluir. Tente novamente." });
  });
});

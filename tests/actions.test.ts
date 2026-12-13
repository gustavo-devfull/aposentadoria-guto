import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPlan, planInputSchema } from "@/lib/plan";

// "API" simulada: sessão, banco e cache do Next substituídos por mocks.
vi.mock("@/auth", () => ({ requireUserId: vi.fn() }));
vi.mock("@/db/queries/plan", () => ({ savePlan: vi.fn() }));
vi.mock("@/db/queries/scenarios", () => ({ saveScenario: vi.fn(), deleteScenario: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { requireUserId } = await import("@/auth");
const { savePlan } = await import("@/db/queries/plan");
const { saveScenario, deleteScenario } = await import("@/db/queries/scenarios");
const { revalidatePath } = await import("next/cache");
const { savePlanAction, saveScenarioAction, deleteScenarioAction } = await import("@/app/simulador/actions");

beforeEach(() => {
  vi.mocked(requireUserId).mockReset().mockResolvedValue("user-1");
  vi.mocked(savePlan).mockReset().mockImplementation(async (_u, raw) => { planInputSchema.parse(raw); });
  vi.mocked(saveScenario).mockReset().mockImplementation(async (_u, _n, raw) => { planInputSchema.parse(raw); return "id"; });
  vi.mocked(deleteScenario).mockReset().mockResolvedValue(undefined);
  vi.mocked(revalidatePath).mockReset();
});

describe("savePlanAction", () => {
  it("salva para o usuário da sessão e atualiza o dashboard", async () => {
    const p = defaultPlan();
    expect(await savePlanAction(p)).toEqual({ ok: true });
    expect(savePlan).toHaveBeenCalledWith("user-1", p);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });
  it("sem sessão: devolve mensagem de sessão expirada sem tocar no banco", async () => {
    vi.mocked(requireUserId).mockRejectedValue(new Error("Sua sessão expirou. Entre novamente."));
    expect(await savePlanAction(defaultPlan())).toEqual({ ok: false, error: "Sua sessão expirou. Entre novamente." });
    expect(savePlan).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
  it("dados inválidos: devolve o erro e não revalida", async () => {
    const r = await savePlanAction({ ...defaultPlan(), monthly: -1 });
    expect(r).toEqual({ ok: false, error: "Aporte mensal não pode ser negativo" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
  it("banco fora do ar: mensagem genérica, sem detalhes da conexão", async () => {
    vi.mocked(savePlan).mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1:6543"));
    expect(await savePlanAction(defaultPlan())).toEqual({ ok: false, error: "Não foi possível salvar. Tente novamente." });
  });
});

describe("saveScenarioAction", () => {
  it("salva com o nome informado e atualiza a comparação", async () => {
    expect(await saveScenarioAction("Poupança", defaultPlan())).toEqual({ ok: true });
    expect(saveScenario).toHaveBeenCalledWith("user-1", "Poupança", defaultPlan());
    expect(revalidatePath).toHaveBeenCalledWith("/comparar");
  });
  it("entrada que não é um plano: erro de validação", async () => {
    expect((await saveScenarioAction("x", { foo: 1 })).ok).toBe(false);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteScenarioAction", () => {
  it("apaga só no escopo do usuário da sessão", async () => {
    expect(await deleteScenarioAction("abc")).toEqual({ ok: true });
    expect(deleteScenario).toHaveBeenCalledWith("user-1", "abc");
    expect(revalidatePath).toHaveBeenCalledWith("/comparar");
  });
  it("sem sessão não apaga nada e avisa", async () => {
    vi.mocked(requireUserId).mockRejectedValue(new Error("Sua sessão expirou. Entre novamente."));
    expect(await deleteScenarioAction("abc")).toEqual({ ok: false, error: "Sua sessão expirou. Entre novamente." });
    expect(deleteScenario).not.toHaveBeenCalled();
  });
  it("falha do banco vira mensagem de exclusão, sem detalhes da conexão", async () => {
    vi.mocked(deleteScenario).mockRejectedValue(new Error("connect ECONNREFUSED"));
    expect(await deleteScenarioAction("abc")).toEqual({ ok: false, error: "Não foi possível excluir. Tente novamente." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatBRL0 } from "@/lib/format";
import { toSimpleInput } from "@/lib/plan";
import { simulateRetirement } from "@/lib/simulator";
import { demoPlan, freezeToday, norm, TODAY } from "./helpers";

vi.mock("@/app/simulador/actions", () => ({ savePlanAction: vi.fn(), saveScenarioAction: vi.fn(), deleteScenarioAction: vi.fn() }));
const { savePlanAction, saveScenarioAction } = await import("@/app/simulador/actions");
const { Simulator } = await import("@/components/simulator");

beforeEach(() => {
  freezeToday();
  vi.mocked(savePlanAction).mockReset().mockResolvedValue({ ok: true });
  vi.mocked(saveScenarioAction).mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => vi.useRealTimers());

const headline = (age: number) => {
  const card = screen.getByRole("heading", { name: `Aposentar aos ${age}` }).closest("section")!;
  return norm(within(card).getByText(/^R\$/, { selector: "p" }).textContent);
};
const expected = (plan: ReturnType<typeof demoPlan>, age: number) => {
  const r = simulateRetirement(toSimpleInput(plan, TODAY), age);
  return norm(formatBRL0(r.rendaConsumo + r.inss));
};
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

describe("Simulador: cálculo ao vivo", () => {
  it("mostra a idade e os cartões 60 e 65 com a renda do motor de cálculo", () => {
    const plan = demoPlan();
    render(<Simulator initial={plan} hasPlan />);
    expect(screen.getByText("51 anos")).toBeInTheDocument();
    expect(headline(60)).toBe(expected(plan, 60));
    expect(headline(65)).toBe(expected(plan, 65));
  });

  it("alterar o aporte recalcula a renda na hora", async () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    const aporte = screen.getByLabelText("Aporte mensal");
    await userEvent.clear(aporte);
    await userEvent.type(aporte, "10000");
    expect(headline(65)).toBe(expected(demoPlan({ monthly: 10_000 }), 65));
  });

  it("data de nascimento futura: mostra o erro, mantém o cálculo com a data anterior e bloqueia o salvar", async () => {
    const plan = demoPlan();
    render(<Simulator initial={plan} hasPlan />);
    const nasc = screen.getByLabelText("Data de nascimento");
    await userEvent.clear(nasc);
    await userEvent.type(nasc, "2030-01-01");
    expect(screen.getByRole("alert")).toHaveTextContent("A data de nascimento está no futuro");
    expect(headline(65)).toBe(expected(plan, 65));
    expect(screen.getByRole("button", { name: "Salvar como meu plano" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Salvar cenário" })).toBeDisabled();
    expect(screen.getByText("Corrija os campos destacados para salvar.")).toBeInTheDocument();
  });

  it("quem já tem 62 anos vê só o cartão dos 65", () => {
    render(<Simulator initial={demoPlan({ birthDate: "1964-01-01" })} hasPlan />);
    expect(screen.queryByRole("heading", { name: "Aposentar aos 60" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Aposentar aos 65" })).toBeInTheDocument();
  });

  it("mostra a taxa real acima da inflação", () => {
    render(<Simulator initial={demoPlan({ annualRate: 0.12, inflation: 0.035 })} hasPlan />);
    // (1,12 / 1,035) − 1 = 8,21%
    expect(screen.getByText("8,21% a.a.")).toBeInTheDocument();
  });
});

describe("Simulador: atalhos de taxa", () => {
  it("clicar em Poupança aplica 6,17% e marca o botão", async () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    const poupanca = screen.getByRole("button", { name: /Poupança/ });
    expect(poupanca).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /Tesouro Selic/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(poupanca);
    expect(poupanca).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Taxa de juros")).toHaveValue("6,17");
  });

  it("Tesouro IPCA+ = 7% acima da inflação informada", async () => {
    render(<Simulator initial={demoPlan({ inflation: 0.04 })} hasPlan />);
    await userEvent.click(screen.getByRole("button", { name: /Tesouro IPCA\+/ }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar como meu plano" }));
    expect(vi.mocked(savePlanAction).mock.calls[0]![0]).toMatchObject({ annualRate: expect.closeTo(1.07 * 1.04 - 1, 12) });
  });
});

describe("Simulador: restaurar", () => {
  it("botão só aparece depois de mudar algo e desfaz as mudanças", async () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    expect(screen.queryByRole("button", { name: "Voltar ao meu plano" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Poupança/ }));
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao meu plano" }));
    expect(screen.getByLabelText("Taxa de juros")).toHaveValue("12");
    expect(screen.queryByRole("button", { name: "Voltar ao meu plano" })).not.toBeInTheDocument();
  });
  it("sem plano salvo o botão se chama 'Restaurar'", async () => {
    render(<Simulator initial={demoPlan()} hasPlan={false} />);
    await userEvent.click(screen.getByRole("button", { name: /Poupança/ }));
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeInTheDocument();
  });
});

describe("Simulador: salvar plano (API simulada)", () => {
  it("envia o plano editado e confirma", async () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    const horizonte = screen.getByLabelText("A renda deve durar até");
    await userEvent.clear(horizonte);
    await userEvent.type(horizonte, "95,6");
    await userEvent.click(screen.getByRole("button", { name: "Salvar como meu plano" }));
    expect(savePlanAction).toHaveBeenCalledWith({ ...demoPlan(), horizonAge: 96 });
    expect(await screen.findByRole("status")).toHaveTextContent("Plano salvo. Ele aparece em Meu plano.");
  });

  it("loading: botões desabilitados enquanto salva, liberados ao terminar", async () => {
    const d = deferred<{ ok: true }>();
    vi.mocked(savePlanAction).mockReturnValue(d.promise);
    render(<Simulator initial={demoPlan()} hasPlan />);
    const salvar = screen.getByRole("button", { name: "Salvar como meu plano" });
    await userEvent.click(salvar);
    expect(salvar).toBeDisabled();
    expect(screen.getByRole("button", { name: "Salvar cenário" })).toBeDisabled();
    await act(async () => d.resolve({ ok: true }));
    expect(salvar).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("Plano salvo");
  });

  it("erro do servidor aparece para o usuário em destaque de erro", async () => {
    vi.mocked(savePlanAction).mockResolvedValue({ ok: false, error: "monthly Too big" });
    render(<Simulator initial={demoPlan()} hasPlan />);
    await userEvent.click(screen.getByRole("button", { name: "Salvar como meu plano" }));
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("monthly Too big");
    expect(status).toHaveClass("text-red-600");
  });

  it("erro sem mensagem usa texto padrão", async () => {
    vi.mocked(savePlanAction).mockResolvedValue({ ok: false } as never);
    render(<Simulator initial={demoPlan()} hasPlan />);
    await userEvent.click(screen.getByRole("button", { name: "Salvar como meu plano" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível salvar.");
  });

  it("modo demonstração (canSave=false) não permite salvar", () => {
    render(<Simulator initial={demoPlan()} hasPlan canSave={false} />);
    expect(screen.getByRole("button", { name: "Salvar como meu plano" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Salvar cenário" })).toBeDisabled();
  });

  it("restaurar também limpa a mensagem", async () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    await userEvent.click(screen.getByRole("button", { name: /Poupança/ }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar como meu plano" }));
    await screen.findByRole("status");
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao meu plano" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("Simulador: salvar cenário (API simulada)", () => {
  it("envia nome e plano; limpa o nome quando dá certo", async () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    const nome = screen.getByLabelText("Nome do cenário");
    await userEvent.type(nome, "Aposentar cedo");
    await userEvent.click(screen.getByRole("button", { name: "Salvar cenário" }));
    expect(saveScenarioAction).toHaveBeenCalledWith("Aposentar cedo", demoPlan());
    expect(await screen.findByRole("status")).toHaveTextContent("Cenário salvo. Veja em Comparar.");
    expect(nome).toHaveValue("");
  });

  it("mantém o nome quando falha, para o usuário tentar de novo", async () => {
    vi.mocked(saveScenarioAction).mockResolvedValue({ ok: false, error: "Não foi possível salvar. Tente novamente." });
    render(<Simulator initial={demoPlan()} hasPlan />);
    const nome = screen.getByLabelText("Nome do cenário");
    await userEvent.type(nome, "Plano B");
    await userEvent.click(screen.getByRole("button", { name: "Salvar cenário" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Tente novamente");
    expect(nome).toHaveValue("Plano B");
  });

  it("nome limitado a 120 caracteres no campo", () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    expect(screen.getByLabelText("Nome do cenário")).toHaveAttribute("maxLength", "120");
  });
});

describe("Simulador: validação ao vivo e falhas", () => {
  it("valor fora do limite aparece no campo enquanto digita; corrigir libera o salvar", async () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    const taxa = screen.getByLabelText("Taxa de juros");
    await userEvent.clear(taxa);
    await userEvent.type(taxa, "500");
    expect(screen.getByRole("alert")).toHaveTextContent("Taxa de juros: máximo 200% a.a.");
    expect(screen.getByRole("button", { name: "Salvar como meu plano" })).toBeDisabled();
    expect(savePlanAction).not.toHaveBeenCalled();
    await userEvent.clear(taxa);
    await userEvent.type(taxa, "13");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar como meu plano" })).toBeEnabled();
  });

  it("horizonte até 65 anos é apontado no campo", async () => {
    render(<Simulator initial={demoPlan()} hasPlan />);
    const h = screen.getByLabelText("A renda deve durar até");
    await userEvent.clear(h);
    await userEvent.type(h, "64");
    expect(screen.getByRole("alert")).toHaveTextContent("mínimo 66 anos");
  });

  it("plano salvo antigo com dado inválido abre com o erro apontado", () => {
    render(<Simulator initial={demoPlan({ horizonAge: 63 })} hasPlan />);
    expect(screen.getByRole("alert")).toHaveTextContent("mínimo 66 anos");
    expect(screen.getByRole("button", { name: "Salvar como meu plano" })).toBeDisabled();
  });

  it("exceção na chamada (ex.: rede) mostra mensagem e libera os botões", async () => {
    vi.mocked(savePlanAction).mockRejectedValue(new Error("Failed to fetch"));
    render(<Simulator initial={demoPlan()} hasPlan />);
    const salvar = screen.getByRole("button", { name: "Salvar como meu plano" });
    await userEvent.click(salvar);
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Não foi possível salvar. Verifique sua conexão e tente novamente.");
    expect(status).toHaveClass("text-red-600");
    expect(salvar).toBeEnabled();
  });

  it("sessão expirada: a mensagem do servidor aparece", async () => {
    vi.mocked(saveScenarioAction).mockResolvedValue({ ok: false, error: "Sua sessão expirou. Entre novamente." });
    render(<Simulator initial={demoPlan()} hasPlan />);
    await userEvent.click(screen.getByRole("button", { name: "Salvar cenário" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Sua sessão expirou. Entre novamente.");
  });
});

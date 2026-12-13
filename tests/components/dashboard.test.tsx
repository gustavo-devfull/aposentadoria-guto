// @vitest-environment jsdom
import { render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dashboard } from "@/components/dashboard";
import { RetirementResults, useResults } from "@/components/retirement-results";
import { toSimpleInput } from "@/lib/plan";
import { demoPlan, freezeToday, norm, TODAY } from "./helpers";

beforeEach(freezeToday);
afterEach(() => vi.useRealTimers());

describe("useResults (hook)", () => {
  it("simula só as idades de aposentadoria ainda não atingidas", () => {
    const at = (birth: string) => renderHook(() => useResults(toSimpleInput(demoPlan({ birthDate: birth }), TODAY))).result.current;
    expect(at("1975-10-15").map((r) => r.retirementAge)).toEqual([60, 65]);
    expect(at("1964-01-01").map((r) => r.retirementAge)).toEqual([65]);
    expect(at("1961-10-15")).toEqual([]); // 65 completos hoje
  });
  it("memoriza: mesma entrada → mesmo array; entrada nova → recalcula", () => {
    const a = toSimpleInput(demoPlan(), TODAY);
    const { result, rerender } = renderHook(({ i }) => useResults(i), { initialProps: { i: a } });
    const first = result.current;
    rerender({ i: a });
    expect(result.current).toBe(first);
    rerender({ i: { ...a, monthly: 1 } });
    expect(result.current).not.toBe(first);
  });
});

describe("RetirementResults", () => {
  it("65 anos ou mais: mensagem em vez de cartões", () => {
    render(<RetirementResults input={toSimpleInput(demoPlan({ birthDate: "1950-01-01" }), TODAY)} />);
    expect(screen.getByText(/Você já tem 65 anos ou mais/)).toBeInTheDocument();
    expect(screen.queryByTestId("kpis")).not.toBeInTheDocument();
  });
  it("aposentando antes do INSS, o cartão mostra a renda 'ponte' até os 65", () => {
    render(<RetirementResults input={toSimpleInput(demoPlan(), TODAY)} />);
    const c60 = screen.getByRole("heading", { name: "Aposentar aos 60" }).closest("section")!;
    const c65 = screen.getByRole("heading", { name: "Aposentar aos 65" }).closest("section")!;
    expect(within(c60).getByText("Dos 60 aos 65")).toBeInTheDocument();
    expect(within(c65).getByText("Sem o INSS")).toBeInTheDocument();
  });
  it("alterna o gráfico entre R$ de hoje e projetado", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    render(<RetirementResults input={toSimpleInput(demoPlan(), TODAY)} />);
    const group = screen.getByRole("group", { name: "Moeda do gráfico" });
    await userEvent.click(within(group).getByRole("button", { name: "Projetado" }));
    expect(within(group).getByRole("button", { name: "Projetado" })).toHaveAttribute("aria-pressed", "true");
  });
  it("aos 65 anos exatos a mensagem não diz 'passou'", () => {
    render(<RetirementResults input={toSimpleInput(demoPlan({ birthDate: "1961-10-15" }), TODAY)} />);
    expect(screen.getByText(/Você já tem 65 anos ou mais/)).toBeInTheDocument();
    expect(screen.queryByText(/passou/)).not.toBeInTheDocument();
  });

  it("INSS antes da aposentadoria: a renda total é anunciada a partir da aposentadoria", () => {
    render(<RetirementResults input={{ ...toSimpleInput(demoPlan(), TODAY), inssStartAge: 60 }} />);
    const c65 = screen.getByRole("heading", { name: "Aposentar aos 65" }).closest("section")!;
    expect(within(c65).getByText("Renda mensal a partir dos 65, com INSS")).toBeInTheDocument();
    expect(norm(within(c65).getByText(/consumindo o patrimônio até/).textContent)).toMatch(/em 2040$/);
  });
});

describe("Dashboard", () => {
  it("sem plano: chamada para montar o plano", () => {
    render(<Dashboard plan={null} editHref="/demo?view=simulador" />);
    expect(screen.getByRole("heading", { name: "Monte seu plano" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir o simulador" })).toHaveAttribute("href", "/demo?view=simulador");
  });
  it("com plano: resumo das premissas formatado em pt-BR", () => {
    render(<Dashboard plan={demoPlan()} />);
    const s = norm(screen.getByTestId("plan-summary").textContent);
    for (const t of ["51 anos", "R$ 800.000", "R$ 4.000", "12,0% a.a.", "3,5% a.a.", "INSS aos 65", "R$ 1.621"]) expect(s).toContain(t);
    expect(screen.getByRole("link", { name: "Ver mês a mês" })).toHaveAttribute("href", "/mes-a-mes");
  });
});

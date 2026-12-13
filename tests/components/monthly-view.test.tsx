// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MonthlyView } from "@/components/monthly-view";
import { demoPlan, freezeToday, norm } from "./helpers";

beforeEach(freezeToday);
afterEach(() => vi.useRealTimers());

const bodyRows = () => within(screen.getByTestId("monthly-table")).getAllByRole<HTMLTableRowElement>("row").slice(1);
const dataRows = () => bodyRows().filter((r) => !r.classList.contains("bg-accent-soft"));
const stat = (label: string) => norm(screen.getByText(label).nextElementSibling!.textContent);
const pressed = (group: string) => within(screen.getByRole("group", { name: group })).getByRole("button", { pressed: true });

describe("Mês a mês", () => {
  it("sem plano: convida a abrir o simulador no link informado", () => {
    render(<MonthlyView plan={null} simHref="/demo?view=simulador" />);
    expect(screen.getByRole("link", { name: "Abrir o simulador" })).toHaveAttribute("href", "/demo?view=simulador");
  });

  it("padrão: aposentar aos 65, consumindo, em R$ de hoje; um mês por linha até o horizonte", () => {
    render(<MonthlyView plan={demoPlan()} />);
    expect(pressed("Aposentar aos")).toHaveTextContent("65 anos");
    expect(pressed("Renda")).toHaveTextContent("Consumindo até 90");
    expect(pressed("Valores")).toHaveTextContent("R$ de hoje");
    expect(dataRows()).toHaveLength((90 - 51) * 12);
    expect(stat("Meses")).toBe(String((90 - 51) * 12));
    expect(norm(dataRows()[0]!.cells[0]!.textContent)).toBe("nov/2026");
  });

  it("aos 65 a aposentadoria e o INSS começam no mesmo mês (um marcador só)", () => {
    render(<MonthlyView plan={demoPlan()} />);
    expect(screen.getByText("Aposentadoria e início do INSS aos 65")).toBeInTheDocument();
    expect(screen.queryByText("Aposentadoria aos 65")).not.toBeInTheDocument();
  });

  it("aos 60: marcadores separados para aposentadoria e INSS; aporte total cai", async () => {
    render(<MonthlyView plan={demoPlan()} />);
    const aporte65 = stat("Aportes até os 65");
    await userEvent.click(screen.getByRole("button", { name: "60 anos" }));
    expect(screen.getByText("Aposentadoria aos 60")).toBeInTheDocument();
    expect(screen.getByText("Início do INSS aos 65")).toBeInTheDocument();
    expect(stat("Aportes até os 60")).toBe("R$ 432.000"); // 4.000 × 108 meses
    expect(aporte65).toBe("R$ 672.000"); // 4.000 × 168 meses
  });

  it("'Só dos juros' preserva o saldo final", async () => {
    render(<MonthlyView plan={demoPlan()} />);
    await userEvent.click(screen.getByRole("button", { name: "Só dos juros" }));
    const rows = dataRows();
    const saldoFinal = (r: HTMLTableRowElement) => norm(r.cells[8]!.textContent);
    expect(saldoFinal(rows.at(-1)!)).toBe(saldoFinal(rows[(65 - 51) * 12 - 1]!));
  });

  it("'Projetado' corrige os valores pela inflação", async () => {
    render(<MonthlyView plan={demoPlan()} />);
    const antes = norm(dataRows()[11]!.cells[3]!.textContent); // aporte do 12º mês
    await userEvent.click(screen.getByRole("button", { name: "Projetado" }));
    expect(antes).toBe("R$ 4.000");
    expect(norm(dataRows()[11]!.cells[3]!.textContent)).toBe("R$ 4.140"); // 4.000 × 1,035
  });

  it("quem já tem 62 anos só pode escolher aposentar aos 65", () => {
    render(<MonthlyView plan={demoPlan({ birthDate: "1964-01-01" })} />);
    const opts = within(screen.getByRole("group", { name: "Aposentar aos" })).getAllByRole("button");
    expect(opts.map((b) => b.textContent)).toEqual(["65 anos"]);
  });

  it("exporta CSV com BOM, ';' como separador e vírgula decimal", async () => {
    let blob: Blob | undefined;
    const createURL = vi.fn((b: Blob) => { blob = b; return "blob:x"; });
    Object.assign(URL, { createObjectURL: createURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {});
    render(<MonthlyView plan={demoPlan()} />);
    await userEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
    expect(click).toHaveBeenCalledOnce();
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("mes-a-mes-aposentadoria-65-consumo-hoje.csv");
    const text = await blob!.text();
    const bytes = new Uint8Array(await blob!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM para o Excel abrir em UTF-8
    const [head, first] = text.replace(/^﻿/, "").split("\n");
    expect(head).toBe("Mês;Idade;Fase;Saldo inicial;Aporte;Saque;Juros;INSS;Renda do mês;Saldo final");
    expect(first).toMatch(/^2026-11;51a 1m;Acumulação;800000,00;4000,00;0,00;\d+,\d{2};0,00;0,00;\d+,\d{2}$/);
    expect(text.trim().split("\n")).toHaveLength(1 + (90 - 51) * 12);
  });

  it("quem já tem 65 anos ou mais vê um aviso em vez da tabela", () => {
    render(<MonthlyView plan={demoPlan({ birthDate: "1961-10-15" })} />);
    expect(screen.getByText(/Você já tem 65 anos ou mais/)).toBeInTheDocument();
    expect(screen.queryByTestId("monthly-table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar CSV" })).not.toBeInTheDocument();
  });

  it("idade fracionária: a primeira linha mostra anos e meses", () => {
    render(<MonthlyView plan={demoPlan({ birthDate: "1975-04-15" })} />); // 51 anos e 6 meses
    expect(norm(dataRows()[0]!.cells[1]!.textContent)).toBe("51a 7m");
  });
});

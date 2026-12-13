// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scenario } from "@/db/queries/scenarios";
import { demoPlan, freezeToday, norm } from "./helpers";

vi.mock("@/app/simulador/actions", () => ({ savePlanAction: vi.fn(), saveScenarioAction: vi.fn(), deleteScenarioAction: vi.fn() }));
const { deleteScenarioAction } = await import("@/app/simulador/actions");
const { CompareView } = await import("@/components/compare-view");

const sc = (id: string, nome: string, patch = {}): Scenario =>
  ({ id, nome, createdAt: "2026-10-05T12:00:00Z", input: demoPlan(patch) });
const four = [sc("a", "Poupança", { annualRate: 0.0617 }), sc("b", "CDB"), sc("c", "CDB + 6 mil", { monthly: 6000 }), sc("d", "Pré")];

beforeEach(() => {
  freezeToday();
  vi.mocked(deleteScenarioAction).mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => vi.useRealTimers());

const rowOf = (table: HTMLElement, label: string) => within(table).getByText(label).closest("tr")!;

describe("Comparar: seleção", () => {
  it("menos de dois cenários: orienta a salvar mais", () => {
    render(<CompareView scenarios={[sc("a", "Único")]} />);
    expect(screen.getByText(/Salve pelo menos dois cenários/)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("começa com os 3 primeiros marcados e bloqueia o 4º (máximo 3)", async () => {
    render(<CompareView scenarios={four} />);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([true, true, true, false]);
    expect(boxes[3]).toBeDisabled();
    await userEvent.click(boxes[0]!);
    expect(boxes[3]).toBeEnabled();
    await userEvent.click(boxes[3]!);
    expect(boxes[3]).toBeChecked();
    expect(boxes[0]).toBeDisabled();
  });

  it("com um só selecionado pede ao menos dois e esconde as tabelas", async () => {
    render(<CompareView scenarios={four.slice(0, 2)} />);
    await userEvent.click(screen.getAllByRole("checkbox")[0]!);
    expect(screen.getByText("Selecione ao menos dois.")).toBeInTheDocument();
    expect(screen.queryByTestId("compare-results")).not.toBeInTheDocument();
  });

  it("mostra uma coluna por cenário selecionado, na ordem da lista", () => {
    render(<CompareView scenarios={four} />);
    const heads = within(screen.getByTestId("compare-results")).getAllByRole("columnheader").slice(1);
    expect(heads.map((h) => h.textContent)).toEqual(["Poupança", "CDB", "CDB + 6 mil"]);
  });
});

describe("Comparar: destaques", () => {
  it("o maior resultado fica em verde", () => {
    render(<CompareView scenarios={four} />);
    const cells = within(rowOf(screen.getByTestId("compare-results"), "Patrimônio aos 65")).getAllByRole("cell").slice(1);
    const best = cells.map((c) => c.querySelector("span.text-good") !== null);
    expect(best).toEqual([false, false, true]); // maior aporte
  });

  it("premissa que difere fica destacada; igual não", () => {
    render(<CompareView scenarios={four} />);
    const t = screen.getByTestId("compare-premises");
    expect(rowOf(t, "Aporte mensal")).toHaveClass("bg-warn-soft");
    expect(rowOf(t, "Idade atual")).not.toHaveClass("bg-warn-soft");
  });

  it("empate exato: sem destaque verde", () => {
    render(<CompareView scenarios={[sc("a", "A"), sc("b", "B")]} />);
    expect(within(screen.getByTestId("compare-results")).queryAllByText((_, el) => el?.classList.contains("text-good") ?? false)).toHaveLength(0);
  });

  it("quem já passou dos 60 mostra '—' na linha dos 60 e não concorre ao destaque", () => {
    render(<CompareView scenarios={[sc("a", "Jovem"), sc("b", "Mais velho", { birthDate: "1964-01-01" })]} />);
    const cells = within(rowOf(screen.getByTestId("compare-results"), "Patrimônio aos 60")).getAllByRole("cell").slice(1);
    expect(norm(cells[1]!.textContent)).toBe("—");
    expect(cells[0]!.querySelector(".text-good")).toBeNull();
  });

  it("valores projetados aparecem com o ano", () => {
    render(<CompareView scenarios={four} />);
    const cell = within(rowOf(screen.getByTestId("compare-results"), "Patrimônio aos 65")).getAllByRole("cell")[1]!;
    expect(norm(cell.textContent)).toMatch(/projetado: R\$ [\d.]+ em 2040$/);
  });
});

describe("Comparar: excluir (API simulada)", () => {
  it("chama a exclusão com o id do cenário e bloqueia enquanto processa", async () => {
    let done!: (v: { ok: true }) => void;
    vi.mocked(deleteScenarioAction).mockReturnValue(new Promise((r) => { done = r; }));
    render(<CompareView scenarios={four} />);
    const buttons = screen.getAllByRole("button", { name: "Excluir" });
    await userEvent.click(buttons[1]!);
    expect(deleteScenarioAction).toHaveBeenCalledWith("b");
    expect(buttons.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    await act(async () => done({ ok: true }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(buttons[0]).toBeEnabled();
  });

  it("modo demonstração esconde o Excluir", () => {
    render(<CompareView scenarios={four} canDelete={false} />);
    expect(screen.queryByRole("button", { name: "Excluir" })).not.toBeInTheDocument();
  });

  it("falha ao excluir mostra a mensagem do servidor", async () => {
    vi.mocked(deleteScenarioAction).mockResolvedValue({ ok: false, error: "Não foi possível excluir. Tente novamente." });
    render(<CompareView scenarios={four} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Excluir" })[0]!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível excluir. Tente novamente.");
  });

  it("exceção na chamada também vira mensagem, e a próxima tentativa limpa o erro", async () => {
    vi.mocked(deleteScenarioAction).mockRejectedValueOnce(new Error("Failed to fetch"));
    render(<CompareView scenarios={four} />);
    const excluir = screen.getAllByRole("button", { name: "Excluir" })[0]!;
    await userEvent.click(excluir);
    expect(await screen.findByRole("alert")).toHaveTextContent("Verifique sua conexão");
    await userEvent.click(excluir);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("idade atual aparece em anos completos mesmo com o cálculo em meses", () => {
    render(<CompareView scenarios={[sc("a", "A", { birthDate: "1975-04-01" }), sc("b", "B")]} />);
    const cells = within(rowOf(screen.getByTestId("compare-premises"), "Idade atual")).getAllByRole("cell").slice(1);
    expect(cells.map((c) => c.textContent)).toEqual(["51 anos", "51 anos"]);
  });
});

// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Field, MoneyField, NumberField, parseMoney } from "@/components/ui";

function Money({ initial = 0, spy }: { initial?: number; spy?: (v: number) => void }) {
  const [v, setV] = useState(initial);
  return <MoneyField label="Investido" value={v} onChange={(n) => { spy?.(n); setV(n); }} />;
}
function Num({ initial, percent = false, spy }: { initial: number; percent?: boolean; spy: (v: number) => void }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <NumberField label="Taxa" value={v} percent={percent} onChange={(n) => { spy(n); setV(n); }} />
      <button>fora</button>
    </>
  );
}

describe("MoneyField", () => {
  it("rótulo associado ao campo; zero mostra vazio com placeholder 0", () => {
    render(<Money />);
    const input = screen.getByLabelText("Investido");
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("placeholder", "0");
  });
  it("digitar 800000 guarda 800000 e mostra 800.000", async () => {
    const spy = vi.fn();
    render(<Money spy={spy} />);
    await userEvent.type(screen.getByLabelText("Investido"), "800000");
    expect(spy).toHaveBeenLastCalledWith(800000);
    expect(screen.getByLabelText("Investido")).toHaveValue("800.000");
  });
  it("ignora letras e sinais (não existe valor negativo)", async () => {
    const spy = vi.fn();
    render(<Money spy={spy} />);
    await userEvent.type(screen.getByLabelText("Investido"), "-a1b2");
    expect(spy).toHaveBeenLastCalledWith(12);
    expect(spy.mock.calls.every(([v]) => v >= 0)).toBe(true);
  });
  it("colar um valor negativo também resulta em valor positivo", async () => {
    const spy = vi.fn();
    render(<Money spy={spy} />);
    await userEvent.click(screen.getByLabelText("Investido"));
    await userEvent.paste("-500");
    expect(spy).toHaveBeenLastCalledWith(500);
  });
  it("apagar tudo volta para 0", async () => {
    const spy = vi.fn();
    render(<Money initial={1500} spy={spy} />);
    await userEvent.clear(screen.getByLabelText("Investido"));
    expect(spy).toHaveBeenLastCalledWith(0);
  });
  it("colar valor com centavos em pt-BR arredonda para reais inteiros", async () => {
    const spy = vi.fn();
    render(<Money spy={spy} />);
    await userEvent.click(screen.getByLabelText("Investido"));
    await userEvent.paste("1.500,75");
    expect(spy).toHaveBeenLastCalledWith(1501);
    expect(screen.getByLabelText("Investido")).toHaveValue("1.501");
  });
  it("mostra erro no campo e marca aria-invalid", () => {
    render(<MoneyField label="Investido" value={0} onChange={() => {}} hint="dica" error="Investido hoje não pode ser negativo" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Investido hoje não pode ser negativo");
    expect(screen.getByLabelText("Investido")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("NumberField", () => {
  it("percentual: mostra 12 para 0.12 e guarda fração ao digitar com vírgula", async () => {
    const spy = vi.fn();
    render(<Num initial={0.12} percent spy={spy} />);
    const input = screen.getByLabelText("Taxa");
    expect(input).toHaveValue("12");
    await userEvent.clear(input);
    await userEvent.type(input, "12,5");
    expect(spy).toHaveBeenLastCalledWith(0.125);
  });
  it("aceita ponto como separador decimal quando não há vírgula", async () => {
    const spy = vi.fn();
    render(<Num initial={0} percent spy={spy} />);
    const input = screen.getByLabelText("Taxa");
    await userEvent.clear(input);
    await userEvent.type(input, "6.17");
    expect(spy).toHaveBeenLastCalledWith(expect.closeTo(0.0617, 10));
  });
  it("aceita negativo (ex.: inflação negativa)", async () => {
    const spy = vi.fn();
    render(<Num initial={0} percent spy={spy} />);
    const input = screen.getByLabelText("Taxa");
    await userEvent.clear(input);
    await userEvent.type(input, "-2");
    expect(spy).toHaveBeenLastCalledWith(-0.02);
  });
  it("campo vazio ou só '-' não altera o valor; ao sair volta a mostrar o valor atual", async () => {
    const spy = vi.fn();
    render(<Num initial={90} spy={spy} />);
    const input = screen.getByLabelText("Taxa");
    await userEvent.clear(input);
    await userEvent.type(input, "-");
    expect(spy).not.toHaveBeenCalled();
    expect(input).toHaveValue("-");
    await userEvent.click(screen.getByText("fora"));
    expect(input).toHaveValue("90");
  });
  it("letras são descartadas enquanto digita", async () => {
    const spy = vi.fn();
    render(<Num initial={0} spy={spy} />);
    const input = screen.getByLabelText("Taxa");
    await userEvent.clear(input);
    await userEvent.type(input, "8a5");
    expect(input).toHaveValue("85");
    expect(spy).toHaveBeenLastCalledWith(85);
  });
  it("ao sair do campo formata em pt-BR com até 2 casas", async () => {
    const spy = vi.fn();
    render(<Num initial={0} percent spy={spy} />);
    const input = screen.getByLabelText("Taxa");
    await userEvent.clear(input);
    await userEvent.type(input, "10,745");
    await userEvent.click(screen.getByText("fora"));
    expect(input).toHaveValue("10,75");
  });
  it("decisão: sem vírgula, o ponto é decimal ('1.000' → 1), pois os campos são taxas e idades", async () => {
    const spy = vi.fn();
    render(<Num initial={0} spy={spy} />);
    const input = screen.getByLabelText("Taxa");
    await userEvent.clear(input);
    await userEvent.type(input, "1.000");
    expect(spy).toHaveBeenLastCalledWith(1);
  });
  it("mostra erro no campo", () => {
    render(<NumberField label="Taxa" value={3} onChange={() => {}} error="Taxa de juros: máximo 200% a.a." />);
    expect(screen.getByRole("alert")).toHaveTextContent("máximo 200%");
    expect(screen.getByLabelText("Taxa")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("parseMoney", () => {
  it.each([
    ["800000", 800000], ["800.000", 800000], ["1.500,75", 1501], ["1.500,4", 1500], ["1.500,", 1500],
    ["-500", 500], ["R$ 2.000,00", 2000], ["", 0], ["abc", 0], ["0,5", 1],
  ])("%s → %d", (text, n) => expect(parseMoney(text)).toBe(n));
});

describe("Field", () => {
  it("erro substitui a dica", () => {
    const { rerender } = render(<Field label="X" hint="dica"><input /></Field>);
    expect(screen.getByText("dica")).toBeInTheDocument();
    rerender(<Field label="X" hint="dica" error="obrigatório"><input /></Field>);
    expect(screen.queryByText("dica")).not.toBeInTheDocument();
    expect(screen.getByText("obrigatório")).toBeInTheDocument();
  });
});

import { describe, expect, it } from "vitest";
import { formatBRL, formatBRL0, formatDate, formatPercent } from "@/lib/format";
import { fromDbMoney, sumMoney, toDbMoney } from "@/lib/money";

/** Intl usa espaço não separável; normaliza para comparar. */
const n = (s: string) => s.replace(/\s/g, " ");

describe("dinheiro na fronteira com o banco", () => {
  it("fromDbMoney: null/undefined viram 0; strings numeric viram number", () => {
    expect(fromDbMoney(null)).toBe(0);
    expect(fromDbMoney(undefined)).toBe(0);
    expect(fromDbMoney("400000.50")).toBe(400000.5);
    expect(fromDbMoney("0.00")).toBe(0);
    expect(fromDbMoney(12.34)).toBe(12.34);
  });
  it("toDbMoney arredonda a centavos com arredondamento bancário (meio para o par)", () => {
    expect(toDbMoney(0.125)).toBe("0.12");
    expect(toDbMoney(0.135)).toBe("0.14");
    expect(toDbMoney(1000)).toBe("1000.00");
    expect(toDbMoney(800000.555)).toBe("800000.56");
    expect(toDbMoney(-1.005)).toBe("-1.00");
  });
  it("toDbMoney preserva valores grandes sem notação científica", () => {
    expect(toDbMoney(1e12)).toBe("1000000000000.00");
  });
  it("sumMoney soma sem erro de ponto flutuante", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumMoney([0.1, 0.2])).toBe("0.30");
    expect(sumMoney(["100.10", 200.2, "-0.30"])).toBe("300.00");
    expect(sumMoney([])).toBe("0.00");
  });
  it("ida e volta pelo banco mantém o valor em centavos", () => {
    for (const v of [0, 0.01, 1621, 800000.55, 999999999.99]) expect(fromDbMoney(toDbMoney(v))).toBe(v);
  });
  it("sumMoney arredonda como toDbMoney (meio para o par)", () => {
    for (const v of [0.125, 0.135, 2.665, 1000.005]) expect(sumMoney([v])).toBe(toDbMoney(v));
  });
});

describe("formatação pt-BR", () => {
  it("formatBRL com centavos", () => {
    expect(n(formatBRL(1234.5))).toBe("R$ 1.234,50");
    expect(n(formatBRL(0))).toBe("R$ 0,00");
    expect(n(formatBRL(-10))).toBe("-R$ 10,00");
  });
  it("formatBRL0 sem centavos (arredonda)", () => {
    expect(n(formatBRL0(1234.49))).toBe("R$ 1.234");
    expect(n(formatBRL0(1234.5))).toBe("R$ 1.235");
    expect(n(formatBRL0(1_000_000))).toBe("R$ 1.000.000");
  });
  it("formatPercent recebe fração e mostra de 1 a 2 casas", () => {
    expect(n(formatPercent(0.12))).toBe("12,0%");
    expect(n(formatPercent(0.0617))).toBe("6,17%");
    expect(n(formatPercent(0.10745))).toBe("10,75%");
  });
  it("formatDate usa UTC (não muda o dia pelo fuso local)", () => {
    expect(formatDate("2026-10-05T01:00:00Z")).toBe("05/10/2026");
    expect(formatDate(new Date(Date.UTC(2026, 0, 31, 23, 59)))).toBe("31/01/2026");
  });
});

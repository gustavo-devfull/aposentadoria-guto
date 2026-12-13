import { describe, expect, it } from "vitest";
import { toSimpleInput, defaultPlan } from "@/lib/plan";
import {
  annuityPayment, futureValue, inflationFactor, monthlySchedule, nominalContributions, realMonthlyRate,
  simulateRetirement, wealthByAge, type SimpleInput,
} from "@/lib/simulator";

const base: SimpleInput = {
  currentAge: 50, invested: 100_000, monthly: 2_000, annualRate: 0.12, inflation: 0.04,
  inssBenefit: 1621, inssStartAge: 65, horizonAge: 90,
};
const today = new Date("2026-10-15T12:00:00Z");
const finite = (o: object): boolean => Object.values(o).every((v) => (typeof v === "object" ? finite(v) : Number.isFinite(v)));

describe("funções financeiras: bordas", () => {
  it("futureValue com prazo zero ou negativo devolve o valor presente", () => {
    expect(futureValue(500, 100, 0.01, 0)).toBe(500);
    expect(futureValue(500, 100, 0.01, -3)).toBe(500);
  });
  it("futureValue com taxa real negativa encolhe o patrimônio", () => {
    expect(futureValue(1000, 0, -0.01, 12)).toBeCloseTo(1000 * 0.99 ** 12, 8);
  });
  it("annuityPayment: sem prazo ou sem patrimônio não há saque", () => {
    expect(annuityPayment(1000, 0.01, 0)).toBe(0);
    expect(annuityPayment(0, 0.01, 12)).toBe(0);
    expect(annuityPayment(-1000, 0.01, 12)).toBe(0);
  });
  it("annuityPayment com taxa negativa ainda zera o saldo no prazo (saque no início do mês)", () => {
    const r = -0.002, n = 120, pv = 100_000, pmt = annuityPayment(pv, r, n);
    let b = pv;
    for (let i = 0; i < n; i++) b = (b - pmt) * (1 + r);
    expect(pmt).toBeLessThan(pv / n);
    expect(Math.abs(b)).toBeLessThan(1e-6);
  });
  it("inflationFactor ignora anos negativos", () => {
    expect(inflationFactor(0.04, -5)).toBe(1);
    expect(inflationFactor(0.04, 1)).toBeCloseTo(1.04, 12);
  });
  it("nominalContributions: zero meses → 0; inflação negativa reduz o total", () => {
    expect(nominalContributions(100, 0.04, 0)).toBe(0);
    expect(nominalContributions(100, 0.04, -1)).toBe(0);
    expect(nominalContributions(100, -0.05, 12)).toBeLessThan(1200);
  });
  it("realMonthlyRate: taxa abaixo da inflação dá juro real negativo", () => {
    expect(realMonthlyRate(0.02, 0.05)).toBeLessThan(0);
  });
});

describe("simulateRetirement: casos extremos", () => {
  it("tudo zerado: nenhum NaN/Infinity e renda só do INSS", () => {
    const r = simulateRetirement({ ...base, invested: 0, monthly: 0, annualRate: 0, inflation: 0 }, 65);
    expect(finite(r)).toBe(true);
    expect(r).toMatchObject({ patrimonio: 0, rendaJuros: 0, rendaConsumo: 0, totalAportado: 0, inss: 1621 });
    expect(r.projetado.totalConsumo).toBe(1621);
  });
  it("já na idade de aposentadoria (ou depois): sem acumulação, patrimônio = investido", () => {
    for (const age of [50, 45]) {
      const r = simulateRetirement(base, age);
      expect(r.months).toBe(0);
      expect(r.patrimonio).toBe(base.invested);
      expect(r.totalAportado).toBe(0);
      expect(r.projetado.patrimonio).toBe(base.invested);
    }
  });
  it("juro real negativo: renda 'só dos juros' é zero, nunca negativa", () => {
    const r = simulateRetirement({ ...base, annualRate: 0, inflation: 0.1 }, 65);
    expect(r.rendaJuros).toBe(0);
    expect(r.rendaConsumo).toBeGreaterThan(0);
  });
  it("sem inflação, projetado = R$ de hoje", () => {
    const r = simulateRetirement({ ...base, inflation: 0 }, 60);
    expect(r.projetado.patrimonio).toBeCloseTo(r.patrimonio, 6);
    expect(r.projetado.totalAportado).toBeCloseTo(r.totalAportado, 6);
    expect(r.projetado.inss).toBe(r.inss);
  });
  it("totais projetados = (renda + INSS) corrigidos até a idade do INSS", () => {
    const r = simulateRetirement(base, 65);
    const f = 1.04 ** 15;
    expect(r.projetado.totalJuros).toBeCloseTo((r.rendaJuros + r.inss) * f, 6);
    expect(r.projetado.totalConsumo).toBeCloseTo((r.rendaConsumo + r.inss) * f, 6);
  });
  it("já recebendo INSS (idade atual ≥ idade do INSS): sem correção pela inflação", () => {
    const r = simulateRetirement({ ...base, currentAge: 70, inssStartAge: 65, horizonAge: 95 }, 75);
    expect(r.anosAteInss).toBe(0);
    expect(r.projetado.inss).toBe(1621);
  });
  it("mais aporte ou mais taxa nunca reduz patrimônio e renda (monotonia)", () => {
    const a = simulateRetirement(base, 65);
    const maisAporte = simulateRetirement({ ...base, monthly: 3_000 }, 65);
    const maisTaxa = simulateRetirement({ ...base, annualRate: 0.13 }, 65);
    for (const b of [maisAporte, maisTaxa]) {
      expect(b.patrimonio).toBeGreaterThan(a.patrimonio);
      expect(b.rendaJuros).toBeGreaterThan(a.rendaJuros);
      expect(b.rendaConsumo).toBeGreaterThan(a.rendaConsumo);
    }
  });
  it("valores máximos permitidos pelo schema não estouram", () => {
    const r = simulateRetirement({ ...base, currentAge: 0, invested: 1e12, monthly: 1e9, annualRate: 2, inflation: -0.1, horizonAge: 120 }, 65);
    expect(finite(r)).toBe(true);
  });
});

describe("monthlySchedule: casos extremos", () => {
  it("horizonte já atingido → nenhuma linha", () => {
    expect(monthlySchedule({ ...base, horizonAge: 50 }, 60, "consumo", today)).toEqual([]);
    expect(monthlySchedule({ ...base, currentAge: 92 }, 65, "consumo", today)).toEqual([]);
  });
  it("datas viram o ano corretamente a partir de dezembro", () => {
    const rows = monthlySchedule(base, 60, "consumo", new Date("2026-12-31T23:00:00Z"));
    expect(rows.slice(0, 3).map((r) => r.date)).toEqual(["2027-01", "2027-02", "2027-03"]);
  });
  it("saldo de uma linha é o saldo inicial da seguinte; renda = saque + INSS", () => {
    const rows = monthlySchedule(base, 60, "consumo", today);
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.saldoInicial).toBe(rows[i - 1]!.saldoFinal);
    for (const r of rows) expect(r.renda).toBeCloseTo(r.saque + r.inss, 9);
  });
  it("o saque nunca passa do saldo e o saldo nunca fica negativo", () => {
    const rows = monthlySchedule({ ...base, annualRate: 0, inflation: 0.2 }, 60, "consumo", today);
    for (const r of rows) {
      expect(r.saque).toBeLessThanOrEqual(r.saldoInicial + 1e-9);
      expect(r.saldoFinal).toBeGreaterThanOrEqual(0);
    }
  });
  it("já passou da idade do INSS: recebe desde o primeiro mês", () => {
    const rows = monthlySchedule({ ...base, currentAge: 66, horizonAge: 70 }, 67, "juros", today);
    expect(rows.every((r) => r.inss === 1621)).toBe(true);
  });
  it("idade de aposentadoria já atingida: todas as linhas são de aposentadoria, sem aporte", () => {
    const rows = monthlySchedule({ ...base, currentAge: 62 }, 60, "consumo", today);
    expect(rows.every((r) => r.phase === "aposentadoria" && r.aporte === 0)).toBe(true);
  });
  it("modo 'juros' com juro real zero: saque zero e saldo constante", () => {
    const rows = monthlySchedule({ ...base, annualRate: 0.04 }, 60, "juros", today);
    for (const r of rows.filter((x) => x.phase === "aposentadoria")) {
      expect(r.saque).toBeCloseTo(0, 9);
      expect(r.saldoFinal).toBeCloseTo(100_000 + 240_000, 4);
    }
  });
  it("sem inflação o fator projetado é sempre 1", () => {
    expect(monthlySchedule({ ...base, inflation: 0 }, 60, "consumo", today).every((r) => r.fator === 1)).toBe(true);
  });
});

describe("wealthByAge: casos extremos", () => {
  it("horizonte antes da idade atual → só o ponto inicial", () => {
    expect(wealthByAge({ ...base, horizonAge: 49 }, [60])).toEqual([{ age: 50, a60: 100_000 }]);
  });
  it("uma série por idade de aposentadoria, um ponto por ano, nunca negativo", () => {
    const pts = wealthByAge({ ...base, annualRate: 0, inflation: 0.1 }, [60, 65]);
    expect(pts).toHaveLength(90 - 50 + 1);
    for (const p of pts) {
      expect(Object.keys(p).sort()).toEqual(["a60", "a65", "age"]);
      expect(p.a60).toBeGreaterThanOrEqual(0);
      expect(p.a65).toBeGreaterThanOrEqual(0);
    }
  });
  it("valores do gráfico são inteiros (arredondados para exibição)", () => {
    for (const p of wealthByAge(base, [65])) expect(Number.isInteger(p.a65)).toBe(true);
  });
});

describe("idade com precisão de mês", () => {
  // Nascido em 16/10/1975, hoje 15/10/2026: 50 anos e 11 meses; completa 65 em 16/10/2040.
  const input = toSimpleInput({ ...defaultPlan(), birthDate: "1975-10-16", invested: 100_000, monthly: 1_000 }, today);
  it("o INSS entra perto do aniversário real de 65 anos, não um ano depois", () => {
    const rows = monthlySchedule(input, 65, "consumo", today);
    // Precisão de mês (meses completos): até ~2 meses após o aniversário. Antes, com anos completos: 2041-11.
    expect(rows.find((r) => r.inss > 0)!.date).toBe("2040-12");
  });
  it("aposentadoria aos 65 = 169 meses de aportes (14 anos e 1 mês), não 180", () => {
    expect(simulateRetirement(input, 65).months).toBe(169);
  });
  it("gráfico com idade fracionária bate com o patrimônio do cartão na aposentadoria", () => {
    const half = { ...base, currentAge: 50.5 };
    const at60 = wealthByAge(half, [60]).find((p) => p.age === 60)!.a60!;
    expect(at60).toBeCloseTo(simulateRetirement(half, 60).patrimonio, -1);
    expect(wealthByAge(half, [60])[0]).toEqual({ age: 50, a60: 100_000 });
  });
});

describe("INSS antes da aposentadoria", () => {
  it("totais projetados são datados quando as duas rendas já existem (na aposentadoria)", () => {
    const r = simulateRetirement({ ...base, inssStartAge: 60 }, 65);
    expect(r.anosAteRendaTotal).toBe(15);
    expect(r.projetado.inss).toBeCloseTo(1621 * 1.04 ** 10, 6);
    expect(r.projetado.totalConsumo).toBeCloseTo((r.rendaConsumo + 1621) * 1.04 ** 15, 6);
    expect(r.projetado.totalJuros).toBeCloseTo((r.rendaJuros + 1621) * 1.04 ** 15, 6);
  });
});

describe("datas no fuso de São Paulo", () => {
  it("às 22h do último dia do mês (já 01h UTC do mês seguinte) a primeira linha é o mês seguinte ao de SP", () => {
    const rows = monthlySchedule(base, 60, "consumo", new Date("2026-11-01T01:00:00Z")); // 31/10, 22h em SP
    expect(rows[0]!.date).toBe("2026-11");
  });
});

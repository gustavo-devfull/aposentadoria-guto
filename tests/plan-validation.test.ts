import { describe, expect, it } from "vitest";
import { ageInMonthsOn, ageOn, DEFAULT_INFLATION, defaultPlan, isRealDate, MINIMUM_WAGE, planInputSchema, toSimpleInput } from "@/lib/plan";
import { RATE_PRESETS } from "@/lib/simulator";

const valid = (patch: Record<string, unknown>) => planInputSchema.safeParse({ ...defaultPlan(), ...patch }).success;

describe("planInputSchema: limites de cada campo", () => {
  it.each([
    ["invested", 0, 1e12, -0.01, 1e12 + 1],
    ["monthly", 0, 1e9, -1, 1e9 + 1],
    ["annualRate", -0.5, 2, -0.5001, 2.0001],
    ["inflation", -0.1, 1, -0.1001, 1.0001],
    ["inssBenefit", 0, 1e7, -1, 1e7 + 1],
    ["inssStartAge", 50, 100, 49, 101],
    ["horizonAge", 66, 120, 65, 121],
  ])("%s aceita [%d, %d] e rejeita %d e %d", (field, min, max, below, above) => {
    expect(valid({ [field]: min })).toBe(true);
    expect(valid({ [field]: max })).toBe(true);
    expect(valid({ [field]: below })).toBe(false);
    expect(valid({ [field]: above })).toBe(false);
  });

  it("idades precisam ser inteiras", () => {
    expect(valid({ inssStartAge: 64.5 })).toBe(false);
    expect(valid({ horizonAge: 90.5 })).toBe(false);
  });

  it("rejeita NaN, Infinity, strings numéricas e null (sem coerção)", () => {
    for (const bad of [Number.NaN, Infinity, -Infinity, "100", null, undefined]) {
      expect(valid({ invested: bad })).toBe(false);
    }
  });

  it("rejeita campo ausente", () => {
    const { monthly: _m, ...semAporte } = defaultPlan();
    expect(planInputSchema.safeParse(semAporte).success).toBe(false);
  });

  it("descarta campos desconhecidos em vez de persistir lixo", () => {
    const r = planInputSchema.parse({ ...defaultPlan(), isAdmin: true, userId: "outro" });
    expect(r).not.toHaveProperty("isAdmin");
    expect(r).not.toHaveProperty("userId");
  });

  it("data de nascimento exige o formato AAAA-MM-DD, com mensagem em português", () => {
    for (const bad of ["15/10/1975", "1975-1-5", "19751015", "", "1975-10-15T00:00:00Z"]) {
      const r = planInputSchema.safeParse({ ...defaultPlan(), birthDate: bad });
      expect(r.success).toBe(false);
      expect(r.error!.issues[0]!.message).toBe("Informe a data de nascimento");
    }
  });

  it("plano padrão: válido, INSS = salário mínimo aos 65, inflação padrão", () => {
    const p = defaultPlan();
    expect(planInputSchema.safeParse(p).success).toBe(true);
    expect(p).toMatchObject({ inssBenefit: MINIMUM_WAGE, inssStartAge: 65, inflation: DEFAULT_INFLATION, horizonAge: 90 });
  });

  it("defaultPlan devolve um objeto novo a cada chamada (sem estado compartilhado)", () => {
    const a = defaultPlan();
    a.invested = 999;
    expect(defaultPlan().invested).toBe(0);
  });

  it("todos os atalhos de taxa passam na validação", () => {
    for (const p of RATE_PRESETS) expect(valid({ annualRate: p.rate })).toBe(true);
  });
});

describe("ageOn: idade em anos completos (UTC)", () => {
  const on = (iso: string) => new Date(`${iso}T12:00:00Z`);
  it("faz aniversário no próprio dia, não antes", () => {
    expect(ageOn("1975-10-15", on("2026-10-14"))).toBe(50);
    expect(ageOn("1975-10-15", on("2026-10-15"))).toBe(51);
    expect(ageOn("1975-10-15", on("2026-10-16"))).toBe(51);
  });
  it("mês posterior ao atual ainda não completou", () => {
    expect(ageOn("1975-12-01", on("2026-11-30"))).toBe(50);
    expect(ageOn("1975-01-31", on("2026-02-01"))).toBe(51);
  });
  it("nascido em 29/02: completa em 01/03 nos anos não bissextos", () => {
    expect(ageOn("2000-02-29", on("2026-02-28"))).toBe(25);
    expect(ageOn("2000-02-29", on("2026-03-01"))).toBe(26);
    expect(ageOn("2000-02-29", on("2028-02-29"))).toBe(28);
  });
  it("nascido hoje tem 0 anos; data futura dá idade negativa", () => {
    expect(ageOn("2026-10-15", on("2026-10-15"))).toBe(0);
    expect(ageOn("2027-01-01", on("2026-10-15"))).toBe(-1);
  });
});

describe("toSimpleInput", () => {
  it("troca birthDate por currentAge e preserva o resto", () => {
    const p = { ...defaultPlan(), birthDate: "1980-03-10", invested: 1234 };
    const i = toSimpleInput(p, new Date("2026-10-15T12:00:00Z"));
    const { birthDate: _b, ...rest } = p;
    expect(i).toEqual({ ...rest, currentAge: 46 + 7 / 12 }); // 46 anos e 7 meses
  });
  it("não altera o plano original", () => {
    const p = defaultPlan();
    const copy = structuredClone(p);
    toSimpleInput(p);
    expect(p).toEqual(copy);
  });
});

describe("data de nascimento: só datas reais e plausíveis", () => {
  const msg = (birthDate: string) => planInputSchema.safeParse({ ...defaultPlan(), birthDate }).error?.issues[0]?.message;
  it("rejeita data que não existe no calendário", () => {
    expect(isRealDate("2026-02-31")).toBe(false);
    expect(isRealDate("2025-02-29")).toBe(false);
    expect(isRealDate("2024-02-29")).toBe(true);
    expect(msg("2026-02-31")).toBe("Data de nascimento inválida");
    expect(msg("1975-13-01")).toBe("Data de nascimento inválida");
  });
  it("rejeita data no futuro", () => {
    expect(msg("2099-01-01")).toBe("A data de nascimento está no futuro");
  });
  it("rejeita idade acima de 120 anos", () => {
    expect(msg("1850-01-01")).toBe("Data de nascimento: idade acima de 120 anos");
  });
  it("aceita quem nasceu hoje", () => {
    const t = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    expect(msg(t)).toBeUndefined();
  });
});

describe("horizonte da renda", () => {
  it("precisa passar da última idade de aposentadoria (65): 61–65 são rejeitados com mensagem clara", () => {
    for (const h of [61, 64, 65]) {
      expect(planInputSchema.safeParse({ ...defaultPlan(), horizonAge: h }).error?.issues[0]?.message)
        .toBe("A renda deve durar até: mínimo 66 anos");
    }
  });
});

describe("idade com precisão de mês, no fuso de São Paulo", () => {
  it("ageInMonthsOn conta meses completos", () => {
    const on = (iso: string) => new Date(`${iso}T12:00:00Z`);
    expect(ageInMonthsOn("1975-10-15", on("2026-10-15"))).toBe(51 * 12);
    expect(ageInMonthsOn("1975-10-16", on("2026-10-15"))).toBe(51 * 12 - 1);
    expect(ageInMonthsOn("1975-04-20", on("2026-10-15"))).toBe(51 * 12 + 5);
  });
  it("às 22h de São Paulo (01h UTC do dia seguinte) o aniversário ainda não chegou", () => {
    expect(ageOn("1975-10-15", new Date("2026-10-15T01:00:00Z"))).toBe(50); // 14/10, 22h em SP
    expect(ageOn("1975-10-15", new Date("2026-10-15T03:00:00Z"))).toBe(51); // 15/10, 00h em SP
  });
  it("toSimpleInput leva a idade fracionária ao motor", () => {
    expect(toSimpleInput({ ...defaultPlan(), birthDate: "1975-10-16" }, new Date("2026-10-15T12:00:00Z")).currentAge).toBe(50 + 11 / 12);
  });
});

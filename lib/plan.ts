import { z } from "zod";
import { brDate } from "@/lib/date";
import type { SimpleInput } from "@/lib/simulator";

// Mensagens padrão do Zod em português (as regras abaixo têm mensagens próprias).
z.config(z.locales.pt());

/** Salário mínimo 2026 — usado como benefício do INSS. Atualizar todo ano. */
export const MINIMUM_WAGE = 1621;
/** Inflação de longo prazo (Boletim Focus/BCB) — atualizar periodicamente. */
export const DEFAULT_INFLATION = 0.035;
export const RETIREMENT_AGES = [60, 65] as const;
export const MAX_AGE = 120;
/** A renda precisa durar além da última idade de aposentadoria simulada. */
export const MIN_HORIZON_AGE = Math.max(...RETIREMENT_AGES) + 1;

/** "AAAA-MM-DD" que existe no calendário (rejeita 2026-02-31). */
export function isRealDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const money = (label: string, max: number) =>
  z.number({ error: `${label}: informe um número` })
    .min(0, `${label} não pode ser negativo`)
    .max(max, `${label}: valor acima do limite`);
const rate = (label: string, min: number, max: number) =>
  z.number({ error: `${label}: informe um número` })
    .min(min, `${label}: mínimo ${min * 100}% a.a.`)
    .max(max, `${label}: máximo ${max * 100}% a.a.`);
const age = (label: string, min: number, max: number) =>
  z.number({ error: `${label}: informe um número` })
    .int(`${label}: informe uma idade em anos inteiros`)
    .min(min, `${label}: mínimo ${min} anos`)
    .max(max, `${label}: máximo ${max} anos`);

/** O plano do usuário: o que ele preenche no simulador. Taxas em fração (0.12 = 12% a.a.). */
export const planInputSchema = z.object({
  birthDate: z.string({ error: "Informe a data de nascimento" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de nascimento")
    .refine(isRealDate, "Data de nascimento inválida")
    .refine((s) => !isRealDate(s) || ageInMonthsOn(s) >= 0, "A data de nascimento está no futuro")
    .refine((s) => !isRealDate(s) || ageOn(s) <= MAX_AGE, `Data de nascimento: idade acima de ${MAX_AGE} anos`),
  invested: money("Investido hoje", 1e12),
  monthly: money("Aporte mensal", 1e9),
  annualRate: rate("Taxa de juros", -0.5, 2),
  inflation: rate("Inflação", -0.1, 1),
  inssBenefit: money("INSS", 1e7),
  inssStartAge: age("Idade do INSS", 50, 100),
  horizonAge: age("A renda deve durar até", MIN_HORIZON_AGE, MAX_AGE),
});
export type PlanInput = z.infer<typeof planInputSchema>;

export function defaultPlan(): PlanInput {
  return {
    birthDate: "1975-01-01",
    invested: 0,
    monthly: 0,
    annualRate: 0.12,
    inflation: DEFAULT_INFLATION,
    inssBenefit: MINIMUM_WAGE,
    inssStartAge: 65,
    horizonAge: 90,
  };
}

/** Idade em meses completos na data `today` (data de hoje em São Paulo). */
export function ageInMonthsOn(birthDate: string, today: Date = new Date()): number {
  const [y, m, d] = birthDate.split("-").map(Number) as [number, number, number];
  const t = brDate(today);
  return (t.y - y) * 12 + (t.m - m) - (t.d < d ? 1 : 0);
}

/** Idade em anos completos na data `today` (data de hoje em São Paulo). */
export function ageOn(birthDate: string, today: Date = new Date()): number {
  return Math.floor(ageInMonthsOn(birthDate, today) / 12);
}

/** Entrada do motor: a idade atual vai em anos com precisão de mês (51 anos e 6 meses = 51,5). */
export function toSimpleInput(plan: PlanInput, today: Date = new Date()): SimpleInput {
  const { birthDate, ...rest } = plan;
  return { ...rest, currentAge: ageInMonthsOn(birthDate, today) / 12 };
}

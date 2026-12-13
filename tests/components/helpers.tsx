import { vi } from "vitest";
import { defaultPlan, type PlanInput } from "@/lib/plan";

/** "Hoje" fixo: idades e datas determinísticas. Só o Date é falsificado (timers reais para o user-event). */
export const TODAY = new Date("2026-10-15T12:00:00Z");
export function freezeToday() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TODAY);
}

/** Texto com espaço não separável do Intl normalizado. */
export const norm = (s: string | null | undefined) => (s ?? "").replace(/\s/g, " ");

/** Plano de 51 anos (nascido em 15/10/1975) usado na demonstração. */
export const demoPlan = (patch: Partial<PlanInput> = {}): PlanInput =>
  ({ ...defaultPlan(), birthDate: "1975-10-15", invested: 800_000, monthly: 4_000, ...patch });

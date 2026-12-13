"use server";

import { revalidatePath } from "next/cache";
import { requireUserId } from "@/auth";
import { savePlan } from "@/db/queries/plan";
import { deleteScenario, saveScenario } from "@/db/queries/scenarios";
import { guarded, type ActionResult } from "@/lib/action-result";

// A sessão é checada dentro de `guarded`: sessão expirada vira mensagem na tela, não exceção.

export async function savePlanAction(input: unknown): Promise<ActionResult> {
  return guarded(async () => {
    await savePlan(await requireUserId(), input);
    revalidatePath("/dashboard");
  });
}

export async function saveScenarioAction(nome: string, input: unknown): Promise<ActionResult> {
  return guarded(async () => {
    await saveScenario(await requireUserId(), nome, input);
    revalidatePath("/comparar");
  });
}

export async function deleteScenarioAction(id: string): Promise<ActionResult> {
  return guarded(async () => {
    await deleteScenario(await requireUserId(), id);
    revalidatePath("/comparar");
  }, "Não foi possível excluir. Tente novamente.");
}

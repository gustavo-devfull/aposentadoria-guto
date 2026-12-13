import { ZodError } from "zod";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Executa a ação convertendo erros de validação em mensagem legível (sem vazar stack). */
export async function guarded(fn: () => Promise<void>, fallback = "Não foi possível salvar. Tente novamente."): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (e) {
    if (e instanceof ZodError) {
      // As regras do plano já trazem o nome do campo na mensagem, em português.
      return { ok: false, error: e.issues[0]?.message ?? "Dados inválidos" };
    }
    if (e instanceof Error && !/DATABASE_URL|connect|ECONN/i.test(e.message)) return { ok: false, error: e.message };
    return { ok: false, error: fallback };
  }
}

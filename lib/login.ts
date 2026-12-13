/** Mensagem para o ?error= que o Auth.js devolve à página inicial quando o login falha. */
export function loginErrorMessage(error: string | undefined): string | null {
  if (!error) return null;
  if (error === "AccessDenied") return "Esta conta Google não está cadastrada. Peça acesso ao administrador.";
  return "Não foi possível entrar. Tente novamente.";
}

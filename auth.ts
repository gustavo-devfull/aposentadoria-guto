import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getDb } from "@/db";
import { isRegisteredEmail } from "@/db/queries/users";
import { authAccounts, authSessions, users, verificationTokens } from "@/db/schema";

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: DrizzleAdapter(getDb(), {
    usersTable: users,
    accountsTable: authAccounts,
    sessionsTable: authSessions,
    verificationTokensTable: verificationTokens,
  }),
  // Só Google. O Google verifica o e-mail, então ligar a conta Google a um usuário já cadastrado
  // com o mesmo e-mail (ex.: quem entrava pelo link por e-mail) é seguro.
  providers: [Google({ allowDangerousEmailAccountLinking: true })],
  // Erros de login (ex.: conta não cadastrada) voltam para a página inicial com ?error=.
  pages: { signIn: "/", error: "/" },
  session: { strategy: "database" },
  callbacks: {
    /** Só entra quem já está cadastrado na tabela users; o login não cria usuários. */
    signIn({ user, profile }) {
      return isRegisteredEmail(profile?.email ?? user.email);
    },
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
}));

/** Retorna o id do usuário logado ou lança — usar em toda Server Action / Route Handler. */
export async function requireUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Sua sessão expirou. Entre novamente.");
  return session.user.id;
}

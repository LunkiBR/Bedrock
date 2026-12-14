// Perfis locais: quem usa o app neste computador. Cada perfil tem os seus dados; a senha (opcional) protege a entrada.
// shortcut: perfil só local, sem servidor; quando o servidor do VPS existir, o perfil vira a conta dele.
import { z } from 'zod';

export const NovoPerfil = z.object({
  nome: z.string().trim().min(1, 'Diga um nome.').max(60),
  email: z.union([z.email('Esse e-mail não parece certo.').max(200), z.literal('')]).optional(),
  senha: z.string().min(4, 'A senha precisa de ao menos 4 caracteres.').max(200).nullable()
});
export type NovoPerfil = z.infer<typeof NovoPerfil>;

export const EdicaoPerfil = z.object({
  nome: z.string().trim().min(1, 'Diga um nome.').max(60).optional(),
  email: z.union([z.email('Esse e-mail não parece certo.').max(200), z.literal('')]).optional()
});
export type EdicaoPerfil = z.infer<typeof EdicaoPerfil>;

export const Senha = z.string().min(4, 'A senha precisa de ao menos 4 caracteres.').max(200);

// O que a interface sabe de um perfil: nunca o hash da senha.
// foto: a imagem que a pessoa escolheu (data URL pequena) ou null. Sem foto, a interface não mostra avatar nenhum.
export interface PerfilPublico { id: string; nome: string; email: string; foto: string | null; temSenha: boolean }
export interface EstadoSessao { perfis: PerfilPublico[]; atual: PerfilPublico | null }

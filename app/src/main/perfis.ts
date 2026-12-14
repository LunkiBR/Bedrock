// Os perfis locais (perfis.json) e a pasta de cada um. A senha vira um hash scrypt com sal; a conferência é em tempo constante.
// A senha protege a entrada pelo app; os arquivos do perfil ficam no disco sem cifrar (como os de um vault do Obsidian).
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { EdicaoPerfil, NovoPerfil, Senha, type EstadoSessao, type PerfilPublico } from '@contrato/perfil';
import { nomeSeguro } from './pasta';
import { f, tm } from './i18n';

// No Windows, C:\\Bedrock e c:\\bedrock\\ são a mesma pasta.
const chavePasta = (p: string): string => resolve(p).toLowerCase();

const Hash = z.object({ sal: z.string(), hash: z.string() });
const PerfilSalvo = z.object({
  id: z.string(), nome: z.string(), email: z.string().default(''), criadoEm: z.string(), senha: Hash.optional(),
  // A pasta do Bedrock do perfil (as notas em .md), escolhida ao entrar a primeira vez.
  pasta: z.string().optional(),
  // A foto do perfil: JPEG pequeno em data URL, escolhido por quem usa.
  foto: z.string().max(300_000).optional()
});
type PerfilSalvo = z.infer<typeof PerfilSalvo>;
// lembrado: o último perfil continua com a sessão aberta ao reabrir o app, até alguém clicar em Sair.
const Arquivo = z.object({ perfis: z.array(PerfilSalvo), ultimo: z.string().nullable(), lembrado: z.boolean().default(false) });

// Errar a senha seguidas vezes faz esperar: 5 tentativas livres, depois 30 s entre elas.
const LIVRES = 5;
const ESPERA_MS = 30_000;

function derivar(senha: string, sal: Buffer): Promise<Buffer> {
  return new Promise((ok, falha) => scrypt(senha.normalize('NFKC'), sal, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? falha(e) : ok(k))));
}

async function hashDe(senha: string): Promise<z.infer<typeof Hash>> {
  const sal = randomBytes(16);
  return { sal: sal.toString('hex'), hash: (await derivar(senha, sal)).toString('hex') };
}

async function confere(senha: string, h: z.infer<typeof Hash>): Promise<boolean> {
  const esperado = Buffer.from(h.hash, 'hex');
  const k = await derivar(senha, Buffer.from(h.sal, 'hex'));
  return k.length === esperado.length && timingSafeEqual(k, esperado);
}

const publico = (p: PerfilSalvo): PerfilPublico => ({
  id: p.id, nome: p.nome, email: p.email, foto: p.foto ?? null, temSenha: !!p.senha
});

export class Perfis {
  private perfis: PerfilSalvo[] = [];
  private ultimo: string | null = null;
  private lembrado = false;
  private erros = new Map<string, { n: number; ate: number }>();
  readonly arquivo: string;

  constructor(readonly raiz: string, private agora: () => number = Date.now) {
    this.arquivo = join(raiz, 'perfis.json');
  }

  async abrir(): Promise<void> {
    try {
      const a = Arquivo.parse(JSON.parse(await readFile(this.arquivo, 'utf8')));
      this.perfis = a.perfis;
      this.ultimo = a.ultimo;
      this.lembrado = a.lembrado;
    } catch { this.perfis = []; this.ultimo = null; this.lembrado = false; }
  }

  pastaDe(id: string): string { return join(this.raiz, 'perfis', id); }

  estado(atual: string | null): EstadoSessao {
    const a = this.perfis.find(p => p.id === atual);
    return { perfis: this.perfis.map(publico), atual: a ? publico(a) : null };
  }

  // O último perfil usado entra direto se não tem senha ou se a sessão dele ficou aberta (ninguém clicou em Sair).
  entradaDireta(): string | null {
    const p = this.perfis.find(x => x.id === this.ultimo);
    return p && (!p.senha || this.lembrado) ? p.id : null;
  }

  // Sair fecha a sessão de verdade: na próxima abertura, o perfil com senha pede a senha de novo.
  async esquecer(): Promise<void> {
    if (!this.lembrado) return;
    this.lembrado = false;
    await this.gravar();
  }

  // O primeiro perfil herda os dados de antes dos perfis (userData/dados e o token do GitHub).
  async criar(entrada: unknown): Promise<string> {
    const n = NovoPerfil.parse(entrada);
    const p: PerfilSalvo = { id: randomUUID(), nome: n.nome, email: n.email ?? '', criadoEm: new Date().toISOString(), ...(n.senha ? { senha: await hashDe(n.senha) } : {}) };
    const pasta = this.pastaDe(p.id);
    await mkdir(pasta, { recursive: true });
    if (this.perfis.length === 0) {
      for (const nome of ['dados', 'github.token']) {
        if (existsSync(join(this.raiz, nome))) await rename(join(this.raiz, nome), join(pasta, nome));
      }
    }
    this.perfis = [...this.perfis, p];
    // Quem cria o perfil entra nele.
    this.ultimo = p.id;
    this.lembrado = true;
    await this.gravar();
    return p.id;
  }

  // Confere a senha (ou a falta dela) e marca o perfil como o último usado.
  async entrar(id: string, senha: string | null): Promise<void> {
    const p = this.perfis.find(x => x.id === id);
    if (!p) throw new Error(tm().perfis.naoExiste);
    if (p.senha) {
      const e = this.erros.get(id);
      const falta = e && e.n >= LIVRES ? Math.ceil((e.ate - this.agora()) / 1000) : 0;
      if (falta > 0) throw new Error(f(tm().perfis.muitasTentativas, { n: falta }));
      if (!senha || !(await confere(senha, p.senha))) {
        const n = (e?.n ?? 0) + 1;
        this.erros.set(id, { n, ate: this.agora() + ESPERA_MS });
        throw new Error(tm().perfis.senhaErrada);
      }
      this.erros.delete(id);
    }
    this.ultimo = id;
    this.lembrado = true;
    await this.gravar();
  }

  async editar(id: string, entrada: unknown): Promise<void> {
    const e = EdicaoPerfil.parse(entrada);
    this.perfis = this.perfis.map(p => (p.id === id ? { ...p, ...(e.nome !== undefined ? { nome: e.nome } : {}), ...(e.email !== undefined ? { email: e.email } : {}) } : p));
    await this.gravar();
  }

  // null tira a foto.
  async definirFoto(id: string, foto: string | null): Promise<void> {
    this.perfis = this.perfis.map(p => {
      if (p.id !== id) return p;
      const { foto: _antiga, ...resto } = p;
      return foto ? { ...resto, foto } : resto;
    });
    await this.gravar();
  }

  // A pasta do Bedrock do perfil. Na primeira vez: o primeiro perfil fica com `base`, os outros com "<base> <nome>",
  // sem repetir a pasta de ninguém. Fica gravada: renomear o perfil não move a pasta.
  async pastaBedrock(id: string, base: string): Promise<string> {
    const p = this.perfis.find(x => x.id === id);
    if (!p) throw new Error(tm().perfis.naoExiste);
    if (p.pasta) return p.pasta;
    const usadas = new Set(this.perfis.flatMap(x => (x.pasta ? [chavePasta(x.pasta)] : [])));
    const desejada = this.perfis[0]?.id === id ? base : base + ' ' + nomeSeguro(p.nome);
    let pasta = desejada;
    for (let n = 2; usadas.has(chavePasta(pasta)); n++) pasta = desejada + ' ' + n;
    await this.definirPasta(id, pasta);
    return pasta;
  }

  // Duas contas na mesma pasta misturariam as notas: a pasta de outro perfil é recusada.
  conferirPasta(id: string, pasta: string): void {
    if (this.perfis.some(x => x.id !== id && x.pasta && chavePasta(x.pasta) === chavePasta(pasta))) throw new Error(tm().perfis.pastaDeOutro);
  }

  async definirPasta(id: string, pasta: string): Promise<void> {
    this.conferirPasta(id, pasta);
    this.perfis = this.perfis.map(p => (p.id === id ? { ...p, pasta } : p));
    await this.gravar();
  }

  // Trocar ou tirar a senha pede a atual, quando há uma. nova null tira a senha.
  async trocarSenha(id: string, atual: string | null, nova: unknown): Promise<void> {
    const p = this.perfis.find(x => x.id === id);
    if (!p) throw new Error(tm().perfis.naoExiste);
    if (p.senha && (!atual || !(await confere(atual, p.senha)))) throw new Error(tm().perfis.senhaAtualErrada);
    const n = nova === null ? null : Senha.parse(nova);
    const { senha: _antiga, ...resto } = p;
    const novo: PerfilSalvo = n ? { ...resto, senha: await hashDe(n) } : resto;
    this.perfis = this.perfis.map(x => (x.id === id ? novo : x));
    await this.gravar();
  }

  private async gravar(): Promise<void> {
    await mkdir(this.raiz, { recursive: true });
    await writeFile(this.arquivo + '.tmp', JSON.stringify({ perfis: this.perfis, ultimo: this.ultimo, lembrado: this.lembrado }, null, 1), 'utf8');
    await rename(this.arquivo + '.tmp', this.arquivo);
  }
}

import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

const verificar = vi.fn();
const atualizador = { allowPrerelease: false, autoInstallOnAppQuit: true, on: vi.fn(), setFeedURL: vi.fn(), checkForUpdates: verificar } as Record<string, unknown>;
vi.mock('electron', () => ({ app: { isPackaged: true, getVersion: () => '0.2.0-beta.5' } }));
vi.mock('electron-updater', () => ({ default: { autoUpdater: atualizador } }));

const { alvoDo, criarAtualizacao, frase, passosDeBusca } = await import('./atualizacao');

describe('frase', () => {
  it('traduz o erro para o usuário sem a pilha', () => {
    expect(frase(new Error('HttpError: 404 Not Found'), 'dev')).toContain('token do GitHub');
    expect(frase(new Error('HttpError: 404 Not Found'), 'publico')).toBe('o GitHub não achou os Releases do Bedrock');
    expect(frase(new Error('getaddrinfo ENOTFOUND api.github.com'))).toBe('sem conexão com o GitHub');
    expect(frase(new Error('ERR_UPDATER_LATEST_VERSION_NOT_FOUND: Unable to find latest version'))).toBe('o GitHub ainda não tem uma versão publicada');
    expect(frase('falhou\ncom pilha')).toBe('não consegui atualizar: falhou');
  });
});

describe('feed', () => {
  it('o público não pede token; o de desenvolvimento é privado e sem token não procura', () => {
    expect(alvoDo('publico', null)).toEqual({ provider: 'github', owner: 'LunkiBR', repo: 'Bedrock' });
    expect(alvoDo('publico', 'ghp_x')).not.toHaveProperty('token');
    expect(alvoDo('dev', 'ghp_x')).toEqual({ provider: 'github', owner: 'LunkiBR', repo: 'bedrock-dev', private: true, token: 'ghp_x' });
    expect(alvoDo('dev', null)).toBeNull();
  });
});

describe('canal de atualização', () => {
  it('sem beta olha só a estável; com beta, a estável primeiro e depois os pre-releases', () => {
    expect(passosDeBusca(false)).toEqual([false]);
    expect(passosDeBusca(true)).toEqual([false, true]);
  });

  describe('procurar', () => {
    const plataforma = process.platform;
    beforeEach(() => {
      verificar.mockReset();
      Object.defineProperty(process, 'platform', { value: 'win32' });
      return () => { Object.defineProperty(process, 'platform', { value: plataforma }); };
    });
    const nova = (beta: boolean) => criarAtualizacao({ token: () => 'ghp_teste', beta: () => beta, enviar: () => undefined, achou: () => undefined, registrar: () => undefined });

    it('desligado faz uma busca, sem pre-release', async () => {
      verificar.mockResolvedValue({ isUpdateAvailable: false });
      await nova(false).procurar();
      expect(verificar).toHaveBeenCalledTimes(1);
      expect(atualizador.allowPrerelease).toBe(false);
    });

    it('ligado e sem estável mais nova, segue para os pre-releases', async () => {
      const vistos: unknown[] = [];
      verificar.mockImplementation(() => { vistos.push(atualizador.allowPrerelease); return Promise.resolve({ isUpdateAvailable: false }); });
      await nova(true).procurar();
      expect(vistos).toEqual([false, true]);
    });

    it('ligado, a estável mais nova encerra a busca; sem estável publicada (erro) ainda procura os betas', async () => {
      verificar.mockResolvedValueOnce({ isUpdateAvailable: true });
      await nova(true).procurar();
      expect(verificar).toHaveBeenCalledTimes(1);
      verificar.mockReset();
      verificar.mockRejectedValueOnce(new Error('ERR_UPDATER_LATEST_VERSION_NOT_FOUND')).mockResolvedValueOnce({ isUpdateAvailable: true });
      await nova(true).procurar();
      expect(verificar).toHaveBeenCalledTimes(2);
      expect(atualizador.allowPrerelease).toBe(true);
    });

    // Dispara o evento do electron-updater pelo ouvinte que o criarAtualizacao registrou por último.
    const emitir = (nome: string, ...a: unknown[]): void => { (((atualizador.on as Mock).mock.calls.filter(c => c[0] === nome).at(-1)![1]) as (...x: unknown[]) => void)(...a); };
    const adiada = () => { let ok!: (v: unknown) => void; const p = new Promise(r => { ok = r; }); return { p, ok }; };

    it('chamadas durante uma busca esperam a mesma, sem checkForUpdates em paralelo', async () => {
      const d = adiada();
      verificar.mockReturnValue(d.p);
      const a = nova(false);
      const p1 = a.procurar(), p2 = a.procurar();
      expect(verificar).toHaveBeenCalledTimes(1);
      d.ok({ isUpdateAvailable: false });
      await Promise.all([p1, p2]);
      verificar.mockResolvedValue({ isUpdateAvailable: false });
      await a.procurar();
      expect(verificar).toHaveBeenCalledTimes(2);
    });

    it('o beta ligado no meio da busca faz uma rodada nova com o valor novo ao fim', async () => {
      let beta = false;
      const d = adiada();
      verificar.mockReturnValueOnce(d.p).mockResolvedValue({ isUpdateAvailable: false });
      const a = criarAtualizacao({ token: () => 'ghp_teste', beta: () => beta, enviar: () => undefined, achou: () => undefined, registrar: () => undefined });
      const p = a.procurar();
      beta = true;
      d.ok({ isUpdateAvailable: false });
      await p;
      expect(verificar).toHaveBeenCalledTimes(3);
      expect(atualizador.allowPrerelease).toBe(true);
    });

    it('beta desligado com uma -beta pronta: não instala ao fechar, volta a procurar a estável', async () => {
      let beta = true;
      const a = criarAtualizacao({ token: () => 'ghp_teste', beta: () => beta, enviar: () => undefined, achou: () => undefined, registrar: () => undefined });
      emitir('update-downloaded', { version: '0.2.0-beta.6' });
      expect(a.estado().fase).toBe('pronta');
      beta = false;
      verificar.mockResolvedValue({ isUpdateAvailable: false });
      await a.procurar();
      expect(atualizador.autoInstallOnAppQuit).toBe(false);
      expect(a.estado()).toMatchObject({ fase: 'em-dia', nova: null });
      expect(verificar).toHaveBeenCalledTimes(1);
      expect(atualizador.allowPrerelease).toBe(false);
      // Achando a estável, o download novo volta a instalar ao fechar.
      emitir('update-available', { version: '0.2.0' });
      expect(atualizador.autoInstallOnAppQuit).toBe(true);
    });

    it('beta desligado enquanto a -beta baixa: ao terminar o download ela não instala ao fechar', () => {
      let beta = true;
      const a = criarAtualizacao({ token: () => 'ghp_teste', beta: () => beta, enviar: () => undefined, achou: () => undefined, registrar: () => undefined });
      emitir('update-available', { version: '0.2.0-beta.7' });
      expect(a.estado().fase).toBe('baixando');
      beta = false;
      emitir('update-downloaded', { version: '0.2.0-beta.7' });
      expect(atualizador.autoInstallOnAppQuit).toBe(false);
      expect(a.estado()).toMatchObject({ fase: 'em-dia', nova: null });
    });

    it('beta ligado: a -beta que termina de baixar fica pronta e instala ao fechar', () => {
      const a = nova(true);
      emitir('update-downloaded', { version: '0.2.0-beta.7' });
      expect(atualizador.autoInstallOnAppQuit).toBe(true);
      expect(a.estado()).toMatchObject({ fase: 'pronta', nova: '0.2.0-beta.7' });
    });

    it('uma estável já baixada não é descartada com o beta desligado', async () => {
      const a = nova(false);
      emitir('update-downloaded', { version: '0.2.1' });
      await a.procurar();
      expect(a.estado()).toMatchObject({ fase: 'pronta', nova: '0.2.1' });
      expect(verificar).not.toHaveBeenCalled();
    });
  });
});

describe('busca por feed', () => {
  const plataforma = process.platform;
  beforeEach(() => {
    verificar.mockReset();
    (atualizador.setFeedURL as Mock).mockClear();
    Object.defineProperty(process, 'platform', { value: 'win32' });
    return () => { Object.defineProperty(process, 'platform', { value: plataforma }); };
  });

  it('o público procura sem token do GitHub', async () => {
    verificar.mockResolvedValue({ isUpdateAvailable: false });
    const a = criarAtualizacao({ feed: 'publico', token: () => null, beta: () => false, enviar: () => undefined, achou: () => undefined, registrar: () => undefined });
    await a.procurar();
    expect(atualizador.setFeedURL).toHaveBeenCalledWith({ provider: 'github', owner: 'LunkiBR', repo: 'Bedrock' });
    expect(a.estado().fase).not.toBe('sem-github');
  });

  it('o de desenvolvimento sem token pede para conectar o GitHub e não procura', async () => {
    const a = criarAtualizacao({ feed: 'dev', token: () => null, beta: () => false, enviar: () => undefined, achou: () => undefined, registrar: () => undefined });
    await a.procurar();
    expect(verificar).not.toHaveBeenCalled();
    expect(a.estado().fase).toBe('sem-github');
  });
});

describe('quem troca o app sozinho', () => {
  const plataforma = process.platform;
  beforeEach(() => () => { Object.defineProperty(process, 'platform', { value: plataforma }); });
  const fase = (sistema: string, macAssinado: boolean): string => {
    Object.defineProperty(process, 'platform', { value: sistema });
    return criarAtualizacao({ macAssinado, token: () => null, beta: () => false, enviar: () => undefined, achou: () => undefined, registrar: () => undefined }).estado().fase;
  };

  it('o Windows e o Mac assinado pela Apple; o Mac gerado em casa e o Linux, não', () => {
    expect(fase('win32', false)).toBe('em-dia');
    expect(fase('darwin', true)).toBe('em-dia');
    expect(fase('darwin', false)).toBe('indisponivel');
    expect(fase('linux', true)).toBe('indisponivel');
  });
});

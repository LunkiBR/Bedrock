import { describe, expect, it } from 'vitest';
import { enviarFeedback, montarPayloadFeedback, urlFeedback, type ContextoFeedback } from './feedback';

const ctxBase: ContextoFeedback = {
  ambiente: {
    app: '0.3.0',
    electron: '45.6.1',
    node: '24.0.0',
    sistema: 'win32 x64 10.0',
    canal: 'estável',
    atualizador: 'em dia'
  },
  idioma: 'pt',
  tema: 'abissal',
  log: '2026-12-13 error token ghp_' + '123456789012345678901234567890123456'
};

describe('urlFeedback', () => {
  it('aceita https em producao e recusa http externo', () => {
    expect(urlFeedback('https://feedback.exemplo.com/feedback', undefined, true)).toBe('https://feedback.exemplo.com/feedback');
    expect(urlFeedback('http://feedback.exemplo.com/feedback', undefined, true)).toBeNull();
    expect(urlFeedback('http://127.0.0.1:3000/feedback', undefined, true)).toBeNull();
  });

  it('aceita loopback http apenas em desenvolvimento', () => {
    expect(urlFeedback(undefined, 'http://127.0.0.1:3000/feedback', false)).toBe('http://127.0.0.1:3000/feedback');
    expect(urlFeedback('', '', false)).toBeNull();
  });
});

describe('montarPayloadFeedback', () => {
  it('omite diagnostico quando incluirDiagnostico e false e remove segredos', () => {
    const chave = 'sk-ant-' + 'abcdefghijklmnopqrstuvwx';
    const p = montarPayloadFeedback({
      tipo: 'bug',
      mensagem: `Falhou com a chave ${chave} ao abrir`,
      contato: `contato ${chave}`,
      incluirDiagnostico: false
    }, ctxBase);
    expect(p.diagnostico).toBeUndefined();
    expect(p.mensagem).not.toContain('sk-ant-');
    expect(p.contato).not.toContain('sk-ant-');
  });

  it('inclui diagnostico sanitizado quando incluirDiagnostico e true', () => {
    const p = montarPayloadFeedback({
      tipo: 'ideia',
      mensagem: 'Podia mostrar o atalho aqui.',
      incluirDiagnostico: true
    }, ctxBase);
    expect(p.diagnostico).toContain('Bedrock 0.3.0');
    expect(p.diagnostico).not.toContain('ghp_123456');
  });

  it('com log maior que o limite mantem o cabecalho e as linhas mais recentes', () => {
    const log = Array.from({ length: 400 }, (_, i) => `linha ${i} ${'x'.repeat(60)}`).join('\n');
    const p = montarPayloadFeedback({ tipo: 'bug', mensagem: 'Falhou ao abrir a nota.', incluirDiagnostico: true }, { ...ctxBase, log });
    expect(p.diagnostico!.length).toBeLessThanOrEqual(12000);
    expect(p.diagnostico).toContain('Bedrock 0.3.0');
    expect(p.diagnostico).toContain('linha 399 ');
    expect(p.diagnostico).not.toContain('linha 0 ');
  });
});

describe('enviarFeedback', () => {
  const payload = montarPayloadFeedback({ tipo: 'outro', mensagem: 'Tudo funcionando bem por aqui.', incluirDiagnostico: false }, ctxBase);

  it('envia POST com JSON e devolve ok + id no 201', async () => {
    let metodo = '';
    let corpo = '';
    let redirect = '';
    const r = await enviarFeedback('https://feedback.exemplo.com/feedback', payload, async (_u, init) => {
      metodo = init?.method ?? '';
      corpo = String(init?.body ?? '');
      redirect = String(init?.redirect ?? '');
      return new Response(JSON.stringify({ ok: true, id: 'fb-123' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    });
    expect(metodo).toBe('POST');
    expect(redirect).toBe('error');
    expect(JSON.parse(corpo)).toEqual(payload);
    expect(r).toEqual({ ok: true, id: 'fb-123' });
  });

  it('trata 429, 500 e erro de redirect', async () => {
    const r429 = await enviarFeedback('https://feedback.exemplo.com/feedback', payload, async () => new Response('', { status: 429 }));
    expect(r429.ok).toBe(false);
    expect(r429.erro).toBeTruthy();

    const r500 = await enviarFeedback('https://feedback.exemplo.com/feedback', payload, async () => new Response('', { status: 500 }));
    expect(r500.ok).toBe(false);
    expect(r500.erro).toContain('500');

    const rRedir = await enviarFeedback('https://feedback.exemplo.com/feedback', payload, async () => {
      throw new TypeError('redirect is not allowed');
    });
    expect(rRedir.ok).toBe(false);
    expect(rRedir.erro).toBeTruthy();
  });
});


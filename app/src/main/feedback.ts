// Envio explicito de feedback (configurado por build ou ambiente em dev): monta o JSON com remocao de segredos e envia por HTTPS.
import { EnvioFeedback, PayloadFeedback, type ResultadoFeedback } from '@contrato/feedback';
import { montarDiagnostico, type Ambiente } from './diagnostico';
import { f, tm } from './i18n';
import { tirarSegredos } from './segredos';

export interface ContextoFeedback {
  ambiente: Ambiente;
  idioma: string;
  tema: string;
  log: string;
}

// Em producao aceita apenas HTTPS; em desenvolvimento aceita tambem loopback local (127.0.0.1 / localhost).
export function urlFeedback(envUrl: string | undefined, devEnvUrl: string | undefined, isPackaged: boolean): string | null {
  const bruto = (isPackaged ? envUrl : devEnvUrl || envUrl)?.trim();
  if (!bruto) return null;
  try {
    const u = new URL(bruto);
    if (u.protocol === 'https:') return u.toString();
    if (!isPackaged && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) return u.toString();
    return null;
  } catch {
    return null;
  }
}

export function montarPayloadFeedback(entrada: EnvioFeedback, ctx: ContextoFeedback): PayloadFeedback {
  const e = EnvioFeedback.parse(entrada);
  const mensagem = tirarSegredos(e.mensagem).texto;
  const contato = e.contato ? tirarSegredos(e.contato).texto : undefined;
  const diagnostico = e.incluirDiagnostico ? montarDiagnostico(ctx.ambiente, ctx.log, 12000) : undefined;
  return PayloadFeedback.parse({
    tipo: e.tipo,
    mensagem,
    ...(contato ? { contato } : {}),
    app: ctx.ambiente.app,
    sistema: ctx.ambiente.sistema,
    idioma: ctx.idioma,
    tema: ctx.tema,
    canal: ctx.ambiente.canal,
    ...(diagnostico ? { diagnostico } : {})
  });
}

export async function enviarFeedback(
  url: string,
  payload: PayloadFeedback,
  fetchFn: typeof fetch = fetch
): Promise<ResultadoFeedback> {
  const t = tm().feedback;
  let resp: Response;
  try {
    resp = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': `Bedrock/${payload.app}`
      },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000)
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/redirect/i.test(msg)) return { ok: false, erro: t.redirecionamento };
    if (/timeout|aborted/i.test(msg)) return { ok: false, erro: t.tempoEsgotado };
    return { ok: false, erro: t.semRede };
  }

  if (!resp.ok) {
    if (resp.status === 429) return { ok: false, erro: t.limite };
    return { ok: false, erro: f(t.erroHttp, { status: resp.status }) };
  }

  try {
    const dados = (await resp.json()) as { ok?: boolean; id?: unknown };
    return { ok: true, ...(typeof dados?.id === 'string' ? { id: dados.id } : {}) };
  } catch {
    return { ok: true };
  }
}


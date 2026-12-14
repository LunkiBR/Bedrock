// Soltar arquivos na janela: vira fonte da página aberta (ou da Entrada, fora de uma entidade).
import { useEffect, useState, type ReactElement } from 'react';
import { lerEstado, useLoja } from '@/loja';
import { f, useT } from '@/i18n';
import { adicionarFontes } from './Fontes';

const temArquivos = (e: DragEvent): boolean => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');

export function Soltar(): ReactElement | null {
  const t = useT().fontes.soltar;
  const [ativo, setAtivo] = useState(false);
  const vista = useLoja(e => e.vista);
  const base = useLoja(e => e.base);
  const alvo = vista.tipo === 'entidade' ? vista.id : 'entrada';
  const titulo = base?.entidades[alvo]?.titulo ?? t.entrada;

  useEffect(() => {
    let profundidade = 0;
    const entra = (e: DragEvent): void => { if (!temArquivos(e)) return; e.preventDefault(); profundidade++; setAtivo(true); };
    const sobre = (e: DragEvent): void => { if (!temArquivos(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; };
    const sai = (e: DragEvent): void => { if (!temArquivos(e)) return; if (--profundidade <= 0) { profundidade = 0; setAtivo(false); } };
    const solta = (e: DragEvent): void => {
      if (!temArquivos(e)) return;
      // Sem isto o Chromium abriria o arquivo na janela.
      e.preventDefault();
      profundidade = 0;
      setAtivo(false);
      const v = lerEstado().vista;
      const caminhos = Array.from(e.dataTransfer?.files ?? []).map(f => window.bedrock.caminhoDe(f)).filter(Boolean);
      if (caminhos.length) void adicionarFontes(v.tipo === 'entidade' ? v.id : 'entrada', caminhos);
    };
    document.addEventListener('dragenter', entra);
    document.addEventListener('dragover', sobre);
    document.addEventListener('dragleave', sai);
    document.addEventListener('drop', solta);
    return () => {
      document.removeEventListener('dragenter', entra);
      document.removeEventListener('dragover', sobre);
      document.removeEventListener('dragleave', sai);
      document.removeEventListener('drop', solta);
    };
  }, []);

  if (!ativo) return null;
  return (
    <div className="soltar" aria-live="polite">
      <div className="soltar-caixa">
        <b>{f(t.titulo, { alvo: titulo })}</b>
        <small>{t.detalhe}</small>
      </div>
    </div>
  );
}

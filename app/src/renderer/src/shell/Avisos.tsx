// Avisos, na barra: o que terminou em segundo plano (uma fonte lida, um vault importado) e, depois, o que o agente quiser contar.
// Ao abrir o menu, o que estava sem leitura já fica marcado como lido, mantendo o destaque visual durante aquela abertura.
import { useState, type ReactElement } from 'react';
import { quandoMudou } from '@/dominio';
import { abrir, abrirAjustes, irChegou, lerEstado, marcarLidos, useLoja } from '@/loja';
import { Menu, MenuConteudo } from '@/ui/Menu';
import { plural, useT } from '@/i18n';
import { Svg } from '@/ui/Svg';
import { SINO } from '@/ui/icones-svg';
import '@/estilos/avisos.css';

export function Avisos(): ReactElement {
  const t = useT().shell.avisos;
  const avisos = useLoja(e => e.avisos);
  const novos = avisos.filter(n => !n.lida).length;
  const [recemLidos, setRecemLidos] = useState<string[]>([]);

  const escolher = (valor: string): void => {
    if (valor === 'lidos') { void marcarLidos(null); return; }
    const n = avisos.find(x => x.id === valor);
    if (!n) return;
    if (!n.lida) void marcarLidos([n.id]);
    if (n.tipo === 'atualizacao') abrirAjustes('sobre');
    else if (n.tipo === 'nuvem') { if (n.erro) abrirAjustes('nuvem'); else irChegou(); }
    else if (n.entidade && lerEstado().base?.entidades[n.entidade]) abrir(n.entidade);
  };

  return (
    <Menu.Root
      onSelect={d => escolher(d.value)}
      onOpenChange={d => {
        if (d.open) {
          const naoLidos = avisos.filter(n => !n.lida).map(n => n.id);
          setRecemLidos(naoLidos);
          if (naoLidos.length > 0) void marcarLidos(null);
        } else {
          setRecemLidos([]);
        }
      }}
      positioning={{ placement: 'bottom-end' }}
    >
      <Menu.Trigger asChild>
        <button type="button" className="icone-btn avisos-btn" aria-label={novos ? plural(novos, t.novos) : t.titulo} title={t.titulo}>
          <Svg de={SINO} />{novos > 0 && <span className="avisos-qtd" aria-hidden="true">{novos > 99 ? '99+' : novos}</span>}
        </button>
      </Menu.Trigger>
      <MenuConteudo rotulo={t.titulo} className="lista avisos">
        <div className="quem-menu">{t.titulo}</div>
        {avisos.length === 0 && <p className="texto-menu">{t.vazio}</p>}
        {avisos.slice(0, 50).map(n => {
          const novoVisual = !n.lida || recemLidos.includes(n.id);
          return (
            <Menu.Item key={n.id} value={n.id} className={'aviso-item' + (novoVisual ? ' novo' : '')}>
              <i className={'ponto ' + (n.erro ? 'p-conflito' : novoVisual ? 'p-novo' : 'p-lido')} aria-hidden="true" />
              <span className="aviso-texto">
                <span className="aviso-titulo">{n.titulo}</span>
                {n.detalhe && <span className="aviso-detalhe">{n.detalhe}</span>}
              </span>
              <span className="onde">{quandoMudou(n.quando)}</span>
            </Menu.Item>
          );
        })}
        {avisos.length > 0 && <>
          <Menu.Separator className="sep" />
          <Menu.Item value="lidos" disabled={novos === 0}>{t.marcarLidos}</Menu.Item>
        </>}
      </MenuConteudo>
    </Menu.Root>
  );
}

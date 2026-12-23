// O dicionário em inglês: tem de ter exatamente o formato do português (o tipo vem de pt.ts, então chave faltando não compila).
import type { Dicionario } from './index';
import { shell } from './en/shell';
import { loja } from './en/loja';
import { telas } from './en/telas';
import { busca } from './en/busca';
import { grafo } from './en/grafo';
import { oraculo } from './en/oraculo';
import { dominio } from './en/dominio';
import { ajustes } from './en/ajustes';
import { codigo } from './en/codigo';
import { fontes } from './en/fontes';
import { historico } from './en/historico';
import { nuvem } from './en/nuvem';
import { ui } from './en/ui';

export const en: Dicionario = { shell, loja, telas, busca, grafo, oraculo, dominio, ajustes, codigo, fontes, historico, nuvem, ui };

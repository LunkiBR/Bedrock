// Textos de fontes em inglês: o mesmo formato do português (../pt/fontes.ts).
import type { fontes as ptTextos } from '../pt/fontes';

export const fontes: typeof ptTextos = {
  metodo: { 'camada-de-texto': 'text layer', docling: 'Granite-Docling', texto: 'text' },
  lendoArquivo: 'Reading the file',
  lendoArquivos: 'Reading {n} files',
  lendoDetalhe: 'The text is added as a source as soon as reading finishes.',
  lendoPagina: 'Reading page {feita} of {total} with the reader',
  lendo: 'Reading',
  naoLeu: 'Could not be read',
  paginas: '{n} pages',
  lido: 'Read',
  e: ' and ',
  kb: '{n} KB',
  mb: '{n} MB',
  segredos: { um: '{n} secret removed', outros: '{n} secrets removed' },
  saiu: '{nome} removed from sources',
  saiuDetalhe: 'The file is still stored; adding it again does not read it a second time.',
  configurarLeitor: 'Set up the reader',
  esconder: 'Hide text',
  ver: 'View text',
  tirar: 'Remove',
  textoDe: 'Text of {nome}',
  titulo: 'Sources',
  arquivos: { um: '{n} file', outros: '{n} files' },
  pdfsEImagens: 'PDFs and images',
  adicionar: 'Add',
  vazio: 'Drop a PDF or an image here, or use Add. The text becomes context for this page, for you and for the agent.',
  soltar: {
    entrada: 'Inbox',
    titulo: 'Drop to add to {alvo}',
    detalhe: 'PDFs, images and text files become sources. The text is added as context.'
  }
};

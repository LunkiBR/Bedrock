// O erro que a tela e a IA de dentro leem: o que houve e o próximo passo.
import { emTexto } from './paginas.mjs';

export class Falha extends Error {
  constructor(mensagem, proximo, { status = 422, sugestoes = [] } = {}) { super(`${mensagem} Próximo passo: ${emTexto(proximo)}`); Object.assign(this, { mensagem, proximo, status, sugestoes }); }
}

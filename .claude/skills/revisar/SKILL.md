---
name: revisar
description: Etapa 1 da redação da Scuderia 49. Manda um rascunho do cofre para o agente Revisor, que dá um veredito e deixa sugestões como comentários dentro do texto. Use quando o autor disser /revisar, "revisa meu texto" ou similar.
argument-hint: "[parte do nome do rascunho]"
---

# /revisar: etapa 1 da redação

Rascunho pedido: `$ARGUMENTS`

## Antes e depois: o cofre na nuvem

Rode `scripts/cofre-nuvem.sh` **antes de começar** e de novo **no fim**, mesmo que algo tenha dado errado no meio. Ele busca e devolve os rascunhos no repositório privado; no PC, não faz nada.

- Se ele disser que não conseguiu clonar o cofre, adicione o repositório `Mantelli/scuderia49-cofre` à sessão com permissão de push (ferramenta `add_repo`) e rode de novo.
- Se der outro erro, pare e mostre a mensagem ao autor. Nunca force o envio nem apague rascunhos para resolver.
- Nunca faça commit de ideias, rascunhos ou originais neste repositório: ele é público.
- Na nuvem, leia também `../scuderia49-cofre/memoria-claude/redacao-voz-do-autor.md` e siga. Passe as regras ao agente, mas não copie o conteúdo para este repositório.

## Texto no Google Docs

Se o autor escreve no Google Docs, leia `.claude/skills/redacao/google-docs.md`. Puxe o Doc para o Box **antes** do passo 1, sempre, mesmo que o rascunho já exista: o autor pode ter mexido nele. Procure no Drive quando ele falar em Doc/Drive ou quando o rascunho pedido não estiver no Box.

Nesse caso, o autor não vai abrir o Obsidian. No passo 5, mostre **na conversa** a revisão completa: veredito, pontos fortes, o que melhorar, fatos a conferir e cada comentário pontual com o trecho a que se refere. Próximo passo: ajustar **no próprio Doc** e mandar `/revisar` de novo ou, se estiver satisfeito, `/editar`.

## Passos

1. **Ache o rascunho** em `content/10 - Box/` (ignore `.gitkeep`):
   - Com argumento: o `.md` cujo nome ou `title` contém o termo (sem diferenciar maiúsculas/acentos).
   - Sem argumento: o `.md` modificado mais recentemente.
   - Se houver mais de um candidato plausível, pergunte qual. Se não houver nenhum, diga que o Box está vazio e explique como criar um rascunho (nota nova dentro de `10 - Box`).
2. **Avise** numa linha: "Mandando *<título>* para o Revisor. Não edite esse texto no tablet até eu terminar (uns 2 minutos), pra não dar conflito no Syncthing."
3. **Chame o agente `revisor`** com o caminho completo do arquivo.
4. **Sincronize de novo**: `scripts/cofre-nuvem.sh`. Só responda ao autor depois disso.
5. **Responda ao autor** com o resumo do Revisor (veredito + 3 pontos principais) e o próximo passo:
   > Abra o rascunho no Obsidian: as sugestões estão nos comentários 📝. Ajuste o que fizer sentido, apague os comentários resolvidos e mude o `status` para **aprovado**. Depois é só mandar `/editar`.

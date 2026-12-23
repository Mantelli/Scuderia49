---
name: publicar
description: Etapa 3 da redação da Scuderia 49. Manda um post editado para o agente Conferente, que faz a checagem final e publica no site. Use somente quando o autor disser /publicar.
argument-hint: "[parte do nome do rascunho]"
disable-model-invocation: true
---

# /publicar: etapa 3 da redação

Post pedido: `$ARGUMENTS`

## Antes e depois: o cofre na nuvem

Rode `scripts/cofre-nuvem.sh` **antes de começar** e de novo **no fim**, mesmo que algo tenha dado errado no meio. Ele busca e devolve os rascunhos no repositório privado; no PC, não faz nada.

- Se ele disser que não conseguiu clonar o cofre, adicione o repositório `Mantelli/scuderia49-cofre` à sessão com permissão de push (ferramenta `add_repo`) e rode de novo.
- Se der outro erro, pare e mostre a mensagem ao autor. Nunca force o envio nem apague rascunhos para resolver.
- Nunca faça commit de ideias, rascunhos ou originais neste repositório: ele é público.

O autor ter digitado `/publicar` é a autorização para enviar **este post** para a branch `v4`. Ela não vale para mais nada.

## Passos

1. **Ache o post** em `content/10 - Box/` (com argumento: nome ou `title` que contém o termo; sem argumento: o mais recente com `status: editado`).
2. **Confira o status**: precisa ser `editado`. Se não for, explique em que etapa ele está (`rascunho` → /revisar; `revisado` → aprovar e /editar; `aprovado` → /editar). Só siga se o autor disser explicitamente para publicar mesmo assim, e nesse caso diga isso ao Conferente.
3. **Chame o agente `conferente`** com o caminho completo do arquivo.
4. **Sincronize de novo**: `scripts/cofre-nuvem.sh`. Só responda ao autor depois disso.
5. **Responda**:
   - Publicado: título, link `https://scuderia49.com.br/posts/<slug>/`, avisos restantes e "o site atualiza em cerca de 1 minuto". Ofereça o `/instagram` para o carrossel; o `/publicar` não autoriza postar lá.
   - Bloqueado: a lista de bloqueios e como resolver (também ficou registrada no topo do arquivo, num comentário 🏁).

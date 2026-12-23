---
name: numeros
description: Relatório do Instagram da Scuderia 49, com os números de cada post e o que fazer com eles. Use quando o autor disser /numeros, "como está o Instagram", "relatório do Instagram" ou perguntar o que está funcionando.
---

# /numeros: o que está funcionando

1. Rode `scripts/cofre-nuvem.sh`.
2. Rode `node scripts/instagram-numeros.mjs`. Ele pede os números ao robô do GitHub, compara com a leitura anterior e guarda em `content/70 - Instagram/numeros/`, que vai para o cofre privado. Leva cerca de um minuto. Se der erro de permissão, a chave do Buffer foi criada sem `insightsRead`: explique como criar outra e trocar o segredo.
3. Rode `scripts/cofre-nuvem.sh` de novo.
4. Responda curto: a tabela, o que mudou, o que funcionou melhor e **uma ou duas ações** para a semana.

Como ler:
- Olhe primeiro **envios por alcance** (leva a gente nova) e **salvos por alcance**, depois seguidores ganhos e comentários. Curtida é o que menos importa.
- Compare posts com idade parecida: post de um dia ainda está crescendo. O Buffer atualiza uma vez por dia e para 30 dias depois do post.
- Um zero pode ser número que o Instagram não informou.
- Com menos de 4 a 6 posts, diga que é cedo e não tire regra.
- Compare Reel com Reel e feed com feed. Seguidores ganhos só vêm nos posts de feed.
- O Buffer também trouxe os posts de set/out de 2025, de antes dele: são a linha de base. Total de seguidores, público e horários ficam no Painel profissional do app: peça um print se fizer falta.

O repositório é público: **nunca** ponha números em commit, PR, issue ou log. Este comando só lê; para postar, use `/instagram`.

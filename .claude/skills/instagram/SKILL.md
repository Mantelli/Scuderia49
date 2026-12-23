---
name: instagram
description: Publica ou agenda no Instagram o carrossel de um post da Scuderia 49, sempre com o ok do autor. Use quando o autor disser /instagram, "posta no Instagram", "agenda o Instagram" ou perguntar o que está na fila.
argument-hint: "[parte do nome do post] [agora | dia e hora | cancelar] ou lista"
---

# /instagram: do site para o carrossel

Pedido: `$ARGUMENTS`

Quem publica é o GitHub (`.github/workflows/instagram.yml`), pelo Buffer. Ele olha a fila a cada meia hora, mais ou menos. Aqui você só prepara e põe na fila.

1. Rode `scripts/cofre-nuvem.sh` (veja `/publicar` se der erro).
2. Pedido de `lista`: rode `node scripts/instagram-agendar.mjs lista` e resuma. Pare aqui.
3. Ache o post em `content/20 - Linha de Montagem/` e pegue o `slug`. O texto precisa já estar no site.
4. Se não houver kit em `content/70 - Instagram/<slug>/`, gere: `npm run insta -- <slug>`.
5. **Olhe todas as imagens** e leia a legenda. Avise se houver placa de carro legível, rosto de outra pessoa, texto cortado ou foto errada. Não conserte a legenda sem perguntar.
6. **Mostre ao autor** as imagens (ferramenta de enviar arquivos) e a legenda inteira, diga o dia e a hora, e **pergunte se pode**. Sugestão de horário: terça, quinta ou sábado ao meio-dia.
7. **Só com um "sim" claro a este carrossel e a este horário**, rode `node scripts/instagram-agendar.mjs <slug> agora` ou `<slug> AAAA-MM-DDTHH:MM` (horário de Brasília). O sim vale para um post só e autoriza o envio da fila para a `v4`.
   - Mudou imagem ou legenda depois do ok: mostre de novo.
   - Para tirar da fila: `<slug> cancelar`.
8. Rode `scripts/cofre-nuvem.sh` de novo e responda com o horário combinado, avisando que pode atrasar alguns minutos.

Regras: nunca peça nem aceite a chave do Buffer na conversa; ela mora no segredo `BUFFER_API_KEY` do GitHub. Nunca chame a API do Buffer daqui. Se o robô parar (`PARADO` na lista), explique o erro e só agende de novo com novo ok.

# Scuderia 49

> A Garagem Onde as Máquinas Têm Alma.

Blog de cultura automotiva, feito com [Astro](https://astro.build) e publicado no GitHub Pages em <https://scuderia49.com.br>.

## Como escrever

Os textos são escritos no **Obsidian**. Abra a pasta `content/` como cofre (não a raiz do repositório). O fluxo é **ideia → box → linha de montagem**:

| Pasta                            | O que é                                                                     |
| -------------------------------- | --------------------------------------------------------------------------- |
| `content/🏁 Painel.md`           | Painel de pauta: ideias, rascunhos, publicados e cola rápida da sintaxe.    |
| `content/00 - Caixa de Ideias`   | Notas novas caem aqui. Captura rápida, nada é publicado.                    |
| `content/10 - Box`               | Rascunhos. Nota criada aqui vira esqueleto de Dossiê ou Pit Stop.           |
| `content/20 - Linha de Montagem` | Publicados. Só os `.md` desta pasta viram páginas.                          |
| `content/80 - Templates`         | Templates do Templater (Nova Ideia, Novo Post, Ideia vira rascunho, Publicar). |
| `content/90 - Setup/Assets`      | Imagens (o Obsidian salva os anexos aqui).                                  |
| `content/index.md`               | Texto da página **Sobre**.                                                  |

Os comandos **🔧 Ideia vira rascunho** e **🏁 Publicar** ficam na paleta de comandos (`Templater: Insert …`). O de publicar confere o texto, carimba a data, adiciona a tag `post` e move a nota para a Linha de Montagem.

Frontmatter de um post (os templates preenchem):

```yaml
---
title: "Título do post"
slug: titulo-do-post # endereço: /posts/titulo-do-post
date: 2026-11-14
tags: [editorial, cultura-automotiva, post] # "post" é obrigatório; "pit-stop" marca nota rápida
status: Postado # "rascunho" não é publicado
image: "[[capa.jpg]]" # capa opcional (card, topo do post e compartilhamento)
imageAlt: "Descrição da capa"
---
```

O que funciona como no Obsidian:

- `> [!ABSTRACT] O Lead` vira a ficha de abertura e também a descrição do post no Google e nas redes.
- `> [!TIP] Nota do Autor` vira o bilhete com fita adesiva. Um callout sem conteúdo não é publicado.
- `![[imagem.jpg]]` encontra a imagem em qualquer pasta do cofre e otimiza automaticamente.
- `%% anotação %%` nunca vai ao ar.
- Fórmulas entre `$...$` são renderizadas.

O visual do site dentro do Obsidian vem do snippet `content/.obsidian/snippets/scuderia49.css`.

## Redação na nuvem

Os comandos `/redacao`, `/criativo` (conversa que leva da ideia ao rascunho), `/revisar`, `/editar` e `/publicar` também funcionam numa sessão do Claude Code na nuvem, sem o PC ligado. Ideias, rascunhos, originais e kits ficam num repositório privado (`scuderia49-cofre`), porque este aqui é público. Selecione os dois repositórios ao abrir a sessão.

- `scripts/cofre-nuvem.sh` busca o cofre privado e devolve o que mudou. No PC, não faz nada.
- `scripts/publicar-nuvem.sh "<post>"` publica um único post, com as imagens que ele usa, na `v4`.

Sem o servidor (abaixo), o cofre privado e o Syncthing não conversam entre si: o que é escrito no Obsidian não chega sozinho à nuvem, e vice-versa.

## Escrever no Google Docs

Em vez do Obsidian, dá para escrever num Google Doc, na pasta `Rascunhos` da pasta `Scuderia 49` do Drive. Numa sessão na nuvem com o conector do Google Drive, o `/revisar` puxa o Doc para o cofre com `scripts/doc-para-cofre.mjs`. Tudo é opcional no Doc: `Formato: pensata`, `Lead: ...`, `Nota do autor: ...`, fotos no lugar delas e recados `[entre colchetes]`, que não vão ao ar. Até o `/editar`, vale o Doc; depois, vale o cofre.

## Servidor (no lugar do PC)

Um servidor Debian pequeno pode fazer o papel do PC: recebe o Obsidian pelo Syncthing, junta com o cofre privado e publica. Tudo fica em `scripts/servidor/`.

1. No [Cloud Shell](https://shell.cloud.google.com), crie a máquina com as opções do nível grátis do Google Cloud (`e2-micro`, região dos EUA, disco padrão de 30 GB):

   ```bash
   gcloud services enable compute.googleapis.com && gcloud compute instances create scuderia49 --zone=us-east1-b --machine-type=e2-micro --image-family=debian-12 --image-project=debian-cloud --boot-disk-size=30GB --boot-disk-type=pd-standard
   ```

2. Entre nela pelo botão **SSH** do console e rode (na primeira vez ele mostra duas chaves para autorizar no GitHub; depois, rode de novo):

   ```bash
   curl -fsSL https://raw.githubusercontent.com/Mantelli/Scuderia49/v4/scripts/servidor/instalar.sh | sudo bash
   ```

3. `sudo scuderia parear <ID do PC> PC`, adicione o ID do servidor no Syncthing do PC, compartilhe a pasta do cofre com ele e rode `sudo scuderia aceitar`.
4. Quando `sudo scuderia status` disser que faltam 0 itens, desligue o timer do PC (`systemctl --user disable --now scuderia49-publicar.timer`) e rode `sudo scuderia ligar`. **Nunca deixe os dois publicando ao mesmo tempo.**
5. Pareie o celular e o tablet direto com o servidor (`sudo scuderia parear <ID> <nome>`). Só então o PC pode ficar desligado.

Se o mesmo trecho mudar no Obsidian e na nuvem, vale o do Obsidian. Nos rascunhos, a versão da nuvem fica num arquivo ao lado; nos posts publicados, fica no histórico do Git. Se algo travar, aparece a nota `⚠️ Servidor parou` no próprio Obsidian.

## Rodar localmente

Requer Node 22.23 ou mais novo.

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # gera o site em dist/
npm run check    # checagem de tipos
```

## Publicação

Todo push na branch `v4` roda `.github/workflows/deploy.yml`, que gera o site e publica no GitHub Pages.

### Instagram

`/instagram` mostra o carrossel ao autor e, com o ok, põe na fila (`instagram/fila/`). O workflow `instagram.yml` entrega na mesma hora ao [Buffer](https://buffer.com), que publica no horário marcado. Depois ele confere e registra em `instagram/publicados/`; o agendador do GitHub atrasa, mas isso só atrasa o registro.

- A chave do Buffer fica no segredo `BUFFER_API_KEY` do repositório. Ela vale no máximo 1 ano e o Buffer avisa por e-mail antes de vencer; aí é só criar outra e trocar o segredo.
- Antes de postar, o robô procura no Buffer um post com o endereço do texto, para não postar em dobro. O que foi postado à mão, fora do Buffer, ele não enxerga.
- Depois de 3 erros, ou mais de 24 h de atraso, o item fica parado até ser agendado de novo.
- Para conferir a chave sem publicar: Actions → Instagram → Run workflow → `testar`.
- `/numeros` mostra alcance, envios, salvamentos e seguidores de cada post. O robô lê no Buffer e devolve criptografado com `instagram/numeros.pub.pem`, porque o log do GitHub é público. A chave que abre e o histórico ficam no cofre privado.

### Publicação automática a partir do cofre

Um timer do systemd neste PC roda `scripts/publicar-cofre.sh` a cada 2 minutos. Quando algo muda em `20 - Linha de Montagem`, `90 - Setup/Assets` ou `index.md`, o script:

1. espera os arquivos ficarem parados por 1 minuto (o Syncthing pode estar copiando);
2. testa o build do site (se quebrar, não envia e avisa por notificação);
3. faz o commit com o título do post, sincroniza com o GitHub e faz o push.

Ideias e rascunhos (`00 - Caixa de Ideias`, `10 - Box`) nunca são enviados: o repositório é público. O script só age na branch `v4`.

```bash
scripts/instalar-publicacao-automatica.sh                 # instalar ou atualizar
journalctl --user -u scuderia49-publicar -f               # acompanhar o log
systemctl --user disable --now scuderia49-publicar.timer  # desligar
```

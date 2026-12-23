#!/usr/bin/env node
// Robô do Instagram: roda no GitHub Actions (.github/workflows/instagram.yml).
// Publica pelo Buffer o que venceu em instagram/fila/.
//
//   node scripts/instagram-publicar.mjs           publica a fila
//   node scripts/instagram-publicar.mjs testar    confere a chave, a conta e o envio de imagem; não publica nada
//   node scripts/instagram-publicar.mjs numeros   lê os números dos posts e imprime criptografado (quem abre é instagram-numeros.mjs)
//
// BUFFER_API_KEY vem dos segredos do GitHub e nunca é impressa.

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const RAIZ = process.env.IG_RAIZ || process.cwd()
const API = process.env.BUFFER_API || "https://api.buffer.com"
const ENVIOS = process.env.BUFFER_ENVIOS || "https://uploads.buffer.com/uploads"
const PAUSA = Number(process.env.IG_PAUSA_MS ?? 10_000)
const FILA = path.join(RAIZ, "instagram/fila")
const PRONTOS = path.join(RAIZ, "instagram/publicados")
const DIA = 86_400_000
const MAX_TENTATIVAS = 3

const chave = (process.env.BUFFER_API_KEY || "").trim()
const esconder = (s) => (chave ? String(s).split(chave).join("***") : String(s))
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
const lerJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"))
const gravar = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 2) + "\n")

async function api(query, variables = {}) {
  const r = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(60_000),
  })
  const d = await r.json().catch(() => ({}))
  const e = d.errors?.[0]
  if (r.status === 401 || e?.extensions?.code === "UNAUTHORIZED") throw new Error("o Buffer recusou a chave: ela venceu ou foi trocada. Crie outra e atualize o segredo BUFFER_API_KEY.")
  if (!r.ok || e || !d.data) throw new Error(`o Buffer respondeu ${r.status}: ${e?.message ?? "sem detalhes"}`)
  return d.data
}

/** Acha o único Instagram ligado à conta do Buffer e confere se ele pode receber posts. */
async function conta() {
  const { account } = await api("query { account { organizations { id } } }")
  const canais = []
  for (const { id } of account.organizations) {
    const d = await api(`query Canais($org: OrganizationId!) { channels(input: { organizationId: $org }) { id name service type isDisconnected isLocked } }`, { org: id })
    canais.push(...d.channels.filter((c) => c.service === "instagram").map((c) => ({ ...c, org: id })))
  }
  if (canais.length !== 1) throw new Error(canais.length ? `há ${canais.length} contas de Instagram no Buffer; deixe só a da Scuderia.` : "nenhum Instagram conectado no Buffer.")
  const [c] = canais
  if (c.isDisconnected) throw new Error(`o Instagram @${c.name} se desconectou do Buffer; reconecte lá.`)
  if (c.isLocked) throw new Error(`o canal @${c.name} está bloqueado no Buffer.`)
  if (c.type === "profile") throw new Error(`@${c.name} está como conta pessoal no Buffer; precisa ser profissional para postar sozinho.`)
  return c
}

async function enviarImagem(arquivo, org) {
  const dados = fs.readFileSync(arquivo)
  const b64 = (s) => Buffer.from(s).toString("base64")
  const r = await fetch(ENVIOS, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${chave}`,
      "Tus-Resumable": "1.0.0",
      "Content-Type": "application/offset+octet-stream",
      "Upload-Length": String(dados.length),
      "Upload-Metadata": `filename ${b64(path.basename(arquivo))},organizationId ${b64(org)}`,
    },
    body: dados,
    signal: AbortSignal.timeout(120_000),
  })
  const texto = await r.text()
  if (r.status === 403) throw new Error("a chave do Buffer não tem permissão para enviar imagens (assets:write). Crie outra com todas as permissões.")
  if (r.status !== 201) throw new Error(`o Buffer não aceitou ${path.basename(arquivo)} (${r.status}): ${texto.slice(0, 200)}`)
  return JSON.parse(texto).id
}

const CAMPOS = "id text status dueAt externalLink error { message }"

/** Procura no Buffer um post com o endereço deste texto: é o que impede postar em dobro. */
async function jaNoBuffer(slug, c) {
  let after = null
  do {
    const { posts } = await api(
      `query Posts($org: OrganizationId!, $canal: ChannelId!, $after: String) {
        posts(first: 100, after: $after, input: { organizationId: $org, filter: { status: [sent, sending, scheduled], channelIds: [$canal] } }) {
          edges { node { ${CAMPOS} } } pageInfo { hasNextPage endCursor }
        }
      }`,
      { org: c.org, canal: c.id, after },
    )
    const achou = posts.edges.find((e) => (e.node.text ?? "").includes(`/posts/${slug}/`))
    if (achou) return achou.node
    after = posts.pageInfo.hasNextPage ? posts.pageInfo.endCursor : null
  } while (after)
  return null
}

async function acompanhar(post) {
  for (let i = 0; i < 30; i++) {
    if (post.status === "sent") return { id: post.id, link: post.externalLink ?? null, em: new Date().toISOString() }
    if (post.status === "error") throw new Error(`o Instagram recusou: ${post.error?.message ?? "sem detalhes"}`)
    await espera(PAUSA)
    post = (await api(`query Post($id: PostId!) { post(input: { id: $id }) { ${CAMPOS} } }`, { id: post.id })).post
  }
  throw new Error("o Buffer ainda não terminou de postar; confiro de novo na próxima rodada.")
}

async function publicar(item, c) {
  const antes = await jaNoBuffer(item.slug, c)
  if (antes) {
    console.log(`${item.slug}: já está no Buffer (${antes.status}); não crio outro.`)
    return acompanhar(antes)
  }
  const assets = []
  for (const n of item.imagens) assets.push({ image: { id: await enviarImagem(path.join(FILA, item.slug, path.basename(n)), c.org) } })
  const { createPost } = await api(
    `mutation Postar($input: CreatePostInput!) {
      createPost(input: $input) { ... on PostActionSuccess { post { ${CAMPOS} } } ... on MutationError { message } }
    }`,
    { input: { channelId: c.id, text: item.legenda, assets, schedulingType: "automatic", mode: "shareNow", metadata: { instagram: { type: "post", shouldShareToFeed: true } } } },
  )
  if (!createPost.post) throw new Error(`o Buffer não aceitou o post: ${createPost.message ?? "sem detalhes"}`)
  return acompanhar(createPost.post)
}

/** Números de cada post já enviado. */
async function numeros(c) {
  const lista = []
  let after = null
  do {
    const { posts } = await api(
      `query Numeros($org: OrganizationId!, $canal: ChannelId!, $after: String) {
        posts(first: 100, after: $after, input: { organizationId: $org, filter: { status: [sent], channelIds: [$canal] } }) {
          edges { node { id text sentAt externalLink metricsUpdatedAt metrics { type value } } } pageInfo { hasNextPage endCursor }
        }
      }`,
      { org: c.org, canal: c.id, after },
    )
    for (const { node: n } of posts.edges) {
      const [titulo] = (n.text ?? "").split("\n")
      lista.push({ id: n.id, titulo, slug: n.text?.match(/\/posts\/([^/\s]+)\//)?.[1] ?? null, em: n.sentAt, link: n.externalLink ?? null, atualizado: n.metricsUpdatedAt ?? null, numeros: n.metrics ? Object.fromEntries(n.metrics.map((m) => [m.type, m.value])) : null })
    }
    after = posts.pageInfo.hasNextPage ? posts.pageInfo.endCursor : null
  } while (after)
  return { conta: c.name, lido: new Date().toISOString(), posts: lista }
}

/** O log deste repositório é público: só sai o que a chave privada do cofre consegue abrir. */
function trancar(dados) {
  const publica = fs.readFileSync(path.join(RAIZ, "instagram/numeros.pub.pem"))
  const k = crypto.randomBytes(32)
  const iv = crypto.randomBytes(12)
  const cifra = crypto.createCipheriv("aes-256-gcm", k, iv)
  const corpo = Buffer.concat([cifra.update(JSON.stringify(dados)), cifra.final()])
  return [crypto.publicEncrypt({ key: publica, oaepHash: "sha256" }, k), iv, cifra.getAuthTag(), corpo].map((b) => b.toString("base64")).join(".")
}

async function principal() {
  const itens = fs.readdirSync(FILA).filter((f) => f.endsWith(".json")).map((f) => ({ arq: path.join(FILA, f), ...lerJson(path.join(FILA, f)) }))
  const vencidos = itens.filter((i) => !i.parado && Date.parse(i.quando) <= Date.now()).sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando))
  const testar = process.argv[2] === "testar"
  const lerNumeros = process.argv[2] === "numeros"
  if (!chave) {
    if (vencidos.length || testar || lerNumeros) throw new Error("falta o segredo BUFFER_API_KEY no GitHub.")
    return console.log("BUFFER_API_KEY ainda não foi configurada; nada a fazer.")
  }
  if (lerNumeros) return console.log(`NUMEROS:${trancar(await numeros(await conta()))}`)
  if (testar) {
    const c = await conta()
    await jaNoBuffer("teste", c)
    await enviarImagem(path.join(RAIZ, "public/apple-touch-icon.png"), c.org) // sem post, o Buffer apaga em 7 dias
    return console.log(`✔ Chave funcionando: @${c.name} (${c.type}). Leitura e envio de imagem ok. Nada foi publicado.`)
  }
  if (!vencidos.length) return console.log(`Nada para agora. Na fila: ${itens.length}.`)

  const erros = []
  for (const { arq, ...item } of vencidos) {
    try {
      if (Date.now() - Date.parse(item.quando) > DIA) {
        item.tentativas = MAX_TENTATIVAS
        throw new Error("passou mais de 24 h do horário marcado; agende de novo.")
      }
      const r = await publicar(item, await conta())
      gravar(path.join(PRONTOS, `${item.slug}.json`), { slug: item.slug, quando: item.quando, ...r })
      fs.unlinkSync(arq)
      fs.rmSync(path.join(FILA, path.basename(item.slug)), { recursive: true, force: true })
      console.log(`✔ ${item.slug}: ${r.link ?? r.id}`)
    } catch (e) {
      item.tentativas = Math.min((item.tentativas ?? 0) + 1, MAX_TENTATIVAS)
      item.erro = esconder(e.message)
      if (item.tentativas >= MAX_TENTATIVAS) item.parado = true
      gravar(arq, item)
      erros.push(`${item.slug}: ${item.erro}${item.parado ? " (parado)" : " (tento de novo)"}`)
    }
  }
  if (erros.length) throw new Error(erros.join("\n"))
}

principal().catch((e) => {
  for (const l of esconder(e.message).split("\n")) console.log(`::error::${l}`)
  process.exitCode = 1
})

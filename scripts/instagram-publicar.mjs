#!/usr/bin/env node
// Robô do Instagram: roda no GitHub Actions (.github/workflows/instagram.yml).
// Publica o que venceu em instagram/fila/ pela API oficial da Meta e renova a chave.
//
//   node scripts/instagram-publicar.mjs           publica a fila e renova a chave
//   node scripts/instagram-publicar.mjs testar    só confere a chave e a conta; não publica nada
//
// IG_TOKEN vem dos segredos do GitHub e nunca é impresso. A Meta troca a chave a cada
// renovação; a nova fica em instagram/chave.json, cifrada com a chave original (AES-256-GCM).

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const RAIZ = process.env.IG_RAIZ || process.cwd()
const API = process.env.IG_API || "https://graph.instagram.com"
const SITE = process.env.IG_SITE || "https://scuderia49.com.br"
const PAUSA = Number(process.env.IG_PAUSA_MS ?? 10_000)
const FILA = path.join(RAIZ, "instagram/fila")
const PRONTOS = path.join(RAIZ, "instagram/publicados")
const CHAVE = path.join(RAIZ, "instagram/chave.json")
const DIA = 86_400_000
const MAX_TENTATIVAS = 3

const segredo = (process.env.IG_TOKEN || "").trim()
let token = segredo
const esconder = (s) => [segredo, token].filter(Boolean).reduce((t, k) => t.split(k).join("***"), String(s))
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
const lerJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"))
const gravar = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 2) + "\n")

async function api(metodo, rota, params = {}, cabecalho = true) {
  const url = new URL(`${API}/${rota}`)
  const corpo = new URLSearchParams(params)
  if (metodo === "GET") url.search = corpo
  const r = await fetch(url, {
    method: metodo,
    headers: cabecalho ? { Authorization: `Bearer ${token}` } : {},
    body: metodo === "POST" ? corpo : undefined,
    signal: AbortSignal.timeout(60_000),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d.error) {
    const e = d.error ?? {}
    throw new Error(esconder(`Instagram respondeu ${r.status}: ${e.error_user_msg || e.message || "sem detalhes"} (código ${e.code ?? "?"}/${e.error_subcode ?? "-"})`))
  }
  return d
}

// ---------- chave ----------
const derivar = (sal) => crypto.scryptSync(segredo, sal, 32)
export function cifrar(texto) {
  const sal = crypto.randomBytes(16), iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv("aes-256-gcm", derivar(sal), iv)
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()])
  return { sal: sal.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), dados: dados.toString("base64") }
}
function decifrar(o) {
  const b = (k) => Buffer.from(o[k], "base64")
  const d = crypto.createDecipheriv("aes-256-gcm", derivar(b("sal")), b("iv"))
  d.setAuthTag(b("tag"))
  return Buffer.concat([d.update(b("dados")), d.final()]).toString("utf8")
}

let guardada = null
function carregarChave() {
  if (!fs.existsSync(CHAVE)) return
  try {
    const g = lerJson(CHAVE)
    token = decifrar(g)
    guardada = g
    console.log(`::add-mask::${token}`)
  } catch {
    console.log("O segredo IG_TOKEN foi trocado: usando a chave nova.")
  }
}

async function renovarChave() {
  if (guardada && Date.now() - Date.parse(guardada.renovada) < 7 * DIA) return
  try {
    const d = await api("GET", "refresh_access_token", { grant_type: "ig_refresh_token", access_token: token }, false)
    if (!d.access_token) throw new Error("a renovação não devolveu uma chave.")
    console.log(`::add-mask::${d.access_token}`)
    token = d.access_token
    gravar(CHAVE, { renovada: new Date().toISOString(), vence: new Date(Date.now() + d.expires_in * 1000).toISOString(), ...cifrar(token) })
    console.log("Chave renovada.")
  } catch (e) {
    // chave com menos de 24 h ainda não pode ser renovada: tenta de novo na próxima rodada
    const falta = guardada ? (Date.parse(guardada.vence) - Date.now()) / DIA : null
    console.log(`::warning::Chave não renovada: ${esconder(e.message)}`)
    if (falta !== null && falta < 15) throw new Error(`a chave do Instagram vence em ${Math.floor(falta)} dias e não está renovando.`)
  }
}

// ---------- publicação ----------
async function pronto(id, oque) {
  for (let i = 0; i < 30; i++) {
    const { status_code } = await api("GET", id, { fields: "status_code" })
    if (status_code === "FINISHED") return
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error(`o Instagram não aceitou ${oque} (${status_code}).`)
    await espera(PAUSA)
  }
  throw new Error(`o Instagram demorou demais para processar ${oque}.`)
}

async function noAr(url) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(20_000) }).catch(() => null)
    if (r?.ok && r.headers.get("content-type")?.startsWith("image/jpeg")) return
    await espera(PAUSA)
  }
  throw new Error(`a imagem não apareceu no site: ${url}`)
}

/** Procura no perfil um post com o endereço deste texto na legenda: é o que impede postar em dobro. */
async function jaPostado(slug) {
  let depois
  for (let pag = 0; pag < 4; pag++) {
    const d = await api("GET", "me/media", { fields: "id,caption,permalink,timestamp", limit: "50", ...(depois ? { after: depois } : {}) })
    const achou = (d.data ?? []).find((m) => (m.caption ?? "").includes(`/posts/${slug}/`))
    if (achou) return achou
    depois = d.paging?.next && d.paging?.cursors?.after
    if (!depois) return null
  }
  return null
}

async function publicar(item) {
  const antes = await jaPostado(item.slug)
  if (antes) {
    console.log(`${item.slug}: já está no Instagram, não posto de novo.`)
    return { id: antes.id, link: antes.permalink, em: antes.timestamp, jaEstava: true }
  }
  const urls = item.imagens.map((n) => `${SITE}/instagram/${item.slug}/${n}`)
  for (const u of urls) await noAr(u)
  const { user_id } = await api("GET", "me", { fields: "user_id,username" })
  const filhos = []
  for (const [i, image_url] of urls.entries()) {
    const { id } = await api("POST", `${user_id}/media`, { image_url, is_carousel_item: "true" })
    await pronto(id, `a imagem ${i + 1}`)
    filhos.push(id)
  }
  const carrossel = await api("POST", `${user_id}/media`, { media_type: "CAROUSEL", children: filhos.join(","), caption: item.legenda })
  await pronto(carrossel.id, "o carrossel")
  const { id } = await api("POST", `${user_id}/media_publish`, { creation_id: carrossel.id })
  // daqui em diante o post já saiu: nada pode transformar isto em erro
  const m = await api("GET", id, { fields: "permalink" }).catch(() => ({}))
  return { id, link: m.permalink ?? null, em: new Date().toISOString() }
}

async function principal() {
  const itens = fs.readdirSync(FILA).filter((f) => f.endsWith(".json")).map((f) => ({ arq: path.join(FILA, f), ...lerJson(path.join(FILA, f)) }))
  const vencidos = itens.filter((i) => !i.parado && Date.parse(i.quando) <= Date.now()).sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando))
  if (!segredo) {
    if (vencidos.length || process.argv[2] === "testar") throw new Error("falta o segredo IG_TOKEN no GitHub.")
    return console.log("IG_TOKEN ainda não foi configurado; nada a fazer.")
  }
  carregarChave()
  if (process.argv[2] === "testar") {
    const eu = await api("GET", "me", { fields: "user_id,username" })
    const lim = await api("GET", `${eu.user_id}/content_publishing_limit`, { fields: "quota_usage" })
    return console.log(`✔ Chave funcionando: @${eu.username}. Posts pela API nas últimas 24 h: ${lim.data?.[0]?.quota_usage ?? 0}. Nada foi publicado.`)
  }

  const erros = []
  await renovarChave().catch((e) => erros.push(e.message))
  for (const { arq, ...item } of vencidos) {
    try {
      if (Date.now() - Date.parse(item.quando) > DIA) {
        item.tentativas = MAX_TENTATIVAS
        throw new Error("passou mais de 24 h do horário marcado; agende de novo.")
      }
      const r = await publicar(item)
      gravar(path.join(PRONTOS, `${item.slug}.json`), { slug: item.slug, quando: item.quando, ...r })
      fs.unlinkSync(arq)
      fs.rmSync(path.join(RAIZ, "public/instagram", path.basename(item.slug)), { recursive: true, force: true })
      console.log(`✔ ${item.slug}: ${r.link ?? r.id}`)
    } catch (e) {
      item.tentativas = Math.min((item.tentativas ?? 0) + 1, MAX_TENTATIVAS)
      item.erro = esconder(e.message)
      if (item.tentativas >= MAX_TENTATIVAS) item.parado = true
      gravar(arq, item)
      erros.push(`${item.slug}: ${item.erro}${item.parado ? " (parado)" : " (tento de novo)"}`)
    }
  }
  if (!vencidos.length) console.log(`Nada para agora. Na fila: ${itens.length}.`)
  if (erros.length) throw new Error(erros.join("\n"))
}

principal().catch((e) => {
  for (const l of esconder(e.message).split("\n")) console.log(`::error::${l}`)
  process.exitCode = 1
})

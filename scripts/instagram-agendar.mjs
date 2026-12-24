#!/usr/bin/env node
// Põe o kit de um post na fila do Instagram (e envia para a v4). Só depois do ok do autor.
//
//   node scripts/instagram-agendar.mjs <slug> agora
//   node scripts/instagram-agendar.mjs <slug> 2026-12-29T12:00     horário de Brasília
//   node scripts/instagram-agendar.mjs <slug> cancelar
//   node scripts/instagram-agendar.mjs lista
//   ENSAIO=1  confere tudo e não envia

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
const falha = (m) => { console.error(`ERRO: ${m}`); process.exit(1) }
const hora = (d) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })

const [slug, quando] = process.argv.slice(2)
if (!slug) falha("informe o slug do post, ou 'lista'.")
git(ROOT, "fetch", "-q", "origin", "v4")
const naV4 = (dir) => git(ROOT, "ls-tree", "--name-only", "origin/v4", `${dir}/`).split("\n").filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(git(ROOT, "show", `origin/v4:${f}`)))

if (slug === "lista") {
  const fila = naV4("instagram/fila").sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando))
  for (const i of fila) console.log(`${i.cancelar ? "cancelando" : i.parado ? "PARADO" : i.buffer ? "agendado no Buffer" : "esperando o robô"} · ${hora(i.quando)} · ${i.slug}${i.erro ? ` · ${i.erro}` : ""}`)
  for (const i of naV4("instagram/publicados")) console.log(`postado · ${hora(i.em)} · ${i.slug} · ${i.link ?? ""}`)
  if (!fila.length) console.log("Fila vazia.")
  process.exit(0)
}
if (!/^[a-z0-9-]+$/.test(slug)) falha("slug inválido.")
if (!quando) falha("diga quando: agora, AAAA-MM-DDTHH:MM ou cancelar.")

const cancelar = quando === "cancelar"
let item, kit
if (!cancelar) {
  if (naV4("instagram/publicados").some((i) => i.slug === slug)) falha("este post já saiu no Instagram.")
  try { git(ROOT, "grep", "-q", "-E", `^slug: *["']?${slug}["']?$`, "origin/v4", "--", "content/20 - Linha de Montagem") } catch { falha("o texto ainda não está publicado no site.") }
  if (quando !== "agora" && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(quando)) falha("data inválida; use AAAA-MM-DDTHH:MM.")
  const data = quando === "agora" ? new Date() : new Date(`${quando}:00-03:00`)
  if (isNaN(data)) falha("data inválida.")
  if (quando !== "agora" && data < Date.now()) falha(`${hora(data)} já passou.`)
  if (data > Date.now() + 90 * 86_400_000) falha("mais de 90 dias à frente; confira a data.")

  kit = path.join(ROOT, "content/70 - Instagram", slug)
  if (!fs.existsSync(path.join(kit, "legenda.txt"))) falha(`não há kit em ${kit}. Rode: npm run insta -- ${slug}`)
  const legenda = fs.readFileSync(path.join(kit, "legenda.txt"), "utf8").trim()
  const imagens = fs.readdirSync(kit).filter((f) => /^\d\d-.*\.jpg$/.test(f)).sort()
  if (imagens.length < 2 || imagens.length > 10) falha(`o carrossel precisa de 2 a 10 imagens; este tem ${imagens.length}.`)
  if (legenda.length + legenda.split("\n").length > 2200) falha("a legenda passa de 2.200 caracteres.") // o Buffer conta cada quebra de linha como 2
  if ((legenda.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 30) falha("a legenda passa de 30 hashtags.")
  if ((legenda.match(/(^|\s)@\w/g) ?? []).length > 20) falha("a legenda passa de 20 menções.")
  if (!legenda.includes(`/posts/${slug}/`)) falha(`a legenda precisa ter o endereço do texto (/posts/${slug}/): é por ele que o robô evita postar em dobro.`)
  for (const f of imagens) {
    const m = await sharp(path.join(kit, f)).metadata()
    const p = m.width / m.height
    if (m.format !== "jpeg" || p < 0.8 || p > 1.91 || fs.statSync(path.join(kit, f)).size > 8e6) falha(`${f} está fora do que o Instagram aceita (JPEG, de 4:5 a 1,91:1, até 8 MB).`)
  }
  item = { slug, quando: data.toISOString(), imagens, legenda }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "insta-"))
const wt = path.join(tmp, "v4")
try {
  git(ROOT, "worktree", "add", "-q", "--detach", wt, "origin/v4")
  const arq = path.join(wt, "instagram/fila", `${slug}.json`)
  const pub = path.join(wt, "instagram/fila", slug)
  if (cancelar && !fs.existsSync(arq)) throw new Error("este post não está na fila.")
  if (cancelar) fs.writeFileSync(arq, JSON.stringify({ ...JSON.parse(fs.readFileSync(arq, "utf8")), cancelar: true }, null, 2) + "\n") // o robô tira do Buffer e apaga
  else {
    fs.rmSync(pub, { recursive: true, force: true })
    fs.mkdirSync(pub, { recursive: true })
    fs.mkdirSync(path.dirname(arq), { recursive: true })
    for (const f of item.imagens) fs.copyFileSync(path.join(kit, f), path.join(pub, f))
    fs.writeFileSync(arq, JSON.stringify(item, null, 2) + "\n")
  }
  git(wt, "add", "-A", "--", "instagram")
  if (!git(wt, "diff", "--cached", "--name-only")) throw new Error("nada mudou na fila.")
  git(wt, "commit", "-q", "-m", `instagram: ${cancelar ? "cancela" : "agenda"} ${slug}`)
  git(wt, "push", "-q", ...(process.env.ENSAIO === "1" ? ["--dry-run"] : []), "origin", "HEAD:v4")
  const fim = process.env.ENSAIO === "1" ? " (ensaio: nada foi enviado)" : ""
  console.log(cancelar ? `Cancelamento enviado: ${slug}${fim}. Confira com "lista" em um minuto: só vale quando ele sumir da fila.` : `Na fila: ${slug}, ${item.imagens.length} imagens, ${quando === "agora" ? "agora" : hora(item.quando)}${fim}`)
} catch (e) {
  console.error(`ERRO: ${e.stderr?.toString().trim() || e.message}`)
  process.exitCode = 1
} finally {
  try { git(ROOT, "worktree", "remove", "--force", wt) } catch {}
  fs.rmSync(tmp, { recursive: true, force: true })
}

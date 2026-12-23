#!/usr/bin/env node
// Relatório do Instagram: pede os números ao robô do GitHub, abre com a chave
// privada do cofre, guarda em content/70 - Instagram/numeros/ e mostra a tabela.
//
//   node scripts/instagram-numeros.mjs
//
// REF=branch usa o robô de outra branch (para testar mudanças).

import { execFileSync } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const RAIZ = path.resolve(import.meta.dirname, "..")
const REPO = "repos/Mantelli/Scuderia49"
const COFRE = process.env.COFRE_DIR || path.join(RAIZ, "../scuderia49-cofre")
const PASTA = process.env.NUMEROS_DIR || path.join(RAIZ, "content/70 - Instagram/numeros")
const gh = (...a) => execFileSync("gh", ["api", ...a], { encoding: "utf8", maxBuffer: 50e6 })
const espera = (ms) => new Promise((r) => setTimeout(r, ms))

async function pedir() {
  const ref = process.env.REF || "v4"
  const execucoes = () => JSON.parse(gh(`${REPO}/actions/workflows/instagram.yml/runs?event=workflow_dispatch&per_page=10`)).workflow_runs
  const antes = new Set(execucoes().map((r) => r.id))
  gh("-X", "POST", `${REPO}/actions/workflows/instagram.yml/dispatches`, "-f", `ref=${ref}`, "-f", "inputs[acao]=numeros")
  for (let i = 0; i < 45; i++) {
    await espera(4000)
    const r = execucoes().find((x) => !antes.has(x.id) && x.head_branch === ref)
    if (r?.status !== "completed") continue
    const job = JSON.parse(gh(`${REPO}/actions/runs/${r.id}/jobs`)).jobs.find((j) => j.name === "numeros")
    const log = job ? gh(`${REPO}/actions/jobs/${job.id}/logs`) : ""
    const linha = log.match(/NUMEROS:([\w+/=.]+)/)?.[1]
    if (linha) return linha
    throw new Error(log.match(/##\[error\](.+)/)?.[1] ?? `o robô não devolveu os números (${r.html_url}).`)
  }
  throw new Error("o robô demorou demais; tente de novo daqui a pouco.")
}

function abrir(texto) {
  const arq = path.join(COFRE, "chaves/numeros.pem")
  if (!fs.existsSync(arq)) throw new Error("não achei a chave dos números no cofre (chaves/numeros.pem); rode scripts/cofre-nuvem.sh.")
  const [k, iv, selo, corpo] = texto.split(".").map((p) => Buffer.from(p, "base64"))
  const d = crypto.createDecipheriv("aes-256-gcm", crypto.privateDecrypt({ key: fs.readFileSync(arq), oaepHash: "sha256" }, k), iv)
  d.setAuthTag(selo)
  return JSON.parse(Buffer.concat([d.update(corpo), d.final()]).toString())
}

// só Reels têm tempo assistido
const tipo = (p) => (!p.numeros ? "-" : "averageTimeWatched" in p.numeros || "totalTimeWatched" in p.numeros ? "Reel" : "feed")
const titulo = (p) => {
  const t = (p.titulo || "(sem legenda)").replaceAll("|", "/")
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}...` : t
}
const mediana = (l) => {
  const o = l.toSorted((a, b) => a - b)
  return o.length ? (o[(o.length - 1) >> 1] + o[o.length >> 1]) / 2 : 0
}

function mostrar(agora, antes) {
  const COLUNAS = [["alcance", "reach"], ["curtidas", "reactions"], ["coment.", "comments"], ["envios", "shares"], ["salvos", "saves"], ["seguidores", "follows"]]
  console.log(`@${agora.conta} · lido em ${new Date(agora.lido).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}${antes ? ` · entre parênteses, a diferença desde ${antes.lido.slice(0, 10)}` : ""}\n`)
  if (!agora.posts.length) return console.log("Nenhum post enviado pelo Buffer ainda.")
  const pct = (n, base) => (base ? `${((100 * n) / base).toFixed(1).replace(".", ",")}%` : "-")
  console.log(`| Post | Tipo | Data | ${COLUNAS.map(([n]) => n).join(" | ")} | envios/alcance | salvos/alcance |\n|${"---|".repeat(COLUNAS.length + 5)}`)
  for (const p of [...agora.posts].sort((a, b) => String(a.em).localeCompare(String(b.em)))) {
    const n = p.numeros
    const v = antes?.posts.find((x) => x.id === p.id)?.numeros
    const celulas = COLUNAS.map(([, k]) => {
      if (n?.[k] == null) return "-"
      const dif = v?.[k] == null ? 0 : n[k] - v[k]
      return `${n[k]}${dif ? ` (${dif > 0 ? "+" : ""}${dif})` : ""}`
    })
    const data = p.em ? new Date(p.em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "-"
    console.log(`| ${titulo(p)} | ${tipo(p)} | ${data} | ${celulas.join(" | ")} | ${n?.shares == null ? "-" : pct(n.shares, n.reach)} | ${n?.saves == null ? "-" : pct(n.saves, n.reach)} |`)
  }
  for (const t of ["Reel", "feed"]) {
    const l = agora.posts.filter((p) => tipo(p) === t)
    if (l.length) console.log(`\n${t}: ${l.length} posts, mediana de alcance ${mediana(l.map((p) => p.numeros.reach ?? 0))}, de envios ${mediana(l.map((p) => p.numeros.shares ?? 0))}.`)
  }
  if (agora.posts.some((p) => !p.numeros)) console.log("\n\"-\" = o Buffer ainda não recebeu os números (leva até 24 h).")
}

try {
  const agora = abrir(await pedir())
  fs.mkdirSync(PASTA, { recursive: true })
  const nome = `${new Date(agora.lido).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })}.json`
  const anterior = fs.readdirSync(PASTA).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f) && f < nome).sort().at(-1)
  mostrar(agora, anterior && JSON.parse(fs.readFileSync(path.join(PASTA, anterior), "utf8")))
  fs.writeFileSync(path.join(PASTA, nome), JSON.stringify(agora, null, 2) + "\n")
} catch (e) {
  console.error(`ERRO: ${e.message}`)
  process.exitCode = 1
}

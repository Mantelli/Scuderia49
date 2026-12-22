// Scuderia 49: transforma um Google Doc (exportado em Markdown) em rascunho no Box.
//
//   node scripts/doc-para-cofre.mjs <exportado.md> --titulo "Nome do Doc" --doc <id> [--aprovado] [--forcar]
//   node scripts/doc-para-cofre.mjs --foto <arquivo> --nome <nome-sem-extensao>
//
// No Doc, tudo é opcional: "Formato: pensata", "Lead: ...", "Nota do autor: ...",
// fotos no lugar delas e recados [entre colchetes], que nunca vão ao ar.
// Rodar de novo com o mesmo Doc atualiza o mesmo rascunho.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import sharp from "sharp"

const RAIZ = process.env.COFRE_RAIZ ?? join(dirname(fileURLToPath(import.meta.url)), "..")
const BOX = join(RAIZ, "content/10 - Box")
const ASSETS = join(RAIZ, "content/90 - Setup/Assets")
const ORIGINAIS = join(RAIZ, "content/.originais")
const POSTS = join(RAIZ, "content/20 - Linha de Montagem")
const ASSINATURA = "**Escrito por Ramon Mantelli** *Fundador da Scuderia 49 — A alma das máquinas, documentada em pixels.*"
const TAGS = { dossie: "editorial", pensata: "pensata", "pit-stop": "pit-stop" }

const falhar = (m) => {
  console.error(`ERRO: ${m}`)
  process.exit(1)
}
const slugify = (s) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "")

async function salvarFoto(dados, nome) {
  mkdirSync(ASSETS, { recursive: true })
  const destino = join(ASSETS, `${nome}.jpg`)
  // endireita, limita a 1600 px e joga fora os metadados (a foto do celular leva o endereço junto)
  await sharp(dados).rotate().flatten({ background: "#fff" })
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 }).toFile(destino)
  return `${nome}.jpg`
}

const { values: op, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    titulo: { type: "string" }, doc: { type: "string" }, aprovado: { type: "boolean" },
    forcar: { type: "boolean" }, foto: { type: "string" }, nome: { type: "string" },
  },
})

if (op.foto) {
  if (!op.nome) falhar("informe --nome.")
  const nome = slugify(op.nome)
  if (existsSync(join(ASSETS, `${nome}.jpg`)) && !op.forcar) falhar(`já existe ${nome}.jpg; escolha outro nome.`)
  console.log(`Foto: ![[${await salvarFoto(readFileSync(op.foto), nome)}]]`)
  process.exit(0)
}

const [entrada] = positionals
if (!entrada || !op.titulo || !op.doc) falhar("uso: <exportado.md> --titulo <nome do Doc> --doc <id>")
const titulo = op.titulo.trim()

// o rascunho deste Doc já existe?
mkdirSync(BOX, { recursive: true })
const campo = (texto, nome) => texto.match(new RegExp(`^${nome}:[ \\t]*(.*)$`, "m"))?.[1].trim() ?? ""
const cabecalho = (texto) => texto.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? ""
const existente = readdirSync(BOX).filter((f) => f.endsWith(".md"))
  .find((f) => campo(cabecalho(readFileSync(join(BOX, f), "utf8")), "doc") === op.doc)
const antigo = existente ? cabecalho(readFileSync(join(BOX, existente), "utf8")) : ""
if (campo(antigo, "status") === "editado" && !op.forcar)
  falhar(`"${existente}" já passou pelo Editor-chefe. Puxar o Doc de novo apagaria a edição; use --forcar só se o autor pedir.`)

const slug = campo(antigo, "slug") || slugify(titulo)
if (!slug) falhar("o título do Doc precisa ter letras ou números.")
const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
const data = campo(antigo, "date") || hoje
const arquivo = existente ?? `${hoje}-${slug}.md`
if (!existente && existsSync(join(BOX, arquivo))) falhar(`já existe outro rascunho chamado ${arquivo}.`)
if (existsSync(POSTS)) {
  const publicado = readdirSync(POSTS).filter((f) => f.endsWith(".md"))
    .find((f) => (campo(cabecalho(readFileSync(join(POSTS, f), "utf8")), "slug") || f.replace(/^\d{4}-\d{2}-\d{2}-|\.md$/g, "")) === slug)
  if (publicado) falhar(`já existe um post publicado com o endereço "${slug}" (${publicado}).`)
}

let texto = readFileSync(entrada, "utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")

// fotos: a exportação guarda cada uma no fim, como "[image1]: <data:image/png;base64,...>"
const fotos = new Map()
texto = texto.replace(/^\[([^\]\n]+)\]:[ \t]*<?data:image\/[\w.+-]+;base64,([A-Za-z0-9+/=]+)>?[ \t]*$/gm, (_, id, b64) => {
  fotos.set(id, Buffer.from(b64, "base64"))
  return ""
})
const nomes = []
for (const [, , id] of [...texto.matchAll(/!\[([^\]]*)\]\[([^\]]+)\]/g)]) {
  if (!fotos.has(id) || nomes.some((n) => n.id === id)) continue
  nomes.push({ id, nome: await salvarFoto(fotos.get(id), `${slug}-${nomes.length + 1}`) })
}
texto = texto.replace(/[ \t]*!\[[^\]]*\]\[([^\]]+)\][ \t]*/g, (tudo, id) => {
  const f = nomes.find((n) => n.id === id)
  return f ? `\n\n![[${f.nome}]]\n\n` : tudo
})

texto = texto
  .replace(/^> (?=[*-] )/gm, "") // lista recuada não é citação
  .replace(/[ \t]{2,}\n(?![ \t]*(?:[*-]|\d+\.) )/g, "\n\n") // Enter no Doc é parágrafo novo
  .replace(/[ \t]+$/gm, "")
  .replace(/^(#{1,6}) +\*\*(.+?)\*\*$/gm, "$1 $2")
  .replace(/^#{1,6}[ \t]*$/gm, "")
  // recados do autor; links de verdade vêm sem barra e não entram aqui
  .replace(/\\\[([\s\S]*?)\\\]/g, (_, r) => `%% ${r.replace(/\s*\n\s*/g, " ").trim()} %%`)
  // barras que a exportação põe à toa (o site já sabe que "R$ 7" não é fórmula)
  .replace(/(?<=\S.*)\\([-.!+=>~&()"'|])/g, "$1")
  .replace(/(?<=[RS])\\\$/g, "$$")

let blocos = texto.split(/\n{2,}/).map((b) => b.replace(/^\n+|\s+$/g, "")).filter(Boolean)
const simples = (s) => slugify(s.replace(/[*_#]/g, ""))
if (/^#{1,2} /.test(blocos[0] ?? "") && simples(blocos[0]) === simples(titulo)) blocos.shift()

// "Rótulo: conteúdo", com ou sem negrito
const extrair = (rotulo) => {
  const re = new RegExp(`^(?:\\*\\*)?${rotulo}(?:\\*\\*)?[ \\t]*:(?:\\*\\*)?[ \\t]*`, "i")
  const i = blocos.findIndex((b) => re.test(b))
  if (i < 0) return ""
  let v = blocos[i].replace(re, "").trim()
  blocos.splice(i, 1)
  if (!v && blocos[i] && !/^(#|!\[\[)/.test(blocos[i])) v = blocos.splice(i, 1)[0]
  return v
}
const pedido = slugify(extrair("formato"))
const formatoAntigo = Object.keys(TAGS).find((k) => new RegExp(`^\\s*- ${TAGS[k]}$`, "m").test(antigo))
const formato = pedido.startsWith("pit") ? "pit-stop" : pedido.startsWith("pensata") ? "pensata"
  : pedido.startsWith("dossi") ? "dossie" : (formatoAntigo ?? "dossie")
const lead = extrair("(?:o )?lead")
const nota = extrair("nota do autor")

// os subtítulos do site começam em "##"
const niveis = blocos.map((b) => b.match(/^(#{1,6}) /)?.[1].length).filter(Boolean)
if (niveis.length) {
  const d = 2 - Math.min(...niveis)
  blocos = blocos.map((b) => b.replace(/^(#{1,6}) /, (_, h) => `${"#".repeat(Math.min(6, h.length + d))} `))
}
if (nota) blocos.push(`> [!TIP] Nota do Autor\n> ${nota.replace(/\n/g, "\n> ")}`)
if (lead) blocos.unshift(`> [!ABSTRACT] O Lead\n> ${lead.replace(/\n/g, "\n> ")}`)
if (!blocos.some((b) => /Escrito por Ramon Mantelli/.test(b))) blocos.push(`---\n${ASSINATURA}`)

const palavras = blocos.join(" ").replace(/%%[\s\S]*?%%|!\[\[.*?\]\]|---[\s\S]*$/g, " ").split(/\s+/).filter((p) => /[\p{L}\d]/u.test(p)).length
if (palavras === 0) falhar("o Doc está vazio.")

const capa = campo(antigo, "image") || (nomes[0] ? `"[[${nomes[0].nome}]]"` : "")
const saida = `---
title: ${JSON.stringify(titulo)}
slug: ${slug}
date: ${data}
tags:
  - ${TAGS[formato]}
  - cultura-automotiva
status: ${op.aprovado ? "aprovado" : "rascunho"}
image: ${capa}
imageAlt: ${campo(antigo, "imageAlt")}
doc: ${op.doc}
---
${blocos.join("\n\n")}
`.replace(/^(image|imageAlt): $/gm, "$1:")

if (existente) {
  mkdirSync(ORIGINAIS, { recursive: true })
  const quando = statSync(join(BOX, existente)).mtime.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")
  copyFileSync(join(BOX, existente), join(ORIGINAIS, `${existente}.${quando}.md`))
}
writeFileSync(join(BOX, arquivo), saida)
console.log(`${existente ? "Atualizado" : "Criado"}: content/10 - Box/${arquivo}`)
console.log(`Formato: ${formato}${pedido || formatoAntigo ? "" : " (não informado no Doc)"} | ${palavras} palavras | ${nomes.length} foto(s)`)

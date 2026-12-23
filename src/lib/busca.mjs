// O que o Google lê do cofre na hora de montar o sitemap (roda no astro.config, sem astro:content).
import { readdirSync, readFileSync } from "node:fs"

const PASTA = new URL("../../content/20 - Linha de Montagem/", import.meta.url)

/** Etiqueta com menos posts que isto é página rala: existe no site, mas fica fora da busca. */
export const MIN_POSTS_POR_ETIQUETA = 2

export function lerPosts() {
  return readdirSync(PASTA).filter((f) => f.endsWith(".md")).map((f) => {
    const fm = readFileSync(new URL(encodeURIComponent(f), PASTA), "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ""
    const campo = (n) => fm.match(new RegExp(`^${n}:[ \\t]*["']?([^"'\\r\\n]*)`, "m"))?.[1].trim() ?? ""
    const tags = [...(fm.match(/^tags:[ \t]*\r?\n((?:[ \t]*-[^\n]*\n?)+)/m)?.[1] ?? "").matchAll(/-[ \t]*["']?([^"'\s]+)/g)].map((m) => m[1])
    const slug = (campo("slug") || f.replace(/^\d{4}-\d{2}-\d{2}-|\.md$/g, "")).toLowerCase()
    return { slug, tags, data: campo("atualizado") || campo("date") }
  }).filter((p) => p.tags.includes("post"))
}

/** Opções do @astrojs/sitemap: data de cada post e sem as etiquetas ralas. */
export function opcoesSitemap() {
  const posts = lerPosts()
  const datas = new Map(posts.map((p) => [`/posts/${p.slug}/`, p.data]))
  const total = (tag) => posts.filter((p) => p.tags.includes(tag)).length
  return {
    filter: (url) => {
      const tag = decodeURIComponent(new URL(url).pathname).match(/^\/garagem\/([^/]+)\/?$/)?.[1]
      return !tag || total(tag) >= MIN_POSTS_POR_ETIQUETA
    },
    serialize: (item) => {
      const data = datas.get(new URL(item.url).pathname)
      return data ? { ...item, lastmod: new Date(data).toISOString() } : item
    },
  }
}

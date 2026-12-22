// "R$ 7 mil ... R$ 9 mil" é dinheiro, não fórmula: um $ logo depois de R ou S (US$)
// não abre matemática. Use depois do remark-math, que registra o tokenizador.
const CIFRAO = 36
const R = 82
const S = 83

export function remarkMoeda() {
  for (const ext of this.data().micromarkExtensions ?? []) {
    const regra = ext.text?.[CIFRAO]
    if (!regra || Array.isArray(regra)) continue
    const { previous } = regra
    ext.text[CIFRAO] = {
      ...regra,
      previous(code) {
        return code !== R && code !== S && (previous ? previous.call(this, code) : true)
      },
    }
  }
}

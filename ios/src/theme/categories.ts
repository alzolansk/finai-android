import { ADJUSTMENT_LABEL, DEBT_PAYMENT_CATEGORY } from '@domain/types'

import { symbol } from '@/components/base'

const categories = {
  Alimentação: { color: '#D9822B', icon: symbol('fork.knife', 'restaurant') },
  Moradia: { color: '#6E62F0', icon: symbol('house', 'home') },
  Transporte: { color: '#2F7FE0', icon: symbol('car', 'directions_car') },
  Saúde: { color: '#D9467A', icon: symbol('cross.case', 'medical_services') },
  Lazer: { color: '#139C9C', icon: symbol('ticket', 'confirmation_number') },
  Compras: { color: '#B8901A', icon: symbol('bag', 'shopping_bag') },
  Educação: { color: '#5B7896', icon: symbol('graduationcap', 'school') },
  Serviços: { color: '#1D87A5', icon: symbol('wrench.and.screwdriver', 'handyman') },
  Assinaturas: { color: '#9A5BD3', icon: symbol('repeat', 'repeat') },
  Outros: { color: '#7D808C', icon: symbol('square.grid.2x2', 'grid_view') },
  [DEBT_PAYMENT_CATEGORY]: { color: '#C66943', icon: symbol('creditcard', 'credit_card') },
  [ADJUSTMENT_LABEL]: { color: '#61759A', icon: symbol('slider.horizontal.3', 'tune') },
  Receita: { color: '#0E8F78', icon: symbol('arrow.down.left', 'south_west') },
  Transferencia: { color: '#7D808C', icon: symbol('arrow.left.arrow.right', 'swap_horiz') },
  Investimento: { color: '#2E6BE6', icon: symbol('chart.line.uptrend.xyaxis', 'monitoring') },
  Fatura: { color: '#6E62F0', icon: symbol('creditcard', 'credit_card') },
  Conta: { color: '#7D808C', icon: symbol('doc.text', 'description') },
  'Vale-refeição': { color: '#D9822B', icon: symbol('fork.knife', 'restaurant') },
}

export function categoryStyle(name: string) {
  const entry = Object.hasOwn(categories, name) ? categories[name as keyof typeof categories] : categories.Outros
  return { ...entry, background: entry.color + '24' }
}

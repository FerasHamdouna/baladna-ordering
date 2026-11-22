import type { Metadata } from 'next'
import { getMenu } from '@/features/menu/menu.source'
import { MenuView } from '@/features/menu/MenuView'

export const metadata: Metadata = {
  title: 'المنيو — بلدنا',
  description: 'منيو مطعم بلدنا: شاورما، كريسبي، ساندويشات، وجبات، شرقي ومشاوي، بالأسعار بالشيكل.',
}

export default async function MenuPage() {
  const { categories, items } = await getMenu()
  return <MenuView categories={categories} items={items} />
}

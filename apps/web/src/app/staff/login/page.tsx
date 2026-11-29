import { LoginForm } from '@/features/staff/LoginForm'

type Search = Promise<Record<string, string | string[] | undefined>>

export default async function StaffLoginPage({ searchParams }: { searchParams: Search }) {
  const q = await searchParams
  const next = typeof q.next === 'string' ? q.next : undefined
  return <LoginForm demo={q.demo === '1'} next={next} />
}

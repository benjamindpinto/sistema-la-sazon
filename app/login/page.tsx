import LoginForm from '@/components/LoginForm'
import { esBaseLocal } from '@/lib/entorno'

export const dynamic = 'force-dynamic'

export default function LoginPage() {
  return <LoginForm demo={esBaseLocal()} />
}

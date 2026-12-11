import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { LoginForm } from './login-form';

export default async function LoginPage() {
  const session = await auth();
  if (session?.adminId) redirect('/admin');
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <LoginForm />
    </main>
  );
}

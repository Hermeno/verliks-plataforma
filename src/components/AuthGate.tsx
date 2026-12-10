import React, { useState } from 'react';
import { Calendar, Calculator, MessageSquare, ShieldCheck } from 'lucide-react';
import {
  sendPrimaryPasswordReset,
  signInPrimaryWithEmail,
  signInPrimaryWithGoogle,
  signUpPrimaryWithEmail,
} from '../utils/firebaseClient';

interface AuthGateProps {
  onAuthenticated: () => void;
}

const LABEL_CLASS = 'block text-sm font-medium text-slate-700';
const INPUT_CLASS =
  'w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/25 focus:border-[#0B6273]';

/** Erro do Firebase em português; null quando a pessoa só fechou a janela do Google. */
function authErrorMessage(err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code;
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos.';
    case 'auth/email-already-in-use':
      return 'Já existe uma conta com este e-mail. Entre com a senha, com o Google ou use "Esqueci minha senha".';
    case 'auth/weak-password':
      return 'A senha precisa ter pelo menos 6 caracteres.';
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'Digite um e-mail válido.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
    case 'auth/operation-not-allowed':
      return 'Entrar com e-mail e senha ainda não foi ativado no Firebase deste app.';
    case 'auth/network-request-failed':
      return 'Sem conexão com a internet. Tente de novo.';
  }
  if (typeof code === 'string') {
    return `Não foi possível entrar agora (${code}). Tente novamente.`;
  }
  return err instanceof Error && err.message
    ? err.message
    : 'Não foi possível entrar agora. Tente novamente.';
}

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'entrar' | 'criar'>('entrar');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      await action();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = () =>
    run(async () => {
      await signInPrimaryWithGoogle();
      onAuthenticated();
    });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (mode === 'entrar') {
        await signInPrimaryWithEmail(email, password);
        onAuthenticated();
        return;
      }
      const sentTo = await signUpPrimaryWithEmail(name, email, password);
      setMode('entrar');
      setPassword('');
      setNotice(
        `Conta criada. Enviamos um link de confirmação para ${sentTo}. Confirme e depois entre aqui.`
      );
    });
  };

  const handleForgotPassword = () => {
    if (!email.trim()) {
      setNotice(null);
      setError('Digite seu e-mail acima para receber o link de nova senha.');
      return;
    }
    void run(async () => {
      await sendPrimaryPasswordReset(email);
      setNotice(
        `Se existir uma conta com ${email.trim()}, enviamos um link para criar uma nova senha.`
      );
    });
  };

  const toggleMode = () => {
    setMode(mode === 'entrar' ? 'criar' : 'entrar');
    setError(null);
    setNotice(null);
  };

  return (
    <div className="min-h-screen bg-[#F3F6F7] grid grid-cols-1 lg:grid-cols-12">
      {/* Painel institucional escuro à esquerda (desktop) */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-5 bg-[#0C232B] text-white p-10 xl:p-14 flex-col justify-between relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B6273] border border-white/15 flex items-center justify-center font-display font-bold text-sm tracking-tight text-white">
            DC
          </div>
          <span className="font-display font-bold text-lg tracking-tight text-white">
            Dany Clean Pro
          </span>
        </div>

        <div className="relative z-10 space-y-8 max-w-md">
          <div className="space-y-3">
            <h1 className="text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
              Central operacional de orçamentos e atendimento.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Calcule valores exatos pela tabela oficial, acompanhe negociações
              com o Copiloto e sincronize compromissos direto no Google Calendar.
            </p>
          </div>

          <div className="space-y-4 pt-2 border-t border-white/10">
            <div className="flex items-start gap-3">
              <Calculator className="w-4 h-4 text-[#5CC2D4] shrink-0 mt-0.5" />
              <div className="text-xs text-slate-300 leading-relaxed">
                <strong className="text-white block font-medium">
                  Motor de preço determinístico
                </strong>
                8 faixas residenciais, primeira limpeza, recorrente e extras em USD.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MessageSquare className="w-4 h-4 text-[#5CC2D4] shrink-0 mt-0.5" />
              <div className="text-xs text-slate-300 leading-relaxed">
                <strong className="text-white block font-medium">
                  Negociação e follow-up organizado
                </strong>
                Propostas em inglês e português com histórico sincronizado na nuvem.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar className="w-4 h-4 text-[#5CC2D4] shrink-0 mt-0.5" />
              <div className="text-xs text-slate-300 leading-relaxed">
                <strong className="text-white block font-medium">
                  Google Agenda e rotas reais
                </strong>
                Disponibilidade verificada e cálculo de distância em Connecticut.
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          Dany Clean Pro · Connecticut
        </div>
      </aside>

      {/* Área de login à direita */}
      <main className="lg:col-span-7 flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-9 shadow-[0_2px_10px_rgba(15,23,42,0.05)] space-y-6">
          <div className="flex items-center gap-3 lg:hidden pb-2 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-[#0C232B] flex items-center justify-center font-display font-bold text-xs text-white shrink-0">
              DC
            </div>
            <span className="font-display font-bold text-base tracking-tight text-slate-900">
              Dany Clean Pro
            </span>
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B6273]">
              <ShieldCheck className="w-4 h-4" />
              <span>Acesso restrito da equipe</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'entrar' ? 'Entrar na plataforma' : 'Criar sua conta'}
            </h2>
            <p className="text-sm text-slate-500 leading-relaxed">
              {mode === 'entrar'
                ? 'Use seu e-mail e senha ou sua conta Google.'
                : 'Só nome, e-mail e senha. Depois é só confirmar o e-mail.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800"
            >
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'criar' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className={LABEL_CLASS}>
                  Nome
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className={LABEL_CLASS}>
                E-mail
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="auth-password" className={LABEL_CLASS}>
                  Senha
                </label>
                {mode === 'entrar' && (
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={isSubmitting}
                    className="text-xs font-medium text-[#0B6273] hover:underline disabled:opacity-60"
                  >
                    Esqueci minha senha
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'}
                required
                minLength={mode === 'criar' ? 6 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={INPUT_CLASS}
              />
              {mode === 'criar' && (
                <p className="text-xs text-slate-500">Pelo menos 6 caracteres.</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-12 px-5 rounded-xl bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#084E5C] disabled:opacity-60 transition-colors"
            >
              {isSubmitting ? 'Aguarde...' : mode === 'entrar' ? 'Entrar' : 'Criar conta'}
            </button>
          </form>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            ou
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isSubmitting}
            className="w-full h-12 px-5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 hover:border-slate-400 active:bg-slate-100 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-3 shadow-xs"
          >
            <svg
              version="1.1"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 48 48"
              className="w-5 h-5 shrink-0"
              aria-hidden="true"
            >
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span>Continuar com Google</span>
          </button>

          <p className="text-sm text-slate-500 text-center">
            {mode === 'entrar' ? 'Não tem conta?' : 'Já tem conta?'}{' '}
            <button
              type="button"
              onClick={toggleMode}
              className="font-semibold text-[#0B6273] hover:underline"
            >
              {mode === 'entrar' ? 'Criar conta' : 'Entrar'}
            </button>
          </p>
        </div>
      </main>
    </div>
  );
};

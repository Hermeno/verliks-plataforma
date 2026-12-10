import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';
import {aplicarTema, lerTemaSalvo} from './hooks/useTema';

// Tema (escuro/claro) aplicado antes de desenhar, para a tela não piscar.
aplicarTema(lerTemaSalvo());

// Pede ao navegador para não apagar os dados do app (login, histórico)
// quando o celular estiver com pouco espaço. Importante no app da tela inicial.
if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
  void navigator.storage.persisted().then((already) => {
    if (!already) void navigator.storage.persist().catch(() => undefined);
  }).catch(() => undefined);
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary scopeLabel="o aplicativo">
    <App />
  </ErrorBoundary>
);

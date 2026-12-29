import { useEffect, useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

const DISMISS_KEY = 'fibraclient_pwa_popup_dismissed_at';
const DISMISS_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

function wasRecentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markDismissed(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // ignore storage quota errors
  }
}

interface InstallModalProps {
  onClose: () => void;
  isIOS: boolean;
  isIOSSafari: boolean;
  isInstallable: boolean;
  onInstall: () => Promise<void>;
  installing: boolean;
}

function InstallModal({
  onClose,
  isIOS,
  isIOSSafari,
  isInstallable,
  onInstall,
  installing,
}: InstallModalProps) {
  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-title"
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="FIBRACLIENT"
              className="w-12 h-12 rounded-xl shadow-sm shrink-0"
            />
            <div>
              <h2 id="pwa-install-title" className="text-base font-semibold text-slate-900">
                Instalar FIBRACLIENT
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isIOS ? 'Agrégala a tu iPhone o iPad' : 'Úsala como app desde tu pantalla de inicio'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pb-5 space-y-4">
          {isIOS ? (
            <>
              <p className="text-xs text-slate-600 leading-relaxed">
                En iPhone y iPad la instalación se realiza directamente desde el menú del navegador. Sigue estos pasos:
              </p>
              <ol className="space-y-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <div className="leading-relaxed">
                    Toca el botón{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      Compartir <Share className="w-3.5 h-3.5 text-blue-600 inline" />
                    </span>{' '}
                    en la barra {isIOSSafari ? 'inferior de Safari' : 'de tu navegador'}.
                  </div>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <div className="leading-relaxed">
                    Desliza hacia abajo y toca{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      Agregar a pantalla de inicio <PlusSquare className="w-3.5 h-3.5 text-blue-600 inline" />
                    </span>
                    .
                  </div>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                    3
                  </span>
                  <div className="leading-relaxed">
                    Pulsa <strong className="text-slate-900">Agregar</strong> en la esquina superior derecha.
                  </div>
                </li>
              </ol>
              {!isIOSSafari && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                  Si no ves la opción en este navegador, abre esta dirección en <strong>Safari</strong> para instalarla correctamente.
                </p>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors"
              >
                Entendido
              </button>
            </>
          ) : isInstallable ? (
            <>
              <p className="text-xs text-slate-600 leading-relaxed">
                Accede más rápido, a pantalla completa y sin barra del navegador para gestionar clientes, pagos BDV y órdenes técnicas.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void onInstall()}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium rounded-xl transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{installing ? 'Abriendo instalador...' : 'Instalar aplicación'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2 px-4 text-xs font-medium text-slate-500 hover:text-slate-800 rounded-xl transition-colors"
                >
                  Ahora no
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-slate-600 leading-relaxed">
                Instala FIBRACLIENT en tu teléfono para abrirla en pantalla completa como una aplicación nativa:
              </p>
              <ol className="space-y-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <div className="leading-relaxed">
                    Toca el menú{' '}
                    <span className="inline-flex items-center font-semibold text-slate-900">
                      <MoreVertical className="w-3.5 h-3.5 inline text-blue-600" />
                    </span>{' '}
                    del navegador.
                  </div>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <div className="leading-relaxed">
                    Selecciona <strong className="text-slate-900">Instalar aplicación</strong> o{' '}
                    <strong className="text-slate-900">Agregar a pantalla de inicio</strong>.
                  </div>
                </li>
              </ol>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors"
              >
                Entendido
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Automatic mobile popup modal shown when opening the URL from a phone browser
 * (supports native Android/Chromium install button and guided iPhone/iPad instructions).
 */
export function PWAInstallPrompt() {
  const { isInstallable, isInstalled, isIOS, isIOSSafari, isMobile, install } = usePWAInstall();
  const [open, setOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (isInstalled || !isMobile || wasRecentlyDismissed()) return;
    const timer = window.setTimeout(() => {
      setOpen(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [isInstalled, isMobile]);

  // If app becomes installed while open, close immediately
  useEffect(() => {
    if (isInstalled && open) setOpen(false);
  }, [isInstalled, open]);

  if (!open || isInstalled) return null;

  const handleClose = () => {
    markDismissed();
    setOpen(false);
  };

  const handleInstall = async () => {
    setInstalling(true);
    const outcome = await install();
    setInstalling(false);
    if (outcome === 'accepted' || outcome === 'dismissed') {
      if (outcome === 'dismissed') markDismissed();
      setOpen(false);
    }
  };

  return (
    <InstallModal
      onClose={handleClose}
      isIOS={isIOS}
      isIOSSafari={isIOSSafari}
      isInstallable={isInstallable}
      onInstall={handleInstall}
      installing={installing}
    />
  );
}

/**
 * Subtle persistent button for installing the PWA manually (works on mobile & desktop).
 * Automatically hides when already running in standalone mode.
 */
export function PWAInstallButton({ className = '' }: { className?: string }) {
  const { isInstallable, isInstalled, isIOS, isIOSSafari, isMobile, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS && !isMobile)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      setInstalling(true);
      await install();
      setInstalling(false);
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        disabled={installing}
        onClick={() => void handleClick()}
        className={
          className ||
          'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap'
        }
      >
        {isIOS ? <Smartphone className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
        <span>{installing ? 'Instalando...' : 'Instalar app'}</span>
      </button>

      {showGuide && (
        <InstallModal
          onClose={() => setShowGuide(false)}
          isIOS={isIOS}
          isIOSSafari={isIOSSafari}
          isInstallable={isInstallable}
          onInstall={async () => {
            setInstalling(true);
            await install();
            setInstalling(false);
            setShowGuide(false);
          }}
          installing={installing}
        />
      )}
    </>
  );
}

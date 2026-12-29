import type { Metadata, Viewport } from 'next';
import { Archivo, Instrument_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
import { AplicarApariencia } from '@/components/AplicarApariencia';
import { NavBar } from '@/components/NavBar';
import { PieLegal } from '@/components/PieLegal';
import { PedirAvisos } from '@/components/PedirAvisos';
import { PorteroMantenimiento } from '@/components/PorteroMantenimiento';
import { PorteroPlan } from '@/components/PorteroPlan';
import { RegistrarServiceWorker } from '@/components/RegistrarServiceWorker';
import { Toaster } from '@/components/Toaster';
import { AuthProvider } from '@/lib/auth';
import { I18nProvider } from '@/lib/i18n';
import { SCRIPT_ANTI_FLASH } from '@/lib/theme';

// Tipografía: display deportivo, cuerpo humanista y mono de marcador para
// PIN, fechas y montos.
const display = Archivo({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['wdth'],
});
const cuerpo = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-body',
});
const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

// Lo que el alumno lee en la pestaña y bajo el ícono de la app instalada. El
// nombre interno del proyecto sigue siendo «membresías»; lo que ve el usuario,
// no: su club.
export const metadata: Metadata = {
  // «club» en minúscula: no es un nombre propio. Es la misma regla de
  // mayúsculas del ecosistema — ver `.microetiqueta` en
  // `estilos-ecosistema.css`. La FORMA de este título es la que adoptaron las
  // otras tres: dónde estoy · de quién es.
  title: 'Mi club · DINAMYT',
  description: 'Tu carnet, tus asistencias y tu estado en el club.',
  manifest: '/manifest.json',
  /**
   * El escudo de DINAMYT. Son los MISMOS archivos que usa DINAMYT-LOCAL, y
   * declarados igual que allá: los tres transparentes, ninguno con recuadro.
   *
   * ── Por qué no hay icono `maskable` ──
   *
   * Un icono maskable le promete al sistema que llena el cuadro de borde a
   * borde, y a cambio se lo deja recortar a su antojo. Nuestro escudo no es
   * así —es transparente y con aire alrededor—, y declararlo maskable es lo
   * que hacía que Android lo pintara sobre un cuadro del color de fondo del
   * manifiesto (casi negro) y que la pantalla de carga saliera con un plato
   * detrás. Sin la declaración, Android usa el de 512 px tal cual: el escudo
   * recortado, en alta resolución y sin fondo. Exactamente lo que hace LOCAL.
   *
   * Lo que sí va declarado es el `apple-touch-icon`: sin él, iOS llega a
   * inventarse uno con una captura de la página.
   */
  icons: {
    icon: [
      { url: '/icon.png', type: 'image/png', sizes: '256x256' },
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      { url: '/icon-512.png', type: 'image/png', sizes: '512x512' },
    ],
    apple: [{ url: '/icon-192.png', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: 'Mi club',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  // El script anti-flash reescribe este valor si el tema guardado es claro.
  themeColor: '#0e0e15',
  width: 'device-width',
  initialScale: 1,
  // El kiosco y el carnet se usan en móvil: sin un tope de zoom, un doble
  // toque hace zoom justo mientras se escanea. Con 5 sigue siendo accesible.
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="es"
      className={`${display.variable} ${cuerpo.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Aplica el tema guardado ANTES del primer pintado: sin esto, quien
            usa modo claro ve un fogonazo oscuro en cada recarga. */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_ANTI_FLASH }} />
      </head>
      <body>
        <I18nProvider>
          <AuthProvider>
            {/* El tema y el idioma, al dia: escucha el modo claro del sistema y
                pregunta a la cuenta lo que se eligio en las otras apps. Va
                DENTRO de AuthProvider porque solo pregunta con sesion. */}
            <AplicarApariencia />
            {/* Con el mantenimiento puesto, todo esto se sustituye por el
                aviso — la barra incluida: ofrecer navegación a pantallas que
                no responden solo lleva a errores. */}
            <PorteroMantenimiento>
              {/* Y dentro, el plan del club. Va DEBAJO del mantenimiento a
                  propósito: si las dos cosas pasan a la vez, lo que importa es
                  que la aplicación está cerrada para todos, no la factura de un
                  club — y esa sí se arregla sola en cinco minutos. */}
              <PorteroPlan>
                {/* Barra global: enlaces por rol + tema e idioma. Se oculta
                    sola en /login y /kiosco. */}
                <NavBar />
                {children}
                {/* «¿Te avisamos?», una sola vez por navegador. Va en el layout
                    —y no en una pantalla— porque tiene que salir se entre por
                    donde se entre; él mismo decide cuándo callarse (en /login,
                    en el kiosco, al maestro y a quien ya lo tenga activado). Y
                    va dentro de los dos porteros: con la aplicación cerrada no
                    hay avisos que ofrecer. */}
                <PedirAvisos />
              </PorteroPlan>
            </PorteroMantenimiento>
            {/* Al pie de TODA la app, incluido el panel del alumno. */}
            <PieLegal />
            {/* Avisos flotantes de «guardado» / «no se pudo». Se pinta en un
                portal sobre el <body>, así ningún contenedor de la página
                puede recortarlo. */}
            <Toaster />
            <RegistrarServiceWorker />
          </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}

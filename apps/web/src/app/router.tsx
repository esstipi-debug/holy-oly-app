import { lazy, Suspense, type ReactNode } from "react";
import { createBrowserRouter, createHashRouter, type RouteObject } from "react-router-dom";
import { isHashRouting } from "./routerMode";
import { App } from "./App";
import { RepositoryProvider } from "../data/RepositoryProvider";
import { AuthProvider } from "../auth/AuthContext";
import { RequireAuth } from "../auth/RequireAuth";
import { RoleLanding } from "../auth/RoleLanding";
import { NotFound } from "../screens/NotFound";
import { AppError } from "../screens/AppError";
import { CoachShell } from "../screens/coach/macros/CoachShell";
import { Equipo } from "../screens/coach/Equipo";
import { AthleteShell } from "../screens/atleta/AthleteShell";
import { Loading } from "../ui/Loading";

const AuthScreen = lazy(() => import("../auth/AuthScreen").then((m) => ({ default: m.AuthScreen })));
const ForgotPasswordScreen = lazy(() => import("../auth/ForgotPasswordScreen").then((m) => ({ default: m.ForgotPasswordScreen })));
const ResetPasswordScreen = lazy(() => import("../auth/ResetPasswordScreen").then((m) => ({ default: m.ResetPasswordScreen })));
const VerifyEmailScreen = lazy(() => import("../auth/VerifyEmailScreen").then((m) => ({ default: m.VerifyEmailScreen })));
const GoogleCompleteScreen = lazy(() => import("../auth/GoogleCompleteScreen").then((m) => ({ default: m.GoogleCompleteScreen })));
const PrivacidadPage = lazy(() => import("../screens/legal/LegalPages").then((m) => ({ default: m.PrivacidadPage })));
const TerminosPage = lazy(() => import("../screens/legal/LegalPages").then((m) => ({ default: m.TerminosPage })));
const SuscripcionScreen = lazy(() => import("../screens/coach/SuscripcionScreen").then((m) => ({ default: m.SuscripcionScreen })));
const Drilldown = lazy(() => import("../screens/coach/Drilldown").then((m) => ({ default: m.Drilldown })));
const InvitacionesScreen = lazy(() => import("../screens/coach/InvitacionesScreen").then((m) => ({ default: m.InvitacionesScreen })));
const MacroCatalog = lazy(() => import("../screens/coach/macros/MacroCatalog").then((m) => ({ default: m.MacroCatalog })));
const MacroDetail = lazy(() => import("../screens/coach/macros/MacroDetail").then((m) => ({ default: m.MacroDetail })));
const CuentaCoach = lazy(() => import("../screens/coach/macros/CuentaCoach").then((m) => ({ default: m.CuentaCoach })));
const CompetitionsList = lazy(() => import("../screens/coach/competitions/CompetitionsList").then((m) => ({ default: m.CompetitionsList })));
const CompetitionDetail = lazy(() => import("../screens/coach/competitions/CompetitionDetail").then((m) => ({ default: m.CompetitionDetail })));
const HomeScreen = lazy(() => import("../screens/atleta/HomeScreen").then((m) => ({ default: m.HomeScreen })));
const ProgresoScreen = lazy(() => import("../screens/atleta/ProgresoScreen").then((m) => ({ default: m.ProgresoScreen })));
const CuentaMin = lazy(() => import("../screens/atleta/CuentaMin").then((m) => ({ default: m.CuentaMin })));
const EntrenoScreen = lazy(() => import("../screens/atleta/EntrenoScreen").then((m) => ({ default: m.EntrenoScreen })));
const VictoriaScreen = lazy(() => import("../screens/atleta/entreno/VictoriaScreen").then((m) => ({ default: m.VictoriaScreen })));

const withSuspense = (node: ReactNode) => (
  <Suspense fallback={<Loading style={{ padding: 24, fontFamily: "var(--mono)" }} />}>
    {node}
  </Suspense>
);

const routes: RouteObject[] = [
  {
    path: "/",
    // W5/D7: errores de render/loader caen en una pantalla del DS en español, no en la de RRD en inglés.
    errorElement: <AppError />,
    element: (
      <AuthProvider>
        <RepositoryProvider>
          <App />
        </RepositoryProvider>
      </AuthProvider>
    ),
    children: [
      { index: true, element: <RoleLanding /> }, // redirects by role (or to /login)
      { path: "login", element: withSuspense(<AuthScreen />) },
      { path: "login/forgot", element: withSuspense(<ForgotPasswordScreen />) },
      { path: "login/reset", element: withSuspense(<ResetPasswordScreen />) },
      { path: "login/verify", element: withSuspense(<VerifyEmailScreen />) },
      { path: "login/google-complete", element: withSuspense(<GoogleCompleteScreen />) },
      { path: "privacidad", element: withSuspense(<PrivacidadPage />) },
      { path: "terminos", element: withSuspense(<TerminosPage />) },
      {
        path: "coach",
        element: <RequireAuth role="coach"><CoachShell /></RequireAuth>,
        children: [
          { index: true, element: <Equipo /> },
          { path: "macros", element: withSuspense(<MacroCatalog />) },
          { path: "macros/:id", element: withSuspense(<MacroDetail />) },
          { path: "a/:id", element: withSuspense(<Drilldown />) },
          { path: "competencias", element: withSuspense(<CompetitionsList />) },
          { path: "competencias/:id", element: withSuspense(<CompetitionDetail />) },
          { path: "invitaciones", element: withSuspense(<InvitacionesScreen />) },
          { path: "cuenta", element: withSuspense(<CuentaCoach />) },
          { path: "suscripcion", element: withSuspense(<SuscripcionScreen />) },
        ],
      },
      {
        path: "atleta",
        element: <RequireAuth role="atleta"><AthleteShell /></RequireAuth>,
        children: [
          { index: true, element: withSuspense(<HomeScreen />) },
          { path: "progreso", element: withSuspense(<ProgresoScreen />) },
          { path: "cuenta", element: withSuspense(<CuentaMin />) },
          { path: "entreno/:week/:idx", element: withSuspense(<EntrenoScreen />) },
          { path: "entreno/:week/:idx/victoria", element: withSuspense(<VictoriaScreen />) },
        ],
      },
      // dev-only component showcase — lazy import so it's excluded from the production bundle entirely
      ...(import.meta.env.DEV
        ? [{ path: "gallery", lazy: async () => ({ Component: (await import("../ui/Gallery")).Gallery }) }]
        : []),
      // W5/D7: catch-all 404 — SIEMPRE el último child de la raíz.
      { path: "*", element: <NotFound /> },
    ],
  },
];

// History routing by default (clean URLs). The single-file `file://` demo build flips to hash
// routing via VITE_HASH_ROUTER — see routerMode.ts. Explicit annotation avoids TS2742; the union
// covers both factories honestly (identical RemixRouter today, defensive if RRD ever diverges).
export const router: ReturnType<typeof createBrowserRouter> | ReturnType<typeof createHashRouter> =
  isHashRouting() ? createHashRouter(routes) : createBrowserRouter(routes);

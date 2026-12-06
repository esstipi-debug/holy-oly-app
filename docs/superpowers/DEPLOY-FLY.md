# Deploy — Holy Oly en Fly.io (runbook)

Configuración lista para desplegar el servicio único (**Fastify API + React SPA** en [`fly.toml`](../../fly.toml) usando [`Dockerfile`](../../Dockerfile)) + **Postgres administrado** en Fly.io, en modo portafolio/demo (`BILLING_PROVIDER=disabled`, `DEMO_LOGIN_ENABLED=true`).

## 1. Login y creación de la app + Postgres

Instalá `flyctl` si todavía no lo tenés y logueate:

```bash
fly auth login
```

Creá la app (si el nombre `holy-oly-app` ya está tomado globalmente en Fly, elegí otro nombre y actualizá `app = "..."` en [`fly.toml`](../../fly.toml)):

```bash
fly apps create holy-oly-app
```

Creá y adjuntá la base de datos PostgreSQL (inyecta `DATABASE_URL` automáticamente):

```bash
fly postgres create --name holy-oly-db --region iad --initial-cluster-size 1 --vm-size shared-cpu-1x --volume-size 1
fly postgres attach holy-oly-db --app holy-oly-app
```

## 2. Configurar secrets obligatorios en Fly

Generá una clave estable de 32 bytes (64 hex) para cifrar los campos del ciclo menstrual at-rest y configurá `APP_ORIGIN` con la URL pública de tu app en Fly:

```bash
CYCLE_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
fly secrets set --app holy-oly-app \
  CYCLE_ENCRYPTION_KEY="$CYCLE_KEY" \
  APP_ORIGIN="https://holy-oly-app.fly.dev"
```

## 3. Primer deploy y verificación

```bash
fly deploy --remote-only
curl -fsS https://holy-oly-app.fly.dev/health
```

Debe responder `{"ok":true}`. Las migraciones de Prisma (`start:prod`) se aplican automáticamente al arrancar el contenedor.

## 4. Sembrar datos demo (una sola vez, sobre la DB vacía)

En producción (`NODE_ENV=production`), el seed destructivo requiere `ALLOW_DEMO_SEED=true` y las **12 variables `SEED_*`** explícitas exigidas por [`apps/api/prisma/seed-guard.ts`](../../apps/api/prisma/seed-guard.ts) (sin usar los defaults de dev):

```bash
fly ssh console --app holy-oly-app -C 'sh -c "ALLOW_DEMO_SEED=true \
  SEED_COACH_EMAIL=coach@tu-dominio.com \
  SEED_COACH_PASSWORD=<password-fuerte-1> \
  SEED_INVITE_CODE=<codigo-12-chars-1> \
  SEED_ATLETA_EMAIL=atleta@tu-dominio.com \
  SEED_ATLETA_PASSWORD=<password-fuerte-2> \
  SEED_MARA_EMAIL=mara@tu-dominio.com \
  SEED_MARA_PASSWORD=<password-fuerte-3> \
  SEED_KEVIN_EMAIL=kevin@tu-dominio.com \
  SEED_KEVIN_PASSWORD=<password-fuerte-4> \
  SEED_COACH2_EMAIL=coach2@tu-dominio.com \
  SEED_COACH2_PASSWORD=<password-fuerte-5> \
  SEED_COACH2_INVITE=<codigo-12-chars-2> \
  pnpm --filter @holy-oly/api db:seed"'
```

Para que los botones de demo en 1 clic (`/auth/demo?as=coach` y `/auth/demo?as=atleta`) usen esos mismos correos sembrados en producción, seteá además:

```bash
fly secrets set --app holy-oly-app \
  DEMO_COACH_EMAIL="coach@tu-dominio.com" \
  DEMO_ATLETA_EMAIL="kevin@tu-dominio.com"
```

> **Nota:** nunca reutilices los defaults `holyoly-demo` en producción. Si más adelante querés habilitar cobros reales, configurá `BILLING_PROVIDER=mercadopago`, `BILLING_ENFORCE=true` y los secrets de MercadoPago (ver [`HANDOFF-2026-06-12-go-live-config.md`](HANDOFF-2026-06-12-go-live-config.md)).

## 5. Conectar GitHub Actions y la Landing de GitHub Pages

1. Generá un deploy token de Fly y guardalo en GitHub Secrets para habilitar [`.github/workflows/fly-deploy.yml`](../../.github/workflows/fly-deploy.yml):

```bash
fly tokens create deploy -x 999999h --app holy-oly-app | gh secret set FLY_API_TOKEN -R esstipi-debug/holy-oly-app
```

2. Apuntá los CTAs y el formulario de leads de la Landing en GitHub Pages hacia tu app en Fly.io y re-ejecutá el workflow de Pages:

```bash
gh variable set FLY_APP_URL -R esstipi-debug/holy-oly-app --body "https://holy-oly-app.fly.dev"
gh workflow run pages.yml -R esstipi-debug/holy-oly-app --ref main
```

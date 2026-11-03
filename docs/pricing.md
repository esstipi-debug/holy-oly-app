# Precios coach — Holy Oly (Chile)

Referencia de producto para suscripciones B2B. **Los atletas no pagan**; sólo el coach necesita plan activo para editar programas.

> Valores en **CLP, precios finales con IVA (19%) incluido** (precio cerrado: el coach paga exactamente eso, y es el monto que se carga en Mercado Pago). Períodos: **mensual** o **semestral** = 5× mensual, cobrado cada 6 meses → **"1 mes gratis"** (pagás 5 de cada 6 meses → ahorro 16,7%). Fuente de verdad en código: `packages/core/src/billing/plans.ts` (`COACH_PLANS` + `MULTISEDE`); si cambian los precios allá, actualizar esta tabla y re-correr `mp-setup-plans.ts` (ver [Mercado Pago](#mercado-pago-go-live)).

## Tabla de precios

| Plan (`planId`) | Atletas | Coaches | Mensual | Semestral (cada 6 meses) | Ahorro por semestre | Costo/atleta/mes (al tope, mensual) |
|-----------------|---------|---------|---------|--------------------------|---------------------|-------------------------------------|
| `coach` Coach | 1–15 | 1 | $39.900 | $199.500 (≈ $33.250/mes) | $39.900 | ~$2.660 |
| `pro` Pro | 16–40 | hasta 2 | $79.900 | $399.500 (≈ $66.583/mes) | $79.900 | ~$1.998 |
| `elite` Elite | 41–80 | hasta 3 | $139.900 | $699.500 (≈ $116.583/mes) | $139.900 | ~$1.749 |
| `box` Box/Club | 81–250 | ilimitados | $259.900 | $1.299.500 (≈ $216.583/mes) | $259.900 | ~$1.040 |
| Multi-sede | 250+ | ilimitados | Personalizado (desde $399.900) | Personalizado | — | según volumen |

Multi-sede es **contacto** (no self-serve): card "Contáctanos" en la UI, no pasa por checkout.

Según el código, el semestral de Pro/Elite/Box supera el tope de cobro de Mercado Pago, así que se coordina **por interno** (PayPal o transferencia) en vez de checkout MP. Ver [Mercado Pago](#mercado-pago-go-live).

### Por qué estos cortes (15 / 40 / 80 / 250)
- **15 (Coach→Pro):** macrociclos 1:1 son alta dedicación; un coach individualiza ~15 antes de necesitar plantillas. Tramo de entrada generoso (vs 5 de TrueCoach/Everfit) para el coach part-time chileno.
- **40 (Pro→Elite):** el "libro completo" de un full-time con plantillas; extiende el estándar de 20 y evita el salto castigador 20→50 de TrueCoach.
- **80 (Elite→Box):** deja de ser "para un coach" → "para un equipo" (coaches asistentes + dashboard multi-coach). Coincide con 50–100 de TrainHeroic/TeamBuildr.
- **250 (Box→Multi-sede):** tope de BoxMagic Silver; techo de un box grande de una sede en Chile.

### Box/Club (instalaciones)
Coaches ilimitados + dashboard multi-coach con **roster compartido** (diferenciador vs Volt/TrainHeroic que cobran por coach asistente). Onboarding asistido + soporte prioritario. Add-ons: marca blanca/app con logo, pago local (Webpay/MACH/Khipu). $259.900 (IVA incl.) ≈ $1.300/atleta a 200 (≈ $1.040 al tope de 250).

## Posicionamiento (resumen)
- **vs Volt:** Volt ~$736.000/año por ~20 atletas + cargos por atleta; Holy Oly **Pro** cubre 40 por $799.000/año en semestral (2 × $399.500, IVA incl.) → ~$20.000 vs ~$36.800 por atleta/año (~46% menos, comparando nuestro precio con IVA contra el de lista de Volt), en español, pasarelas locales, foco halterofilia.
- **vs TrueCoach/TrainHeroic:** TrueCoach US$57,99/mes por 20 (~US$2,90/atleta); Pro da 40 por $79.900/mes IVA incl. (~$2.000/atleta), sin comisión 5% por transacción.
- **vs BoxMagic/CrossHero:** misma banda CLP, pero con **periodización real** que esas (gestión) no tienen. Mensaje: *"funcionalidad internacional a precio chileno, en tu idioma."*

## Recomendaciones (estrategia)
- **Semestral = opción por defecto** en la página de precios, etiqueta "Semestral · 1 mes gratis" (✅ ya en `SuscripcionScreen`, que abre en semestral; `POST /billing/checkout` también usa semestral por defecto). **No** empujar el semestral en el registro; ofrecerlo **día 60–90** cuando el coach ya vio valor (la investigación medía, para planes **anuales**, +50–60% ingreso/usuario y −3–5× rotación; no hay cifra equivalente para el semestral). *(El nudge día-60 es pendiente de implementar.)*
- **Promo de lanzamiento:** descuento del semestral a **20%** (vs 16,7% estándar) los primeros 6 meses para fundadores (precio grandfathered) → caja temprana + prueba social. *(Pendiente.)*
- **Banda plana, todas las funciones en cada nivel**; la única variable es el nº de atletas (✅ así está modelado).
- **Upgrade automático prorrateado** al superar el tope. *(Pendiente.)*
- **Add-on marca blanca** para Box/Club. *(Pendiente.)*

### Umbrales que cambiarían esto
*(Escritos con la grilla anterior, más barata; conviene revisarlos con los precios actuales.)*
- Si los coaches cobran <$30.000/atleta/mes → bajar Coach ~25% (≈ $29.900) y cortes 10/25/60.
- Si rotación mensual >6–8% → descuento semestral 20–25% permanente.
- Si >40% de ventas son boxes → invertir foco a Box/Club, precio por sede.

## Mercado Pago (go-live)
- Producto: [Suscripciones](https://www.mercadopago.cl/developers/es/docs/subscriptions/overview) (`preapproval_plan` + `preapproval`), **CLP**.
- Comisión: 3,19% al instante · 2,89% a 10 días (+IVA sobre comisión).
- Webhook: `x-signature` con `MERCADOPAGO_WEBHOOK_SECRET` (`apps/api/src/billing/mercadopago.ts`).
- **Un `preapproval_plan` por tier × período** (`monthly` | `semiannual` → 8 planes). Cada id va en `MERCADOPAGO_PLAN_<TIER>_<PERÍODO>`, el nombre que arma `mercadoPagoPlanEnvKey()` en `plans.ts` (los mismos de `apps/api/.env.example`):

```env
BILLING_PROVIDER="mercadopago"
MERCADOPAGO_ACCESS_TOKEN=""
MERCADOPAGO_WEBHOOK_SECRET=""
# Obligatorios en prod: sin ellos el guard (assertBillingProdConfig) no deja arrancar la API
MERCADOPAGO_PLAN_COACH_MONTHLY=""
MERCADOPAGO_PLAN_COACH_SEMIANNUAL=""
# Opcionales: sin id, ese tier × período se ofrece como "Coordinar pago por interno" en vez de checkout MP
MERCADOPAGO_PLAN_PRO_MONTHLY=""
MERCADOPAGO_PLAN_PRO_SEMIANNUAL=""
MERCADOPAGO_PLAN_ELITE_MONTHLY=""
MERCADOPAGO_PLAN_ELITE_SEMIANNUAL=""
MERCADOPAGO_PLAN_BOX_MONTHLY=""
MERCADOPAGO_PLAN_BOX_SEMIANNUAL=""
```
- `GET /billing/plans` devuelve por plan los períodos con checkout MP (`mpCheckoutPeriods`) = los que tienen id seteado. El código asume un tope de cobro de MP de $350K (`apps/api/src/billing/routes.ts`), por eso el semestral de Pro/Elite/Box ($399.500 / $699.500 / $1.299.500) se muestra como "por interno", pero **sólo si su id no está seteado**: con id, la UI ofrece checkout MP igual.

**Crear los 8 planes automáticamente** (lee la grilla de `plans.ts` e imprime las líneas `MERCADOPAGO_PLAN_*`):
```bash
# previsualizar los montos (no llama a MP, no necesita token):
pnpm --filter @holy-oly/api exec tsx scripts/mp-setup-plans.ts --dry-run
# crear de verdad (sandbox o prod según el token) e imprimir los ids para el env:
MERCADOPAGO_ACCESS_TOKEN=APP_USR-... APP_ORIGIN=https://tu-dominio pnpm --filter @holy-oly/api exec tsx scripts/mp-setup-plans.ts
```
- `--dry-run` imprime una línea por tier × período, p. ej. `# MERCADOPAGO_PLAN_COACH_SEMIANNUAL → Coach/semiannual $199.500 (IVA incl., months)`.
- Con token imprime `MERCADOPAGO_PLAN_COACH_SEMIANNUAL="<id>"   # Coach/semiannual $199.500 (IVA incl., months)` → pegar en el env del API. Si MP rechaza un plan, imprime `# FAIL <tier>/<período>: …` y sigue con el resto.

> El monto que se carga en MP es el **precio final de `plans.ts` tal cual** (`planPriceClp()`, IVA ya incluido; no se le suma nada). Mensual → cobro cada 1 mes; semestral → cada 6 meses. En dev, `BILLING_PROVIDER=mock` (checkout demo sin MP).

## Caveats (de la investigación)
- Precios de competidores provienen en parte de blogs/agregadores (las páginas oficiales ocultan precios) → indicativos, sujetos a cambio.
- Volt: piso US$800/año confirmado (GetApp); tabla completa de tiers de baja autoridad (aijourney.so), no verificada en Capterra/SoftwareAdvice.
- TrainHeroic tier de 5: fuentes en conflicto (US$30 vs US$49); cortes 20/50/100 sí consistentes.
- TAM Chile: sin cifra pública exacta; ~cientos de cuentas (boxes CrossFit + clubes Fechipe + coaches independientes), no miles. USD→CLP fluctúa.

# Solana Sentinel AI — Agente Autónomo de Tesorería y Auditoría On-Chain

Agente de Inteligencia Artificial aplicada sobre **Solana Devnet** que traduce instrucciones en lenguaje natural mediante **Function Calling / Tool Use** hacia operaciones verificables en un contrato inteligente escrito en **Anchor (Rust)**, incorporando políticas de seguridad (**Guardrails**) directamente a nivel de Smart Contract.

---

## Arquitectura del Sistema

```text
┌──────────────────────────────┐      ┌──────────────────────────────────────────┐
│  Interfaz Conversacional AI  │      │     Motor de Planificación (Tool Use)    │
│  • Prompts en lenguaje natural│─────▶│  • Gemini 2.5 Function Calling           │
│  • Telemetría PDA en vivo    │      │  • Sentinel NLU Engine (Fallback local)  │
└──────────────┬───────────────┘      └────────────────────┬─────────────────────┘
               │                                           │
               ▼                                           ▼
┌──────────────────────────────┐      ┌──────────────────────────────────────────┐
│   Cliente Anchor / Web3.js   │─────▶│       Smart Contract Anchor (Devnet)     │
│  • Serialización binaria PDA │      │  Program ID: A7wFU7zz6HhcHj21nH2YDq8...  │
│  • Firma con Wallet Adapter  │      │  • PDA ['boveda', autoridad_pubkey]      │
└──────────────────────────────┘      │  • Guardrail: limite_por_tx en lamports  │
                                      └──────────────────────────────────────────┘
```

---

## Despliegue Verificado en Solana Devnet

| Componente | Dirección / Identificador | Explorador |
| :--- | :--- | :--- |
| **Smart Contract (Anchor)** | `A7wFU7zz6HhcHj21nH2YDq8Qoa5ikJLvKb2yT3EyZh6f` | [Ver en Orb Explorer](https://orb.helius.dev/address/A7wFU7zz6HhcHj21nH2YDq8Qoa5ikJLvKb2yT3EyZh6f?cluster=devnet) |
| **Semilla PDA de Bóveda** | `['boveda', autoridad_pubkey]` | Derivación determinística por usuario |

---

## Herramientas (Tools) Disponibles en el Agente

1. **`inicializar_boveda`:** Despliega una cuenta PDA asociada a la wallet del usuario fijando un límite máximo de gasto por transacción (`limite_por_tx`).
2. **`ejecutar_pago`:** Invoca la instrucción `ejecutar_pago_agente` del contrato Anchor validando que el monto no supere el guardrail on-chain y registrando la nota de auditoría en la blockchain.
3. **`actualizar_limite`:** Modifica dinámicamente el umbral máximo permitido por operación en el Smart Contract.
4. **`consultar_boveda`:** Deserializa el estado on-chain de la cuenta PDA (límite activo, total enviado, número de operaciones y última nota).
5. **`auditar_cuenta`:** Inspecciona cualquier dirección Base58 en Devnet para determinar su saldo, propietario (`owner`), si corresponde a un contrato ejecutable y su actividad reciente.
6. **`consultar_saldo`:** Consulta el balance en SOL en tiempo real.

---

## Stack Tecnológico

* **Smart Contract:** Rust, Anchor Framework (`solana-playground` / Devnet).
* **Frontend:** React 18, TypeScript, Vite.
* **SDKs Web3:** `@solana/web3.js`, `@solana/wallet-adapter-react`, `@solana/wallet-adapter-solflare`, `@solana/wallet-adapter-phantom`.
* **Motor IA:** Google Gemini 2.5 Flash (Function Calling) + Sentinel NLU Engine (procesamiento local determinístico).

---

## Instalación y Ejecución Local

1. **Clonar el repositorio:**
   ```bash
   git clone [https://github.com/AdanLopezz/solana-sentinel-agent.git](https://github.com/AdanLopezz/solana-sentinel-agent.git)
   cd solana-sentinel-agent
   ```

2. **Instalar dependencias:**
   ```bash
   npm install --ignore-scripts
   ```

3. **Configurar variables de entorno (`.env`):**
   ```env
   VITE_RPC_URL=[https://api.devnet.solana.com](https://api.devnet.solana.com)
   VITE_PROGRAM_ID=A7wFU7zz6HhcHj21nH2YDq8Qoa5ikJLvKb2yT3EyZh6f
   VITE_GEMINI_API_KEY=
   ```
   *(Si `VITE_GEMINI_API_KEY` se deja vacío, el agente opera de forma autónoma con `Sentinel NLU Engine`; al proporcionar una API key de Gemini, activa `gemini-2.5-flash` con Function Calling).*

4. **Ejecutar en desarrollo:**
   ```bash
   npm run dev
   ```

---

## Estructura del Proyecto

```text
├── src/
│   ├── agent/
│   │   ├── aiPlanner.ts         # Planificador de intenciones y Function Calling
│   │   └── anchorSentinel.ts    # Serialización binaria PDA y transacciones Anchor
│   ├── App.tsx                  # Interfaz conversacional y telemetría on-chain
│   ├── App.css                  # Estilos del panel de control y chat
│   └── main.tsx                 # Configuración de Wallet Adapter y RPC Devnet
├── .env                         # Variables de entorno y Program ID
└── package.json                 # Dependencias y scripts de Vite
```

---

## Autor

**Adán López** ([@AdanLopezz](https://github.com/AdanLopezz))  
Estudiante de Ingeniería en Sistemas Computacionales — TESVB

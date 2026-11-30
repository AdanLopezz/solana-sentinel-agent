export type AccionAgente =
  | { tool: 'consultar_saldo'; args: { address?: string } }
  | { tool: 'consultar_boveda'; args: Record<string, never> }
  | { tool: 'inicializar_boveda'; args: { limiteSol: number } }
  | { tool: 'actualizar_limite'; args: { nuevoLimiteSol: number } }
  | { tool: 'ejecutar_pago'; args: { destinatario: string; montoSol: number; nota: string } }
  | { tool: 'auditar_cuenta'; args: { address: string } }
  | { tool: 'respuesta_directa'; args: { mensaje: string } };

const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'consultar_saldo',
        description: 'Consulta el saldo en SOL de la wallet conectada o de una dirección pública de Solana.',
        parameters: {
          type: 'OBJECT',
          properties: {
            address: { type: 'STRING', description: 'Dirección Base58 opcional' },
          },
        },
      },
      {
        name: 'consultar_boveda',
        description: 'Lee el estado on-chain de la Bóveda PDA del agente (límite por transacción, operaciones y total enviado).',
        parameters: { type: 'OBJECT', properties: {} },
      },
      {
        name: 'inicializar_boveda',
        description: 'Inicializa la bóveda de seguridad on-chain del agente con un límite máximo en SOL por transacción.',
        parameters: {
          type: 'OBJECT',
          properties: {
            limiteSol: { type: 'NUMBER', description: 'Límite máximo permitido en SOL (ej. 0.5)' },
          },
          required: ['limiteSol'],
        },
      },
      {
        name: 'actualizar_limite',
        description: 'Modifica el límite máximo de seguridad en SOL permitido por operación en la bóveda.',
        parameters: {
          type: 'OBJECT',
          properties: {
            nuevoLimiteSol: { type: 'NUMBER', description: 'Nuevo límite en SOL' },
          },
          required: ['nuevoLimiteSol'],
        },
      },
      {
        name: 'ejecutar_pago',
        description: 'Ejecuta una transferencia de SOL auditada a través del contrato inteligente validando el límite de seguridad.',
        parameters: {
          type: 'OBJECT',
          properties: {
            destinatario: { type: 'STRING', description: 'Dirección Base58 del destinatario' },
            montoSol: { type: 'NUMBER', description: 'Cantidad de SOL a transferir' },
            nota: { type: 'STRING', description: 'Concepto o motivo del pago (máx 60 chars)' },
          },
          required: ['destinatario', 'montoSol'],
        },
      },
      {
        name: 'auditar_cuenta',
        description: 'Inspecciona una dirección de Solana Devnet: saldo, si es ejecutable (Smart Contract), propietario y últimas transacciones.',
        parameters: {
          type: 'OBJECT',
          properties: {
            address: { type: 'STRING', description: 'Dirección Base58 a auditar' },
          },
          required: ['address'],
        },
      },
    ],
  },
];

function parsearIntencionLocal(prompt: string): AccionAgente {
  const texto = prompt.trim();
  const lower = texto.toLowerCase();
  const base58Match = texto.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
  const numMatch = texto.match(/(\d+(?:\.\d+)?)/);

  if (lower.includes('inicializa') || lower.includes('crear boveda') || lower.includes('crear bóveda')) {
    const limiteSol = numMatch ? parseFloat(numMatch[1]) : 0.5;
    return { tool: 'inicializar_boveda', args: { limiteSol } };
  }

  if (lower.includes('limite') || lower.includes('límite')) {
    if (numMatch) {
      return { tool: 'actualizar_limite', args: { nuevoLimiteSol: parseFloat(numMatch[1]) } };
    }
    return { tool: 'consultar_boveda', args: {} };
  }

  if (
    (lower.includes('envia') ||
      lower.includes('envía') ||
      lower.includes('transfiere') ||
      lower.includes('paga') ||
      lower.includes('pago')) &&
    base58Match &&
    numMatch
  ) {
    const conceptoMatch = texto.match(/(?:por|concepto|nota)\s+(.+)$/i);
    return {
      tool: 'ejecutar_pago',
      args: {
        destinatario: base58Match[0],
        montoSol: parseFloat(numMatch[1]),
        nota: conceptoMatch ? conceptoMatch[1].slice(0, 60) : 'Transferencia autorizada por Sentinel AI',
      },
    };
  }

  if (lower.includes('audita') || lower.includes('inspecciona') || lower.includes('analiza')) {
    if (base58Match) {
      return { tool: 'auditar_cuenta', args: { address: base58Match[0] } };
    }
  }

  if (lower.includes('boveda') || lower.includes('bóveda') || lower.includes('estado') || lower.includes('historial')) {
    return { tool: 'consultar_boveda', args: {} };
  }

  if (lower.includes('saldo') || lower.includes('balance') || lower.includes('cuanto tengo') || lower.includes('cuánto tengo')) {
    return { tool: 'consultar_saldo', args: { address: base58Match?.[0] } };
  }

  return {
    tool: 'respuesta_directa',
    args: {
      mensaje:
        'Soy **Solana Sentinel AI**. Puedo ejecutar acciones on-chain por ti:\n' +
        '• *"Consulta mi saldo y el estado de mi bóveda"*\n' +
        '• *"Inicializa mi bóveda con límite de 0.5 SOL"*\n' +
        '• *"Actualiza el límite de seguridad a 0.25 SOL"*\n' +
        '• *"Transfiere 0.05 SOL a <WALLET_BASE58> por servicio cloud"*\n' +
        '• *"Audita la cuenta <DIRECCION_BASE58>"*',
    },
  };
}

export async function planificarAccionAgente(prompt: string): Promise<{
  accion: AccionAgente;
  motor: 'Gemini 2.5 Function Calling' | 'Sentinel NLU Engine (Local)';
}> {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { accion: parsearIntencionLocal(prompt), motor: 'Sentinel NLU Engine (Local)' };
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          tools: GEMINI_TOOLS,
        }),
      }
    );

    const json = await res.json();
    const part = json?.candidates?.[0]?.content?.parts?.[0];

    if (part?.functionCall) {
      const { name, args } = part.functionCall;
      if (name === 'consultar_saldo') return { accion: { tool: 'consultar_saldo', args }, motor: 'Gemini 2.5 Function Calling' };
      if (name === 'consultar_boveda') return { accion: { tool: 'consultar_boveda', args: {} }, motor: 'Gemini 2.5 Function Calling' };
      if (name === 'inicializar_boveda') return { accion: { tool: 'inicializar_boveda', args }, motor: 'Gemini 2.5 Function Calling' };
      if (name === 'actualizar_limite') return { accion: { tool: 'actualizar_limite', args }, motor: 'Gemini 2.5 Function Calling' };
      if (name === 'ejecutar_pago') {
        return {
          accion: {
            tool: 'ejecutar_pago',
            args: {
              destinatario: args.destinatario,
              montoSol: Number(args.montoSol),
              nota: args.nota || 'Pago via Gemini Agent',
            },
          },
          motor: 'Gemini 2.5 Function Calling',
        };
      }
      if (name === 'auditar_cuenta') return { accion: { tool: 'auditar_cuenta', args }, motor: 'Gemini 2.5 Function Calling' };
    }

    if (part?.text) {
      return {
        accion: { tool: 'respuesta_directa', args: { mensaje: part.text } },
        motor: 'Gemini 2.5 Function Calling',
      };
    }
  } catch {
    // Si falla red o cuota de API, cae limpiamente al motor local
  }

  return { accion: parsearIntencionLocal(prompt), motor: 'Sentinel NLU Engine (Local)' };
}
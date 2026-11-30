import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import {
  PROGRAM_ID,
  consultarBovedaOnChain,
  construirTxActualizarLimite,
  construirTxInicializarBoveda,
  construirTxPagoAgente,
  enviarYConfirmar,
  type EstadoBoveda,
} from './agent/anchorSentinel';
import { planificarAccionAgente } from './agent/aiPlanner';

interface MensajeChat {
  id: string;
  rol: 'user' | 'agent';
  texto: string;
  toolTag?: string;
  txSig?: string;
}

export default function App() {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [saldoSol, setSaldoSol] = useState<number | null>(null);
  const [boveda, setBoveda] = useState<EstadoBoveda | null>(null);
  const [inputPrompt, setInputPrompt] = useState('');
  const [procesando, setProcesando] = useState(false);

  const [mensajes, setMensajes] = useState<MensajeChat[]>([
    {
      id: 'init',
      rol: 'agent',
      texto:
        'Hola, soy **Solana Sentinel AI**. Conecta tu wallet en Devnet y dame una instrucción en lenguaje natural para gestionar tu bóveda on-chain, ejecutar pagos con reglas de seguridad o auditar cuentas.',
      toolTag: 'Agente Listo · Devnet',
    },
  ]);

  const refrescarDatosOnChain = async () => {
    if (!wallet.publicKey) {
      setSaldoSol(null);
      setBoveda(null);
      return;
    }
    try {
      const lamports = await connection.getBalance(wallet.publicKey, 'confirmed');
      setSaldoSol(lamports / LAMPORTS_PER_SOL);
      const estado = await consultarBovedaOnChain(connection, wallet.publicKey);
      setBoveda(estado);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    refrescarDatosOnChain();
  }, [wallet.publicKey]);

  const agregarMensaje = (msg: Omit<MensajeChat, 'id'>) => {
    setMensajes((prev) => [...prev, { ...msg, id: `${Date.now()}-${Math.random()}` }]);
  };

  const ejecutarInstruccion = async (textoPrompt: string) => {
    const clean = textoPrompt.trim();
    if (!clean || procesando) return;

    agregarMensaje({ rol: 'user', texto: clean });
    setInputPrompt('');
    setProcesando(true);

    try {
      const { accion, motor } = await planificarAccionAgente(clean);

      if (accion.tool === 'respuesta_directa') {
        agregarMensaje({
          rol: 'agent',
          texto: accion.args.mensaje,
          toolTag: motor,
        });
        return;
      }

      if (accion.tool === 'auditar_cuenta') {
        const pubkey = new PublicKey(accion.args.address);
        const info = await connection.getAccountInfo(pubkey, 'confirmed');
        const bal = await connection.getBalance(pubkey, 'confirmed');
        const sigs = await connection.getSignaturesForAddress(pubkey, { limit: 3 });

        const resumen =
          `Auditoría On-Chain para \`${pubkey.toBase58()}\`:\n` +
          `• **Saldo:** ${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL\n` +
          `• **Tipo de Cuenta:** ${info?.executable ? 'Programa Ejecutable (Smart Contract)' : info ? 'Cuenta de Datos / PDA' : 'Wallet Estándar (System Account)'}\n` +
          `• **Propietario (Owner):** ${info ? info.owner.toBase58() : 'System Program'}\n` +
          `• **Actividad reciente:** ${sigs.length} transacciones recientes detectadas.`;

        agregarMensaje({
          rol: 'agent',
          texto: resumen,
          toolTag: `${motor} → tool:auditar_cuenta`,
        });
        return;
      }

      if (!wallet.publicKey || !wallet.sendTransaction) {
        agregarMensaje({
          rol: 'agent',
          texto: 'Por favor conecta tu wallet (Solflare o Phantom en Devnet) para ejecutar esta herramienta on-chain.',
          toolTag: 'Wallet Requerida',
        });
        return;
      }

      if (accion.tool === 'consultar_saldo') {
        const target = accion.args.address ? new PublicKey(accion.args.address) : wallet.publicKey;
        const bal = await connection.getBalance(target, 'confirmed');
        await refrescarDatosOnChain();
        agregarMensaje({
          rol: 'agent',
          texto: `El saldo actual de \`${target.toBase58()}\` en Solana Devnet es **${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL**.`,
          toolTag: `${motor} → tool:consultar_saldo`,
        });
        return;
      }

      if (accion.tool === 'consultar_boveda') {
        const estado = await consultarBovedaOnChain(connection, wallet.publicKey);
        setBoveda(estado);
        if (!estado) {
          agregarMensaje({
            rol: 'agent',
            texto: 'Aún no tienes una bóveda PDA inicializada. Escribe: *"Inicializa mi bóveda con límite de 0.5 SOL"*.',
            toolTag: `${motor} → tool:consultar_boveda`,
          });
        } else {
          agregarMensaje({
            rol: 'agent',
            texto:
              `Estado de tu Bóveda PDA (\`${estado.pda}\`):\n` +
              `• **Límite de seguridad por tx:** ${estado.limitePorTxSol} SOL\n` +
              `• **Total enviado:** ${estado.totalEnviadoSol} SOL\n` +
              `• **Operaciones auditadas:** ${estado.operaciones}\n` +
              `• **Última nota:** "${estado.ultimaNota}"`,
            toolTag: `${motor} → tool:consultar_boveda`,
          });
        }
        return;
      }

      if (accion.tool === 'inicializar_boveda') {
        const ix = await construirTxInicializarBoveda(wallet.publicKey, accion.args.limiteSol);
        const sig = await enviarYConfirmar(connection, wallet as any, ix);
        await refrescarDatosOnChain();
        agregarMensaje({
          rol: 'agent',
          texto: `Bóveda PDA creada en Devnet con límite máximo de **${accion.args.limiteSol} SOL** por operación.`,
          toolTag: `${motor} → tool:inicializar_boveda`,
          txSig: sig,
        });
        return;
      }

      if (accion.tool === 'actualizar_limite') {
        const ix = await construirTxActualizarLimite(wallet.publicKey, accion.args.nuevoLimiteSol);
        const sig = await enviarYConfirmar(connection, wallet as any, ix);
        await refrescarDatosOnChain();
        agregarMensaje({
          rol: 'agent',
          texto: `Política de seguridad actualizada on-chain: nuevo límite de **${accion.args.nuevoLimiteSol} SOL** por transacción.`,
          toolTag: `${motor} → tool:actualizar_limite`,
          txSig: sig,
        });
        return;
      }

      if (accion.tool === 'ejecutar_pago') {
        if (boveda && accion.args.montoSol > boveda.limitePorTxSol) {
          agregarMensaje({
            rol: 'agent',
            texto: `Operación bloqueada por guardia de seguridad: intentas enviar **${accion.args.montoSol} SOL**, pero el límite configurado en tu Smart Contract es de **${boveda.limitePorTxSol} SOL**.`,
            toolTag: `${motor} → Guardrail On-Chain`,
          });
          return;
        }

        const destPubkey = new PublicKey(accion.args.destinatario);
        const ix = await construirTxPagoAgente(
          wallet.publicKey,
          destPubkey,
          accion.args.montoSol,
          accion.args.nota
        );
        const sig = await enviarYConfirmar(connection, wallet as any, ix);
        await refrescarDatosOnChain();
        agregarMensaje({
          rol: 'agent',
          texto: `Pago de **${accion.args.montoSol} SOL** ejecutado y auditado hacia \`${destPubkey.toBase58()}\` bajo concepto *"${accion.args.nota}"*.`,
          toolTag: `${motor} → tool:ejecutar_pago`,
          txSig: sig,
        });
      }
    } catch (err: any) {
      agregarMensaje({
        rol: 'agent',
        texto: `Error al ejecutar la herramienta on-chain: ${err.message || 'Transacción rechazada'}`,
        toolTag: 'Error de Ejecución',
      });
    } finally {
      setProcesando(false);
    }
  };

  const promptsRapidos = [
    'Inicializa mi bóveda con límite de 0.5 SOL',
    'Consulta el estado de mi bóveda',
    `Audita la cuenta ${PROGRAM_ID.toBase58()}`,
    'Actualiza el límite a 0.25 SOL',
  ];

  return (
    <div className="layout">
      <header className="topbar">
        <div>
          <h1>Solana Sentinel AI</h1>
          <span className="badge">Agente Autónomo · Function Calling · Anchor Devnet</span>
        </div>
        <WalletMultiButton />
      </header>

      <div className="dashboard-grid">
        <aside className="sidebar-card">
          <h3>Telemetría On-Chain</h3>
          <div className="metric">
            <label>Program ID (Anchor)</label>
            <code>{PROGRAM_ID.toBase58().slice(0, 16)}...</code>
          </div>
          <div className="metric">
            <label>Saldo Wallet</label>
            <strong>{saldoSol !== null ? `${saldoSol.toFixed(4)} SOL` : 'Desconectada'}</strong>
          </div>
          <div className="metric">
            <label>Límite por Tx (Guardrail)</label>
            <strong>{boveda ? `${boveda.limitePorTxSol} SOL` : 'Sin bóveda'}</strong>
          </div>
          <div className="metric">
            <label>Operaciones Auditadas</label>
            <strong>{boveda ? boveda.operaciones : 0}</strong>
          </div>
          <div className="metric">
            <label>Total Enviado</label>
            <strong>{boveda ? `${boveda.totalEnviadoSol} SOL` : '0 SOL'}</strong>
          </div>
          <button
            type="button"
            className="btn-refresh"
            onClick={refrescarDatosOnChain}
            disabled={!wallet.connected}
          >
            Sincronizar PDA
          </button>
        </aside>

        <main className="chat-card">
          <div className="chips-row">
            {promptsRapidos.map((p) => (
              <button
                key={p}
                type="button"
                className="chip"
                onClick={() => ejecutarInstruccion(p)}
                disabled={procesando}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="messages-area">
            {mensajes.map((m) => (
              <div key={m.id} className={`msg ${m.rol === 'user' ? 'msg-user' : 'msg-agent'}`}>
                {m.toolTag && <span className="tool-tag">{m.toolTag}</span>}
                <p style={{ whiteSpace: 'pre-line' }}>{m.texto}</p>
                {m.txSig && (
                  <a
                    href={`https://orb.helius.dev/tx/${m.txSig}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    className="tx-link"
                  >
                    Ver firma en Orb Explorer (Devnet) →
                  </a>
                )}
              </div>
            ))}
          </div>

          <form
            className="input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              ejecutarInstruccion(inputPrompt);
            }}
          >
            <input
              type="text"
              placeholder='Ej. "Transfiere 0.05 SOL a 7XmE6H2QVRnnjYdFCGuVm5Ge6uwQinwykWUM5CRw1pRP por servidor"'
              value={inputPrompt}
              onChange={(e) => setInputPrompt(e.target.value)}
              disabled={procesando}
            />
            <button type="submit" disabled={procesando || !inputPrompt.trim()}>
              {procesando ? 'Ejecutando...' : 'Enviar'}
            </button>
          </form>
        </main>
      </div>
    </div>
  );
}
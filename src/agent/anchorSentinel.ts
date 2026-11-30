import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';

export const PROGRAM_ID = new PublicKey(
  import.meta.env.VITE_PROGRAM_ID || 'A7wFU7zz6H2YDq8Qoa5ikJLvKb2yT3EyZh6f'
);

export interface EstadoBoveda {
  pda: string;
  autoridad: string;
  limitePorTxSol: number;
  totalEnviadoSol: number;
  operaciones: number;
  ultimaNota: string;
}

export function obtenerBovedaPda(autoridad: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [new TextEncoder().encode('boveda'), autoridad.toBytes()],
    PROGRAM_ID
  );
  return pda;
}

async function getDiscriminator(name: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(`global:${name}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(hash).slice(0, 8);
}

export async function consultarBovedaOnChain(
  connection: Connection,
  autoridad: PublicKey
): Promise<EstadoBoveda | null> {
  const pda = obtenerBovedaPda(autoridad);
  const info = await connection.getAccountInfo(pda, 'confirmed');
  if (!info) return null;

  const data = info.data;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  // 8 bytes discriminador + 32 bytes pubkey = offset 40
  const limiteLamports = Number(view.getBigUint64(40, true));
  const totalEnviadoLamports = Number(view.getBigUint64(48, true));
  const operaciones = Number(view.getBigUint64(56, true));
  const strLen = view.getUint32(64, true);
  const ultimaNota = new TextDecoder().decode(data.slice(68, 68 + strLen));

  return {
    pda: pda.toBase58(),
    autoridad: autoridad.toBase58(),
    limitePorTxSol: limiteLamports / LAMPORTS_PER_SOL,
    totalEnviadoSol: totalEnviadoLamports / LAMPORTS_PER_SOL,
    operaciones,
    ultimaNota,
  };
}

export async function construirTxInicializarBoveda(
  autoridad: PublicKey,
  limiteSol: number
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('inicializar_boveda');
  const lamports = BigInt(Math.round(limiteSol * LAMPORTS_PER_SOL));

  const data = new Uint8Array(16);
  const view = new DataView(data.buffer);
  data.set(disc, 0);
  view.setBigUint64(8, lamports, true);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: obtenerBovedaPda(autoridad), isSigner: false, isWritable: true },
      { pubkey: autoridad, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: data as any,
  });
}

export async function construirTxActualizarLimite(
  autoridad: PublicKey,
  nuevoLimiteSol: number
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('actualizar_limite');
  const lamports = BigInt(Math.round(nuevoLimiteSol * LAMPORTS_PER_SOL));

  const data = new Uint8Array(16);
  const view = new DataView(data.buffer);
  data.set(disc, 0);
  view.setBigUint64(8, lamports, true);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: obtenerBovedaPda(autoridad), isSigner: false, isWritable: true },
      { pubkey: autoridad, isSigner: true, isWritable: false },
    ],
    data: data as any,
  });
}

export async function construirTxPagoAgente(
  autoridad: PublicKey,
  destinatario: PublicKey,
  montoSol: number,
  nota: string
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('ejecutar_pago_agente');
  const lamports = BigInt(Math.round(montoSol * LAMPORTS_PER_SOL));
  const notaLimpia = nota.trim().slice(0, 60) || 'Pago ejecutado por Sentinel AI';
  const notaBytes = new TextEncoder().encode(notaLimpia);

  const data = new Uint8Array(8 + 8 + 4 + notaBytes.length);
  const view = new DataView(data.buffer);
  data.set(disc, 0);
  view.setBigUint64(8, lamports, true);
  view.setUint32(16, notaBytes.length, true);
  data.set(notaBytes, 20);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: obtenerBovedaPda(autoridad), isSigner: false, isWritable: true },
      { pubkey: autoridad, isSigner: true, isWritable: true },
      { pubkey: destinatario, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: data as any,
  });
}

export async function enviarYConfirmar(
  connection: Connection,
  wallet: { publicKey: PublicKey; sendTransaction: any },
  ix: TransactionInstruction
): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: wallet.publicKey,
    blockhash,
    lastValidBlockHeight,
  }).add(ix);

  const sig = await wallet.sendTransaction(tx, connection);
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  return sig;
}
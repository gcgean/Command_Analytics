import { prisma } from '../database/client'
import { TelegramService } from '../services/telegram'

// Checagem roda a cada 5 min: 2 seguidas evitam alarme por uma falha momentânea de rede.
const VERIFICACOES_PARA_ALERTAR = 2
const RAM_LIMITE = 90
// Só considera normalizado abaixo disso — sem a folga, servidor oscilando em 89/91% alternaria
// "gargalo"/"normalizou" a cada checagem.
const RAM_NORMAL = 85

/**
 * Disco tem dois degraus, e RAM não tem, porque os dois problemas são de natureza diferente.
 * RAM alta é um pico: sobe, incomoda, passa. Disco cheio é uma maré — sobe devagar e não desce
 * sozinho. Um aviso único em 90% seria lido numa quinta-feira movimentada e esquecido até o
 * servidor parar de gravar. Em 95% o aviso volta, e volta como crítico.
 */
const DISCO_NIVEIS = [95, 90] as const
const DISCO_NORMAL = 85

export async function initAlertasServidor(): Promise<void> {
  // Quem recebe é escolhido em cada servidor: servidor de um cliente específico interessa a quem
  // cuida dele, não a todo mundo que ligou "alertas" no próprio cadastro.
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS servidor_alerta_usuario (
      servidor_id   INT NOT NULL,
      usuario_id    INT NOT NULL,
      queda         TINYINT(1) NOT NULL DEFAULT 0,
      ram           TINYINT(1) NOT NULL DEFAULT 0,
      disco         TINYINT(1) NOT NULL DEFAULT 0,
      atualizado_em DATETIME NOT NULL DEFAULT NOW() ON UPDATE NOW(),
      PRIMARY KEY (servidor_id, usuario_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `)
  // Estado no banco, não em memória: reiniciar o backend não pode reenviar alerta já dado.
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS servidor_alerta_estado (
      servidor_id     INT PRIMARY KEY,
      falhas          INT NOT NULL DEFAULT 0,
      queda_alertada  TINYINT(1) NOT NULL DEFAULT 0,
      ram_altas       INT NOT NULL DEFAULT 0,
      ram_alertada    TINYINT(1) NOT NULL DEFAULT 0,
      disco_altas     INT NOT NULL DEFAULT 0,
      -- O degrau já avisado (0, 90 ou 95), não um sim/não: é o que permite o segundo aviso
      -- quando o disco continua subindo depois do primeiro.
      disco_nivel     INT NOT NULL DEFAULT 0,
      atualizado_em   DATETIME NOT NULL DEFAULT NOW() ON UPDATE NOW()
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `)

  // As duas tabelas já existem em produção desde antes do alerta de disco, e CREATE TABLE IF NOT
  // EXISTS não altera tabela existente.
  for (const [tabela, coluna, definicao] of [
    ['servidor_alerta_usuario', 'disco', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['servidor_alerta_estado', 'disco_altas', 'INT NOT NULL DEFAULT 0'],
    ['servidor_alerta_estado', 'disco_nivel', 'INT NOT NULL DEFAULT 0'],
  ] as const) {
    const [existe] = await prisma.$queryRawUnsafe<any[]>(
      `SELECT 1 AS x FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, tabela, coluna)
    if (!existe) {
      await prisma.$executeRawUnsafe(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${definicao}`)
    }
  }
}

export type AlertaUsuario = { usuarioId: number; queda: boolean; ram: boolean; disco: boolean }

export async function lerAlertasDoServidor(servidorId: number): Promise<AlertaUsuario[]> {
  const rows = await prisma.$queryRaw<Array<{ usuario_id: number; queda: number; ram: number; disco: number }>>`
    SELECT usuario_id, queda, ram, COALESCE(disco, 0) AS disco
      FROM servidor_alerta_usuario WHERE servidor_id = ${servidorId}
  `
  return rows.map((r) => ({
    usuarioId: Number(r.usuario_id),
    queda: Number(r.queda) === 1,
    ram: Number(r.ram) === 1,
    disco: Number(r.disco) === 1,
  }))
}

/** Substitui a lista inteira do servidor — quem não vier marcado deixa de receber. */
export async function salvarAlertasDoServidor(servidorId: number, lista: AlertaUsuario[]): Promise<void> {
  const marcados = lista.filter((l) => l.queda || l.ram || l.disco)
  await prisma.$transaction([
    prisma.$executeRaw`DELETE FROM servidor_alerta_usuario WHERE servidor_id = ${servidorId}`,
    ...marcados.map(
      (l) => prisma.$executeRaw`
        INSERT INTO servidor_alerta_usuario (servidor_id, usuario_id, queda, ram, disco)
        VALUES (${servidorId}, ${l.usuarioId}, ${l.queda ? 1 : 0}, ${l.ram ? 1 : 0}, ${l.disco ? 1 : 0})
      `,
    ),
  ])
}

type TipoAlerta = 'queda' | 'ram' | 'disco'

/** A coluna que marca quem recebe cada tipo. Escrita assim para não interpolar texto livre. */
const COLUNA_DO_TIPO: Record<TipoAlerta, string> = {
  queda: 'queda', ram: 'ram', disco: 'disco',
}

/**
 * Devolve false quando havia destinatários e nenhum recebeu — aí o alerta NÃO é marcado como
 * dado, e a próxima verificação tenta de novo. O relay do Telegram cai de vez em quando
 * (timeout 12002), e marcar como enviado nesse caso perdia o aviso de um servidor fora do ar.
 */
async function enviar(servidorId: number, tipo: TipoAlerta, mensagem: string): Promise<boolean> {
  const destinatarios = await prisma.$queryRawUnsafe<Array<{ id: number; idTelegram: string }>>(
    `SELECT u.COD_USU AS id, u.ID_TELEGRAM AS idTelegram
       FROM servidor_alerta_usuario a
       JOIN usuario u ON u.COD_USU = a.usuario_id
      WHERE a.servidor_id = ? AND a.${COLUNA_DO_TIPO[tipo]} = 1
        AND COALESCE(u.ATIVO, 'S') = 'S'
        AND COALESCE(u.ID_TELEGRAM, '') <> ''`,
    servidorId,
  )
  let algumEntregue = false
  for (const d of destinatarios) {
    const envio = await TelegramService.enviar({ userId: String(d.idTelegram), mensagem })
    if (envio.success) algumEntregue = true
    else console.warn(`⚠ Alerta de servidor não enviado pro usuário ${d.id}:`, envio.error)
  }
  return destinatarios.length === 0 || algumEntregue
}

/**
 * Chamado a cada checagem de servidor. Mantém contadores de falha/RAM alta e dispara no máximo um
 * aviso por evento (caiu → voltou, gargalo → normalizou).
 */
export async function avaliarAlertasServidor(
  servidor: { id: number; nome: string | null },
  resultado: { online: boolean; ramPercent: number | null; discoPercent?: number | null },
): Promise<void> {
  const rows = await prisma.$queryRaw<Array<{
    falhas: number; queda_alertada: number; ram_altas: number; ram_alertada: number
    disco_altas: number; disco_nivel: number
  }>>`
    SELECT falhas, queda_alertada, ram_altas, ram_alertada,
           COALESCE(disco_altas, 0) AS disco_altas, COALESCE(disco_nivel, 0) AS disco_nivel
      FROM servidor_alerta_estado WHERE servidor_id = ${servidor.id}
  `
  const e = {
    falhas: Number(rows[0]?.falhas ?? 0),
    quedaAlertada: Number(rows[0]?.queda_alertada ?? 0) === 1,
    ramAltas: Number(rows[0]?.ram_altas ?? 0),
    ramAlertada: Number(rows[0]?.ram_alertada ?? 0) === 1,
    discoAltas: Number(rows[0]?.disco_altas ?? 0),
    discoNivel: Number(rows[0]?.disco_nivel ?? 0),
  }
  const nome = servidor.nome?.trim() || `Servidor #${servidor.id}`
  const hora = new Date().toLocaleString('pt-BR')

  if (!resultado.online) {
    e.falhas += 1
    if (e.falhas >= VERIFICACOES_PARA_ALERTAR && !e.quedaAlertada) {
      e.quedaAlertada = await enviar(servidor.id, 'queda', `🔴 Servidor fora do ar\n\n${nome}\nSem resposta em ${e.falhas} verificações seguidas.\n${hora}`)
    }
    e.ramAltas = 0
    e.discoAltas = 0
  } else {
    // A volta também continua sendo tentada enquanto não sair: é o par "caiu/voltou" que fecha a
    // história pra quem recebeu o primeiro aviso.
    const avisouVolta = e.quedaAlertada
      ? await enviar(servidor.id, 'queda', `🟢 Servidor voltou\n\n${nome} está respondendo de novo.\n${hora}`)
      : true
    e.falhas = 0
    e.quedaAlertada = e.quedaAlertada && !avisouVolta

    const ram = resultado.ramPercent
    if (ram !== null) {
      if (ram >= RAM_LIMITE) {
        e.ramAltas += 1
        if (e.ramAltas >= VERIFICACOES_PARA_ALERTAR && !e.ramAlertada) {
          e.ramAlertada = await enviar(servidor.id, 'ram', `🟠 Gargalo de memória RAM\n\n${nome}\nRAM em ${ram.toFixed(0)}% há ${e.ramAltas} verificações seguidas.\n${hora}`)
        }
      } else if (ram < RAM_NORMAL) {
        const avisouNormal = e.ramAlertada
          ? await enviar(servidor.id, 'ram', `✅ Memória RAM normalizada\n\n${nome}\nRAM em ${ram.toFixed(0)}%.\n${hora}`)
          : true
        e.ramAltas = 0
        e.ramAlertada = e.ramAlertada && !avisouNormal
      }
    }

    const disco = resultado.discoPercent ?? null
    if (disco !== null) {
      // O maior degrau que o disco já passou: 95 antes de 90, senão um disco em 96% dispararia
      // o aviso de 90 e ficaria preso nele.
      const nivel = DISCO_NIVEIS.find((n) => disco >= n) ?? 0

      if (nivel > 0) {
        e.discoAltas += 1
        // Só avisa degrau que ainda não foi avisado: passar de 90 para 95 rende um segundo
        // aviso, mas ficar oscilando em 91/92 não rende nenhum.
        if (e.discoAltas >= VERIFICACOES_PARA_ALERTAR && nivel > e.discoNivel) {
          const critico = nivel >= 95
          const entregue = await enviar(servidor.id, 'disco',
            `${critico ? '🔴 Disco quase cheio' : '🟠 Disco acima de 90%'}\n\n${nome}\n`
            + `Disco em ${disco.toFixed(0)}% de uso há ${e.discoAltas} verificações seguidas.\n`
            + `${critico ? 'Risco de o sistema parar de gravar.' : 'Vale liberar espaço antes que aperte.'}\n${hora}`)
          if (entregue) e.discoNivel = nivel
        }
      } else if (disco < DISCO_NORMAL) {
        const avisouNormal = e.discoNivel > 0
          ? await enviar(servidor.id, 'disco', `✅ Espaço em disco liberado\n\n${nome}\nDisco em ${disco.toFixed(0)}% de uso.\n${hora}`)
          : true
        e.discoAltas = 0
        if (avisouNormal) e.discoNivel = 0
      }
    }
  }

  await prisma.$executeRaw`
    INSERT INTO servidor_alerta_estado
      (servidor_id, falhas, queda_alertada, ram_altas, ram_alertada, disco_altas, disco_nivel)
    VALUES (${servidor.id}, ${e.falhas}, ${e.quedaAlertada ? 1 : 0}, ${e.ramAltas}, ${e.ramAlertada ? 1 : 0},
            ${e.discoAltas}, ${e.discoNivel})
    ON DUPLICATE KEY UPDATE falhas = VALUES(falhas), queda_alertada = VALUES(queda_alertada),
                            ram_altas = VALUES(ram_altas), ram_alertada = VALUES(ram_alertada),
                            disco_altas = VALUES(disco_altas), disco_nivel = VALUES(disco_nivel)
  `
}

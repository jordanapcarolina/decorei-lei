export interface SessionRecoverySnapshot {
  version: 1;
  userId: string;
  sessionId: string;
  mode: 'study' | 'review' | 'simulado';
  questionIds: string[];
  answers: Record<string, unknown>;
  currentIndex: number;
  elapsedSeconds: number;
  updatedAt: number;
}

const prefix = 'decorei:session-recovery:v1:';

function key(userId: string): string {
  if (!userId.trim()) {
    throw new Error('Usuario obrigatorio');
  }
  return prefix + encodeURIComponent(userId);
}

export function saveSessionRecovery(
  snapshot: SessionRecoverySnapshot
): void {
  if (!snapshot.sessionId || !snapshot.userId) {
    throw new Error('Sessao invalida');
  }

  if (!Number.isFinite(snapshot.elapsedSeconds) ||
      snapshot.elapsedSeconds < 0) {
    throw new Error('Tempo invalido');
  }

  localStorage.setItem(
    key(snapshot.userId),
    JSON.stringify({
      ...snapshot,
      version: 1,
      updatedAt: Date.now(),
    })
  );
}

export function loadSessionRecovery(
  userId: string
): SessionRecoverySnapshot | null {
  const raw = localStorage.getItem(key(userId));

  if (!raw) return null;

  try {
    const data = JSON.parse(raw) as SessionRecoverySnapshot;

    if (
      data.version !== 1 ||
      data.userId !== userId ||
      !data.sessionId ||
      !Array.isArray(data.questionIds) ||
      !['study', 'review', 'simulado'].includes(data.mode) ||
      !Number.isFinite(data.elapsedSeconds) ||
      data.elapsedSeconds < 0 ||
      !Number.isInteger(data.currentIndex) ||
      data.currentIndex < 0 ||
      !data.answers ||
      typeof data.answers !== 'object'
    ) {
      return null;
    }

    return data;
  } catch {
    return null;
  }
}

export function clearSessionRecovery(
  userId: string,
  sessionId: string
): boolean {
  const current = loadSessionRecovery(userId);

  if (!current || current.sessionId !== sessionId) {
    return false;
  }

  localStorage.removeItem(key(userId));
  return true;
}

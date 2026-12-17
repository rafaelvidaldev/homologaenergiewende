import type { CategoriaAnexoAdmin, ProjetoAnexo } from '@/domain/types';
import type { ItemProjetoInput, ProjetoSalvarPayload } from '@/services/projetos';

export interface RascunhoLocalDados {
  chave: string; // 'novo:<uuid>' ou 'projeto:<id>'
  projetoIdServidor: string | null;
  modoRevisao: boolean; // true quando o projeto já foi enviado ao engenheiro
  payload: ProjetoSalvarPayload;
  itens: ItemProjetoInput[];
  salvoEm: string; // ISO timestamp
  pendenteSincronizacao: boolean;
}

export interface AnexoOfflineFila {
  idLocal: string;
  chaveRascunho: string;
  categoria: CategoriaAnexoAdmin;
  nomeOriginal: string;
  mimeType: string;
  tamanhoBytes: number;
  blob: Blob;
  criadoEm: string;
}

const PREFIXO_STORAGE = 'ew_homologa_draft_v1:';
const CHAVE_CRIPTO_DB = 'ew_homologa_secure_db';
const STORE_CHAVES = 'chaves';
const STORE_ANEXOS = 'anexos_offline';
const ID_CHAVE_AES = 'draft_aes_key_v1';

// ----------------------------------------------------------------------------
// IndexedDB para chave AES não-exportável + fila de anexos offline
// ----------------------------------------------------------------------------
function abrirDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(CHAVE_CRIPTO_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CHAVES)) {
        db.createObjectStore(STORE_CHAVES);
      }
      if (!db.objectStoreNames.contains(STORE_ANEXOS)) {
        const store = db.createObjectStore(STORE_ANEXOS, { keyPath: 'idLocal' });
        store.createIndex('chaveRascunho', 'chaveRascunho', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erro ao abrir IndexedDB'));
  });
}

async function obterOuCriarChaveAes(): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const db = await abrirDb();
    const existente = await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_CHAVES, 'readonly');
      const req = tx.objectStore(STORE_CHAVES).get(ID_CHAVE_AES);
      req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
      req.onerror = () => reject(req.error);
    });
    if (existente) return existente;

    const novaChave = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false, // não exportável — protege dados pessoais armazenados localmente
      ['encrypt', 'decrypt'],
    );

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHAVES, 'readwrite');
      tx.objectStore(STORE_CHAVES).put(novaChave, ID_CHAVE_AES);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return novaChave;
  } catch {
    return null;
  }
}

function bytesParaBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64ParaBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function criptografarJson(obj: unknown): Promise<string> {
  const texto = JSON.stringify(obj);
  const chave = await obterOuCriarChaveAes();
  if (!chave) {
    return JSON.stringify({ enc: false, data: obj });
  }

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(texto);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, encoded);

  return JSON.stringify({
    enc: true,
    iv: bytesParaBase64(iv),
    ct: bytesParaBase64(new Uint8Array(cipher)),
  });
}

async function descriptografarJson<T>(raw: string): Promise<T | null> {
  try {
    const parsed = JSON.parse(raw) as {
      enc?: boolean;
      iv?: string;
      ct?: string;
      data?: T;
    };
    if (!parsed.enc) {
      return (parsed.data ?? null) as T | null;
    }
    if (!parsed.iv || !parsed.ct) return null;

    const chave = await obterOuCriarChaveAes();
    if (!chave) return null;

    const iv = base64ParaBytes(parsed.iv);
    const ct = base64ParaBytes(parsed.ct);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      chave,
      ct.buffer as ArrayBuffer,
    );
    const texto = new TextDecoder().decode(plain);
    return JSON.parse(texto) as T;
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// API pública de rascunhos locais criptografados
// ----------------------------------------------------------------------------
export function criarChaveRascunhoNovo(localId?: string): string {
  return `novo:${localId || crypto.randomUUID()}`;
}

export function criarChaveRascunhoProjeto(projetoId: string): string {
  return `projeto:${projetoId}`;
}

export async function salvarRascunhoLocal(dados: RascunhoLocalDados): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  const payloadCriptografado = await criptografarJson(dados);
  localStorage.setItem(`${PREFIXO_STORAGE}${dados.chave}`, payloadCriptografado);
}

export async function carregarRascunhoLocal(chave: string): Promise<RascunhoLocalDados | null> {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(`${PREFIXO_STORAGE}${chave}`);
  if (!raw) return null;
  return descriptografarJson<RascunhoLocalDados>(raw);
}

export async function listarRascunhosLocais(): Promise<RascunhoLocalDados[]> {
  if (typeof localStorage === 'undefined') return [];
  const chaves: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(PREFIXO_STORAGE)) {
      chaves.push(k.slice(PREFIXO_STORAGE.length));
    }
  }

  const resultados: RascunhoLocalDados[] = [];
  for (const chave of chaves) {
    const item = await carregarRascunhoLocal(chave);
    if (item) resultados.push(item);
  }

  return resultados.sort(
    (a, b) => new Date(b.salvoEm).getTime() - new Date(a.salvoEm).getTime(),
  );
}

export function removerRascunhoLocal(chave: string): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(`${PREFIXO_STORAGE}${chave}`);
}

export async function limparTodosRascunhosLocais(): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    const paraRemover: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIXO_STORAGE)) {
        paraRemover.push(k);
      }
    }
    for (const k of paraRemover) localStorage.removeItem(k);
  }

  try {
    const db = await abrirDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_ANEXOS, STORE_CHAVES], 'readwrite');
      tx.objectStore(STORE_ANEXOS).clear();
      tx.objectStore(STORE_CHAVES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignora se IndexedDB não estiver disponível
  }
}

// ----------------------------------------------------------------------------
// Fila persistente de anexos offline (IndexedDB)
// ----------------------------------------------------------------------------
export async function enfileirarAnexoOffline(
  chaveRascunho: string,
  categoria: CategoriaAnexoAdmin,
  file: File,
): Promise<AnexoOfflineFila> {
  const item: AnexoOfflineFila = {
    idLocal: crypto.randomUUID(),
    chaveRascunho,
    categoria,
    nomeOriginal: file.name,
    mimeType: file.type || 'application/octet-stream',
    tamanhoBytes: file.size,
    blob: file,
    criadoEm: new Date().toISOString(),
  };

  try {
    const db = await abrirDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ANEXOS, 'readwrite');
      tx.objectStore(STORE_ANEXOS).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // fallback em memória se IndexedDB indisponível
  }

  return item;
}

export async function listarAnexosOffline(chaveRascunho: string): Promise<AnexoOfflineFila[]> {
  try {
    const db = await abrirDb();
    return await new Promise<AnexoOfflineFila[]>((resolve, reject) => {
      const tx = db.transaction(STORE_ANEXOS, 'readonly');
      const index = tx.objectStore(STORE_ANEXOS).index('chaveRascunho');
      const req = index.getAll(chaveRascunho);
      req.onsuccess = () => resolve((req.result ?? []) as AnexoOfflineFila[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removerAnexoOffline(idLocal: string): Promise<void> {
  try {
    const db = await abrirDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ANEXOS, 'readwrite');
      tx.objectStore(STORE_ANEXOS).delete(idLocal);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignora
  }
}

export async function limparAnexosOfflineDoRascunho(chaveRascunho: string): Promise<void> {
  const itens = await listarAnexosOffline(chaveRascunho);
  for (const item of itens) {
    await removerAnexoOffline(item.idLocal);
  }
}

export function anexoOfflineParaFile(item: AnexoOfflineFila): File {
  return new File([item.blob], item.nomeOriginal, { type: item.mimeType });
}

export function temDadosPreenchidosNoPayload(
  payload: ProjetoSalvarPayload,
  itens: readonly ItemProjetoInput[],
  anexos: readonly Pick<ProjetoAnexo, 'categoria'>[],
): boolean {
  return Boolean(
    payload.nome.trim() ||
      payload.documento.trim() ||
      payload.email.trim() ||
      payload.telefone.trim() ||
      payload.numero_uc.trim() ||
      payload.cep.trim() ||
      payload.logradouro.trim() ||
      payload.cidade.trim() ||
      payload.latitude != null ||
      payload.longitude != null ||
      payload.observacoes?.trim() ||
      itens.length > 0 ||
      anexos.length > 0,
  );
}

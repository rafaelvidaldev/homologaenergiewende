import type { StatusHomologacao, TipoEquipamento } from '@/domain/types';

export interface FiltroProjetos {
  status?: StatusHomologacao | 'todos';
  busca?: string;
}

export interface FiltroEquipamentos {
  tipo?: TipoEquipamento;
  busca?: string;
  apenasAtivos?: boolean;
}

export const queryKeys = {
  auth: {
    all: ['auth'] as const,
    sessao: () => [...queryKeys.auth.all, 'sessao'] as const,
    perfil: (userId: string) => [...queryKeys.auth.all, 'perfil', userId] as const,
  },
  projetos: {
    all: ['projetos'] as const,
    lista: (filtros?: FiltroProjetos) => [...queryKeys.projetos.all, 'lista', filtros ?? {}] as const,
    contadores: () => [...queryKeys.projetos.all, 'contadores'] as const,
    detalhe: (id: string) => [...queryKeys.projetos.all, 'detalhe', id] as const,
    historico: (id: string) => [...queryKeys.projetos.all, 'historico', id] as const,
  },
  equipamentos: {
    all: ['equipamentos'] as const,
    lista: (filtros?: FiltroEquipamentos) =>
      [...queryKeys.equipamentos.all, 'lista', filtros ?? {}] as const,
    detalhe: (id: string) => [...queryKeys.equipamentos.all, 'detalhe', id] as const,
  },
  anexos: {
    all: ['anexos'] as const,
    porProjeto: (projetoId: string) => [...queryKeys.anexos.all, 'projeto', projetoId] as const,
  },
  usuarios: {
    all: ['usuarios'] as const,
    lista: () => [...queryKeys.usuarios.all, 'lista'] as const,
  },
  prazos: {
    all: ['prazos'] as const,
    config: () => [...queryKeys.prazos.all, 'config'] as const,
  },
  avisos: {
    all: ['avisos'] as const,
    lista: () => [...queryKeys.avisos.all, 'lista'] as const,
  },
  linkCliente: {
    all: ['linkCliente'] as const,
    porProjeto: (projetoId: string) => [...queryKeys.linkCliente.all, projetoId] as const,
  },
  lgpd: {
    all: ['lgpd'] as const,
    painel: () => [...queryKeys.lgpd.all, 'painel'] as const,
  },
} as const;

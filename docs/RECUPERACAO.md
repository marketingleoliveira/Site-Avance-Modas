# Manual de recuperacao - Avance Modas

## Estrutura do projeto

- Frontend: React / Vite.
- Backend: Node.js.
- Integracao comercial: Shopify.
- Gerenciamento de processos: PM2.
- Servidor web: Nginx.

## Estrutura original

- Servidor: ambiente Linux de producao.
- Projeto: diretorio de instalacao.
- Backend: subdiretorio backend do projeto.
- Entrada do backend: backend/src/server.js
- Processo PM2: site-avance-backend

## Recuperacao do codigo

1. Clonar o repositorio autorizado.
2. Selecionar a versao desejada.
3. Instalar as dependencias do frontend com npm ci.
4. Instalar as dependencias do backend com npm ci.
5. Restaurar as configuracoes privadas.
6. Restaurar os bancos de dados e arquivos operacionais.
7. Validar o ambiente em staging.
8. Compilar o frontend.
9. Configurar PM2 e Nginx.
10. Validar o funcionamento antes da publicacao.

## Credenciais

Os arquivos reais de ambiente devem permanecer fora do Git.

Arquivos identificados:

- .env
- .env.production
- .env.production.local

As configuracoes do backend devem ser recuperadas da
fonte segura efetivamente utilizada em producao.

Consultar .env.example e backend/.env.example como referencia.

Os modelos documentam as variaveis identificadas, mas nao
substituem a configuracao original.

Nunca inserir senhas ou tokens privados em variaveis VITE_.

## Dados operacionais

Devem ser preservados separadamente:

- Banco de dados utilizado pelo backend.
- Arquivos enviados pelos clientes.
- Anexos de atendimento e SAC.
- Configuracoes de integracoes externas.
- Configuracoes do Nginx.
- Configuracoes do processo PM2.
- Configuracoes de servicos Systemd relacionados.

As migracoes SQL do repositorio nao substituem o backup
dos dados reais do banco.

Nao executar scripts de inicializacao ou criacao de
clientes de demonstracao automaticamente em producao.

## Servicos relacionados

- site-avance-backend
- troque-avance-backend
- base-imagens-avance-api.service

O sistema Troque Avance possui estrutura independente
e necessita de procedimento proprio de recuperacao.

## Seguranca

- Manter backups de credenciais criptografados.
- Manter uma copia externa ao servidor original.
- Preservar as permissoes dos arquivos privados.
- Nunca publicar bancos de dados de clientes no GitHub.
- Verificar a integridade dos backups.
- Testar a restauracao em ambiente isolado.

## Situacao deste documento

Inventario preliminar elaborado em 01/12/2026.

A recuperacao completa ainda depende do mapeamento
das fontes de configuracao em producao, dos bancos
de dados e dos arquivos operacionais.

Este documento nao certifica que um backup completo
tenha sido realizado ou testado.

# LOST CITY — projeto integrado

## O que está conectado
- Cadastro e login reais pelo Node.js + Express + MySQL.
- Senhas armazenadas com hash bcrypt (não são salvas em texto puro).
- Perfil e estatísticas por jogador.
- Salvamento automático do progresso no MySQL a cada 10 segundos.
- Continuação do jogo usando o progresso salvo na conta.
- Registro de vitória/derrota e melhor dia.
- Configurações locais de áudio, resolução e sensibilidade preservadas no navegador.

## Requisitos
- Node.js 18 ou superior.
- MySQL 8 (ou compatível).

## Instalação
1. Abra o MySQL Workbench e execute o arquivo `schema.sql`.
2. Copie `.env.example` e renomeie a cópia para `.env`.
3. Edite o `.env` e informe a senha correta do seu MySQL em `DB_PASSWORD`.
4. Abra o terminal nesta pasta e execute:

   ```bash
   npm install
   npm start
   ```

5. Abra no navegador: http://localhost:3000

## Teste da conexão
Acesse http://localhost:3000/api/health. O resultado esperado é:

   {"status":"ok","database":"conectado"}

## Importante
- Use `npm start` para iniciar o jogo e o servidor juntos.
- Não abra `lost_city.html` diretamente pelo arquivo nem use Live Server em outra porta: o jogo chama a API em `/api`, servida pelo próprio Express.
- `SERVER_POSTGRE(1).JS` foi descontinuado nesta versão porque o projeto foi padronizado em MySQL.
- O antigo `server_mysql.js` também foi substituído pelo `server.js` integrado.
- O progresso do jogo e as estatísticas ficam no MySQL. As configurações visuais e de áudio continuam salvas localmente no navegador.

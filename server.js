require('dotenv').config();

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const cors = require('cors');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const sessions = new Map();

app.use(cors());
app.use(express.json({ limit: '8mb' }));

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'lost',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4'
});

async function createTables() {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS jogadores (
      id INT AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(190) NOT NULL UNIQUE,
      nickname VARCHAR(40) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      wins INT NOT NULL DEFAULT 0,
      losses INT NOT NULL DEFAULT 0,
      best_day INT NOT NULL DEFAULT 0,
      save_data LONGTEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}

function publicPlayer(row, token) {
  let save = null;
  if (row.save_data) {
    try { save = typeof row.save_data === 'string' ? JSON.parse(row.save_data) : row.save_data; }
    catch { save = null; }
  }
  return {
    id: row.id,
    email: row.email,
    nickname: row.nickname,
    wins: row.wins,
    losses: row.losses,
    best_day: row.best_day,
    save_data: save,
    ...(token ? { token } : {})
  };
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const playerId = sessions.get(token);
  if (!playerId) return res.status(401).json({ erro: 'Sessão expirada. Entre novamente.' });
  req.playerId = playerId;
  next();
}

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'conectado' });
  } catch (error) {
    console.error('Falha no teste do banco:', error.message);
    res.status(500).json({ status: 'erro', database: 'desconectado' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const nickname = String(req.body.nickname || '').trim();
    const password = String(req.body.password || '');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ erro: 'Informe um e-mail válido.' });
    if (!nickname || nickname.length > 40)
      return res.status(400).json({ erro: 'O nickname deve ter entre 1 e 40 caracteres.' });
    if (password.length < 6)
      return res.status(400).json({ erro: 'A senha deve ter pelo menos 6 caracteres.' });

    const [existing] = await pool.execute('SELECT id FROM jogadores WHERE email = ?', [email]);
    if (existing.length) return res.status(409).json({ erro: 'Este e-mail já está cadastrado.' });

    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      'INSERT INTO jogadores (email, nickname, password_hash) VALUES (?, ?, ?)',
      [email, nickname, passwordHash]
    );
    const [rows] = await pool.execute(
      'SELECT id,email,nickname,wins,losses,best_day,save_data FROM jogadores WHERE id = ?',
      [result.insertId]
    );
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, result.insertId);
    res.status(201).json(publicPlayer(rows[0], token));
  } catch (error) {
    console.error('Erro no cadastro:', error);
    res.status(500).json({ erro: 'Não foi possível cadastrar. Verifique o servidor e o banco de dados.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ erro: 'Informe e-mail e senha.' });

    const [rows] = await pool.execute('SELECT * FROM jogadores WHERE email = ?', [email]);
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash)))
      return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });

    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, rows[0].id);
    res.json(publicPlayer(rows[0], token));
  } catch (error) {
    console.error('Erro no login:', error);
    res.status(500).json({ erro: 'Não foi possível entrar. Tente novamente.' });
  }
});

app.get('/api/player/me', auth, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id,email,nickname,wins,losses,best_day,save_data FROM jogadores WHERE id = ?',
      [req.playerId]
    );
    if (!rows.length) return res.status(404).json({ erro: 'Jogador não encontrado.' });
    res.json(publicPlayer(rows[0]));
  } catch (error) {
    console.error('Erro ao carregar perfil:', error);
    res.status(500).json({ erro: 'Não foi possível carregar o perfil.' });
  }
});

app.put('/api/game/save', auth, async (req, res) => {
  try {
    const save = req.body.save_data;
    if (!save || typeof save !== 'object') return res.status(400).json({ erro: 'Dados de jogo inválidos.' });
    const json = JSON.stringify(save);
    if (json.length > 7_500_000) return res.status(413).json({ erro: 'O arquivo de progresso é muito grande.' });
    await pool.execute('UPDATE jogadores SET save_data = ? WHERE id = ?', [json, req.playerId]);
    res.json({ mensagem: 'Progresso salvo.' });
  } catch (error) {
    console.error('Erro ao salvar progresso:', error);
    res.status(500).json({ erro: 'Não foi possível salvar o progresso.' });
  }
});

app.post('/api/game/finish', auth, async (req, res) => {
  try {
    const won = req.body.won === true;
    const days = Math.max(1, Math.min(30, Number.parseInt(req.body.days, 10) || 1));
    await pool.execute(
      `UPDATE jogadores
       SET wins = wins + ?, losses = losses + ?, best_day = GREATEST(best_day, ?), save_data = NULL
       WHERE id = ?`,
      [won ? 1 : 0, won ? 0 : 1, days, req.playerId]
    );
    const [rows] = await pool.execute(
      'SELECT wins,losses,best_day FROM jogadores WHERE id = ?',
      [req.playerId]
    );
    res.json(rows[0]);
  } catch (error) {
    console.error('Erro ao salvar resultado:', error);
    res.status(500).json({ erro: 'Não foi possível registrar o resultado.' });
  }
});

app.use(express.static(__dirname));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'lost_city.html')));

async function startServer() {
  try {
    await createTables();
    await pool.query('SELECT 1');
    app.listen(PORT, () => console.log(`Lost City disponível em http://localhost:${PORT}`));
    console.log('MySQL conectado e tabela jogadores pronta.');
  } catch (error) {
    console.error('Não foi possível iniciar o servidor/MySQL:', error.message);
    process.exit(1);
  }
}

process.on('SIGINT', async () => {
  await pool.end();
  process.exit(0);
});

startServer();
